"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Customer, InvoiceStatus } from "@/types";
import { formatCurrency, calculateInvoiceTotals } from "@/lib/utils";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  Building,
} from "lucide-react";

interface FormLineItem {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
}

export default function EditInvoicePage() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.id as string;

  const [customers, setCustomers] = React.useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [issueDate, setIssueDate] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [status, setStatus] = React.useState<InvoiceStatus>("draft");
  const [currency, setCurrency] = React.useState("USD");
  const [taxRate, setTaxRate] = React.useState<number>(0);
  const [discountAmount, setDiscountAmount] = React.useState<number>(0);
  const [notes, setNotes] = React.useState("");
  const [terms, setTerms] = React.useState("");

  const [items, setItems] = React.useState<FormLineItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Load existing invoice and customers
  React.useEffect(() => {
    async function loadData() {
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

        // 1. Fetch Customers
        const { data: custList } = await supabase
          .from("customers")
          .select("*")
          .eq("user_id", user.id)
          .order("name", { ascending: true });

        if (custList) setCustomers(custList);

        // 2. Fetch Invoice
        const { data: inv, error: invError } = await supabase
          .from("invoices")
          .select(`
            *,
            invoice_items (*)
          `)
          .eq("id", invoiceId)
          .eq("user_id", user.id)
          .single();

        if (invError || !inv) {
          throw new Error("Invoice not found or access denied.");
        }

        if (inv.status === "paid") {
          alert("Paid invoices cannot be edited for accounting and audit integrity.");
          router.push(`/invoices/${invoiceId}`);
          return;
        }

        setSelectedCustomerId(inv.customer_id || "");
        setInvoiceNumber(inv.invoice_number);
        setIssueDate(inv.issue_date);
        setDueDate(inv.due_date);
        setStatus(inv.status);
        setCurrency(inv.currency || "USD");
        setTaxRate(Number(inv.tax_rate) || 0);
        setDiscountAmount(Number(inv.discount_amount) || 0);
        setNotes(inv.notes || "");
        setTerms(inv.terms || "");

        const lineItems = (inv.invoice_items || []).map((it: any, idx: number) => ({
          id: it.id || String(idx + 1),
          description: it.description,
          quantity: Number(it.quantity) || 1,
          unit_price: Number(it.unit_price) || 0,
        }));

        setItems(
          lineItems.length > 0
            ? lineItems
            : [{ id: "1", description: "General Services", quantity: 1, unit_price: 100 }]
        );
      } catch (err: any) {
        console.error("Error loading invoice for edit:", err);
        setErrorMessage(err.message || "Failed to load invoice.");
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [invoiceId, router]);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        description: "",
        quantity: 1,
        unit_price: 0,
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateItem = (
    id: string,
    field: "description" | "quantity" | "unit_price",
    value: any
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            [field]: field === "description" ? value : Math.max(0, Number(value) || 0),
          };
        }
        return item;
      })
    );
  };

  const totals = calculateInvoiceTotals(items, taxRate, discountAmount);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceNumber.trim() || !issueDate || !dueDate) {
      setErrorMessage("Invoice number, issue date, and due date are required.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error("User not authenticated.");

      // 1. Update Invoice header
      const { error: updateError } = await supabase
        .from("invoices")
        .update({
          customer_id: selectedCustomerId || null,
          invoice_number: invoiceNumber.trim(),
          issue_date: issueDate,
          due_date: dueDate,
          status,
          subtotal: totals.subtotal,
          tax_rate: Number(taxRate) || 0,
          tax_amount: totals.taxAmount,
          discount_amount: totals.discountAmount,
          total_amount: totals.total,
          currency,
          notes: notes.trim() || null,
          terms: terms.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoiceId)
        .eq("user_id", user.id);

      if (updateError) throw updateError;

      // 2. Sync invoice items: delete existing and re-insert
      const { error: delError } = await supabase
        .from("invoice_items")
        .delete()
        .eq("invoice_id", invoiceId);

      if (delError) throw delError;

      const lineItemInserts = items.map((it, idx) => ({
        invoice_id: invoiceId,
        description: it.description.trim() || "Item",
        quantity: it.quantity,
        unit_price: it.unit_price,
        total_price: Number((it.quantity * it.unit_price).toFixed(2)),
        order_index: idx,
      }));

      const { error: itemsError } = await supabase
        .from("invoice_items")
        .insert(lineItemInserts);

      if (itemsError) throw itemsError;

      router.push(`/invoices/${invoiceId}`);
    } catch (err: any) {
      console.error("Save invoice error:", err);
      setErrorMessage(err.message || "Failed to save invoice changes.");
    } finally {
      setIsSaving(false);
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

  return (
    <DashboardShell>
      <div className="flex items-center justify-between">
        <Link
          href={`/invoices/${invoiceId}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Invoice</span>
        </Link>
      </div>

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">
          Edit Invoice {invoiceNumber}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Update client details, line items, payment terms, or status.
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-red-50 p-4 border border-red-200 flex items-start gap-3 text-sm text-red-700 animate-in fade-in-50">
          <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main invoice details */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-semibold">Client & Invoice Header</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Select Customer
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">No customer assigned</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.business_name ? `(${c.business_name})` : ""} - {c.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Invoice Number
                    </label>
                    <Input
                      type="text"
                      required
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Issue Date
                    </label>
                    <Input
                      type="date"
                      required
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Due Date
                    </label>
                    <Input
                      type="date"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="draft">Draft</option>
                      <option value="sent">Sent</option>
                      <option value="pending">Pending</option>
                      <option value="overdue">Overdue</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Currency
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="CAD">CAD ($)</option>
                      <option value="AUD">AUD ($)</option>
                    </select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Line items editor */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold">Line Items</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddItem}
                  className="gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Line</span>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {items.map((item, index) => {
                  const lineTotal = (item.quantity * item.unit_price).toFixed(2);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <div className="flex-1 w-full sm:w-auto">
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase sm:hidden mb-1">
                          Description
                        </label>
                        <Input
                          type="text"
                          required
                          placeholder="Service or product description..."
                          value={item.description}
                          onChange={(e) =>
                            handleUpdateItem(item.id, "description", e.target.value)
                          }
                        />
                      </div>

                      <div className="w-full sm:w-24">
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase sm:hidden mb-1">
                          Qty
                        </label>
                        <Input
                          type="number"
                          step="any"
                          min="0.01"
                          required
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateItem(item.id, "quantity", e.target.value)
                          }
                          className="text-right"
                        />
                      </div>

                      <div className="w-full sm:w-28">
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase sm:hidden mb-1">
                          Price
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={item.unit_price}
                          onChange={(e) =>
                            handleUpdateItem(item.id, "unit_price", e.target.value)
                          }
                          className="text-right"
                        />
                      </div>

                      <div className="w-full sm:w-28 text-right font-semibold text-sm text-gray-900 pr-2">
                        {formatCurrency(Number(lineTotal), currency)}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        disabled={items.length <= 1}
                        className="text-gray-400 hover:text-red-600 disabled:opacity-30 p-2"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Notes and Terms */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-semibold">Notes & Terms</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Invoice Notes (visible to client)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Payment Terms
                  </label>
                  <textarea
                    rows={2}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right summary column */}
          <div className="space-y-6">
            <Card className="sticky top-24">
              <CardHeader>
                <CardTitle className="text-base font-semibold">Financial Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Subtotal:</span>
                  <span className="font-semibold text-gray-900">
                    {formatCurrency(totals.subtotal, currency)}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-gray-600">Tax Rate (%)</label>
                    <span className="text-xs text-gray-500">
                      +{formatCurrency(totals.taxAmount, currency)}
                    </span>
                  </div>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                    className="text-right text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-gray-600">Discount Amount</label>
                    <span className="text-xs text-rose-600">
                      -{formatCurrency(totals.discountAmount, currency)}
                    </span>
                  </div>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                    className="text-right text-sm"
                  />
                </div>

                <div className="border-t-2 border-indigo-600 pt-4 flex justify-between items-center">
                  <span className="text-base font-bold text-gray-900">Total:</span>
                  <span className="text-2xl font-extrabold text-indigo-600">
                    {formatCurrency(totals.total, currency)}
                  </span>
                </div>

                <div className="pt-4 space-y-2">
                  <Button
                    type="submit"
                    className="w-full gap-2"
                    isLoading={isSaving}
                  >
                    <Save className="h-4 w-4" />
                    <span>Save Changes</span>
                  </Button>

                  <Link href={`/invoices/${invoiceId}`} className="block">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                    >
                      Cancel
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </DashboardShell>
  );
}
