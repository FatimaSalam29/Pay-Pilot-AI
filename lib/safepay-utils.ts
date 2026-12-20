import crypto from "node:crypto";

export const SAFEPAY_SANDBOX_HOST = "https://sandbox.api.getsafepay.com";

export const SAFEPAY_SUPPORTED_CURRENCIES = [
  "PKR",
  "USD",
  "GBP",
  "EUR",
  "CAD",
  "AED",
  "SAR",
] as const;

export type SafepaySupportedCurrency = (typeof SAFEPAY_SUPPORTED_CURRENCIES)[number];

export type SafepayTrackerState =
  | "TRACKER_STARTED"
  | "TRACKER_AUTHORIZED"
  | "TRACKER_ENROLLED"
  | "TRACKER_ENDED"
  | "TRACKER_CANCELLED"
  | "TRACKER_EXPIRED"
  | "TRACKER_REFUNDED"
  | "TRACKER_PARTIAL_REFUND"
  | "TRACKER_DISPUTED"
  | "TRACKER_REVERSED"
  | "TRACKER_VOIDED"
  | string;

export type NormalizedPaymentStatus =
  | "COMPLETED"
  | "PENDING"
  | "FAILED"
  | "REFUNDED"
  | "EXPIRED"
  | "CANCELLED";

/**
 * Ensures we only target the Safepay Sandbox host during this integration.
 * Prevents accidental calls to production endpoints or live credentials.
 */
export function getSafepaySandboxConfig(env: NodeJS.ProcessEnv = process.env) {
  const environment = (env.SAFEPAY_ENVIRONMENT || "sandbox").trim().toLowerCase();

  if (environment !== "sandbox") {
    throw new Error(
      `Unsupported SAFEPAY_ENVIRONMENT "${environment}". This integration is restricted to "sandbox" (${SAFEPAY_SANDBOX_HOST}).`
    );
  }

  return {
    environment: "sandbox" as const,
    host: SAFEPAY_SANDBOX_HOST,
    apiKey: (env.SAFEPAY_API_KEY || "").trim(),
    secretKey: (env.SAFEPAY_SECRET_KEY || "").trim(),
    webhookSecret: (env.SAFEPAY_WEBHOOK_SECRET || "").trim(),
    successUrlTemplate: (env.SAFEPAY_SUCCESS_URL || "").trim(),
    cancelUrlTemplate: (env.SAFEPAY_CANCEL_URL || "").trim(),
    appUrl: (env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim().replace(/\/+$/, ""),
  };
}

/**
 * Validates that an invoice currency is supported by Safepay.
 * Official docs list: PKR, USD, GBP, EUR, CAD, AED, SAR.
 */
export function normalizeAndValidateSafepayCurrency(currency: string | null | undefined): SafepaySupportedCurrency {
  const code = (currency || "").trim().toUpperCase();
  if (!SAFEPAY_SUPPORTED_CURRENCIES.includes(code as SafepaySupportedCurrency)) {
    throw new Error(
      `Currency "${code || "UNKNOWN"}" is not supported by Safepay. Supported currencies: ${SAFEPAY_SUPPORTED_CURRENCIES.join(", ")}.`
    );
  }
  return code as SafepaySupportedCurrency;
}

/**
 * Converts a major-unit invoice amount (e.g. 100.50 USD / PKR) to Safepay's
 * lowest denomination / minor units (e.g. 10050 cents / paisas).
 */
export function toSafepayMinorUnits(amount: number): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error("Invoice amount must be a positive number to create a Safepay checkout session.");
  }
  const minor = Math.round(num * 100);
  if (minor <= 0) {
    throw new Error("Invoice amount is too small to charge via Safepay.");
  }
  return minor;
}

/**
 * Converts Safepay minor units (cents / paisas) back to major units (e.g. 10050 -> 100.50).
 */
export function fromSafepayMinorUnits(minorAmount: number): number {
  const num = Number(minorAmount);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error("Invalid Safepay minor-unit amount.");
  }
  return Math.round(num) / 100;
}

/**
 * Validates invoice eligibility before creating a Safepay checkout session.
 */
export function assertInvoicePayable(status: string | null | undefined, totalAmount: number) {
  if (status === "paid") {
    throw new Error("This invoice has already been paid in full.");
  }
  if (status === "cancelled") {
    throw new Error("This invoice has been cancelled.");
  }
  const payableAmount = Number(totalAmount);
  if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
    throw new Error("Invoice total must be greater than zero to process payment.");
  }
  return payableAmount;
}

