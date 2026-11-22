/**
 * PayPal REST API v2 Server Integration
 * Supports both Sandbox and Production environments.
 */

const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID || process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || "";
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET || "";
const PAYPAL_ENVIRONMENT = process.env.PAYPAL_ENVIRONMENT || "sandbox";

const PAYPAL_BASE_URL =
  PAYPAL_ENVIRONMENT === "production"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

/**
 * Generate OAuth2 Access Token from PayPal
 */
export async function getPayPalAccessToken(): Promise<string> {
  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
    throw new Error(
      "PayPal API credentials missing. Please configure PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in your environment."
    );
  }

  const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64");

  const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${auth}`,
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "Unknown error");
    throw new Error(`PayPal OAuth authentication failed (HTTP ${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data.access_token;
}

/**
 * Create a PayPal Order server-side for an invoice
 */
export async function createPayPalOrder(params: {
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  businessName?: string;
}) {
  const accessToken = await getPayPalAccessToken();

  const formattedAmount = Number(params.amount).toFixed(2);
  const currencyCode = (params.currency || "USD").toUpperCase();

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const payload = {
    intent: "CAPTURE",
    purchase_units: [
      {
        reference_id: params.invoiceId,
        description: `Invoice ${params.invoiceNumber} payment to ${params.businessName || "PayPilot Merchant"}`,
        custom_id: params.invoiceId,
        invoice_id: params.invoiceNumber,
        amount: {
          currency_code: currencyCode,
          value: formattedAmount,
        },
      },
    ],
    application_context: {
      brand_name: params.businessName || "PayPilot AI",
      landing_page: "NO_PREFERENCE",
      user_action: "PAY_NOW",
      return_url: `${appUrl}/pay/success`,
      cancel_url: `${appUrl}/pay/cancel`,
    },
  };

  const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorDetails = await response.json().catch(() => ({}));
    const errorMessage = (errorDetails as any)?.message || JSON.stringify(errorDetails);
    throw new Error(`PayPal Create Order failed (HTTP ${response.status}): ${errorMessage}`);
  }

  const orderData = await response.json();
  return orderData;
}

/**
 * Capture an approved PayPal Order server-side
 */
export async function capturePayPalOrder(orderId: string) {
  const accessToken = await getPayPalAccessToken();

  const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const captureData = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMessage = (captureData as any)?.message || JSON.stringify(captureData);
    throw new Error(`PayPal Capture failed (HTTP ${response.status}): ${errorMessage}`);
  }

  return captureData;
}
