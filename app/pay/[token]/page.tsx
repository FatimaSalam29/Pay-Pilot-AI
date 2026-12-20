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
  ExternalLink,
  Loader2,
  RefreshCw,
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

  // Safepay states
  const [isSafepayProcessing, setIsSafepayProcessing] = React.useState(false);
  const [safepayStatusMsg, setSafepayStatusMsg] = React.useState<string | null>(null);
  const [safepayStatusKind, setSafepayStatusKind] = React.useState<
    "verifying" | "pending" | "cancelled" | "expired" | "failed" | null
  >(null);
  const [safepayTracker, setSafepayTracker] = React.useState<string | null>(null);
  const hasVerifiedReturnRef = React.useRef(false);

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

  const verifySafepayReturn = React.useCallback(
    async (tracker: string, attempt = 0) => {
      setSafepayTracker(tracker);
      setSafepayStatusKind("verifying");
      setSafepayStatusMsg("Confirming your Safepay payment status with the server...");
      setPaymentError(null);

      try {
        const res = await fetch("/api/safepay/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shareToken: token,
            tracker,
          }),
        });
        const result = await res.json();

        if (!res.ok) {
          setSafepayStatusKind("failed");
          setSafepayStatusMsg(null);
          setPaymentError(result.error || "Unable to verify Safepay payment status.");
          return;
        }

        if (result.verified && result.status === "COMPLETED") {
          setSafepayStatusKind(null);
          setSafepayStatusMsg(null);
          setCaptureInfo({
            gateway: "safepay",
            safepay_tracker: result.tracker,
            safepay_transaction_ref: result.transactionRef,
            payerEmail: result.payerEmail,
          });
          setPaymentSuccess(true);
          loadPublicInvoice();
          return;
        }

        if (result.status === "CANCELLED") {
          setSafepayStatusKind("cancelled");
          setSafepayStatusMsg("Your Safepay checkout session was cancelled. No charge was confirmed.");
          return;
        }

        if (result.status === "EXPIRED") {
          setSafepayStatusKind("expired");
          setSafepayStatusMsg("Your Safepay checkout session expired. Please start a new payment session.");
          return;
        }

        if (result.status === "FAILED" || result.status === "REFUNDED") {
          setSafepayStatusKind("failed");
          setSafepayStatusMsg(
            result.message || "Your Safepay payment did not complete. You may try again below."
          );
          return;
        }

        // Still pending (e.g., awaiting settlement/webhook confirmation)
        setSafepayStatusKind("pending");
        setSafepayStatusMsg(
          result.message ||
            "Your payment is still pending confirmation from Safepay. Do not pay again until verification completes."
        );

        if (attempt < 4) {
          window.setTimeout(() => {
            verifySafepayReturn(tracker, attempt + 1);
          }, 2500);
        }
      } catch (err: any) {
        setSafepayStatusKind("failed");
        setSafepayStatusMsg(null);
        setPaymentError(err.message || "Network error while verifying Safepay payment.");
      }
    },
    [token, loadPublicInvoice]
  );

  // Inspect Safepay redirect query params (never treats redirect alone as proof of payment)
  React.useEffect(() => {
    if (typeof window === "undefined" || hasVerifiedReturnRef.current) return;
    const sp = new URLSearchParams(window.location.search);
    const gateway = sp.get("gateway");
    const status = sp.get("status");
    const tracker = sp.get("tracker");

    if (gateway !== "safepay") return;
    hasVerifiedReturnRef.current = true;

    if (status === "cancelled") {
      setSafepayStatusKind("cancelled");
      setSafepayStatusMsg("Your Safepay payment was cancelled before completion. You can try again below.");
      if (tracker) {
        setSafepayTracker(tracker);
        // Sync cancellation status with server (read-only verification, never marks paid)
        fetch("/api/safepay/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shareToken: token, tracker }),
        }).catch(() => {});
      }
      return;
    }

    if (tracker) {
      verifySafepayReturn(tracker, 0);
    } else if (status === "return") {
      setSafepayStatusKind("pending");
      setSafepayStatusMsg(
        "Returned from Safepay without a tracker reference. Please wait for webhook confirmation or try again."
      );
    }
  }, [token, verifySafepayReturn]);

  const handleSafepayCheckout = async () => {
    setPaymentError(null);
    setSafepayStatusMsg(null);
    setSafepayStatusKind(null);
    setIsSafepayProcessing(true);

    try {
      const res = await fetch("/api/safepay/create-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: invoice?.id,
          shareToken: invoice?.share_token || token,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.checkoutUrl) {
        throw new Error(data.error || "Failed to create Safepay checkout session.");
      }

      window.location.assign(data.checkoutUrl);
    } catch (err: any) {
      console.error("Safepay Checkout Error:", err);
      setPaymentError(err.message || "Failed to initiate Safepay Sandbox checkout.");
      setIsSafepayProcessing(false);
    }
  };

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
  const isCancelled = invoice.status === "cancelled";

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
                  <p>
                    Gateway:{" "}
                    {(captureInfo.gateway || captureInfo.payment_method || "paypal")
                      .toLowerCase() === "safepay"
                      ? "Safepay"
                      : "PayPal"}
                  </p>
                  {(captureInfo.paypal_capture_id || captureInfo.captureId) && (
                    <p>Capture ID: {captureInfo.paypal_capture_id || captureInfo.captureId}</p>
                  )}
                  {captureInfo.safepay_tracker && (
                    <p>Safepay Tracker: {captureInfo.safepay_tracker}</p>
                  )}
                  {captureInfo.safepay_transaction_ref && (
                    <p>Reference ID: {captureInfo.safepay_transaction_ref}</p>
                  )}
                  {(captureInfo.payerEmail || captureInfo.payer_email) && (
                    <p>Payer: {captureInfo.payerEmail || captureInfo.payer_email}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Cancelled Invoice Banner */}
        {isCancelled && !isPaid && (
          <div className="rounded-xl bg-gray-100 border border-gray-300 p-4 flex items-start gap-3 text-xs text-gray-700">
            <AlertCircle className="h-5 w-5 text-gray-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-gray-900">Invoice Cancelled</p>
              <p className="mt-0.5">
                This invoice has been cancelled by {merchantName} and can no longer accept payments.
              </p>
            </div>
          </div>
        )}

        {/* Safepay Return Verification Status Banner */}
        {!isPaid && safepayStatusKind && safepayStatusMsg && (
          <div
            className={`rounded-xl border p-4 flex items-start gap-3 text-xs ${
              safepayStatusKind === "verifying" || safepayStatusKind === "pending"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {safepayStatusKind === "verifying" ? (
              <Loader2 className="h-5 w-5 text-amber-600 shrink-0 mt-0.5 animate-spin" />
            ) : (
              <AlertCircle
                className={`h-5 w-5 shrink-0 mt-0.5 ${
                  safepayStatusKind === "pending" ? "text-amber-600" : "text-red-500"
                }`}
              />
            )}
            <div className="flex-1">
              <p
                className={`font-semibold ${
                  safepayStatusKind === "verifying" || safepayStatusKind === "pending"
                    ? "text-amber-900"
                    : "text-red-900"
                }`}
              >
                {safepayStatusKind === "verifying" && "Verifying Safepay Payment"}
                {safepayStatusKind === "pending" && "Payment Verification Pending"}
                {safepayStatusKind === "cancelled" && "Safepay Checkout Cancelled"}
                {safepayStatusKind === "expired" && "Safepay Session Expired"}
                {safepayStatusKind === "failed" && "Safepay Payment Not Completed"}
              </p>
              <p className="mt-0.5">{safepayStatusMsg}</p>
              {safepayTracker && safepayStatusKind === "pending" && (
                <button
                  type="button"
                  onClick={() => verifySafepayReturn(safepayTracker, 0)}
                  className="mt-2 inline-flex items-center gap-1.5 font-semibold text-amber-900 underline hover:no-underline"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Check payment status again</span>
                </button>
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

            {/* Payment Checkout Area (Safepay + PayPal) */}
            {!isPaid && !isCancelled && (
              <div className="mt-8 pt-8 border-t border-gray-200">
                <div className="max-w-md mx-auto space-y-5">
                  <div className="text-center">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full mb-2">
                      <Lock className="h-3.5 w-3.5" />
                      Encrypted Invoice Checkout
                    </div>
                    <h3 className="text-base font-bold text-gray-900">
                      Pay {formatCurrency(invoice.total_amount, invoice.currency)} to {merchantName}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Choose Safepay or PayPal to complete this payment securely.
                    </p>
                  </div>

                  {/* Option 1: Safepay Hosted Checkout (Sandbox) */}
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-emerald-700" />
                        <span className="text-sm font-bold text-gray-900">Safepay</span>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        Sandbox
                      </span>
                    </div>
                    <p className="text-xs text-gray-600">
                      Pay securely via Safepay hosted checkout (Visa/Mastercard & supported methods).
                    </p>
                    <Button
                      type="button"
                      onClick={handleSafepayCheckout}
                      disabled={isProcessing || isSafepayProcessing}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                    >
                      {isSafepayProcessing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Redirecting to Safepay...</span>
                        </>
                      ) : (
                        <>
                          <span>Pay with Safepay</span>
                          <ExternalLink className="h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-gray-200" />
                    </div>
                    <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                      <span className="bg-white px-2 text-gray-400 font-semibold">or pay with PayPal</span>
                    </div>
                  </div>

                  {/* Option 2: Existing PayPal Checkout */}
                  <div className="pt-1">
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
                        disabled={isProcessing || isSafepayProcessing}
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
                    <span>256-bit SSL encrypted • Safepay & PayPal Sandbox Verified</span>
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
