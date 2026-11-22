import test from "node:test";
import assert from "node:assert/strict";

/**
 * Unit tests replicating the server-side PayPal order and capture verification rules.
 */

function verifyPaymentMatch(
  capturedAmount,
  expectedAmount,
  capturedCurrency,
  expectedCurrency
) {
  const amountDiff = Math.abs(capturedAmount - expectedAmount);
  if (amountDiff > 0.01) {
    throw new Error(
      `Captured amount mismatch: captured ${capturedAmount}, expected ${expectedAmount}`
    );
  }

  if (capturedCurrency.toUpperCase() !== expectedCurrency.toUpperCase()) {
    throw new Error(
      `Currency mismatch: captured ${capturedCurrency}, expected ${expectedCurrency}`
    );
  }

  return true;
}

function verifyInvoiceStatusForPayment(status) {
  if (status === "paid") {
    throw new Error("This invoice has already been paid in full.");
  }
  if (status === "cancelled") {
    throw new Error("This invoice has been cancelled.");
  }
  return true;
}

function verifyPayPalBoundTargetInvoice(clientInvoiceId, paypalBoundId) {
  if (clientInvoiceId && paypalBoundId && clientInvoiceId !== paypalBoundId) {
    throw new Error("Security mismatch: Client invoice ID does not match PayPal server-bound ID.");
  }
  return paypalBoundId || clientInvoiceId;
}

test("verifyPaymentMatch - accepts matching amounts and currencies", () => {
  assert.equal(verifyPaymentMatch(150.0, 150.0, "USD", "USD"), true);
  assert.equal(verifyPaymentMatch(99.99, 99.99, "usd", "USD"), true);
  // Micro-difference within rounding tolerance
  assert.equal(verifyPaymentMatch(100.004, 100.0, "EUR", "eur"), true);
});

test("verifyPaymentMatch - rejects underpayment and overpayment", () => {
  assert.throws(
    () => verifyPaymentMatch(0.01, 500.0, "USD", "USD"),
    /Captured amount mismatch/
  );
  assert.throws(
    () => verifyPaymentMatch(505.0, 500.0, "USD", "USD"),
    /Captured amount mismatch/
  );
});

test("verifyPaymentMatch - rejects mismatched currencies", () => {
  assert.throws(
    () => verifyPaymentMatch(100.0, 100.0, "EUR", "USD"),
    /Currency mismatch/
  );
});

test("verifyInvoiceStatusForPayment - rejects already paid or cancelled invoices", () => {
  assert.throws(
    () => verifyInvoiceStatusForPayment("paid"),
    /already been paid/
  );
  assert.throws(
    () => verifyInvoiceStatusForPayment("cancelled"),
    /has been cancelled/
  );
  assert.equal(verifyInvoiceStatusForPayment("pending"), true);
  assert.equal(verifyInvoiceStatusForPayment("sent"), true);
  assert.equal(verifyInvoiceStatusForPayment("draft"), true);
});

test("verifyPayPalBoundTargetInvoice - prevents client invoice spoofing", () => {
  const safeId = "inv-real-uuid-123";
  const spoofedId = "inv-attacker-uuid-999";

  // When client passes matching or no invoiceId, accepts server-bound ID
  assert.equal(verifyPayPalBoundTargetInvoice(safeId, safeId), safeId);
  assert.equal(verifyPayPalBoundTargetInvoice(undefined, safeId), safeId);

  // When client attempts to claim payment for a different invoice
  assert.throws(
    () => verifyPayPalBoundTargetInvoice(spoofedId, safeId),
    /Security mismatch/
  );
});
