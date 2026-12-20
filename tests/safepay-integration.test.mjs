import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  SAFEPAY_SANDBOX_HOST,
  assertInvoicePayable,
  buildSafepayRedirectUrls,
  buildSafepaySessionMetadata,
  canMarkInvoicePaid,
  extractSafepayOrderIdFromMetadata,
  fromSafepayMinorUnits,
  getSafepayCustomerCountry,
  getSafepaySandboxConfig,
  isValidSafepayTracker,
  mapSafepayTrackerStateToStatus,
  normalizeAndValidateSafepayCurrency,
  resolveNextPaymentStatus,
  splitCustomerName,
  toSafepayMinorUnits,
  verifySafepayAmountAndCurrency,
  verifySafepayWebhookSignature,
} from "../lib/safepay-utils.ts";

function signPayload(rawBody, secret) {
  return crypto.createHmac("sha512", secret).update(Buffer.from(rawBody, "utf8")).digest("hex");
}

test("getSafepaySandboxConfig - defaults to sandbox host and rejects production", () => {
  const cfg = getSafepaySandboxConfig({
    SAFEPAY_ENVIRONMENT: "sandbox",
    SAFEPAY_API_KEY: "sec_test_123",
    SAFEPAY_SECRET_KEY: "secret_test_123",
    SAFEPAY_WEBHOOK_SECRET: "whsec_test_123",
    NEXT_PUBLIC_APP_URL: "https://example.vercel.app/",
  });

  assert.equal(cfg.environment, "sandbox");
  assert.equal(cfg.host, SAFEPAY_SANDBOX_HOST);
  assert.equal(cfg.appUrl, "https://example.vercel.app");

  assert.throws(
    () => getSafepaySandboxConfig({ SAFEPAY_ENVIRONMENT: "production" }),
    /Unsupported SAFEPAY_ENVIRONMENT/
  );
});

test("currency & minor unit conversions - supports documented Safepay currencies accurately", () => {
  for (const cur of ["PKR", "USD", "GBP", "EUR", "CAD", "AED", "SAR"]) {
    assert.equal(normalizeAndValidateSafepayCurrency(cur.toLowerCase()), cur);
  }
  assert.throws(() => normalizeAndValidateSafepayCurrency("JPY"), /not supported/);
  assert.throws(() => normalizeAndValidateSafepayCurrency(""), /not supported/);

  assert.equal(toSafepayMinorUnits(100), 10000);
  assert.equal(toSafepayMinorUnits(19.99), 1999);
  assert.equal(toSafepayMinorUnits(450.5), 45050);
  assert.equal(fromSafepayMinorUnits(1999), 19.99);
  assert.throws(() => toSafepayMinorUnits(0), /positive number/);
  assert.throws(() => toSafepayMinorUnits(-10), /positive number/);
});

test("assertInvoicePayable - rejects paid, cancelled, and zero-amount invoices", () => {
  assert.throws(() => assertInvoicePayable("paid", 100), /already been paid/);
  assert.throws(() => assertInvoicePayable("cancelled", 100), /cancelled/);
  assert.throws(() => assertInvoicePayable("pending", 0), /greater than zero/);
  assert.throws(() => assertInvoicePayable("pending", -5), /greater than zero/);

  assert.equal(assertInvoicePayable("pending", 250.5), 250.5);
  assert.equal(assertInvoicePayable("sent", 100), 100);
  assert.equal(assertInvoicePayable("draft", 50), 50);
  assert.equal(assertInvoicePayable("overdue", 75), 75);
});

test("verifySafepayAmountAndCurrency - strictly matches DB amount and currency", () => {
  assert.equal(
    verifySafepayAmountAndCurrency({
      verifiedMinorAmount: 600000,
      verifiedCurrency: "PKR",
      expectedMajorAmount: 6000,
      expectedCurrency: "PKR",
    }),
    true
  );

  assert.equal(
    verifySafepayAmountAndCurrency({
      verifiedMinorAmount: 1999,
      verifiedCurrency: "usd",
      expectedMajorAmount: 19.99,
      expectedCurrency: "USD",
    }),
    true
  );

  // Underpayment (even 1 minor unit) must fail
  assert.throws(
    () =>
      verifySafepayAmountAndCurrency({
        verifiedMinorAmount: 1998,
        verifiedCurrency: "USD",
        expectedMajorAmount: 19.99,
        expectedCurrency: "USD",
      }),
    /amount mismatch/
  );

  // Overpayment must fail
  assert.throws(
    () =>
      verifySafepayAmountAndCurrency({
        verifiedMinorAmount: 2500,
        verifiedCurrency: "USD",
        expectedMajorAmount: 19.99,
        expectedCurrency: "USD",
      }),
    /amount mismatch/
  );

  // Currency mismatch must fail
  assert.throws(
    () =>
      verifySafepayAmountAndCurrency({
        verifiedMinorAmount: 1999,
        verifiedCurrency: "PKR",
        expectedMajorAmount: 19.99,
        expectedCurrency: "USD",
      }),
    /currency mismatch/
  );
});

