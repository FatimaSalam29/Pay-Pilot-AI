"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { generateInvoicePDF } from "@/lib/pdf";
import { Invoice, InvoiceStatus, Profile, Payment } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  ArrowLeft,
  Download,
  Share2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Building,
  Mail,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  Copy,
  ExternalLink,
  Edit2,
} from "lucide-react";

export default function InvoiceDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.id as string;

  const [invoice, setInvoice] = React.useState<Invoice | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [paymentRecord, setPaymentRecord] = React.useState<Payment | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isCopied, setIsCopied] = React.useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = React.useState(false);

  const loadInvoice = React.useCallback(async () => {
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

      // Fetch profile
      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (prof) setProfile(prof);

      // Fetch invoice with customer and items
      const { data: inv, error: invError } = await supabase
        .from("invoices")
        .select(`
          *,
          customers (*),
          invoice_items (*)
        `)
        .eq("id", invoiceId)
        .eq("user_id", user.id)
        .single();

      if (invError || !inv) {
        throw new Error("Invoice not found or unauthorized access.");
      }

      setInvoice(inv as any);

      // Fetch latest completed linked payment if any
      const { data: payment } = await supabase
        .from("payments")
        .select("*")
        .eq("invoice_id", invoiceId)
        .eq("status", "COMPLETED")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (payment) setPaymentRecord(payment as any);
    } catch (err: any) {
      console.error("Error loading invoice:", err);
    } finally {
      setIsLoading(false);
    }
  }, [invoiceId, router]);

  React.useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  const handleDownloadPDF = () => {
    if (!invoice) return;
    try {
      const doc = generateInvoicePDF(invoice, profile);
      doc.save(`Invoice_${invoice.invoice_number}.pdf`);
    } catch (err: any) {
      alert(`PDF generation failed: ${err.message}`);
    }
  };

  const handleCopyLink = () => {
    if (!invoice) return;
    const origin = window.location.origin;
    const shareUrl = `${origin}/pay/${invoice.share_token}`;
    navigator.clipboard.writeText(shareUrl);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleUpdateStatus = async (newStatus: InvoiceStatus) => {
    if (!invoice) return;
    setIsUpdatingStatus(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("invoices")
        .update({
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id);

      if (error) throw error;
      setInvoice((prev) => (prev ? { ...prev, status: newStatus } : null));
    } catch (err: any) {
      alert(`Failed to update status: ${err.message}`);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!invoice) return;
    if (!confirm(`Are you sure you want to delete invoice ${invoice.invoice_number}?`)) return;

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated.");

      const { error } = await supabase
        .from("invoices")
        .delete()
        .eq("id", invoice.id)
        .eq("user_id", user.id);
      if (error) throw error;
      router.push("/invoices");
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  if (isLoading) {
    return (
      <DashboardShell>
        <div className="p-12 text-center text-sm text-gray-500">
          Loading invoice details...
        </div>
      </DashboardShell>
    );
  }

  if (!invoice) {
    return (
      <DashboardShell>
        <div className="p-12 text-center">
          <p className="text-base font-semibold text-gray-900">Invoice Not Found</p>
          <Link href="/invoices" className="mt-4 inline-block">
            <Button variant="outline" size="sm">
              Back to Invoices
            </Button>
          </Link>
        </div>
      </DashboardShell>
    );
  }

  const getStatusBadge = (status: InvoiceStatus) => {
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
      case "cancelled":
        return <Badge variant="outline">Cancelled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <DashboardShell>
      {/* Top Nav Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link
          href="/invoices"
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Invoices</span>
        </Link>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Select */}
          <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-lg px-2.5 py-1">
            <span className="text-xs text-gray-400 font-medium">Status:</span>
            <select
              value={invoice.status}
              disabled={isUpdatingStatus}
              onChange={(e) => handleUpdateStatus(e.target.value as InvoiceStatus)}
              className="text-xs font-semibold uppercase tracking-wider bg-transparent text-gray-800 focus:outline-none cursor-pointer"
            >
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyLink}
            className="gap-1.5"
          >
            {isCopied ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Share2 className="h-4 w-4 text-gray-500" />
            )}
            <span>{isCopied ? "Link Copied!" : "Share Link"}</span>
          </Button>

          <a
            href={`/pay/${invoice.share_token}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="outline" size="sm" className="gap-1.5">
              <ExternalLink className="h-4 w-4 text-gray-500" />
              <span>Preview Link</span>
            </Button>
          </a>

          <Button size="sm" onClick={handleDownloadPDF} className="gap-1.5">
            <Download className="h-4 w-4" />
            <span>Download PDF</span>
          </Button>

          {invoice.status !== "paid" && (
            <Link href={`/invoices/${invoice.id}/edit`}>
              <Button variant="outline" size="sm" className="gap-1.5">
                <Edit2 className="h-4 w-4 text-gray-500" />
                <span>Edit</span>
              </Button>
            </Link>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            className="text-red-500 hover:text-red-700 hover:bg-red-50"
            title="Delete Invoice"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Payment Verified Banner if paid */}
      {invoice.status === "paid" && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-start justify-between gap-3 animate-in fade-in-50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-emerald-900">
                Payment Received & Verified
              </h4>
              <p className="text-xs text-emerald-700 mt-0.5">
                {paymentRecord ? (
                  <>
                    Transaction ID:{" "}
                    <span className="font-mono font-medium">
                      {paymentRecord.paypal_capture_id ||
                        paymentRecord.safepay_transaction_ref ||
                        paymentRecord.safepay_tracker ||
                        paymentRecord.id}
                    </span>{" "}
                    via{" "}
                    {(paymentRecord.gateway || paymentRecord.payment_method || "paypal")
                      .toLowerCase() === "safepay"
                      ? "Safepay"
                      : "PayPal"}{" "}
                    on {formatDate(paymentRecord.created_at)}
                    {paymentRecord.payer_email && ` (${paymentRecord.payer_email})`}
                  </>
                ) : (
                  "This invoice has been settled in full."
                )}
              </p>
            </div>
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-200/60 px-2.5 py-1 rounded-full">
            Settled
          </span>
        </div>
      )}

      {/* Main Invoice Card (Visual preview matching print document) */}
      <Card className="shadow-lg border-gray-200/80">
        <CardContent className="p-8 sm:p-12 space-y-10">
          {/* Header row */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-gray-100 pb-8">
            <div>
              <h2 className="text-2xl font-extrabold text-indigo-600 tracking-tight">
                {profile?.business_name || "PayPilot Merchant"}
              </h2>
              <div className="mt-2 text-xs text-gray-500 space-y-0.5">
                {profile?.full_name && <p>{profile.full_name}</p>}
                {profile?.email && <p>{profile.email}</p>}
                {profile?.phone && <p>{profile.phone}</p>}
                {profile?.address && <p>{profile.address}</p>}
                {profile?.tax_id && <p>Tax ID: {profile.tax_id}</p>}
              </div>
            </div>

            <div className="text-left sm:text-right">
              <span className="text-3xl font-black text-gray-900 tracking-tight block">
                INVOICE
              </span>
              <p className="font-mono text-sm font-semibold text-gray-700 mt-1">
                {invoice.invoice_number}
              </p>
              <div className="mt-3 flex sm:justify-end">
                {getStatusBadge(invoice.status)}
              </div>
              <div className="mt-3 text-xs text-gray-500 space-y-0.5">
                <p>
                  <strong>Issue Date:</strong> {formatDate(invoice.issue_date)}
                </p>
                <p>
                  <strong>Due Date:</strong> {formatDate(invoice.due_date)}
                </p>
              </div>
            </div>
          </div>

          {/* Bill To */}
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 p-5">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-1">
              Billed To
            </span>
            <h3 className="text-base font-bold text-gray-900">
              {(invoice as any).customers?.name || "Valued Client"}
              {(invoice as any).customers?.business_name && (
                <span className="font-normal text-gray-600">
                  {" "}
                  ({(invoice as any).customers.business_name})
                </span>
              )}
            </h3>
            <div className="mt-1 text-xs text-gray-600 space-y-0.5">
              {(invoice as any).customers?.email && (
                <p>{(invoice as any).customers.email}</p>
              )}
              {(invoice as any).customers?.phone && (
                <p>{(invoice as any).customers.phone}</p>
              )}
              {(invoice as any).customers?.billing_address && (
                <p>{(invoice as any).customers.billing_address}</p>
              )}
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50/60 text-xs font-bold uppercase text-gray-500">
                <tr>
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {((invoice as any).invoice_items || []).map((it: any, idx: number) => (
                  <tr key={it.id || idx}>
                    <td className="py-3.5 px-4 text-gray-400 text-xs">{idx + 1}</td>
                    <td className="py-3.5 px-4 font-medium text-gray-900">
                      {it.description}
                    </td>
                    <td className="py-3.5 px-4 text-right text-gray-600">
                      {Number(it.quantity).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-right text-gray-600">
                      {formatCurrency(Number(it.unit_price), invoice.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-gray-900">
                      {formatCurrency(Number(it.total_price), invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bottom Grid: Notes on Left, Totals on Right */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4">
            <div className="space-y-4">
              {invoice.notes && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-1">
                    Notes
                  </h4>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {invoice.notes}
                  </p>
                </div>
              )}
              {invoice.terms && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-1">
                    Payment Terms
                  </h4>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {invoice.terms}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2 text-sm max-w-xs ml-auto w-full">
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Subtotal:</span>
                <span className="font-semibold text-gray-900">
                  {formatCurrency(invoice.subtotal, invoice.currency)}
                </span>
              </div>
              {Number(invoice.tax_amount) > 0 && (
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">
                    Tax ({Number(invoice.tax_rate)}%):
                  </span>
                  <span className="font-medium text-gray-900">
                    +{formatCurrency(invoice.tax_amount, invoice.currency)}
                  </span>
                </div>
              )}
              {Number(invoice.discount_amount) > 0 && (
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">Discount:</span>
                  <span className="font-medium text-rose-600">
                    -{formatCurrency(invoice.discount_amount, invoice.currency)}
                  </span>
                </div>
              )}
              <div className="border-t-2 border-indigo-600 pt-3 flex justify-between items-center">
                <span className="text-base font-bold text-gray-900">Total Due:</span>
                <span className="text-2xl font-extrabold text-indigo-600">
                  {formatCurrency(invoice.total_amount, invoice.currency)}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
