import { NextRequest, NextResponse } from "next/server";
import { createSafepayHostedCheckout } from "@/lib/safepay";
import { assertInvoicePayable, normalizeAndValidateSafepayCurrency } from "@/lib/safepay-utils";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { invoiceId, shareToken } = body as {
      invoiceId?: string;
      shareToken?: string;
    };

    if (!invoiceId && !shareToken) {
      return NextResponse.json(
        { error: "Missing invoiceId or shareToken." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    let invoice: any = null;

    if (shareToken) {
      const cleanToken = String(shareToken).trim();
      if (cleanToken.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(cleanToken)) {
        return NextResponse.json(
          { error: "Invalid shareToken format." },
          { status: 400 }
        );
      }

      // Always load authoritative amount, currency, and status from Supabase
      const { data, error } = await adminSupabase
        .from("invoices")
        .select(`
          id,
          invoice_number,
          total_amount,
          currency,
          status,
          user_id,
          customer_id,
          share_token,
          customers ( name, email, phone )
        `)
        .eq("share_token", cleanToken)
        .maybeSingle();

      if (error || !data) {
        return NextResponse.json(
          { error: "Invoice not found or link has expired." },
          { status: 404 }
        );
      }

      invoice = data;
    } else {
      // Authenticated merchant flow requires ownership verification
      const authSupabase = createClient();
      const {
        data: { user },
      } = await authSupabase.auth.getUser();

      if (!user) {
        return NextResponse.json(
          { error: "Unauthorized. Authentication or valid shareToken required." },
          { status: 401 }
        );
      }

      const { data, error } = await adminSupabase
        .from("invoices")
        .select(`
          id,
          invoice_number,
          total_amount,
          currency,
          status,
          user_id,
          customer_id,
          share_token,
          customers ( name, email, phone )
        `)
        .eq("id", invoiceId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (error || !data) {
        return NextResponse.json(
          { error: "Invoice not found or access denied." },
          { status: 404 }
        );
      }

      invoice = data;
    }

    // Validate invoice status & amount strictly from database
    let payableAmount: number;
    let currency: string;
    try {
      payableAmount = assertInvoicePayable(invoice.status, Number(invoice.total_amount));
      currency = normalizeAndValidateSafepayCurrency(invoice.currency);
    } catch (validationError: any) {
      return NextResponse.json(
        { error: validationError.message || "Invoice cannot be paid via Safepay." },
        { status: 400 }
      );
    }

    // Create Safepay Sandbox tracker, passport token, and hosted checkout URL server-side
    const checkout = await createSafepayHostedCheckout({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      shareToken: invoice.share_token,
      amount: payableAmount,
      currency,
      customer: invoice.customers || null,
    });

    // Record PENDING payment attempt linked to the invoice for authoritative tracker mapping
    const { error: insertError } = await adminSupabase.from("payments").insert({
      user_id: invoice.user_id,
      invoice_id: invoice.id,
      customer_id: invoice.customer_id,
      gateway: "safepay",
      payment_method: "safepay",
      safepay_tracker: checkout.tracker,
      safepay_state: checkout.trackerState,
      amount: payableAmount,
      currency,
      status: "PENDING",
      payer_email: invoice.customers?.email || null,
      payer_name: invoice.customers?.name || null,
      raw_details: {
        environment: "sandbox",
        tracker: checkout.tracker,
        session: checkout.rawSession,
      },
    });

    if (insertError) {
      console.error("Failed to record pending Safepay payment:", insertError);
      return NextResponse.json(
        { error: "Failed to initialize payment record. Please ensure database migration 003 is applied." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      checkoutUrl: checkout.checkoutUrl,
      tracker: checkout.tracker,
    });
  } catch (error: any) {
    console.error("Safepay Create Checkout Route Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to initiate Safepay Sandbox checkout." },
      { status: 500 }
    );
  }
}
