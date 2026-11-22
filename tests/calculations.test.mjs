import test from "node:test";
import assert from "node:assert/strict";

// Import calculation logic directly from TypeScript file
import { calculateInvoiceTotals, formatCurrency, formatDate } from "../lib/utils.ts";

test("calculateInvoiceTotals - accurately computes subtotal for standard items", () => {
  const items = [
    { quantity: 2, unit_price: 100 },
    { quantity: 3, unit_price: 50 },
  ];
  const result = calculateInvoiceTotals(items, 0, 0);

  assert.equal(result.subtotal, 350.0);
  assert.equal(result.taxAmount, 0.0);
  assert.equal(result.discountAmount, 0.0);
  assert.equal(result.total, 350.0);
});

test("calculateInvoiceTotals - prevents floating-point rounding errors on decimal cents", () => {
  const items = [
    { quantity: 3, unit_price: 19.99 }, // 59.97
    { quantity: 1, unit_price: 0.1 },
    { quantity: 1, unit_price: 0.2 },   // 0.1 + 0.2 in JS float is 0.30000000000000004
  ];
  const result = calculateInvoiceTotals(items, 10, 0);

  // Subtotal = 59.97 + 0.10 + 0.20 = 60.27
  assert.equal(result.subtotal, 60.27);
  // Tax (10% of 60.27 = 6.027 => rounded to 6.03)
  assert.equal(result.taxAmount, 6.03);
  // Total = 60.27 + 6.03 = 66.30
  assert.equal(result.total, 66.3);
});

test("calculateInvoiceTotals - applies discounts correctly without dropping below zero", () => {
  const items = [{ quantity: 1, unit_price: 100 }];

  // Standard discount
  const res1 = calculateInvoiceTotals(items, 0, 25);
  assert.equal(res1.subtotal, 100);
  assert.equal(res1.discountAmount, 25);
  assert.equal(res1.total, 75);

  // Discount exceeding total clamps to 0
  const res2 = calculateInvoiceTotals(items, 0, 150);
  assert.equal(res2.subtotal, 100);
  assert.equal(res2.discountAmount, 150);
  assert.equal(res2.total, 0);
});

test("calculateInvoiceTotals - handles empty or zero items gracefully", () => {
  const res = calculateInvoiceTotals([], 10, 5);
  assert.equal(res.subtotal, 0);
  assert.equal(res.taxAmount, 0);
  assert.equal(res.discountAmount, 5);
  assert.equal(res.total, 0);
});

test("formatCurrency - formats USD correctly", () => {
  assert.equal(formatCurrency(1250.5, "USD"), "$1,250.50");
  assert.equal(formatCurrency(0, "USD"), "$0.00");
});

test("formatDate - formats ISO string to localized short date", () => {
  const formatted = formatDate("2026-11-17T00:00:00Z");
  assert.ok(formatted.includes("2026"));
  assert.ok(formatted.includes("Nov") || formatted.includes("11"));
});
