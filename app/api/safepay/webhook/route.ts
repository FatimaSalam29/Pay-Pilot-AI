import { NextRequest, NextResponse } from "next/server";
import { fetchSafepayPaymentStatus } from "@/lib/safepay";
import {
  canMarkInvoicePaid,
  extractSafepayOrderIdFromMetadata,
  getSafepaySandboxConfig,
  isValidSafepayTracker,
  mapSafepayTrackerStateToStatus,
  resolveNextPaymentStatus,
  verifySafepayAmountAndCurrency,
  verifySafepayWebhookSignature,
} from "@/lib/safepay-utils";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Safepay v2.0.0 Webhook Endpoint
 * Docs:
 * - https://safepay.alihamas.pk/docs/developers/webhooks/overview
 * - https://safepay.alihamas.pk/docs/developers/webhooks/webhook-types
 * - https://safepay.alihamas.pk/docs/developers/webhooks/verify-hmac-signatures
 *
 * Security guarantees:
 * 1. Verifies X-SFPY-SIGNATURE using HMAC-SHA512 over the raw request body with timing-safe comparison.
 * 2. Fails closed if SAFEPAY_WEBHOOK_SECRET or signature header is missing/invalid.
 * 3. Deduplicates events via public.safepay_webhook_events primary key (event.token).
 * 4. Re-fetches actual tracker state from Safepay Sandbox API before marking any invoice Paid.
 * 5. Never trusts amount/currency from unverified payloads; compares against DB invoice totals.
 */
