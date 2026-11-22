"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AIInvoiceModal } from "@/components/ai-invoice-modal";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Invoice, Payment, Customer, AIGeneratedInvoice } from "@/types";
import {
  DollarSign,
  FileCheck2,
  Clock,
  AlertTriangle,
  Users,
  Plus,
  Sparkles,
  ArrowUpRight,
  TrendingUp,
  Receipt,
  CreditCard,
  RefreshCw,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

export default function DashboardPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = React.useState(true);
  const [isAIModalOpen, setIsAIModalOpen] = React.useState(false);

  // Real statistics from Supabase
  const [totalRevenue, setTotalRevenue] = React.useState(0);
  const [paidCount, setPaidCount] = React.useState(0);
  const [pendingCount, setPendingCount] = React.useState(0);
  const [overdueCount, setOverdueCount] = React.useState(0);
  const [customerCount, setCustomerCount] = React.useState(0);
  const [recentInvoices, setRecentInvoices] = React.useState<Invoice[]>([]);
  const [recentPayments, setRecentPayments] = React.useState<Payment[]>([]);
  const [monthlyChartData, setMonthlyChartData] = React.useState<Array<{ month: string; revenue: number }>>([]);

  const loadDashboardData = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      // 1. Fetch Invoices
      const { data: invoicesData, error: invError } = await supabase
        .from("invoices")
        .select(`
          id,
          user_id,
          customer_id,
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
          share_token,
          created_at,
          updated_at,
          customers ( id, name, business_name, email )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (invError) console.error("Invoices fetch error:", invError);

      const allInvoices: Invoice[] = (invoicesData as any) || [];

      // 2. Fetch Payments
      const { data: paymentsData, error: payError } = await supabase
        .from("payments")
        .select(`
          id,
          user_id,
          invoice_id,
          customer_id,
          paypal_order_id,
          paypal_capture_id,
          amount,
          currency,
          status,
          payment_method,
          payer_email,
          payer_name,
          created_at,
          customers ( name ),
          invoices ( invoice_number )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (payError) console.error("Payments fetch error:", payError);

      const allPayments: Payment[] = (paymentsData as any) || [];

      // 3. Fetch Customers Count
      const { count: customersTotal, error: custError } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id);

      if (custError) console.error("Customer count error:", custError);

      // Aggregations
      const revenueSum = allPayments
        .filter((p) => p.status === "COMPLETED")
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const paid = allInvoices.filter((i) => i.status === "paid").length;
      const pending = allInvoices.filter((i) => i.status === "pending" || i.status === "sent").length;
      const overdue = allInvoices.filter((i) => i.status === "overdue").length;

      setTotalRevenue(revenueSum);
      setPaidCount(paid);
      setPendingCount(pending);
      setOverdueCount(overdue);
      setCustomerCount(customersTotal || 0);
      setRecentInvoices(allInvoices.slice(0, 5));
      setRecentPayments(allPayments.slice(0, 5));

      // Calculate 6-month monthly revenue
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const monthsMap: { [key: string]: number } = {};

      // Initialize past 6 months
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${monthNames[d.getMonth()]} ${d.getFullYear().toString().slice(2)}`;
        monthsMap[key] = 0;
      }

      allPayments.forEach((p) => {
        if (p.status === "COMPLETED" && p.created_at) {
          const d = new Date(p.created_at);
          const key = `${monthNames[d.getMonth()]} ${d.getFullYear().toString().slice(2)}`;
          if (monthsMap[key] !== undefined) {
            monthsMap[key] += Number(p.amount || 0);
          }
        }
      });

      const chartArr = Object.entries(monthsMap).map(([month, revenue]) => ({
        month,
        revenue: Number(revenue.toFixed(2)),
      }));

      setMonthlyChartData(chartArr);
    } catch (err) {
      console.error("Dashboard data load error:", err);
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  React.useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const handleApplyAIDraft = (draft: AIGeneratedInvoice) => {
    sessionStorage.setItem("paypilot_ai_draft", JSON.stringify(draft));
    router.push("/invoices/new?fromAI=true");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "paid":
        return <Badge variant="success">Paid</Badge>;
      case "pending":
      case "sent":
        return <Badge variant="default">Pending</Badge>;
      case "overdue":
        return <Badge variant="destructive">Overdue</Badge>;
      case "draft":
        return <Badge variant="secondary">Draft</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <DashboardShell>
      {/* Page Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">
            Financial Dashboard
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Real-time revenue, invoices, and automated cash-flow telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={loadDashboardData}
            className="gap-1.5"
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsAIModalOpen(true)}
            className="gap-1.5 border-indigo-200 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 hover:text-indigo-800"
          >
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <span>AI Invoice Generator</span>
          </Button>

          <Link href="/invoices/new">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" />
              <span>Create Invoice</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Revenue */}
        <Card className="border-indigo-100/80 bg-gradient-to-br from-white to-indigo-50/20">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Total Revenue
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">
              {formatCurrency(totalRevenue)}
            </div>
            <p className="text-[11px] text-emerald-600 mt-1 flex items-center gap-1 font-medium">
              <TrendingUp className="h-3 w-3" /> Verified captures
            </p>
          </CardContent>
        </Card>

        {/* Paid Invoices */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Paid Invoices
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileCheck2 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">{paidCount}</div>
            <p className="text-[11px] text-gray-500 mt-1">Settled accounts</p>
          </CardContent>
        </Card>

        {/* Pending Invoices */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Pending
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">{pendingCount}</div>
            <p className="text-[11px] text-gray-500 mt-1">Awaiting client payment</p>
          </CardContent>
        </Card>

        {/* Overdue */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Overdue
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">{overdueCount}</div>
            <p className="text-[11px] text-rose-600 mt-1">Requires follow-up</p>
          </CardContent>
        </Card>

        {/* Total Customers */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Customers
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900">{customerCount}</div>
            <p className="text-[11px] text-gray-500 mt-1">Active client directory</p>
          </CardContent>
        </Card>
      </div>

      {/* Revenue Chart Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Monthly Revenue Performance</CardTitle>
              <CardDescription>
                Gross captured payments across the last 6 months.
              </CardDescription>
            </div>
            <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full">
              Live PayPal Captures
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-72 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="month"
                  stroke="#94a3b8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `$${val}`}
                />
                <Tooltip
                  formatter={(val: any) => [formatCurrency(Number(val)), "Revenue"]}
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1)",
                  }}
                />
                <Bar
                  dataKey="revenue"
                  fill="#4f46e5"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Two-Column Recent Data Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Invoices */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Invoices</CardTitle>
              <CardDescription>Latest client billing activity</CardDescription>
            </div>
            <Link
              href="/invoices"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 flex items-center gap-1"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentInvoices.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <Receipt className="h-10 w-10 mx-auto text-gray-300 mb-2" />
                <p className="text-sm">No invoices created yet.</p>
                <Link href="/invoices/new" className="mt-3 inline-block">
                  <Button size="sm" variant="outline">
                    Create First Invoice
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between py-3 hover:bg-gray-50/60 rounded-lg px-2 transition-colors"
                  >
                    <div className="min-w-0 pr-3">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="text-sm font-semibold text-gray-900 hover:text-indigo-600 truncate block"
                      >
                        {inv.invoice_number}
                      </Link>
                      <p className="text-xs text-gray-500 truncate">
                        {(inv.customers as any)?.name || "Valued Client"} • Due{" "}
                        {formatDate(inv.due_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-bold text-gray-900">
                        {formatCurrency(inv.total_amount, inv.currency)}
                      </span>
                      {getStatusBadge(inv.status)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Payments */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Payments</CardTitle>
              <CardDescription>Verified PayPal transactions</CardDescription>
            </div>
            <Link
              href="/payments"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 flex items-center gap-1"
            >
              View ledger <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentPayments.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <CreditCard className="h-10 w-10 mx-auto text-gray-300 mb-2" />
                <p className="text-sm">No payments recorded yet.</p>
                <p className="text-xs text-gray-400 mt-1">
                  Share your invoice payment links with clients to receive payments via PayPal.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between py-3 hover:bg-gray-50/60 rounded-lg px-2 transition-colors"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {(p.customers as any)?.name || p.payer_name || "Client Payment"}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {(p.invoices as any)?.invoice_number || "Direct Payment"} •{" "}
                        {formatDate(p.created_at)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-sm font-bold text-emerald-600">
                        +{formatCurrency(p.amount, p.currency)}
                      </span>
                      <p className="text-[10px] text-gray-400 font-mono">
                        {p.paypal_capture_id?.slice(0, 10)}...
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AIInvoiceModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        onApplyDraft={handleApplyAIDraft}
      />
    </DashboardShell>
  );
}
