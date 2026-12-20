import { NextRequest, NextResponse } from "next/server";
import { fetchSafepayPaymentStatus } from "@/lib/safepay";
import {
  canMarkInvoicePaid,
  extractSafepayOrderIdFromMetadata,
  isValidSafepayTracker,
  mapSafepayTrackerStateToStatus,
  resolveNextPaymentStatus,
  verifySafepayAmountAndCurrency,
} from "@/lib/safepay-utils";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Verifies a Safepay payment tracker against the Safepay Sandbox API.
 * NEVER trusts redirect URL query parameters alone as proof of payment.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { shareToken, tracker } = body as {
      shareToken?: string;
      tracker?: string;
    };

    if (!shareToken || typeof shareToken !== "string") {
      return NextResponse.json({ error: "Missing shareToken." }, { status: 400 });
    }

    const cleanToken = shareToken.trim();
    if (cleanToken.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(cleanToken)) {
      return NextResponse.json({ error: "Invalid shareToken format." }, { status: 400 });
    }

    if (!isValidSafepayTracker(tracker)) {
      return NextResponse.json({ error: "Invalid Safepay tracker format." }, { status: 400 });
    }

    const cleanTracker = tracker.trim();
    const supabase = createAdminClient();

    // 1. Load invoice by exact share_token
    const { data: invoice, error: invoiceError } = await supabase
      .from("invoices")
      .select("id, user_id, customer_id, invoice_number, total_amount, currency, status")
      .eq("share_token", cleanToken)
      .maybeSingle();

    if (invoiceError || !invoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    // 2. Ensure the tracker belongs to this exact invoice
    const { data: paymentRecord } = await supabase
      .from("payments")
      .select("id, invoice_id, status, safepay_tracker, safepay_transaction_ref, payer_email")
      .eq("safepay_tracker", cleanTracker)
      .maybeSingle();

    if (paymentRecord && paymentRecord.invoice_id !== invoice.id) {
      return NextResponse.json(
        { error: "Security verification failed: tracker does not belong to this invoice." },
        { status: 403 }
      );
    }

    // If invoice is already settled via this tracker, return idempotent confirmation
    if (paymentRecord?.status === "COMPLETED") {
      return NextResponse.json({
        verified: true,
        alreadyProcessed: true,
        status: "COMPLETED",
        tracker: cleanTracker,
        transactionRef: paymentRecord.safepay_transaction_ref,
        payerEmail: paymentRecord.payer_email,
        invoiceStatus: invoice.status,
      });
    }

    // 3. Query Safepay Sandbox API for authoritative transaction state
    const remote = await fetchSafepayPaymentStatus(cleanTracker);
    const trackerState = remote.state;

    // Cross-check invoice association from supported `metadata.order_id` if no local row existed
    if (!paymentRecord) {
      const metaInvoiceId = extractSafepayOrderIdFromMetadata(remote.metadata);
      if (!metaInvoiceId || metaInvoiceId !== invoice.id) {
        return NextResponse.json(
          { error: "Tracker is not associated with this invoice." },
          { status: 403 }
        );
      }
    }

    const incomingStatus = mapSafepayTrackerStateToStatus(trackerState);
    const nextStatus = resolveNextPaymentStatus({
      existingStatus: paymentRecord?.status as any,
      incomingStatus,
    });

    // 4. For TRACKER_ENDED, strictly validate verified amount & currency before settling
    let verifiedAmountMatches = false;
    if (trackerState === "TRACKER_ENDED") {
      if (
        typeof remote.quoteAmountMinor !== "number" ||
        !remote.quoteCurrency
      ) {
        return NextResponse.json(
          { error: "Safepay response did not include verified payment amount/currency." },
          { status: 502 }
        );
      }

      try {
        verifiedAmountMatches = verifySafepayAmountAndCurrency({
          verifiedMinorAmount: remote.quoteAmountMinor,
          verifiedCurrency: remote.quoteCurrency,
          expectedMajorAmount: Number(invoice.total_amount),
          expectedCurrency: invoice.currency,
        });
      } catch (mismatchErr: any) {
        return NextResponse.json({ error: mismatchErr.message }, { status: 400 });
      }
    }

    // 5. Update (or insert if missing) payment record idempotently
    if (paymentRecord) {
      const { error: updateErr } = await supabase
        .from("payments")
        .update({
          status: nextStatus,
          safepay_state: trackerState,
          safepay_transaction_ref: remote.transactionRef || paymentRecord.safepay_transaction_ref,
          raw_details: remote.raw,
        })
        .eq("id", paymentRecord.id);

      if (updateErr) {
        // Unique index on one COMPLETED payment per invoice protects against races
        if (updateErr.code !== "23505") {
          console.error("Safepay payment update error:", updateErr);
          return NextResponse.json({ error: "Failed to update payment record." }, { status: 500 });
        }
      }
    } else if (nextStatus === "COMPLETED" || nextStatus === "FAILED" || nextStatus === "CANCELLED" || nextStatus === "EXPIRED") {
      const { error: insertErr } = await supabase.from("payments").insert({
        user_id: invoice.user_id,
        invoice_id: invoice.id,
        customer_id: invoice.customer_id,
        gateway: "safepay",
        payment_method: "safepay",
        safepay_tracker: cleanTracker,
        safepay_transaction_ref: remote.transactionRef,
        safepay_state: trackerState,
        amount: Number(invoice.total_amount),
        currency: (invoice.currency || "PKR").toUpperCase(),
        status: nextStatus,
        raw_details: remote.raw,
      });

      if (insertErr && insertErr.code !== "23505") {
        console.error("Safepay payment insert error:", insertErr);
        return NextResponse.json({ error: "Failed to record payment status." }, { status: 500 });
      }
    }

    // 6. Only mark invoice PAID after verified TRACKER_ENDED confirmation
    let invoiceStatus = invoice.status;
    if (
      canMarkInvoicePaid({
        invoiceStatus: invoice.status,
        trackerState,
        verifiedAmountMatches,
      })
    ) {
      const { error: invErr } = await supabase
        .from("invoices")
        .update({
          status: "paid",
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id)
        .neq("status", "cancelled");

      if (!invErr) {
        invoiceStatus = "paid";
      }
    }

    return NextResponse.json({
      verified: nextStatus === "COMPLETED" && verifiedAmountMatches,
      status: nextStatus,
      trackerState,
      tracker: cleanTracker,
      transactionRef: remote.transactionRef,
      invoiceStatus,
      message:
        nextStatus === "PENDING"
          ? "Payment is awaiting final confirmation from Safepay."
          : nextStatus === "COMPLETED"
          ? "Payment verified and confirmed."
          : undefined,
    });
  } catch (error: any) {
    console.error("Safepay Verify Payment Route Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to verify Safepay payment status." },
      { status: 500 }
    );
  }
}