test("mapSafepayTrackerStateToStatus & canMarkInvoicePaid - handles all payment states safely", () => {
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_ENDED"), "COMPLETED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_CANCELLED"), "CANCELLED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_EXPIRED"), "EXPIRED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_REFUNDED"), "REFUNDED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_PARTIAL_REFUND"), "REFUNDED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_REVERSED"), "FAILED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_VOIDED"), "FAILED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_DISPUTED"), "FAILED");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_STARTED"), "PENDING");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_AUTHORIZED"), "PENDING");
  assert.equal(mapSafepayTrackerStateToStatus("TRACKER_ENROLLED"), "PENDING");

  // Only TRACKER_ENDED with verified amount/currency marks payable invoice as paid
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "pending",
      trackerState: "TRACKER_ENDED",
      verifiedAmountMatches: true,
    }),
    true
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "pending",
      trackerState: "TRACKER_ENDED",
      verifiedAmountMatches: false,
    }),
    false
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "pending",
      trackerState: "TRACKER_STARTED",
      verifiedAmountMatches: true,
    }),
    false
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "pending",
      trackerState: "TRACKER_EXPIRED",
      verifiedAmountMatches: true,
    }),
    false
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "pending",
      trackerState: "TRACKER_CANCELLED",
      verifiedAmountMatches: true,
    }),
    false
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "paid",
      trackerState: "TRACKER_ENDED",
      verifiedAmountMatches: true,
    }),
    false
  );
  assert.equal(
    canMarkInvoicePaid({
      invoiceStatus: "cancelled",
      trackerState: "TRACKER_ENDED",
      verifiedAmountMatches: true,
    }),
    false
  );
});

test("verifySafepayWebhookSignature - validates HMAC-SHA512 and rejects invalid/tampered events", () => {
  const secret = "test_safepay_webhook_secret_xyz";
  const rawBody = JSON.stringify({
    token: "evt_001",
    version: "2.0.0",
    type: "payment.succeeded",
    data: {
      tracker: "track_06ee38cb-981d-4158-819f-7231f28314e4",
      state: "TRACKER_ENDED",
      amount: 45000,
      currency: "PKR",
    },
  });
  const validSig = signPayload(rawBody, secret);

  assert.equal(
    verifySafepayWebhookSignature({ rawBody, signatureHeader: validSig, webhookSecret: secret }),
    true
  );

  // Uppercase header should still validate cleanly
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: validSig.toUpperCase(),
      webhookSecret: secret,
    }),
    true
  );

  // Tampered payload
  const tamperedBody = rawBody.replace("45000", "100");
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody: tamperedBody,
      signatureHeader: validSig,
      webhookSecret: secret,
    }),
    false
  );

  // Wrong secret
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: validSig,
      webhookSecret: "wrong_secret",
    }),
    false
  );

  // Missing signature or secret (fail closed)
  assert.equal(
    verifySafepayWebhookSignature({ rawBody, signatureHeader: null, webhookSecret: secret }),
    false
  );
  assert.equal(
    verifySafepayWebhookSignature({ rawBody, signatureHeader: validSig, webhookSecret: "" }),
    false
  );

  // Wrong algorithm (SHA-256 instead of SHA-512) must fail
  const sha256Sig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(
    verifySafepayWebhookSignature({ rawBody, signatureHeader: sha256Sig, webhookSecret: secret }),
    false
  );
});