/**
 * Strictly validates that a Safepay tracker's verified quote_amount/currency
 * matches the invoice stored in Supabase (never trusting browser inputs).
 */
export function verifySafepayAmountAndCurrency(params: {
  verifiedMinorAmount: number;
  verifiedCurrency: string;
  expectedMajorAmount: number;
  expectedCurrency: string;
}): true {
  const expectedMinor = toSafepayMinorUnits(params.expectedMajorAmount);
  const actualMinor = Math.round(Number(params.verifiedMinorAmount));
  const actualCurrency = (params.verifiedCurrency || "").trim().toUpperCase();
  const expectedCurrency = (params.expectedCurrency || "").trim().toUpperCase();

  if (!Number.isFinite(actualMinor) || actualMinor !== expectedMinor) {
    throw new Error(
      `Safepay amount mismatch: verified ${actualMinor} minor units (${fromSafepayMinorUnits(
        Number.isFinite(actualMinor) ? actualMinor : 0
      )} ${actualCurrency}), expected ${expectedMinor} minor units (${Number(params.expectedMajorAmount).toFixed(
        2
      )} ${expectedCurrency}).`
    );
  }

  if (actualCurrency !== expectedCurrency) {
    throw new Error(
      `Safepay currency mismatch: verified ${actualCurrency || "UNKNOWN"}, expected ${expectedCurrency}.`
    );
  }

  return true;
}

/**
 * Maps official Safepay tracker states to PayPilot AI payment statuses.
 */
export function mapSafepayTrackerStateToStatus(state: SafepayTrackerState | null | undefined): NormalizedPaymentStatus {
  switch ((state || "").toUpperCase()) {
    case "TRACKER_ENDED":
      return "COMPLETED";
    case "TRACKER_CANCELLED":
      return "CANCELLED";
    case "TRACKER_EXPIRED":
      return "EXPIRED";
    case "TRACKER_REFUNDED":
    case "TRACKER_PARTIAL_REFUND":
      return "REFUNDED";
    case "TRACKER_REVERSED":
    case "TRACKER_VOIDED":
    case "TRACKER_DISPUTED":
      return "FAILED";
    case "TRACKER_STARTED":
    case "TRACKER_AUTHORIZED":
    case "TRACKER_ENROLLED":
    default:
      return "PENDING";
  }
}

/**
 * Builds per-invoice Safepay redirect / cancel URLs.
 * Supports optional env template containing "{token}" placeholder.
 */
export function buildSafepayRedirectUrls(params: {
  shareToken: string;
  appUrl: string;
  successUrlTemplate?: string;
  cancelUrlTemplate?: string;
}) {
  const safeBase = params.appUrl.replace(/\/+$/, "");
  const encodedToken = encodeURIComponent(params.shareToken);

  const defaultSuccessUrl = `${safeBase}/pay/${encodedToken}?gateway=safepay&status=return`;
  const defaultCancelUrl = `${safeBase}/pay/${encodedToken}?gateway=safepay&status=cancelled`;

  const successUrl = params.successUrlTemplate
    ? params.successUrlTemplate.replace(/\{token\}/g, encodedToken)
    : defaultSuccessUrl;

  const cancelUrl = params.cancelUrlTemplate
    ? params.cancelUrlTemplate.replace(/\{token\}/g, encodedToken)
    : defaultCancelUrl;

  return { redirectUrl: successUrl, cancelUrl };
}

/**
 * Verifies a Safepay webhook HMAC-SHA512 signature per official Safepay docs:
 *   https://safepay.alihamas.pk/docs/developers/webhooks/verify-hmac-signatures
 *
 * Uses constant-time comparison to prevent timing attacks.
 * Computes HMAC-SHA512 over the raw UTF-8 request body buffer (and fails closed
 * when signature or secret is missing/invalid).
 */
