import { NextRequest, NextResponse } from "next/server";
import { generateInvoiceFromPrompt } from "@/lib/groq";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in to generate invoices." },
        { status: 401 }
      );
    }

    // Rate limiting: 15 requests per minute per authenticated user
    const rateCheck = checkRateLimit(`ai-gen-invoice:${user.id}`, 15, 60000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please wait a minute before generating more invoices." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const prompt = body?.prompt;

    if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
      return NextResponse.json(
        { error: "A valid prompt is required." },
        { status: 400 }
      );
    }

    if (prompt.trim().length > 1000) {
      return NextResponse.json(
        { error: "Prompt is too long. Please keep descriptions under 1000 characters." },
        { status: 400 }
      );
    }

    const aiInvoice = await generateInvoiceFromPrompt(prompt.trim());

    return NextResponse.json({ success: true, data: aiInvoice });
  } catch (error: any) {
    console.error("AI Invoice Generation Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate invoice with AI." },
      { status: 500 }
    );
  }
}