test("resolveNextPaymentStatus - prevents late failure/duplicate events from regressing COMPLETED payments", () => {
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "PENDING", incomingStatus: "COMPLETED" }),
    "COMPLETED"
  );
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "PENDING", incomingStatus: "FAILED" }),
    "FAILED"
  );
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "FAILED", incomingStatus: "COMPLETED" }),
    "COMPLETED"
  );
  // Late/duplicate failure or cancel must NOT overwrite COMPLETED
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "COMPLETED", incomingStatus: "FAILED" }),
    "COMPLETED"
  );
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "COMPLETED", incomingStatus: "CANCELLED" }),
    "COMPLETED"
  );
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "COMPLETED", incomingStatus: "EXPIRED" }),
    "COMPLETED"
  );
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "COMPLETED", incomingStatus: "PENDING" }),
    "COMPLETED"
  );
  // Explicit refund IS allowed
  assert.equal(
    resolveNextPaymentStatus({ existingStatus: "COMPLETED", incomingStatus: "REFUNDED" }),
    "REFUNDED"
  );
});

test("duplicate webhook event idempotency & simulated success/failed payment flows", () => {
  const processedEvents = new Set();
  const paymentsByTracker = new Map();
  const invoice = { id: "inv-1", total_amount: 450, currency: "PKR", status: "pending" };

  function handleWebhookEvent(event, verifiedTracker) {
    if (processedEvents.has(event.token)) {
      return { duplicate: true, status: "ignored" };
    }
    processedEvents.add(event.token);

    const tracker = event.data.tracker;
    const existing = paymentsByTracker.get(tracker) || null;

    if (event.type === "payment.failed") {
      const nextStatus = resolveNextPaymentStatus({
        existingStatus: existing?.status,
        incomingStatus: "FAILED",
      });
      paymentsByTracker.set(tracker, { tracker, status: nextStatus });
      return { duplicate: false, status: nextStatus };
    }

    if (event.type === "payment.succeeded") {
      const verified = verifySafepayAmountAndCurrency({
        verifiedMinorAmount: verifiedTracker.quote_amount.amount,
        verifiedCurrency: verifiedTracker.quote_amount.currency,
        expectedMajorAmount: invoice.total_amount,
        expectedCurrency: invoice.currency,
      });
      const nextStatus = resolveNextPaymentStatus({
        existingStatus: existing?.status,
        incomingStatus: mapSafepayTrackerStateToStatus(verifiedTracker.state),
      });
      paymentsByTracker.set(tracker, { tracker, status: nextStatus });
      if (
        canMarkInvoicePaid({
          invoiceStatus: invoice.status,
          trackerState: verifiedTracker.state,
          verifiedAmountMatches: verified,
        })
      ) {
        invoice.status = "paid";
      }
      return { duplicate: false, status: nextStatus };
    }

    return { duplicate: false, status: "ignored" };
  }

  // 1. First attempt fails -> invoice stays pending
  const failEvent = {
    token: "evt_fail_1",
    type: "payment.failed",
    data: { tracker: "track_12345678-abcd" },
  };
  assert.deepEqual(handleWebhookEvent(failEvent, null), { duplicate: false, status: "FAILED" });
  assert.equal(invoice.status, "pending");

  // 2. Retry succeeds -> payment COMPLETED, invoice paid
  const successEvent = {
    token: "evt_ok_1",
    type: "payment.succeeded",
    data: { tracker: "track_12345678-abcd" },
  };
  const verifiedTracker = {
    state: "TRACKER_ENDED",
    quote_amount: { amount: 45000, currency: "PKR" },
  };
  assert.deepEqual(handleWebhookEvent(successEvent, verifiedTracker), {
    duplicate: false,
    status: "COMPLETED",
  });
  assert.equal(invoice.status, "paid");

  // 3. Duplicate success webhook -> ignored idempotently
  assert.deepEqual(handleWebhookEvent(successEvent, verifiedTracker), {
    duplicate: true,
    status: "ignored",
  });

  // 4. Late failure webhook with new event token -> COMPLETED is preserved
  const lateFailEvent = {
    token: "evt_fail_late",
    type: "payment.failed",
    data: { tracker: "track_12345678-abcd" },
  };
  assert.deepEqual(handleWebhookEvent(lateFailEvent, null), {
    duplicate: false,
    status: "COMPLETED",
  });
  assert.equal(paymentsByTracker.get("track_12345678-abcd").status, "COMPLETED");
});

