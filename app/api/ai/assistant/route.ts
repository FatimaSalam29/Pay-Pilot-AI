import { NextRequest, NextResponse } from "next/server";
import { askFinancialAssistant } from "@/lib/groq";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in to use the AI assistant." },
        { status: 401 }
      );
    }

    // Rate limiting: 20 queries per minute per authenticated user
    const rateCheck = checkRateLimit(`ai-assistant:${user.id}`, 20, 60000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Rate limit reached. Please wait a minute before asking more questions." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const query = body?.query;

    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return NextResponse.json(
        { error: "A valid financial question is required." },
        { status: 400 }
      );
    }

    if (query.trim().length > 500) {
      return NextResponse.json(
        { error: "Question is too long. Please keep queries under 500 characters." },
        { status: 400 }
      );
    }

    // Fetch real user financial data from Supabase strictly scoped to user.id
    const [invoicesRes, paymentsRes, customersRes] = await Promise.all([
      supabase
        .from("invoices")
        .select(`
          id,
          invoice_number,
          total_amount,
          status,
          issue_date,
          due_date,
          customers ( name, business_name )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("payments")
        .select(`
          id,
          amount,
          currency,
          status,
          payer_name,
          payer_email,
          created_at,
          customers ( name )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("customers")
        .select("id, name, email, business_name")
        .eq("user_id", user.id)
        .order("name", { ascending: true }),
    ]);

    const invoices = invoicesRes.data || [];
    const payments = paymentsRes.data || [];
    const customers = customersRes.data || [];

    // Calculate real aggregate statistics accurately across all rows
    const totalRevenue = payments
      .filter((p: any) => p.status === "COMPLETED")
      .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

    const paidInvoicesCount = invoices.filter((i: any) => i.status === "paid").length;
    const pendingInvoicesCount = invoices.filter(
      (i: any) => i.status === "pending" || i.status === "sent"
    ).length;
    const overdueInvoicesCount = invoices.filter((i: any) => i.status === "overdue").length;

    // Ground context with aggregate metrics and capped recent records to preserve token limits
    const financialContext = {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      paidInvoicesCount,
      pendingInvoicesCount,
      overdueInvoicesCount,
      totalCustomersCount: customers.length,
      customers: customers.slice(0, 25).map((c: any) => ({
        name: c.name,
        email: c.email,
        business: c.business_name || undefined,
      })),
      invoices: invoices.slice(0, 20).map((i: any) => ({
        invoice_number: i.invoice_number,
        customer_name: (i.customers as any)?.name || "Unknown",
        total_amount: Number(i.total_amount),
        status: i.status,
        due_date: i.due_date,
      })),
      recentPayments: payments.slice(0, 15).map((p: any) => ({
        amount: Number(p.amount),
        date: p.created_at,
        customer: (p.customers as any)?.name || p.payer_name || "Unknown",
        payer_email: p.payer_email,
      })),
    };

    const answer = await askFinancialAssistant(query.trim(), financialContext);

    return NextResponse.json({ success: true, answer });
  } catch (error: any) {
    console.error("AI Financial Assistant Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process financial inquiry." },
      { status: 500 }
    );
  }
}
