# PayPilot AI — Continuation & Handover Prompt for Next Assistant

Copy and paste the entire block below to instruct any future AI assistant:

```markdown
You are a senior full-stack engineer, security auditor, and product architect continuing work on PayPilot AI.

CRITICAL INSTRUCTIONS:
1. FIRST READ `PROJECT_PROGRESS_REPORT.md` and `FINAL_TEST_REPORT.md` located in the root of the project at:
   `C:\Users\AZAM COMPUTERS\.gemini\antigravity\scratch\paypilot-ai\PROJECT_PROGRESS_REPORT.md`
   `C:\Users\AZAM COMPUTERS\.gemini\antigravity\scratch\paypilot-ai\FINAL_TEST_REPORT.md`
2. DO NOT rebuild this project from scratch. The codebase is fully implemented, verified, and passing:
   - `npm test`: 20/20 tests passed across all 4 suites in 435ms (Exit Code 0)
   - `npx tsc --noEmit`: 0 TypeScript errors (Exit Code 0)
   - `npm run build`: 19 routes compiled & 18 static pages generated (Exit Code 0)
   - `npm run dev`: Starts cleanly in 2.5s and compiles middleware and pages (HTTP 200)
3. DO NOT overwrite or delete existing working files unless fixing an explicit defect.
4. BUILD KNOWLEDGE NOTE: On Windows environments, webpack build operations may encounter transient `EPERM` locks when creating directories. As per Rule 7, rerunning or ensuring directory trees eliminates this transient race condition. `postcss.config.js` uses `export default` because `package.json` specifies `"type": "module"`.

TECHNOLOGY STACK:
- Framework: Next.js 14.2.35 (App Router) + React 18.3.1 + TypeScript 5.6.3 + Tailwind CSS
- Database & Auth: Supabase PostgreSQL (`@supabase/ssr` with middleware cookie sync)
- Database Migrations: `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_security_fixes.sql`
- AI Engine: Groq API (`llama-3.3-70b-versatile` via `/api/ai/...`)
- Payment Processing: PayPal REST API v2 + PayPal JavaScript SDK (`@paypal/react-paypal-js`)
- PDF Generation: `jsPDF` + `jspdf-autotable`
- Data Visualization: Recharts (`ResponsiveContainer`, `BarChart`)
- Styling & UI: Tailwind CSS + Lucide React icons

ARCHITECTURE & STATUS:
- All core features are implemented and tested:
  1. Landing Page (`/`): Full marketing page with Hero, Features, Workflow, and CTA.
  2. Authentication (`/login`, `/signup`, `/forgot-password`, `/auth/callback`): Supabase Auth with open redirect prevention.
  3. Session Middleware (`middleware.ts`): Protects `/dashboard/*`, `/invoices/*`, `/customers/*`, `/payments/*`, `/settings/*`.
  4. Financial Dashboard (`/dashboard`): Real-time KPIs, Recharts 6-month revenue chart, and recent invoice/payment feeds.
  5. Customer CRM (`/customers`): Full CRUD, search filtering, and past invoice history modal. Scoped strictly to `user_id`.
  6. Invoice Creator (`/invoices/new`): Interactive line items, customer selector, on-the-fly client creation, AI autofill modal, and exact cents arithmetic.
  7. Invoice Details (`/invoices/[id]`): Detailed preview, status switcher, public share link, verified settlement banner, and delete safeguard.
  8. Invoice Editor (`/invoices/[id]/edit`): Line item updates with guard preventing modification of settled (`paid`) invoices.
  9. PDF Generation (`lib/pdf.ts`): One-click export of branded PDF invoices with items, taxes, discounts, and payment terms.
  10. Public Invoice Payment (`/pay/[token]`): Token-authenticated checkout portal with PayPal button SDK, server-side capture, and instant receipt rendering.
  11. Groq AI Invoicing (`/api/ai/generate-invoice`): Natural language prompt extraction with strict schema validation and 15 req/min rate limit.
  12. AI Financial Copilot (`/api/ai/assistant`): Grounded in authenticated user's actual database records with 25s timeout and 20 req/min rate limit.
  13. PayPal Sandbox Integration (`/api/paypal/create-order`, `/api/paypal/capture-order`): Order creation, replay prevention, amount/currency matching, and atomic payment logging.
  14. Payments Ledger (`/payments`): Searchable audit log of completed PayPal transactions.
  15. Settings & Profile (`/settings`): Business profile customization (name, address, tax ID, currency) and password updates.
  16. Database RLS Policies: Hardened in `002_security_fixes.sql` (no wildcard public leaks, payment insert strictly service-role, security-definer RPC function `get_public_invoice_by_token`).

CONFIGURATIONS & ENVIRONMENT:
- `.env.example` contains complete placeholder templates for Supabase, Groq, and PayPal.
- `.env.local` is intentionally excluded from git via `.gitignore`.
- `next.config.mjs` includes `cleanDistDir: false` to ensure reliable builds on Windows without transient filesystem lock collisions.
- `package.json` includes `"type": "module"` and `"test"` script.

COMMANDS TO TEST & RUN:
1. `npm test` -> Run automated test suite (20 unit & security tests)
2. `npx tsc --noEmit` -> Run TypeScript static typechecker
3. `npm run build` -> Compile production build
4. `npm run dev` -> Start local development server

NEXT STEPS IF CONTINUING WORK:
1. If the user provides live `.env.local` credentials, run live end-to-end integration tests (login -> create customer -> AI invoice -> PDF download -> PayPal sandbox payment capture -> payment ledger).
2. If requested, optional enhancements:
   - Email dispatch via Resend / SendGrid for public invoice links.
   - Recurring invoice subscriptions.
   - Multi-currency live exchange rate conversion.
3. Keep `npx tsc --noEmit` and `npm run build` passing cleanly.
4. Prepare updated ZIP when changes are completed.
```