test("buildSafepayRedirectUrls, isValidSafepayTracker, and splitCustomerName helpers", () => {
  const defaults = buildSafepayRedirectUrls({
    shareToken: "abc123def456ghi789",
    appUrl: "http://localhost:3000/",
  });
  assert.equal(
    defaults.redirectUrl,
    "http://localhost:3000/pay/abc123def456ghi789?gateway=safepay&status=return"
  );
  assert.equal(
    defaults.cancelUrl,
    "http://localhost:3000/pay/abc123def456ghi789?gateway=safepay&status=cancelled"
  );

  const custom = buildSafepayRedirectUrls({
    shareToken: "abc123def456ghi789",
    appUrl: "https://paypilot.example",
    successUrlTemplate: "https://paypilot.example/pay/{token}?gateway=safepay&status=return",
    cancelUrlTemplate: "https://paypilot.example/pay/{token}?gateway=safepay&status=cancelled",
  });
  assert.equal(
    custom.redirectUrl,
    "https://paypilot.example/pay/abc123def456ghi789?gateway=safepay&status=return"
  );

  assert.equal(isValidSafepayTracker("track_4f7d7e2d-ee05-44e3-81b7-6f6f2cca9727"), true);
  assert.equal(isValidSafepayTracker("invalid-tracker"), false);
  assert.equal(isValidSafepayTracker("track_12"), false);

  assert.deepEqual(splitCustomerName("Ali Hamas"), { firstName: "Ali", lastName: "Hamas" });
  assert.deepEqual(splitCustomerName("Ayesha"), { firstName: "Ayesha", lastName: "Customer" });
  assert.deepEqual(splitCustomerName(""), { firstName: "Customer", lastName: "PayPilot" });
});

test("buildSafepaySessionMetadata - sends only officially supported order_id key", () => {
  const metadata = buildSafepaySessionMetadata("inv-uuid-123");
  assert.deepEqual(metadata, { order_id: "inv-uuid-123" });
  assert.deepEqual(Object.keys(metadata), ["order_id"]);
  assert.equal("invoice_id" in metadata, false);
  assert.equal("invoice_number" in metadata, false);
  assert.equal("source" in metadata, false);

  assert.throws(() => buildSafepaySessionMetadata("   "), /Invoice ID is required/);
});

test("extractSafepayOrderIdFromMetadata - reads order_id across documented Safepay shapes", () => {
  // Webhook / flat metadata shape
  assert.equal(
    extractSafepayOrderIdFromMetadata({ order_id: "inv-flat-1", source: "hosted" }),
    "inv-flat-1"
  );
  // Tracker concept object shape
  assert.equal(
    extractSafepayOrderIdFromMetadata({
      order_id: { token: "meta_1", key: "order_id", value: "inv-obj-2" },
    }),
    "inv-obj-2"
  );
  // Add-metadata nested wrapper shape
  assert.equal(
    extractSafepayOrderIdFromMetadata({ data: { order_id: "inv-nested-3" } }),
    "inv-nested-3"
  );
  // Nested wrapper with object value
  assert.equal(
    extractSafepayOrderIdFromMetadata({ data: { order_id: { value: "inv-nested-4" } } }),
    "inv-nested-4"
  );
  // Missing / invalid shapes
  assert.equal(extractSafepayOrderIdFromMetadata(null), null);
  assert.equal(extractSafepayOrderIdFromMetadata({}), null);
  assert.equal(extractSafepayOrderIdFromMetadata({ invoice_id: "legacy" }), null);
});

test("getSafepayCustomerCountry - returns verified ISO country codes or undefined", () => {
  assert.equal(getSafepayCustomerCountry("PKR"), "PK");
  assert.equal(getSafepayCustomerCountry("usd"), "US");
  assert.equal(getSafepayCustomerCountry("GBP"), "GB");
  assert.equal(getSafepayCustomerCountry("CAD"), "CA");
  assert.equal(getSafepayCustomerCountry("AED"), "AE");
  assert.equal(getSafepayCustomerCountry("SAR"), "SA");
  // Multi-country currency should not guess a country
  assert.equal(getSafepayCustomerCountry("EUR"), undefined);
  assert.equal(getSafepayCustomerCountry("UNKNOWN"), undefined);
  assert.equal(getSafepayCustomerCountry(null), undefined);
});
