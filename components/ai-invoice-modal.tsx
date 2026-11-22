"use client";

import * as React from "react";
import { Sparkles, Bot, AlertCircle, ArrowRight, Check } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { AIGeneratedInvoice } from "@/types";
import { formatCurrency } from "@/lib/utils";

interface AIInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyDraft: (draft: AIGeneratedInvoice) => void;
}

export function AIInvoiceModal({
  isOpen,
  onClose,
  onApplyDraft,
}: AIInvoiceModalProps) {
  const [prompt, setPrompt] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [generatedDraft, setGeneratedDraft] = React.useState<AIGeneratedInvoice | null>(null);

  const samplePrompts = [
    "Create an invoice for John Smith for website development, 20 hours at $30 per hour, due in 15 days.",
    "Bill Acme Corp $2,500 for SEO Audit and 4 weeks of content writing at $500/week with 8% sales tax.",
    "Invoice Sarah Jenkins $1,200 for Brand Identity Package and 3 Logo Revisions at $100 each.",
  ];

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);
    setGeneratedDraft(null);

    try {
      const res = await fetch("/api/ai/generate-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to parse invoice with AI.");
      }

      setGeneratedDraft(data.data);
    } catch (err: any) {
      console.error("AI Invoice Error:", err);
      setErrorMsg(err.message || "Failed to generate invoice draft.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = () => {
    if (generatedDraft) {
      onApplyDraft(generatedDraft);
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Generate Invoice with AI"
      description="Describe your project, hourly rate, client details, or flat fee in plain English."
      className="max-w-xl"
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="rounded-lg bg-red-50 p-3 border border-red-200 flex items-start gap-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleGenerate} className="space-y-3">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Bill TechCorp $1,500 for React Frontend Consultation and 10 hours of backend bug fixing at $60/hr..."
            disabled={isLoading}
            className="w-full rounded-xl border border-gray-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-gray-400"
          />

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-gray-500">
              Powered by Groq Llama-3 AI Engine
            </span>
            <Button
              type="submit"
              disabled={!prompt.trim() || isLoading}
              isLoading={isLoading}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" />
              <span>Generate Draft</span>
            </Button>
          </div>
        </form>

        {/* Sample Prompts */}
        <div className="pt-2 border-t border-gray-100">
          <p className="text-xs font-semibold text-gray-500 mb-2">Try an example:</p>
          <div className="space-y-1.5">
            {samplePrompts.map((p, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPrompt(p)}
                className="w-full text-left rounded-lg bg-slate-50 hover:bg-indigo-50/60 p-2 text-xs text-gray-700 hover:text-indigo-700 border border-slate-200/60 transition-colors"
              >
                "{p}"
              </button>
            ))}
          </div>
        </div>

        {/* Generated Preview */}
        {generatedDraft && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 animate-in fade-in-50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                <Bot className="h-4 w-4" />
                Parsed Draft Preview
              </span>
              <span className="text-xs font-semibold text-indigo-900">
                Due in: {generatedDraft.dueDateDays || 14} days
              </span>
            </div>

            <div className="text-xs text-gray-700 space-y-1">
              <div>
                <strong>Client:</strong> {generatedDraft.customerName || "Unspecified"}
                {generatedDraft.customerBusiness && ` (${generatedDraft.customerBusiness})`}
              </div>
              {generatedDraft.customerEmail && (
                <div>
                  <strong>Email:</strong> {generatedDraft.customerEmail}
                </div>
              )}
            </div>

            {/* Extracted Items */}
            <div className="rounded-lg bg-white border border-indigo-100 p-2.5">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-400">
                    <th className="pb-1">Item Description</th>
                    <th className="pb-1 text-right">Qty</th>
                    <th className="pb-1 text-right">Rate</th>
                    <th className="pb-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-gray-700">
                  {generatedDraft.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-1">{item.description}</td>
                      <td className="py-1 text-right">{item.quantity}</td>
                      <td className="py-1 text-right">{formatCurrency(item.unitPrice)}</td>
                      <td className="py-1 text-right font-medium">
                        {formatCurrency(item.quantity * item.unitPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2">
              <Button onClick={handleApply} className="gap-2">
                <Check className="h-4 w-4" />
                <span>Populate Form With This Draft</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
