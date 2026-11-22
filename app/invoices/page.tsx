"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AIInvoiceModal } from "@/components/ai-invoice-modal";
import { generateInvoicePDF } from "@/lib/pdf";
import { Invoice, InvoiceStatus, Profile, AIGeneratedInvoice } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  FileText,
  Plus,
  Search,
  Sparkles,
  Download,
  Share2,
  Trash2,
  Eye,
  Check,
  Filter,
  Edit2,
} from "lucide-react";

export default function InvoicesPage() {
  const router = useRouter();
  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [userProfile, setUserProfile] = React.useState<Profile | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [isAIModalOpen, setIsAIModalOpen] = React.useState(false);
  const [copiedToken, setCopiedToken] = React.useState<string | null>(null);

  const loadInvoices = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      // Fetch profile
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (profile) setUserProfile(profile);

      // Fetch invoices with customers and items
      const { data, error } = await supabase
        .from("invoices")
        .select(`
          *,
          customers (*),
          invoice_items (*)
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setInvoices((data as any) || []);
    } catch (err: any) {
      console.error("Error loading invoices:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleApplyAIDraft = (draft: AIGeneratedInvoice) => {
    sessionStorage.setItem("paypilot_ai_draft", JSON.stringify(draft));
    router.push("/invoices/new?fromAI=true");
  };

  const handleDownloadPDF = (invoice: Invoice) => {
    try {
      const doc = generateInvoicePDF(invoice, userProfile);
      doc.save(`Invoice_${invoice.invoice_number}.pdf`);
    } catch (err: any) {
      alert(`Failed to generate PDF: ${err.message}`);
    }
  };

  const handleCopyShareLink = (shareToken: string) => {
    const origin = window.location.origin;
    const url = `${origin}/pay/${shareToken}`;
    navigator.clipboard.writeText(url);
    setCopiedToken(shareToken);
    setTimeout(() => setCopiedToken(null), 2500);
  };

  const handleDeleteInvoice = async (id: string, invoiceNumber: string) => {
    if (!confirm(`Are you sure you want to delete invoice "${invoiceNumber}"?`)) {
      return;
    }

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated.");

      const { error } = await supabase
        .from("invoices")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);
      if (error) throw error;
      loadInvoices();
    } catch (err: any) {
      alert(`Failed to delete invoice: ${err.message}`);
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    const matchesQuery =
      inv.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (inv.customer?.name && inv.customer.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (inv.customer?.business_name && inv.customer.business_name.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus = statusFilter === "all" || inv.status === statusFilter;

    return matchesQuery && matchesStatus;
  });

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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">
            Invoices
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Create, track, export PDFs, and share instant payment links.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => setIsAIModalOpen(true)}
            className="gap-2 border-indigo-200 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 hover:text-indigo-800"
          >
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <span>AI Generator</span>
          </Button>

          <Link href="/invoices/new">
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              <span>Create Invoice</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by invoice # or client name..."
            className="pl-10"
          />
        </div>

        {/* Status Filter Buttons */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <Filter className="h-3.5 w-3.5 text-gray-400 mr-1 hidden sm:inline-block" />
          {["all", "draft", "sent", "pending", "paid", "overdue", "cancelled"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold uppercase tracking-wider capitalize transition-colors ${
                statusFilter === st
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Invoice Table Card */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 text-center text-sm text-gray-500">
              Loading invoices...
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <FileText className="h-12 w-12 mx-auto text-gray-300 mb-3" />
              <p className="text-base font-semibold text-gray-900">
                {searchQuery || statusFilter !== "all"
                  ? "No invoices match your filters"
                  : "No invoices created yet"}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                Generate an invoice manually or describe it in plain English with AI.
              </p>
              {searchQuery || statusFilter !== "all" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                  }}
                  className="mt-4"
                >
                  Clear Filters
                </Button>
              ) : (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAIModalOpen(true)}
                    className="gap-1.5 text-indigo-600 border-indigo-200"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Invoice Draft
                  </Button>
                  <Link href="/invoices/new">
                    <Button size="sm" className="gap-1.5">
                      <Plus className="h-3.5 w-3.5" />
                      Manual Invoice
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-100 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50/70 text-xs font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-6 py-3.5">Invoice #</th>
                    <th className="px-6 py-3.5">Customer</th>
                    <th className="px-6 py-3.5">Issue / Due Date</th>
                    <th className="px-6 py-3.5">Total Amount</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4 font-mono font-semibold text-gray-900">
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="hover:text-indigo-600 hover:underline"
                        >
                          {inv.invoice_number}
                        </Link>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-medium text-gray-900 block">
                          {(inv as any).customers?.name || "Unassigned"}
                        </span>
                        {(inv as any).customers?.business_name && (
                          <span className="text-xs text-gray-400 block">
                            {(inv as any).customers.business_name}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        <div>Issued: {formatDate(inv.issue_date)}</div>
                        <div className="font-medium text-gray-700">
                          Due: {formatDate(inv.due_date)}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-bold text-gray-900">
                        {formatCurrency(inv.total_amount, inv.currency)}
                      </td>
                      <td className="px-6 py-4">{getStatusBadge(inv.status)}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/invoices/${inv.id}`}>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-gray-600 hover:text-indigo-600"
                              title="View Invoice"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>

                          {inv.status !== "paid" && (
                            <Link href={`/invoices/${inv.id}/edit`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-gray-600 hover:text-indigo-600"
                                title="Edit Invoice"
                              >
                                <Edit2 className="h-4 w-4" />
                              </Button>
                            </Link>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDownloadPDF(inv)}
                            className="h-8 w-8 p-0 text-gray-600 hover:text-indigo-600"
                            title="Download PDF"
                          >
                            <Download className="h-4 w-4" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCopyShareLink(inv.share_token)}
                            className="h-8 w-8 p-0 text-gray-600 hover:text-emerald-600"
                            title="Copy Public Payment Link"
                          >
                            {copiedToken === inv.share_token ? (
                              <Check className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Share2 className="h-4 w-4" />
                            )}
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteInvoice(inv.id, inv.invoice_number)}
                            className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                            title="Delete Invoice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AIInvoiceModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        onApplyDraft={handleApplyAIDraft}
      />
    </DashboardShell>
  );
}
