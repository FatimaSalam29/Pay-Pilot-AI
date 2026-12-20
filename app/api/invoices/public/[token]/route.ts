import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

export async function GET(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const rawToken = params?.token;
    if (!rawToken || typeof rawToken !== "string") {
      return NextResponse.json(
        { error: "Invalid or missing invoice share token." },
        { status: 400 }
      );
    }

    const token = rawToken.trim();

    // Security check: validate token format (minimum 16 alphanumeric characters)
    if (token.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
      return NextResponse.json(
        { error: "Invalid share token format." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Query invoice by exact unguessable share_token
    const { data: invoice, error: invError } = await supabase
      .from("invoices")
      .select(`
        id,
        invoice_number,
        issue_date,
        due_date,
        status,
        subtotal,
        tax_rate,
        tax_amount,
        discount_amount,
        total_amount,
        currency,
        notes,
        terms,
        share_token,
        profiles (
          business_name,
          full_name,
          email,
          phone,
          address,
          tax_id
        ),
        customers (
          name,
          business_name,
          email,
          phone,
          billing_address
        ),
        invoice_items (
          id,
          description,
          quantity,
          unit_price,
          total_price,
          order_index
        )
      `)
      .eq("share_token", token)
      .maybeSingle();

    if (invError || !invoice) {
      return NextResponse.json(
        { error: "Invoice not found or link has expired." },
        { status: 404 }
      );
    }

    // Sort line items by order_index
    if (invoice.invoice_items && Array.isArray(invoice.invoice_items)) {
      invoice.invoice_items.sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0));
    }

    // Query completed payment details for receipt rendering if settled
    const { data: payment } = await supabase
      .from("payments")
      .select(
        "id, gateway, payment_method, paypal_capture_id, safepay_tracker, safepay_transaction_ref, safepay_state, amount, currency, status, created_at, payer_name, payer_email"
      )
      .eq("invoice_id", invoice.id)
      .eq("status", "COMPLETED")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return NextResponse.json({
      success: true,
      data: {
        ...invoice,
        payment: payment || null,
      },
    });
  } catch (error: any) {
    console.error("Public Invoice API Error:", error);
    return NextResponse.json(
      { error: "Failed to load public invoice details." },
      { status: 500 }
    );
  }
}