export function verifySafepayWebhookSignature(params: {
  rawBody: string | Buffer;
  signatureHeader: string | null | undefined;
  webhookSecret: string | null | undefined;
}): boolean {
  const signature = (params.signatureHeader || "").trim().toLowerCase();
  const secret = (params.webhookSecret || "").trim();

  if (!signature || !secret) {
    return false;
  }

  // Must be a valid hex SHA-512 digest (128 hex chars)
  if (!/^[a-f0-9]{128}$/.test(signature)) {
    return false;
  }

  const bodyBuffer = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : Buffer.from(params.rawBody, "utf8");

  const expectedHex = crypto
    .createHmac("sha512", secret)
    .update(bodyBuffer)
    .digest("hex")
    .toLowerCase();

  const providedBuf = Buffer.from(signature, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Validates that a Safepay tracker string looks authentic (`track_...`).
 */
export function isValidSafepayTracker(tracker: unknown): tracker is string {
  if (typeof tracker !== "string") return false;
  const trimmed = tracker.trim();
  return /^track_[a-zA-Z0-9-]{8,}$/.test(trimmed);
}

/**
 * Guards payment status transitions so terminal COMPLETED payments are never
 * downgraded by late/retried failure, cancel, or pending webhooks/redirects.
 */
export function resolveNextPaymentStatus(params: {
  existingStatus: NormalizedPaymentStatus | null | undefined;
  incomingStatus: NormalizedPaymentStatus;
}): NormalizedPaymentStatus {
  const existing = params.existingStatus || null;
  const incoming = params.incomingStatus;

  if (existing === "COMPLETED") {
    // Allow explicit refund transition only; never regress COMPLETED to PENDING/FAILED/CANCELLED/EXPIRED
    if (incoming === "REFUNDED") {
      return "REFUNDED";
    }
    return "COMPLETED";
  }

  return incoming;
}

/**
 * Determines whether an invoice may be marked "paid" after server-side verification.
 * Only verified TRACKER_ENDED payments matching invoice amount/currency qualify,
 * and cancelled or already-paid invoices are never overwritten.
 */
export function canMarkInvoicePaid(params: {
  invoiceStatus: string | null | undefined;
  trackerState: SafepayTrackerState | null | undefined;
  verifiedAmountMatches: boolean;
}): boolean {
  if (params.invoiceStatus === "paid" || params.invoiceStatus === "cancelled") {
    return false;
  }
  if (!params.verifiedAmountMatches) {
    return false;
  }
  return (params.trackerState || "").toUpperCase() === "TRACKER_ENDED";
}

/**
 * Builds the officially supported metadata payload for POST /order/payments/v3/.
 * Official Safepay Express Checkout docs document `order_id` as the merchant
 * reference key; custom keys like `invoice_id` are rejected by Safepay with
 * `SafepayUnknownError: unsupported meta key invoice_id`.
 *
 * Primary invoice-to-payment tracking is stored in Supabase `public.payments`
 * keyed by `safepay_tracker`.
 */
export function buildSafepaySessionMetadata(invoiceId: string): { order_id: string } {
  const cleanId = (invoiceId || "").trim();
  if (!cleanId) {
    throw new Error("Invoice ID is required to build Safepay session metadata.");
  }
  return { order_id: cleanId };
}

/**
 * Extracts `order_id` from any documented Safepay metadata response shape:
 * - Webhook / flat map: `{ order_id: "..." }`
 * - Add-metadata wrapper: `{ data: { order_id: "..." } }`
 * - Tracker concept object: `{ order_id: { key: "order_id", value: "..." } }`
 */
export function extractSafepayOrderIdFromMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const meta = metadata as Record<string, any>;

  const direct = meta.order_id;
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }
  if (direct && typeof direct === "object" && typeof direct.value === "string" && direct.value.trim()) {
    return direct.value.trim();
  }

  const nested = meta.data?.order_id;
  if (typeof nested === "string" && nested.trim()) {
    return nested.trim();
  }
  if (nested && typeof nested === "object" && typeof nested.value === "string" && nested.value.trim()) {
    return nested.value.trim();
  }

  return null;
}

/**
 * Maps unambiguous Safepay-supported currencies to ISO 3166-1 alpha-2 country
 * codes verified against Safepay's `GET /user/meta/v2/countries` endpoint.
 * Returns `undefined` for multi-country currencies (e.g., EUR) or unknown codes
 * so optional customer prefill never sends an unsupported or missing country.
 */
export function getSafepayCustomerCountry(
  currency: string | null | undefined
): string | undefined {
  switch ((currency || "").trim().toUpperCase()) {
    case "PKR":
      return "PK";
    case "USD":
      return "US";
    case "GBP":
      return "GB";
    case "CAD":
      return "CA";
    case "AED":
      return "AE";
    case "SAR":
      return "SA";
    default:
      return undefined;
  }
}

/**
 * Splits a full customer name into first/last name for optional Safepay customer prefill.
 */
export function splitCustomerName(fullName: string | null | undefined): {
  firstName: string;
  lastName: string;
} {
  const cleaned = (fullName || "").trim();
  if (!cleaned) {
    return { firstName: "Customer", lastName: "PayPilot" };
  }
  const parts = cleaned.split(/\s+/);
  const firstName = parts[0] || "Customer";
  const lastName = parts.slice(1).join(" ") || "Customer";
  return { firstName, lastName };
}