export async function POST(req: NextRequest) {
  let config: ReturnType<typeof getSafepaySandboxConfig>;
  try {
    config = getSafepaySandboxConfig();
  } catch (err: any) {
    console.error("Safepay webhook config error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }

  if (!config.webhookSecret) {
    console.error("SAFEPAY_WEBHOOK_SECRET is not configured.");
    return NextResponse.json(
      { error: "Webhook verification secret is not configured." },
      { status: 500 }
    );
  }

  const rawBody = await req.text();
  const signatureHeader = req.headers.get("x-sfpy-signature");

  const isValidSignature = verifySafepayWebhookSignature({
    rawBody,
    signatureHeader,
    webhookSecret: config.webhookSecret,
  });

  if (!isValidSignature) {
    console.warn("Rejected Safepay webhook with invalid or missing X-SFPY-SIGNATURE.");
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook payload." }, { status: 400 });
  }

  const eventToken = typeof event?.token === "string" ? event.token.trim() : "";
  const eventType = typeof event?.type === "string" ? event.type.trim() : "";
  const tracker = event?.data?.tracker;

  if (!eventToken || !eventType) {
    return NextResponse.json(
      { error: "Malformed Safepay webhook event: missing token or type." },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();

  // 1. Idempotency check: reject/acknowledge duplicate webhook event deliveries
  const { error: eventInsertError } = await supabase
    .from("safepay_webhook_events")
    .insert({
      event_token: eventToken,
      event_type: eventType,
      tracker: isValidSafepayTracker(tracker) ? tracker.trim() : null,
      payload: event,
    });

  if (eventInsertError) {
    if (eventInsertError.code === "23505") {
      return NextResponse.json({
        received: true,
        duplicate: true,
        eventToken,
      });
    }
    console.error("Safepay webhook event log insert error:", eventInsertError);
    return NextResponse.json(
      { error: "Failed to persist webhook event for idempotent processing." },
      { status: 500 }
    );
  }

  try {
    if (!isValidSafepayTracker(tracker)) {
      return NextResponse.json({
        received: true,
        ignored: true,
        reason: "No valid tracker reference in event payload.",
      });
    }

    const cleanTracker = tracker.trim();

    // 2. Locate associated payment record and invoice
    const { data: paymentRecord } = await supabase
      .from("payments")
      .select("id, invoice_id, user_id, customer_id, status, safepay_transaction_ref")
      .eq("safepay_tracker", cleanTracker)
      .maybeSingle();

    const invoiceId: string | undefined =
      paymentRecord?.invoice_id ||
      extractSafepayOrderIdFromMetadata(event?.data?.metadata) ||
      undefined;

    if (!invoiceId) {
      console.warn(`Safepay webhook ${eventToken} (${eventType}) has no matching invoice for tracker ${cleanTracker}.`);
      return NextResponse.json({ received: true, unmatched: true });
    }

    // Backfill invoice_id on event log for auditability
    await supabase
      .from("safepay_webhook_events")
      .update({ invoice_id: invoiceId })
      .eq("event_token", eventToken);

    const { data: invoice } = await supabase
      .from("invoices")
      .select("id, user_id, customer_id, total_amount, currency, status")
      .eq("id", invoiceId)
      .maybeSingle();

    if (!invoice) {
      console.warn(`Safepay webhook ${eventToken}: invoice ${invoiceId} not found.`);
      return NextResponse.json({ received: true, unmatched: true });
    }

    // 3. Handle documented Safepay v2.0.0 webhook events
    switch (eventType) {
      case "payment.succeeded": {
        // Double-verify actual transaction status from Safepay Sandbox API
        const remote = await fetchSafepayPaymentStatus(cleanTracker);

        if (remote.state !== "TRACKER_ENDED") {
          // Do not mark invoice paid unless Safepay confirms TRACKER_ENDED
          const pendingStatus = resolveNextPaymentStatus({
            existingStatus: paymentRecord?.status as any,
            incomingStatus: mapSafepayTrackerStateToStatus(remote.state),
          });
          if (paymentRecord) {
            await supabase
              .from("payments")
              .update({
                status: pendingStatus,
                safepay_state: remote.state,
                raw_details: remote.raw,
              })
              .eq("id", paymentRecord.id);
          }
          return NextResponse.json({
            received: true,
            verified: false,
            trackerState: remote.state,
          });
        }

        // Strict amount & currency verification against DB invoice
        if (
          typeof remote.quoteAmountMinor !== "number" ||
          !remote.quoteCurrency
        ) {
          console.error(`Safepay webhook ${eventToken}: missing verified quote_amount/currency.`);
          return NextResponse.json(
            { error: "Missing verified amount/currency from Safepay tracker." },
            { status: 502 }
          );
        }

        const amountMatches = verifySafepayAmountAndCurrency({
          verifiedMinorAmount: remote.quoteAmountMinor,
          verifiedCurrency: remote.quoteCurrency,
          expectedMajorAmount: Number(invoice.total_amount),
          expectedCurrency: invoice.currency,
        });

        const nextStatus = resolveNextPaymentStatus({
          existingStatus: paymentRecord?.status as any,
          incomingStatus: "COMPLETED",
        });

        if (paymentRecord) {
          const { error: updateErr } = await supabase
            .from("payments")
            .update({
              status: nextStatus,
              safepay_state: remote.state,
              safepay_transaction_ref: remote.transactionRef || paymentRecord.safepay_transaction_ref,
              payer_email: event?.data?.customer_email || undefined,
              raw_details: {
                webhookEvent: event,
                verifiedTracker: remote.raw,
              },
            })
            .eq("id", paymentRecord.id);

          if (updateErr && updateErr.code !== "23505") {
            throw updateErr;
          }
        } else {
          const { error: insertErr } = await supabase.from("payments").insert({
            user_id: invoice.user_id,
            invoice_id: invoice.id,
            customer_id: invoice.customer_id,
            gateway: "safepay",
            payment_method: "safepay",
            safepay_tracker: cleanTracker,
            safepay_transaction_ref: remote.transactionRef,
            safepay_state: remote.state,
            amount: Number(invoice.total_amount),
            currency: (invoice.currency || "PKR").toUpperCase(),
            status: nextStatus,
            payer_email: event?.data?.customer_email || null,
            raw_details: {
              webhookEvent: event,
              verifiedTracker: remote.raw,
            },
          });

          if (insertErr && insertErr.code !== "23505") {
            throw insertErr;
          }
        }

        if (
          canMarkInvoicePaid({
            invoiceStatus: invoice.status,
            trackerState: remote.state,
            verifiedAmountMatches: amountMatches,
          })
        ) {
          await supabase
            .from("invoices")
            .update({
              status: "paid",
              updated_at: new Date().toISOString(),
            })
            .eq("id", invoice.id)
            .neq("status", "cancelled");
        }

        return NextResponse.json({ received: true, status: "COMPLETED" });
      }

      case "payment.failed":
      case "authorization.reversed":
      case "void.succeeded": {
        const nextStatus = resolveNextPaymentStatus({
          existingStatus: paymentRecord?.status as any,
          incomingStatus: "FAILED",
        });

        if (paymentRecord) {
          await supabase
            .from("payments")
            .update({
              status: nextStatus,
              safepay_state: event?.data?.state || undefined,
              payer_email: event?.data?.customer_email || undefined,
              raw_details: event,
            })
            .eq("id", paymentRecord.id);
        } else {
          await supabase.from("payments").insert({
            user_id: invoice.user_id,
            invoice_id: invoice.id,
            customer_id: invoice.customer_id,
            gateway: "safepay",
            payment_method: "safepay",
            safepay_tracker: cleanTracker,
            safepay_state: event?.data?.state || null,
            amount: Number(invoice.total_amount),
            currency: (invoice.currency || "PKR").toUpperCase(),
            status: nextStatus,
            payer_email: event?.data?.customer_email || null,
            raw_details: event,
          });
        }

        return NextResponse.json({ received: true, status: nextStatus });
      }

      case "payment.refunded": {
        if (paymentRecord) {
          await supabase
            .from("payments")
            .update({
              status: "REFUNDED",
              safepay_state: event?.data?.state || "TRACKER_REFUNDED",
              raw_details: event,
            })
            .eq("id", paymentRecord.id);
        }
        return NextResponse.json({ received: true, status: "REFUNDED" });
      }

      case "authorization.succeeded": {
        const nextStatus = resolveNextPaymentStatus({
          existingStatus: paymentRecord?.status as any,
          incomingStatus: "PENDING",
        });
        if (paymentRecord) {
          await supabase
            .from("payments")
            .update({
              status: nextStatus,
              safepay_state: event?.data?.state || "TRACKER_AUTHORIZED",
              raw_details: event,
            })
            .eq("id", paymentRecord.id);
        }
        return NextResponse.json({ received: true, status: nextStatus });
      }

      default:
        // Acknowledge unknown future event types per Safepay docs
        return NextResponse.json({ received: true, ignored: true, eventType });
    }
  } catch (error: any) {
    console.error("Safepay Webhook Processing Error:", error);
    // Remove event token so Safepay retries if transient server/API error occurred
    await supabase
      .from("safepay_webhook_events")
      .delete()
      .eq("event_token", eventToken);

    return NextResponse.json(
      { error: error.message || "Webhook processing failed." },
      { status: 500 }
    );
  }
}
