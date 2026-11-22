import Link from "next/link";
import {
  Sparkles,
  Receipt,
  CreditCard,
  BarChart3,
  Users,
  ShieldCheck,
  ArrowRight,
  Bot,
  Zap,
  CheckCircle2,
  FileSpreadsheet,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-900 text-white selection:bg-indigo-500 selection:text-white">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-900/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Receipt className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-100 to-indigo-200">
              PayPilot <span className="text-indigo-400">AI</span>
            </span>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-md shadow-indigo-500/20 hover:bg-indigo-500 transition-all"
            >
              Get Started Free
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative pt-24 pb-20 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(99,102,241,0.25),rgba(255,255,255,0))]"></div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-semibold uppercase tracking-wider mb-6 animate-pulse">
            <Sparkles className="h-3.5 w-3.5" />
            Next-Gen Autonomous Financial Platform
          </div>

          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight max-w-4xl mx-auto leading-tight">
            Invoicing & Cash Flow Built for the{" "}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 via-purple-300 to-pink-400">
              Modern Freelancer
            </span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Create professional invoices in seconds using natural language AI, accept instant payments via PayPal Sandbox, and query your real-time financial health through an intelligent Copilot.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/signup"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-8 py-3.5 text-base font-semibold text-white shadow-xl shadow-indigo-600/30 hover:bg-indigo-500 transition-all"
            >
              Start Invoicing in 30 Seconds
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-8 py-3.5 text-base font-semibold text-slate-200 hover:bg-slate-700/80 hover:text-white transition-all"
            >
              Open Live Dashboard
            </Link>
          </div>

          {/* Social Proof Badges */}
          <div className="mt-12 flex flex-wrap items-center justify-center gap-8 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Real-Time Supabase Sync</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Direct PayPal API Checkout</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Groq Llama-3 AI Engine</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>PDF Invoices with 1-Click Export</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Features */}
      <section className="py-20 border-t border-slate-800/80 bg-slate-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs uppercase font-bold tracking-widest text-indigo-400">
              Core Capabilities
            </h2>
            <p className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Everything you need to get paid faster and manage finances effortlessly
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {/* Feature 1 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-6">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Natural Language AI Invoicing</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Describe your project: <em>"Bill Alex $1,800 for 30 hours of UI design at $60/hr due in 14 days"</em>. Groq AI parses line items, calculates taxes, and builds the invoice instantly.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-6">
                <CreditCard className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">PayPal Sandbox Integration</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Clients receive a public payment link. Orders are captured and verified server-side with zero simulation, updating invoice records in real-time.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-6">
                <BarChart3 className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Grounded AI Financial Assistant</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Ask questions like: <em>"Which clients have unpaid invoices?"</em> or <em>"What is my revenue this month?"</em>. The AI answers strictly from your Supabase records.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-6">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Print-Ready PDF Generation</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Generate polished, branded PDF invoices with customized business metadata, line items, taxes, discounts, and payment terms using jsPDF.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-6">
                <Users className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Complete Customer CRM</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Maintain client directories, billing contacts, transaction histories, and private notes. Everything is synchronized with PostgreSQL RLS security.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-8 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all">
              <div className="h-12 w-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 mb-6">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Enterprise-Grade Security</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Strict Row Level Security ensures users only ever access their own financial records. All PayPal and Groq secrets remain securely server-side.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section className="py-20 border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs uppercase font-bold tracking-widest text-indigo-400">
              Workflow
            </h2>
            <p className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-white">
              From verbal agreement to money in your account in 3 steps
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
            <div className="rounded-2xl border border-slate-800 bg-slate-800/20 p-8 text-center">
              <div className="h-12 w-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto text-lg font-bold mb-6">
                1
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Prompt the AI Engine</h3>
              <p className="text-sm text-slate-400">
                Type what you worked on and your agreed rate. PayPilot AI extracts quantities, rates, customer details, and creates an editable draft.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/20 p-8 text-center">
              <div className="h-12 w-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto text-lg font-bold mb-6">
                2
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Share Link or Send PDF</h3>
              <p className="text-sm text-slate-400">
                Share a secure public link or download a print-ready PDF invoice directly to your device for immediate delivery.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-800/20 p-8 text-center">
              <div className="h-12 w-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto text-lg font-bold mb-6">
                3
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Get Paid via PayPal</h3>
              <p className="text-sm text-slate-400">
                Clients pay directly via PayPal. Funds are captured server-side and your invoice automatically transitions to "Paid".
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-gradient-to-b from-slate-900 to-indigo-950/40 border-t border-slate-800">
        <div className="max-w-4xl mx-auto px-4 text-center">
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Stop Chasing Payments. Automate with PayPilot AI.
          </h2>
          <p className="mt-4 text-lg text-slate-300">
            Join independent consultants and freelancers taking control of their cash flow today.
          </p>
          <div className="mt-8 flex justify-center">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-8 py-4 text-base font-semibold text-white shadow-xl shadow-indigo-600/30 hover:bg-indigo-500 transition-all"
            >
              Get Started Now - It's Free
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Receipt className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-slate-200">PayPilot AI</span>
          </div>
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} PayPilot AI. All rights reserved. Built with Next.js, Supabase, Groq & PayPal.
          </p>
        </div>
      </footer>
    </div>
  );
}
