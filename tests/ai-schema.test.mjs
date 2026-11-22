import test from "node:test";
import assert from "node:assert/strict";

import { validateAndSanitizeAIInvoice } from "../lib/groq.ts";

test("validateAndSanitizeAIInvoice - parses and sanitizes clean valid input", () => {
  const input = {
    customerName: " Acme Corp ",
    customerEmail: "BILLING@ACME.COM",
    customerBusiness: "Acme Industries",
    dueDateDays: 30,
    items: [
      { description: "Web Development", quantity: 10, unitPrice: 150 },
      { description: "Cloud Hosting Setup", quantity: 1, unitPrice: 500 },
    ],
    taxRate: 8.5,
    discountAmount: 100,
    notes: "Thanks for choosing us",
    currency: "USD",
  };

  const result = validateAndSanitizeAIInvoice(input);

  assert.equal(result.customerName, "Acme Corp");
  assert.equal(result.customerEmail, "billing@acme.com");
  assert.equal(result.dueDateDays, 30);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].quantity, 10);
  assert.equal(result.items[0].unitPrice, 150);
  assert.equal(result.taxRate, 8.5);
  assert.equal(result.discountAmount, 100);
  assert.equal(result.currency, "USD");
});

test("validateAndSanitizeAIInvoice - handles empty items with fallback service item", () => {
  const input = {
    customerName: "Jane Doe",
    items: [],
  };

  const result = validateAndSanitizeAIInvoice(input);

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].description, "Consulting / Professional Services");
  assert.equal(result.items[0].quantity, 1);
  assert.equal(result.items[0].unitPrice, 100);
});

test("validateAndSanitizeAIInvoice - clamps negative or invalid numbers", () => {
  const input = {
    dueDateDays: -5,
    taxRate: 150, // Should clamp to max 100
    discountAmount: -20, // Should clamp to 0
    items: [
      { description: "Test", quantity: -10, unitPrice: -50 },
    ],
  };

  const result = validateAndSanitizeAIInvoice(input);

  assert.equal(result.dueDateDays, 1); // clamped to min 1
  assert.equal(result.taxRate, 100); // clamped to max 100
  assert.equal(result.discountAmount, 0); // clamped to min 0
  assert.equal(result.items[0].quantity, 0.01); // min positive quantity
  assert.equal(result.items[0].unitPrice, 0); // min positive price
});

test("validateAndSanitizeAIInvoice - throws error when input is null or non-object", () => {
  assert.throws(() => validateAndSanitizeAIInvoice(null), {
    message: /Invalid AI output/,
  });
  assert.throws(() => validateAndSanitizeAIInvoice("not an object"), {
    message: /Invalid AI output/,
  });
});
