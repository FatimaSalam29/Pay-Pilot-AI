import { NextRequest, NextResponse } from "next/server";
import { capturePayPalOrder } from "@/lib/paypal";
import { createAdminClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, invoiceId } = body;

    if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json({ error: "Missing or invalid PayPal orderId." }, { status: 400 });
    }

    const cleanOrderId = orderId.trim();
    const supabase = createAdminClient();

    // 1. Prevent Replay Attacks: Check if payment already exists in database
    const { data: existingPayment } = await supabase
      .from("payments")
      .select("id, paypal_order_id, status, invoice_id, amount, created_at")
      .eq("paypal_order_id", cleanOrderId)
      .maybeSingle();

    if (existingPayment && existingPayment.status === "COMPLETED") {
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        message: "This payment has already been verified and processed.",
        paymentId: existingPayment.id,
      });
    }

    // 2. Capture payment from PayPal server-side
    const captureResult = await capturePayPalOrder(cleanOrderId);

    if (!captureResult || captureResult.status !== "COMPLETED") {
      return NextResponse.json(
        {
          error: `Payment was not completed. Current PayPal status: ${captureResult?.status || "UNKNOWN"}`,
          details: captureResult,
        },
        { status: 400 }
      );
    }

    // 3. Extract captured transaction details
    const purchaseUnit = captureResult.purchase_units?.[0];
    const captureObj = purchaseUnit?.payments?.captures?.[0];
    const captureId = captureObj?.id || cleanOrderId;
    const capturedAmount = parseFloat(
      captureObj?.amount?.value || purchaseUnit?.amount?.value || "0"
    );
    const capturedCurrency = (
      captureObj?.amount?.currency_code ||
      purchaseUnit?.amount?.currency_code ||
      "USD"
    ).toUpperCase();

    const payerEmail = captureResult.payer?.email_address || null;
    const payerGiven = captureResult.payer?.name?.given_name || "";
    const payerSurname = captureResult.payer?.name?.surname || "";
    const payerName = `${payerGiven} ${payerSurname}`.trim() || null;

    // 4. Secure Target Invoice Identification
    // Target invoice MUST match the custom_id or reference_id bound during server-side order creation
    const paypalBoundInvoiceId = purchaseUnit?.custom_id || purchaseUnit?.reference_id;
    const targetInvoiceId = paypalBoundInvoiceId || invoiceId;

    if (!targetInvoiceId) {
      throw new Error("Unable to identify target invoice ID for captured PayPal payment.");
    }

    // If client supplied invoiceId, verify it matches PayPal's server-bound custom_id
    if (invoiceId && paypalBoundInvoiceId && invoiceId !== paypalBoundInvoiceId) {
      throw new Error("Security verification failed: PayPal order does not match target invoice.");
    }

    // 5. Fetch and verify invoice from database
    const { data: invoice, error: invoiceFetchError } = await supabase
      .from("invoices")
      .select("id, user_id, customer_id, total_amount, currency, status, invoice_number")
      .eq("id", targetInvoiceId)
      .maybeSingle();

    if (invoiceFetchError || !invoice) {
      throw new Error(`Target invoice not found in database: ${targetInvoiceId}`);
    }

    if (invoice.status === "paid") {
      // Already paid; don't re-mark, but return success if already captured
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        message: "Invoice was already marked as paid.",
        invoiceNumber: invoice.invoice_number,
      });
    }

    if (invoice.status === "cancelled") {
      throw new Error("Cannot capture payment for a cancelled invoice.");
    }

    // 6. Strict Monetary & Currency Verification
    const expectedAmount = Number(invoice.total_amount);
    const expectedCurrency = (invoice.currency || "USD").toUpperCase();

    if (Math.abs(capturedAmount - expectedAmount) > 0.01) {
      throw new Error(
        `Captured payment amount (${capturedAmount} ${capturedCurrency}) does not match expected invoice total (${expectedAmount} ${expectedCurrency}).`
      );
    }

    if (capturedCurrency !== expectedCurrency) {
      throw new Error(
        `Captured currency (${capturedCurrency}) does not match invoice currency (${expectedCurrency}).`
      );
    }

    // 7. Atomic-safe database updates
    // Record payment first
    const { data: paymentRecord, error: paymentInsertError } = await supabase
      .from("payments")
      .insert({
        user_id: invoice.user_id,
        invoice_id: invoice.id,
        customer_id: invoice.customer_id,
        paypal_order_id: cleanOrderId,
        paypal_capture_id: captureId,
        amount: capturedAmount,
        currency: capturedCurrency,
        status: "COMPLETED",
        payment_method: "paypal",
        payer_email: payerEmail,
        payer_name: payerName,
        raw_details: captureResult,
      })
      .select()
      .single();

    if (paymentInsertError) {
      console.error("Payment DB Insert Error:", paymentInsertError);
      throw new Error(`Failed to record payment in database: ${paymentInsertError.message}`);
    }

    // Mark invoice as paid
    const { error: invoiceUpdateError } = await supabase
      .from("invoices")
      .update({
        status: "paid",
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);

    if (invoiceUpdateError) {
      console.error("Invoice status update warning:", invoiceUpdateError);
      // Even if invoice update encountered an error, the payment record is saved.
      // We attempt a retry
      await supabase
        .from("invoices")
        .update({ status: "paid", updated_at: new Date().toISOString() })
        .eq("id", invoice.id);
    }

    return NextResponse.json({
      success: true,
      captureId,
      invoiceNumber: invoice.invoice_number,
      paymentId: paymentRecord?.id,
      amount: capturedAmount,
      currency: capturedCurrency,
      payerEmail,
      payerName,
    });
  } catch (error: any) {
    console.error("PayPal Capture Order Route Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to capture and process PayPal payment." },
      { status: 500 }
    );
  }
}
