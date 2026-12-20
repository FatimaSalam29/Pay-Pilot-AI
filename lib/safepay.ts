import { Safepay } from "@sfpy/node-core";
import {
  buildSafepayRedirectUrls,
  buildSafepaySessionMetadata,
  getSafepayCustomerCountry,
  getSafepaySandboxConfig,
  normalizeAndValidateSafepayCurrency,
  splitCustomerName,
  toSafepayMinorUnits,
} from "./safepay-utils";

/**
 * Creates a server-side Safepay SDK client locked to the Sandbox API host
 * (https://sandbox.api.getsafepay.com).
 */
export function getSafepayClient(): {
  client: Safepay;
  config: ReturnType<typeof getSafepaySandboxConfig>;
} {
  const config = getSafepaySandboxConfig();

  if (!config.secretKey) {
    throw new Error(
      "SAFEPAY_SECRET_KEY is missing. Please configure your Safepay Sandbox secret key in environment variables."
    );
  }

  const client = new Safepay(config.secretKey, {
    authType: "secret",
    host: config.host,
  });

  return { client, config };
}

/**
 * Creates a Safepay Sandbox Express Checkout session server-side:
 * 1. (Optional) Prefills guest customer record if email is available.
 * 2. Creates payment tracker via POST /order/payments/v3/ (`safepay.payments.session.setup`).
 * 3. Creates short-lived passport auth token via POST /client/passport/v1/token (`safepay.client.passport.create`).
 * 4. Builds hosted checkout URL via `safepay.checkout.createCheckoutUrl`.
 */
export async function createSafepayHostedCheckout(params: {
  invoiceId: string;
  invoiceNumber: string;
  shareToken: string;
  amount: number;
  currency: string;
  customer?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
}) {
  const { client, config } = getSafepayClient();

  if (!config.apiKey) {
    throw new Error(
      "SAFEPAY_API_KEY is missing. Please configure your Safepay Sandbox public API key (sec_...) in environment variables."
    );
  }

  const currency = normalizeAndValidateSafepayCurrency(params.currency);
  const amountMinor = toSafepayMinorUnits(params.amount);

  // Optional: prefill customer information on Safepay hosted checkout.
  // POST /user/customers/v1 requires first_name, last_name, email, phone_number,
  // and a valid ISO 3166-1 alpha-2 country code. Skip cleanly if unavailable so
  // optional prefill never emits errors or blocks checkout.
  let safepayUserToken: string | undefined;
  const customerEmail = params.customer?.email?.trim();
  const customerPhone = params.customer?.phone?.trim();
  const customerCountry = getSafepayCustomerCountry(currency);

  if (customerEmail && customerPhone && customerCountry) {
    try {
      const { firstName, lastName } = splitCustomerName(params.customer?.name);
      const customerRes = await client.customers.object.create({
        first_name: firstName,
        last_name: lastName,
        email: customerEmail,
        phone_number: customerPhone,
        country: customerCountry,
        is_guest: true,
      });
      const maybeToken = customerRes?.data?.token;
      if (typeof maybeToken === "string" && maybeToken.startsWith("cus_")) {
        safepayUserToken = maybeToken;
      }
    } catch (err) {
      // Non-fatal: shopper can enter details directly on Safepay hosted checkout
      console.warn("Safepay optional customer prefill skipped:", err);
    }
  }

  // 1. Create payment tracker/session server-side
  // Only pass officially documented metadata keys (`order_id`).
  const sessionPayload: Record<string, any> = {
    merchant_api_key: config.apiKey,
    intent: "CYBERSOURCE",
    mode: "payment",
    entry_mode: "raw",
    currency,
    amount: amountMinor,
    include_fees: false,
    metadata: buildSafepaySessionMetadata(params.invoiceId),
  };

  if (safepayUserToken) {
    sessionPayload.user = safepayUserToken;
  }

  const sessionResponse = await client.payments.session.setup(sessionPayload);
  const tracker: string | undefined = sessionResponse?.data?.tracker?.token;

  if (!tracker) {
    throw new Error("Safepay did not return a payment tracker token.");
  }

  // 2. Generate short-lived passport authentication token (tbt) server-side
  const passportResponse = await client.client.passport.create();
  const tbt: string | undefined = passportResponse?.data;

  if (!tbt || typeof tbt !== "string") {
    throw new Error("Safepay did not return a passport authentication token.");
  }

  // 3. Build redirect & cancel URLs bound to the invoice share token
  const { redirectUrl, cancelUrl } = buildSafepayRedirectUrls({
    shareToken: params.shareToken,
    appUrl: config.appUrl,
    successUrlTemplate: config.successUrlTemplate,
    cancelUrlTemplate: config.cancelUrlTemplate,
  });

  // 4. Generate hosted checkout URL using official SDK helper
  const checkoutUrl = client.checkout.createCheckoutUrl({
    env: "sandbox",
    tbt,
    tracker,
    source: "hosted",
    order_id: params.invoiceNumber,
    user_id: safepayUserToken,
    redirect_url: redirectUrl,
    cancel_url: cancelUrl,
  });

  return {
    tracker,
    checkoutUrl,
    amountMinor,
    currency,
    trackerState: sessionResponse?.data?.tracker?.state || "TRACKER_STARTED",
    rawSession: sessionResponse,
  };
}

/**
 * Fetches authoritative payment/tracker status from Safepay Sandbox API:
 * GET /reporter/api/v1/payments/{tracker}
 */
export async function fetchSafepayPaymentStatus(tracker: string) {
  const { client } = getSafepayClient();
  const response = await client.reporter.payments.fetch(tracker);
  const trackerObj = response?.data?.tracker || null;
  const actionObj = response?.data?.action || null;

  return {
    raw: response,
    tracker: trackerObj,
    action: actionObj,
    state: (trackerObj?.state as string | undefined) || null,
    quoteAmountMinor: trackerObj?.purchase_totals?.quote_amount?.amount as number | undefined,
    quoteCurrency: trackerObj?.purchase_totals?.quote_amount?.currency as string | undefined,
    transactionRef: (actionObj?.token as string | undefined) || null,
    metadata: (trackerObj?.metadata as Record<string, any> | undefined) || null,
  };
}
