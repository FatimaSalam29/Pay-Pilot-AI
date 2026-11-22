import { NextRequest, NextResponse } from "next/server";
import { createPayPalOrder } from "@/lib/paypal";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { invoiceId, shareToken } = body;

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
      if (cleanToken.length < 16) {
        return NextResponse.json(
          { error: "Invalid shareToken format." },
          { status: 400 }
        );
      }

      // Query invoice strictly by share_token
      const { data, error } = await adminSupabase
        .from("invoices")
        .select(`
          id,
          invoice_number,
          total_amount,
          currency,
          status,
          user_id,
          profiles ( business_name, full_name )
        `)
        .eq("share_token", cleanToken)
        .maybeSingle();

      if (error || !data) {
        return NextResponse.json({ error: "Invoice not found or link has expired." }, { status: 404 });
      }

      invoice = data;
    } else {
      // If no shareToken is provided, user must be authenticated and own the invoice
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
          profiles ( business_name, full_name )
        `)
        .eq("id", invoiceId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (error || !data) {
        return NextResponse.json({ error: "Invoice not found or access denied." }, { status: 404 });
      }

      invoice = data;
    }

    if (invoice.status === "paid") {
      return NextResponse.json(
        { error: "This invoice has already been paid in full." },
        { status: 400 }
      );
    }

    if (invoice.status === "cancelled") {
      return NextResponse.json(
        { error: "This invoice has been cancelled." },
        { status: 400 }
      );
    }

    const payableAmount = Number(invoice.total_amount);
    if (isNaN(payableAmount) || payableAmount <= 0) {
      return NextResponse.json(
        { error: "Invoice total must be greater than zero to process payment." },
        { status: 400 }
      );
    }

    const businessName =
      (invoice.profiles as any)?.business_name ||
      (invoice.profiles as any)?.full_name ||
      "PayPilot AI Merchant";

    const order = await createPayPalOrder({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      amount: payableAmount,
      currency: invoice.currency || "USD",
      businessName,
    });

    return NextResponse.json({ orderId: order.id });
  } catch (error: any) {
    console.error("PayPal Create Order Route Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to initiate PayPal checkout." },
      { status: 500 }
    );
  }
}
