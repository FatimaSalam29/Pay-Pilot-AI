"use client";

import * as React from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Payment } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  CreditCard,
  Search,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  DollarSign,
  TrendingUp,
} from "lucide-react";

export default function PaymentsPage() {
  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState("");

  const loadPayments = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      const { data, error } = await supabase
        .from("payments")
        .select(`
          *,
          invoices ( id, invoice_number, total_amount ),
          customers ( id, name, email )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setPayments((data as any) || []);
    } catch (err: any) {
      console.error("Error loading payments:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const totalCaptured = payments
    .filter((p) => p.status === "COMPLETED")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const filteredPayments = payments.filter((p) => {
    const q = searchQuery.toLowerCase();
    const invNum = (p.invoices as any)?.invoice_number || "";
    const custName = (p.customers as any)?.name || p.payer_name || "";
    const txnId =
      p.paypal_capture_id ||
      p.paypal_order_id ||
      p.safepay_transaction_ref ||
      p.safepay_tracker ||
      "";
    const gateway = (p.gateway || p.payment_method || "").toLowerCase();

    return (
      invNum.toLowerCase().includes(q) ||
      custName.toLowerCase().includes(q) ||
      txnId.toLowerCase().includes(q) ||
      gateway.includes(q)
    );
  });

  return (
    <DashboardShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">
            Payment Transactions
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Complete audit ledger of captured PayPal and Safepay transactions and settlements.
          </p>
        </div>

        {/* Top Summary Card */}
        <div className="flex items-center gap-3 bg-white border border-gray-200 rounded-xl px-4 py-2.5 shadow-xs">
          <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Total Captured
            </p>
            <p className="text-lg font-bold text-gray-900">
              {formatCurrency(totalCaptured)}
            </p>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by transaction ID, invoice #, or customer..."
            className="pl-10"
          />
        </div>
        <span className="text-xs text-gray-500 font-medium hidden sm:inline-block">
          {filteredPayments.length} transactions recorded
        </span>
      </div>

      {/* Payments Ledger Card */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 text-center text-sm text-gray-500">
              Loading payment records...
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <CreditCard className="h-12 w-12 mx-auto text-gray-300 mb-3" />
              <p className="text-base font-semibold text-gray-900">
                {searchQuery ? "No matching payments found" : "No payments captured yet"}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                When customers pay through your public invoice links, completed transactions appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50/70 text-xs font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-6 py-3.5">Transaction ID</th>
                    <th className="px-6 py-3.5">Invoice #</th>
                    <th className="px-6 py-3.5">Customer / Payer</th>
                    <th className="px-6 py-3.5">Date</th>
                    <th className="px-6 py-3.5">Amount</th>
                    <th className="px-6 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs font-semibold text-gray-900 block">
                          {p.paypal_capture_id ||
                            p.paypal_order_id ||
                            p.safepay_transaction_ref ||
                            p.safepay_tracker ||
                            "N/A"}
                        </span>
                        <span className="text-[11px] text-gray-400 capitalize flex items-center gap-1 mt-0.5">
                          via {p.gateway || p.payment_method}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {p.invoices ? (
                          <Link
                            href={`/invoices/${(p.invoices as any).id}`}
                            className="font-mono font-medium text-indigo-600 hover:underline flex items-center gap-1 text-xs"
                          >
                            <span>{(p.invoices as any).invoice_number}</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        ) : (
                          <span className="text-xs text-gray-400">Direct Payment</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-medium text-gray-900 text-xs block">
                          {(p.customers as any)?.name || p.payer_name || "Guest Customer"}
                        </span>
                        {p.payer_email && (
                          <span className="text-[11px] text-gray-400 block truncate max-w-xs">
                            {p.payer_email}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        {formatDate(p.created_at)}
                      </td>
                      <td className="px-6 py-4 font-bold text-emerald-600">
                        +{formatCurrency(p.amount, p.currency)}
                      </td>
                      <td className="px-6 py-4">
                        <Badge
                          variant={
                            p.status === "COMPLETED"
                              ? "success"
                              : p.status === "FAILED" || p.status === "EXPIRED"
                              ? "destructive"
                              : p.status === "CANCELLED"
                              ? "outline"
                              : "default"
                          }
                        >
                          {p.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
