import test from "node:test";
import assert from "node:assert/strict";

import { checkRateLimit } from "../lib/rate-limit.ts";

function sanitizeRedirectUrl(nextParam) {
  if (
    nextParam &&
    nextParam.startsWith("/") &&
    !nextParam.startsWith("//") &&
    !nextParam.startsWith("/\\")
  ) {
    return nextParam;
  }
  return "/dashboard";
}

function validateShareToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return false;
  const token = rawToken.trim();
  if (token.length < 16) return false;
  return /^[a-zA-Z0-9_-]+$/.test(token);
}

test("sanitizeRedirectUrl - allows safe relative routes", () => {
  assert.equal(sanitizeRedirectUrl("/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectUrl("/settings"), "/settings");
  assert.equal(sanitizeRedirectUrl("/invoices/123"), "/invoices/123");
});

test("sanitizeRedirectUrl - prevents open redirect attacks", () => {
  // Protocol-relative attacks
  assert.equal(sanitizeRedirectUrl("//attacker.com"), "/dashboard");
  assert.equal(sanitizeRedirectUrl("//google.com/malicious"), "/dashboard");

  // Backslash variations
  assert.equal(sanitizeRedirectUrl("/\\attacker.com"), "/dashboard");

  // Absolute URLs
  assert.equal(sanitizeRedirectUrl("https://evil.com"), "/dashboard");
  assert.equal(sanitizeRedirectUrl("javascript:alert(1)"), "/dashboard");

  // Null or undefined
  assert.equal(sanitizeRedirectUrl(null), "/dashboard");
  assert.equal(sanitizeRedirectUrl(""), "/dashboard");
});

test("validateShareToken - accepts valid secure share tokens", () => {
  assert.equal(validateShareToken("a1b2c3d4e5f67890abcdef1234567890"), true);
  assert.equal(validateShareToken("token-1234567890abcdef"), true);
});

test("validateShareToken - rejects short or injection tokens", () => {
  assert.equal(validateShareToken("short"), false);
  assert.equal(validateShareToken(""), false);
  assert.equal(validateShareToken(null), false);
  assert.equal(validateShareToken("token' OR '1'='1"), false);
  assert.equal(validateShareToken("<script>alert(1)</script>"), false);
});

test("checkRateLimit - enforces max requests within sliding window", () => {
  const testId = `user-test-${Date.now()}`;

  // Allow up to 3 requests
  assert.equal(checkRateLimit(testId, 3, 5000).allowed, true);
  assert.equal(checkRateLimit(testId, 3, 5000).allowed, true);
  assert.equal(checkRateLimit(testId, 3, 5000).allowed, true);

  // 4th request must be rejected
  const rejected = checkRateLimit(testId, 3, 5000);
  assert.equal(rejected.allowed, false);
  assert.equal(rejected.remaining, 0);
});
