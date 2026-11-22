import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, currency: string = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `$${(Number(amount) || 0).toFixed(2)}`;
  }
}

export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return "-";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return String(dateString);
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return String(dateString);
  }
}

/**
 * Calculates invoice financial totals using integer cents arithmetic
 * to strictly prevent floating-point inaccuracies.
 */
export function calculateInvoiceTotals(
  items: Array<{ quantity: number; unit_price: number }>,
  taxRatePercent: number = 0,
  discountAmount: number = 0
) {
  // 1. Calculate line items in cents
  let subtotalCents = 0;

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPriceCents = Math.round((Number(item.unit_price) || 0) * 100);
    const lineTotalCents = Math.round(qty * unitPriceCents);
    subtotalCents += lineTotalCents;
  }

  // 2. Calculate tax in cents
  const cleanTaxRate = Math.max(0, Math.min(100, Number(taxRatePercent) || 0));
  const taxCents = Math.round((subtotalCents * cleanTaxRate) / 100);

  // 3. Calculate discount in cents
  const cleanDiscountCents = Math.max(0, Math.round((Number(discountAmount) || 0) * 100));

  // 4. Calculate total in cents (minimum 0)
  const totalCents = Math.max(0, subtotalCents + taxCents - cleanDiscountCents);

  return {
    subtotal: subtotalCents / 100,
    taxAmount: taxCents / 100,
    discountAmount: cleanDiscountCents / 100,
    total: totalCents / 100,
  };
}
