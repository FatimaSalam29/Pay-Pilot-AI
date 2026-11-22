import type { AIGeneratedInvoice } from "../types";

const GROQ_API_KEY = process.env.AI_API_KEY || "";
const GROQ_BASE_URL = process.env.AI_BASE_URL || "https://api.groq.com/openai/v1";
const GROQ_MODEL = process.env.AI_MODEL || "openai/gpt-oss-120b";

/**
 * Strict validator for AI generated invoice payload.
 * Guarantees that all fields conform to safe types, bounds, and defaults.
 */
export function validateAndSanitizeAIInvoice(raw: any): AIGeneratedInvoice {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid AI output: Expected a JSON object.");
  }

  // Sanitize text fields
  const customerName =
    typeof raw.customerName === "string" && raw.customerName.trim()
      ? raw.customerName.trim().slice(0, 100)
      : undefined;

  const customerEmail =
    typeof raw.customerEmail === "string" && raw.customerEmail.includes("@")
      ? raw.customerEmail.trim().toLowerCase().slice(0, 100)
      : undefined;

  const customerBusiness =
    typeof raw.customerBusiness === "string" && raw.customerBusiness.trim()
      ? raw.customerBusiness.trim().slice(0, 100)
      : undefined;

  const notes =
    typeof raw.notes === "string" && raw.notes.trim()
      ? raw.notes.trim().slice(0, 500)
      : undefined;

  // Currency
  let currency = "USD";
  if (typeof raw.currency === "string" && raw.currency.trim()) {
    const cleanCur = raw.currency.trim().toUpperCase();
    if (["USD", "EUR", "GBP", "CAD", "AUD"].includes(cleanCur)) {
      currency = cleanCur;
    }
  }

  // Due date (days)
  let dueDateDays = 14;
  if (typeof raw.dueDateDays === "number" && !isNaN(raw.dueDateDays)) {
    dueDateDays = Math.max(1, Math.min(365, Math.round(raw.dueDateDays)));
  }

  // Tax rate (0 - 100)
  let taxRate = 0;
  if (typeof raw.taxRate === "number" && !isNaN(raw.taxRate)) {
    taxRate = Math.max(0, Math.min(100, Number(raw.taxRate.toFixed(2))));
  }

  // Discount amount (>= 0)
  let discountAmount = 0;
  if (typeof raw.discountAmount === "number" && !isNaN(raw.discountAmount)) {
    discountAmount = Math.max(0, Number(raw.discountAmount.toFixed(2)));
  }

  // Items validation
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: Array<{ description: string; quantity: number; unitPrice: number }> = [];

  for (const it of rawItems) {
    if (!it || typeof it !== "object") continue;
    const desc =
      typeof it.description === "string" && it.description.trim()
        ? it.description.trim().slice(0, 200)
        : "Professional Services";

    const qty = Math.max(0.01, Math.min(100000, Number(it.quantity) || 1));
    const price = Math.max(0, Math.min(10000000, Number(it.unitPrice) || 0));

    items.push({
      description: desc,
      quantity: Number(qty.toFixed(2)),
      unitPrice: Number(price.toFixed(2)),
    });
  }

  if (items.length === 0) {
    items.push({
      description: "Consulting / Professional Services",
      quantity: 1,
      unitPrice: 100,
    });
  }

  return {
    customerName,
    customerEmail,
    customerBusiness,
    dueDateDays,
    taxRate,
    discountAmount,
    notes,
    currency,
    items,
  };
}

/**
 * Generate structured invoice draft from natural language prompt
 */
export async function generateInvoiceFromPrompt(prompt: string): Promise<AIGeneratedInvoice> {
  if (!GROQ_API_KEY) {
    throw new Error(
      "AI_API_KEY is not configured in the server environment. Please set it in .env.local"
    );
  }

  const systemPrompt = `You are PayPilot AI's specialized financial parser.
Your task is to parse a user's natural language invoice request into a clean, valid, structured JSON object.
Extract all customer details, line items (description, quantity, unit price), due date, tax, and notes.

You MUST respond ONLY with a raw, valid JSON object matching this schema:
{
  "customerName": string,
  "customerEmail": string,
  "customerBusiness": string,
  "dueDateDays": number (days from today, default 14),
  "items": [
    {
      "description": string,
      "quantity": number,
      "unitPrice": number
    }
  ],
  "taxRate": number (0-100),
  "discountAmount": number,
  "notes": string,
  "currency": "USD" | "EUR" | "GBP" | "CAD" | "AUD"
}

If any detail is omitted, provide reasonable defaults (currency: "USD", dueDateDays: 14, taxRate: 0, discountAmount: 0).
The items array must have at least one valid item with positive quantity and unit price.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout

  try {
    const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        temperature: 0.1,
        response_format: { type: "json_object" },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("Groq AI rate limit reached. Please wait a few moments and try again.");
      }
      if (response.status === 401) {
        throw new Error("Invalid Groq API key. Please check AI_API_KEY in .env.local.");
      }
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(`Groq AI API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const rawContent = data.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new Error("AI generated an empty response. Please provide more invoice details.");
    }

    let cleaned = rawContent.trim();
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\s*/, "").replace(/```$/, "");
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```\s*/, "").replace(/```$/, "");
    }

    const parsedJson = JSON.parse(cleaned.trim());
    return validateAndSanitizeAIInvoice(parsedJson);
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("AI invoice generation request timed out after 25 seconds.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Answer financial Q&A grounded strictly in user's real Supabase database records
 */
export async function askFinancialAssistant(
  userQuery: string,
  financialContext: {
    totalRevenue: number;
    paidInvoicesCount: number;
    pendingInvoicesCount: number;
    overdueInvoicesCount: number;
    totalCustomersCount: number;
    customers: Array<{ name: string; email: string; business?: string }>;
    invoices: Array<{
      invoice_number: string;
      customer_name?: string;
      total_amount: number;
      status: string;
      due_date: string;
    }>;
    recentPayments: Array<{
      amount: number;
      date: string;
      customer?: string;
      payer_email?: string;
    }>;
  }
): Promise<string> {
  if (!GROQ_API_KEY) {
    throw new Error(
      "AI_API_KEY is not configured in the server environment. Please set it in .env.local"
    );
  }

  const systemPrompt = `You are PayPilot AI's Financial Assistant.
You have access to the authenticated user's real-time financial database records provided below:

REAL FINANCIAL CONTEXT:
${JSON.stringify(financialContext, null, 2)}

STRICT RULES:
1. ONLY answer based on the real financial context provided above.
2. NEVER invent, hallucinate, or extrapolate financial figures.
3. If information is not in the context (e.g. expenses, taxes from previous years, or unrecorded customers), clearly state: "I don't have records for that in your account."
4. Format dollar amounts clearly (e.g. $1,250.00).
5. Be concise, professional, insightful, and helpful. Highlight actionable tips when overdue invoices or pending amounts are present.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout

  try {
    const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userQuery },
        ],
        temperature: 0.2,
        max_tokens: 800,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("Groq AI rate limit reached. Please wait a few moments and try again.");
      }
      if (response.status === 401) {
        throw new Error("Invalid Groq API key. Please check AI_API_KEY in .env.local.");
      }
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(`Groq AI Assistant API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content || "No response received from financial assistant.";
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("AI financial inquiry timed out after 25 seconds.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
