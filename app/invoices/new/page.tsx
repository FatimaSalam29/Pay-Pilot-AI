"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DashboardShell } from "@/components/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AIInvoiceModal } from "@/components/ai-invoice-modal";
import { Customer, AIGeneratedInvoice } from "@/types";
import { formatCurrency, calculateInvoiceTotals } from "@/lib/utils";
import {
  Sparkles,
  Plus,
  Trash2,
  ArrowLeft,
  AlertCircle,
} from "lucide-react";

interface FormLineItem {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
}

function NewInvoiceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromAI = searchParams.get("fromAI");

  const [customers, setCustomers] = React.useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [newCustomerName, setNewCustomerName] = React.useState("");
  const [newCustomerEmail, setNewCustomerEmail] = React.useState("");

  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [issueDate, setIssueDate] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [taxRate, setTaxRate] = React.useState<number>(0);
  const [discountAmount, setDiscountAmount] = React.useState<number>(0);
  const [notes, setNotes] = React.useState("Payment is due within 14 days of invoice date. Thank you for your business!");
  const [terms, setTerms] = React.useState("Please make payment via the secure online payment link.");

  const [items, setItems] = React.useState<FormLineItem[]>([
    { id: "1", description: "Professional Consulting Services", quantity: 1, unit_price: 150 },
  ]);

  const [isAIModalOpen, setIsAIModalOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Initialize dates and invoice number
  React.useEffect(() => {
    const today = new Date();
    const due = new Date();
    due.setDate(today.getDate() + 14);

    setIssueDate(today.toISOString().split("T")[0]);
    setDueDate(due.toISOString().split("T")[0]);

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    setInvoiceNumber(`INV-${today.getFullYear()}-${randomSuffix}`);
  }, []);

  // Load customers
  React.useEffect(() => {
    async function fetchCustomers() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) return;

        const { data } = await supabase
          .from("customers")
          .select("*")
          .eq("user_id", user.id)
          .order("name", { ascending: true });

        if (data && data.length > 0) {
          setCustomers(data);
          setSelectedCustomerId(data[0].id);
        }
      } catch (err) {
        console.error("Error fetching customers:", err);
      }
    }
    fetchCustomers();
  }, []);

  const applyAIDraftData = (draft: AIGeneratedInvoice) => {
    if (draft.customerName) {
      const existing = customers.find(
        (c) => c.name.toLowerCase() === draft.customerName?.toLowerCase()
      );
      if (existing) {
        setSelectedCustomerId(existing.id);
      } else {
        setSelectedCustomerId("NEW");
        setNewCustomerName(draft.customerName);
        if (draft.customerEmail) setNewCustomerEmail(draft.customerEmail);
      }
    }

    if (draft.dueDateDays) {
      const due = new Date();
      due.setDate(due.getDate() + draft.dueDateDays);
      setDueDate(due.toISOString().split("T")[0]);
    }

    if (draft.taxRate !== undefined) setTaxRate(draft.taxRate);
    if (draft.discountAmount !== undefined) setDiscountAmount(draft.discountAmount);
    if (draft.notes) setNotes(draft.notes);
    if (draft.currency) setCurrency(draft.currency);

    if (draft.items && draft.items.length > 0) {
      setItems(
        draft.items.map((item, idx) => ({
          id: (idx + 1).toString(),
          description: item.description,
          quantity: Number(item.quantity) || 1,
          unit_price: Number(item.unitPrice) || 0,
        }))
      );
    }
  };

  // Load draft from AI if redirected
  React.useEffect(() => {
    if (fromAI) {
      const draftStr = sessionStorage.getItem("paypilot_ai_draft");
      if (draftStr) {
        try {
          const draft: AIGeneratedInvoice = JSON.parse(draftStr);
          applyAIDraftData(draft);
          sessionStorage.removeItem("paypilot_ai_draft");
        } catch (e) {
          console.error("Failed to parse draft from session:", e);
        }
      }
    }
  }, [fromAI, customers]);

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
            [field]: field === "description" ? value : Number(value) || 0,
          };
        }
        return item;
      })
    );
  };

  // Calculations
  const totals = calculateInvoiceTotals(items, taxRate, discountAmount);

  const handleSubmit = async (targetStatus: "draft" | "sent") => {
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error("User not authenticated.");

      let customerId = selectedCustomerId;

      // Handle on-the-fly customer creation
      if (selectedCustomerId === "NEW" || !selectedCustomerId) {
        if (!newCustomerName.trim() || !newCustomerEmail.trim()) {
          throw new Error("Please specify the client's name and email.");
        }

        const { data: createdCust, error: custErr } = await supabase
          .from("customers")
          .insert({
            user_id: user.id,
            name: newCustomerName.trim(),
            email: newCustomerEmail.trim().toLowerCase(),
          })
          .select()
          .single();

        if (custErr) throw custErr;
        customerId = createdCust.id;
      }

      // 1. Create Invoice
      const { data: invData, error: invError } = await supabase
        .from("invoices")
        .insert({
          user_id: user.id,
          customer_id: customerId,
          invoice_number: invoiceNumber.trim(),
          issue_date: issueDate,
          due_date: dueDate,
          status: targetStatus,
          subtotal: totals.subtotal,
          tax_rate: Number(taxRate) || 0,
          tax_amount: totals.taxAmount,
          discount_amount: totals.discountAmount,
          total_amount: totals.total,
          currency,
          notes: notes.trim() || null,
          terms: terms.trim() || null,
        })
        .select()
        .single();

      if (invError) throw invError;

      // 2. Create Invoice Items
      const lineItemInserts = items.map((it, idx) => ({
        invoice_id: invData.id,
        description: it.description || "General Services",
        quantity: it.quantity,
        unit_price: it.unit_price,
        total_price: Number((it.quantity * it.unit_price).toFixed(2)),
        order_index: idx,
      }));

      const { error: itemsError } = await supabase
        .from("invoice_items")
        .insert(lineItemInserts);

      if (itemsError) throw itemsError;

      router.push(`/invoices/${invData.id}`);
    } catch (err: any) {
      console.error("Failed to create invoice:", err);
      setErrorMessage(err.message || "Failed to create invoice. Please verify your inputs.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <Link
          href="/invoices"
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Invoices</span>
        </Link>

        <Button
          variant="outline"
          onClick={() => setIsAIModalOpen(true)}
          className="gap-2 border-indigo-200 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100"
        >
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <span>Autofill with AI</span>
        </Button>
      </div>

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">
          Create New Invoice
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Draft a professional invoice or describe it in natural language.
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-red-50 p-4 border border-red-200 flex items-start gap-3 text-sm text-red-700">
          <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Form Details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Customer & Invoice Meta Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Client & Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Customer Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Customer
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.business_name ? `(${c.business_name})` : ""} - {c.email}
                    </option>
                  ))}
                  <option value="NEW">+ Create New Customer</option>
                </select>
              </div>

              {selectedCustomerId === "NEW" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Client Full Name *
                    </label>
                    <Input
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      placeholder="Jane Doe"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Client Email *
                    </label>
                    <Input
                      type="email"
                      value={newCustomerEmail}
                      onChange={(e) => setNewCustomerEmail(e.target.value)}
                      placeholder="jane@example.com"
                    />
                  </div>
                </div>
              )}

              {/* Meta Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Invoice Number
                  </label>
                  <Input
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Issue Date
                  </label>
                  <Input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Due Date
                  </label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    required
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Line Items Card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Invoice Line Items</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddItem}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>Add Item</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="hidden sm:grid sm:grid-cols-12 gap-3 text-xs font-semibold uppercase text-gray-400 pb-1">
                <div className="sm:col-span-6">Description</div>
                <div className="sm:col-span-2 text-right">Qty</div>
                <div className="sm:col-span-2 text-right">Rate ($)</div>
                <div className="sm:col-span-2 text-right">Total</div>
              </div>

              {items.map((item) => (
                <div
                  key={item.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl bg-slate-50/70 p-2 sm:p-0 sm:bg-transparent"
                >
                  <div className="sm:col-span-6">
                    <Input
                      value={item.description}
                      onChange={(e) => handleUpdateItem(item.id, "description", e.target.value)}
                      placeholder="Service or product description..."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      step="any"
                      min="0.1"
                      value={item.quantity}
                      onChange={(e) => handleUpdateItem(item.id, "quantity", e.target.value)}
                      className="text-right"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={item.unit_price}
                      onChange={(e) => handleUpdateItem(item.id, "unit_price", e.target.value)}
                      className="text-right"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 text-right">
                    <span className="text-sm font-bold text-gray-900">
                      {formatCurrency(item.quantity * item.unit_price, currency)}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="p-1 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Notes & Terms */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notes & Payment Terms</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Customer Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Terms & Conditions
                </label>
                <textarea
                  rows={2}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Pricing Summary & Actions */}
        <div className="space-y-6">
          <Card className="sticky top-24 border-indigo-100">
            <CardHeader>
              <CardTitle className="text-base">Summary & Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 text-sm divide-y divide-gray-100">
                <div className="flex justify-between pt-1">
                  <span className="text-gray-500">Subtotal:</span>
                  <span className="font-semibold text-gray-900">
                    {formatCurrency(totals.subtotal, currency)}
                  </span>
                </div>

                {/* Tax Rate Field */}
                <div className="pt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-gray-500 text-xs">
                    <span>Tax (%):</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={taxRate}
                      onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                      className="w-14 rounded-md border border-gray-300 px-2 py-0.5 text-xs text-right"
                    />
                  </div>
                  <span className="font-medium text-gray-800">
                    +{formatCurrency(totals.taxAmount, currency)}
                  </span>
                </div>

                {/* Discount Field */}
                <div className="pt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-gray-500 text-xs">
                    <span>Discount ($):</span>
                    <input
                      type="number"
                      min="0"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                      className="w-16 rounded-md border border-gray-300 px-2 py-0.5 text-xs text-right"
                    />
                  </div>
                  <span className="font-medium text-rose-600">
                    -{formatCurrency(totals.discountAmount, currency)}
                  </span>
                </div>

                {/* Grand Total */}
                <div className="pt-4 flex justify-between items-center text-base font-bold text-gray-900">
                  <span>Grand Total:</span>
                  <span className="text-2xl text-indigo-600">
                    {formatCurrency(totals.total, currency)}
                  </span>
                </div>
              </div>

              <div className="pt-4 space-y-2">
                <Button
                  type="button"
                  onClick={() => handleSubmit("sent")}
                  className="w-full h-11 text-base font-semibold"
                  isLoading={isLoading}
                >
                  Save & Mark Sent
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSubmit("draft")}
                  className="w-full"
                  disabled={isLoading}
                >
                  Save as Draft
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <AIInvoiceModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        onApplyDraft={applyAIDraftData}
      />
    </>
  );
}

export default function NewInvoicePage() {
  return (
    <DashboardShell>
      <React.Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading invoice editor...</div>}>
        <NewInvoiceContent />
      </React.Suspense>
    </DashboardShell>
  );
}
