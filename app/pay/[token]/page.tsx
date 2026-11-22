"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { PayPalScriptProvider, PayPalButtons } from "@paypal/react-paypal-js";
import { generateInvoicePDF } from "@/lib/pdf";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Invoice, Profile } from "@/types";
import {
  Receipt,
  Download,
  CheckCircle2,
  AlertCircle,
  Building,
  Calendar,
  CreditCard,
  ShieldCheck,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PublicInvoicePaymentPage() {
  const params = useParams();
  const token = params.token as string;

  const [invoice, setInvoice] = React.useState<any | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Payment states
  const [paymentSuccess, setPaymentSuccess] = React.useState(false);
  const [captureInfo, setCaptureInfo] = React.useState<any | null>(null);
  const [paymentError, setPaymentError] = React.useState<string | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);

  const loadPublicInvoice = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/invoices/public/${token}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load invoice.");
      }

      setInvoice(data.data);
      if (data.data.status === "paid") {
        setPaymentSuccess(true);
        if (data.data.payment) {
          setCaptureInfo(data.data.payment);
        }
      }
    } catch (err: any) {
      console.error("Public invoice fetch error:", err);
      setErrorMsg(err.message || "Failed to load invoice.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    loadPublicInvoice();
  }, [loadPublicInvoice]);

  const handleDownloadPDF = () => {
    if (!invoice) return;
    try {
      const doc = generateInvoicePDF(invoice, invoice.profiles);
      doc.save(`Invoice_${invoice.invoice_number}.pdf`);
    } catch (err: any) {
      alert(`PDF download failed: ${err.message}`);
    }
  };

  const paypalClientId =
    process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ||
    "sb"; // Defaults to standard sandbox clientId if none provided

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-indigo-600 border-t-transparent rounded-full mx-auto mb-3"></div>
          <p className="text-sm text-gray-500 font-medium">Loading invoice...</p>
        </div>
      </div>
    );
  }

  if (errorMsg || !invoice) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 border border-gray-200 text-center shadow-lg">
          <AlertCircle className="h-12 w-12 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-gray-900">Invoice Unavailable</h2>
          <p className="text-sm text-gray-500 mt-2">{errorMsg || "The link you followed may be invalid or expired."}</p>
        </div>
      </div>
    );
  }

  const merchantName = invoice.profiles?.business_name || invoice.profiles?.full_name || "Merchant";
  const isPaid = paymentSuccess || invoice.status === "paid";

  return (
    <div className="min-h-screen bg-slate-100/70 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-600/30">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold text-gray-900">
                PayPilot <span className="text-indigo-600">AI</span>
              </span>
              <p className="text-[11px] text-gray-500">Secure Client Invoicing & Payment Portal</p>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={handleDownloadPDF} className="gap-2">
            <Download className="h-4 w-4" />
            <span>Download PDF</span>
          </Button>
        </div>

        {/* Payment Confirmation Banner */}
        {isPaid && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 flex items-start gap-4 shadow-sm animate-in fade-in-50">
            <div className="h-12 w-12 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="flex-1">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-200/60 px-2.5 py-0.5 rounded-full inline-block mb-1">
                Verified Settlement
              </span>
              <h3 className="text-lg font-bold text-emerald-900">
                Payment Completed Successfully!
              </h3>
              <p className="text-xs text-emerald-700 mt-1">
                Thank you for your business. This invoice has been marked as fully paid in {merchantName}'s records.
              </p>
              {captureInfo && (
                <div className="mt-3 p-3 rounded-lg bg-emerald-100/60 text-xs text-emerald-900 font-mono space-y-0.5">
                  <p>Capture ID: {captureInfo.paypal_capture_id || captureInfo.captureId}</p>
                  {captureInfo.payerEmail && <p>Payer: {captureInfo.payerEmail}</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Payment Failure Banner */}
        {paymentError && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-xs text-red-700">
            <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-900">Payment Could Not Be Completed</p>
              <p className="mt-0.5">{paymentError}</p>
            </div>
          </div>
        )}

        {/* Main Invoice Card */}
        <div className="bg-white rounded-2xl shadow-xl border border-gray-200/80 overflow-hidden">
          {/* Top Brand Strip */}
          <div className="h-2 bg-indigo-600 w-full" />

          <div className="p-8 sm:p-12 space-y-8">
            {/* Header info */}
            <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-gray-100 pb-8">
              <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                  {merchantName}
                </h1>
                <div className="mt-2 text-xs text-gray-500 space-y-0.5">
                  {invoice.profiles?.email && <p>{invoice.profiles.email}</p>}
                  {invoice.profiles?.phone && <p>{invoice.profiles.phone}</p>}
                  {invoice.profiles?.address && <p>{invoice.profiles.address}</p>}
                  {invoice.profiles?.tax_id && <p>Tax ID: {invoice.profiles.tax_id}</p>}
                </div>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                  Invoice
                </span>
                <p className="font-mono text-xl font-bold text-gray-900">
                  {invoice.invoice_number}
                </p>
                <div className="mt-2 text-xs text-gray-500 space-y-0.5">
                  <p>
                    <strong>Issued:</strong> {formatDate(invoice.issue_date)}
                  </p>
                  <p>
                    <strong>Due:</strong> {formatDate(invoice.due_date)}
                  </p>
                </div>
              </div>
            </div>

            {/* Bill to */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-5">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-1">
                Billed To
              </span>
              <p className="text-base font-bold text-gray-900">
                {invoice.customers?.name || "Valued Client"}
                {invoice.customers?.business_name && (
                  <span className="font-normal text-gray-600"> ({invoice.customers.business_name})</span>
                )}
              </p>
              <div className="mt-1 text-xs text-gray-600 space-y-0.5">
                {invoice.customers?.email && <p>{invoice.customers.email}</p>}
                {invoice.customers?.billing_address && <p>{invoice.customers.billing_address}</p>}
              </div>
            </div>

            {/* Line items table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 text-xs font-bold uppercase text-gray-500">
                  <tr>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Unit Price</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {(invoice.invoice_items || []).map((it: any, i: number) => (
                    <tr key={it.id || i}>
                      <td className="py-3.5 px-3 font-medium text-gray-900">{it.description}</td>
                      <td className="py-3.5 px-3 text-right text-gray-600">
                        {Number(it.quantity).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-gray-600">
                        {formatCurrency(Number(it.unit_price), invoice.currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-semibold text-gray-900">
                        {formatCurrency(Number(it.total_price), invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary */}
            <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pt-4 border-t border-gray-100">
              <div className="text-xs text-gray-500 max-w-sm space-y-2">
                {invoice.notes && (
                  <div>
                    <strong className="text-gray-700 block">Notes:</strong>
                    <p>{invoice.notes}</p>
                  </div>
                )}
                {invoice.terms && (
                  <div>
                    <strong className="text-gray-700 block">Terms:</strong>
                    <p>{invoice.terms}</p>
                  </div>
                )}
              </div>

              <div className="space-y-2 text-sm w-full sm:w-72">
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal:</span>
                  <span className="font-semibold text-gray-900">
                    {formatCurrency(invoice.subtotal, invoice.currency)}
                  </span>
                </div>
                {Number(invoice.tax_amount) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Tax ({Number(invoice.tax_rate)}%):</span>
                    <span className="font-medium text-gray-900">
                      +{formatCurrency(invoice.tax_amount, invoice.currency)}
                    </span>
                  </div>
                )}
                {Number(invoice.discount_amount) > 0 && (
                  <div className="flex justify-between">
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

            {/* PayPal Checkout Payment Area */}
            {!isPaid && (
              <div className="mt-8 pt-8 border-t border-gray-200">
                <div className="max-w-md mx-auto space-y-4">
                  <div className="text-center">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full mb-2">
                      <Lock className="h-3.5 w-3.5" />
                      Encrypted PayPal Checkout
                    </div>
                    <h3 className="text-base font-bold text-gray-900">
                      Pay {formatCurrency(invoice.total_amount, invoice.currency)} to {merchantName}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Choose PayPal or debit/credit card to complete this payment instantly.
                    </p>
                  </div>

                  <div className="pt-2">
                    <PayPalScriptProvider
                      options={{
                        clientId: paypalClientId,
                        currency: invoice.currency || "USD",
                        intent: "capture",
                      }}
                    >
                      <PayPalButtons
                        style={{
                          layout: "vertical",
                          color: "gold",
                          shape: "rect",
                          label: "pay",
                        }}
                        disabled={isProcessing}
                        createOrder={async () => {
                          setPaymentError(null);
                          setIsProcessing(true);
                          try {
                            const res = await fetch("/api/paypal/create-order", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                invoiceId: invoice.id,
                                shareToken: invoice.share_token,
                              }),
                            });

                            const data = await res.json();
                            if (!res.ok) {
                              throw new Error(data.error || "Failed to initialize PayPal order.");
                            }

                            return data.orderId;
                          } catch (err: any) {
                            console.error("Create Order Error:", err);
                            setPaymentError(err.message || "Failed to initiate payment.");
                            setIsProcessing(false);
                            throw err;
                          }
                        }}
                        onApprove={async (data) => {
                          setIsProcessing(true);
                          try {
                            const res = await fetch("/api/paypal/capture-order", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                orderId: data.orderID,
                                invoiceId: invoice.id,
                              }),
                            });

                            const captureRes = await res.json();
                            if (!res.ok) {
                              throw new Error(captureRes.error || "Payment capture failed.");
                            }

                            setCaptureInfo(captureRes);
                            setPaymentSuccess(true);
                            // Refresh invoice
                            loadPublicInvoice();
                          } catch (err: any) {
                            console.error("Capture Order Error:", err);
                            setPaymentError(err.message || "Failed to finalize payment capture.");
                          } finally {
                            setIsProcessing(false);
                          }
                        }}
                        onCancel={() => {
                          setIsProcessing(false);
                          setPaymentError("Payment process was cancelled by user.");
                        }}
                        onError={(err: any) => {
                          setIsProcessing(false);
                          console.error("PayPal SDK Error:", err);
                          setPaymentError("PayPal encountered an error. Please verify your credentials or try again.");
                        }}
                      />
                    </PayPalScriptProvider>
                  </div>

                  <div className="flex items-center justify-center gap-2 text-[11px] text-gray-400 pt-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    <span>256-bit SSL encrypted • PayPal Developer Sandbox Verified</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
