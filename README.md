# PayPilot AI — Autonomous Invoicing & Financial Copilot

PayPilot AI is a production-grade, AI-powered invoicing and payment management platform engineered specifically for freelancers, independent consultants, creative professionals, and small businesses. It streamlines the financial lifecycle: automated client CRM, intelligent AI invoice generation from natural language descriptions, high-fidelity PDF exports, public invoice checkout pages with verified PayPal payments, and an interactive AI financial assistant grounded in real-time Supabase records.

---

## 🌟 Key Features

### 1. Natural Language AI Invoice Generator (Groq API)
- Transform rough conversational descriptions (e.g. *"Invoice John for 20 hours of web development at $45/hr due in 15 days"*) into structured, validated invoice items.
- Automatically calculates subtotal, taxes, discounts, and due dates.
- Instant draft preview with user confirmation prior to saving.

### 2. Grounded AI Financial Assistant
- In-dashboard AI copilot with direct context from your live financial records.
- Ask questions like:
  - *"How much revenue did I earn this month?"*
  - *"Which clients have overdue balances?"*
  - *"Who are my top-paying customers?"*
- Grounded strictly in authenticated user database records—never hallucinates financial numbers.

### 3. Genuine PayPal Sandbox & Production Checkout
- Customers receive clean, branded public invoice links (`/pay/[token]`).
- Server-side order creation (`/api/paypal/create-order`) and server-side capture (`/api/paypal/capture-order`).
- Prevents double charges, validates capture status before marking invoices as **Paid**, and records full transaction metadata in the `payments` ledger.

### 4. Professional PDF Generation
- One-click print-ready PDF invoices generated via `jsPDF` and `jspdf-autotable`.
- Includes customized business profile, tax ID, customer billing info, clean line item tables, notes, and payment terms.

### 5. Client & Customer Management (CRM)
- Complete customer CRUD: add, edit, delete, and search clients.
- View customer transaction history and uncollected balances.

### 6. Dynamic Financial Analytics Dashboard
- Real-time KPIs: Total Revenue, Paid Invoices, Pending Invoices, Overdue Invoices, Active Customers.
- Interactive monthly revenue chart powered by `recharts`.
- Recent invoices and live payments feed.

### 7. Supabase PostgreSQL & Row Level Security (RLS)
- 5 normalized tables: `profiles`, `customers`, `invoices`, `invoice_items`, `payments`.
- Strict RLS ensures users access only their own data (`auth.uid() = user_id`).
- Secure public policy allowing clients to view and settle invoices exclusively via unguessable 32-character hex tokens.

---

## 🛠️ Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 14 (App Router) + TypeScript |
| **Styling** | Tailwind CSS + shadcn/ui design patterns |
| **Icons** | Lucide React |
| **Database & Auth** | Supabase PostgreSQL + Supabase SSR Auth (`@supabase/ssr`) |
| **AI LLM Engine** | Groq API (OpenAI-compatible client with `llama-3.3-70b-versatile`) |
| **Payments** | PayPal REST API v2 + PayPal JavaScript SDK (`@paypal/react-paypal-js`) |
| **PDF Generation** | jsPDF + jsPDF-AutoTable |
| **Data Visualization** | Recharts |
| **Deployment Target** | Vercel (Edge / Serverless Node.js compatible) |

---

## 📁 Project Directory Structure

```text
paypilot-ai/
├── app/
│   ├── api/
│   │   ├── ai/
│   │   │   ├── assistant/route.ts        # AI Financial Copilot endpoint
│   │   │   └── generate-invoice/route.ts # AI Invoice generator endpoint
│   │   ├── invoices/public/[token]/      # Public invoice details endpoint
│   │   └── paypal/
│   │       ├── capture-order/route.ts    # Server-side PayPal capture & verification
│   │       └── create-order/route.ts     # Server-side PayPal order generation
│   ├── auth/callback/route.ts            # Supabase Auth code exchange
│   ├── customers/page.tsx                # Customer CRM module
│   ├── dashboard/page.tsx                # Financial Dashboard & KPI telemetry
│   ├── forgot-password/page.tsx          # Password recovery
│   ├── invoices/
│   │   ├── [id]/page.tsx                 # Detailed invoice view & actions
│   │   ├── new/page.tsx                  # Manual + AI-assisted invoice creator
│   │   └── page.tsx                      # Invoices listing, filters, search
│   ├── login/page.tsx                    # User authentication login
│   ├── pay/[token]/page.tsx              # Public client checkout & payment portal
│   ├── payments/page.tsx                 # Payment audit ledger
│   ├── settings/page.tsx                 # User profile & business information
│   ├── signup/page.tsx                   # User registration
│   ├── globals.css                       # Tailwind CSS global stylesheet
│   ├── layout.tsx                        # Global root layout
│   └── page.tsx                          # High-converting SaaS landing page
├── components/
│   ├── ui/                               # Reusable atomic UI components (Button, Input, Card, Modal, Badge)
│   ├── ai-assistant-drawer.tsx           # Floating AI financial assistant drawer
│   ├── ai-invoice-modal.tsx              # AI natural language invoice creation modal
│   ├── dashboard-shell.tsx               # Master authenticated shell layout
│   ├── navbar.tsx                        # App header with profile dropdown
│   └── sidebar.tsx                       # Responsive application sidebar
├── lib/
│   ├── groq.ts                           # Groq API client functions
│   ├── paypal.ts                         # PayPal REST API v2 helpers
│   ├── pdf.ts                            # jsPDF invoice generator
│   ├── supabase/                         # Supabase browser, server, and middleware clients
│   └── utils.ts                          # Currency, date, and math calculations
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql        # Complete PostgreSQL schema, triggers, and RLS
├── types/
│   └── index.ts                          # Comprehensive TypeScript interfaces
├── .env.example                          # Environment variable template
├── next.config.mjs                       # Next.js configuration
├── package.json                          # Dependencies and scripts
├── postcss.config.js                     # PostCSS config
├── tailwind.config.ts                    # Tailwind CSS configuration
└── tsconfig.json                         # TypeScript compiler configuration
```

---

## 🚀 Quickstart & Setup Guide

### 1. Prerequisites
- Node.js 18.x, 20.x, or 22.x
- npm, pnpm, or yarn
- A free [Supabase](https://supabase.com) account
- A free [Groq Cloud](https://console.groq.com) account
- A free [PayPal Developer](https://developer.paypal.com) account

---

### 2. Installation
Clone the repository and install dependencies:

```bash
cd paypilot-ai
npm install
```

---

### 3. Environment Variables Configuration
Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Populate `.env.local` with your credentials:

```ini
# Supabase PostgreSQL & Auth
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# AI Configuration (Groq / OpenAI-compatible endpoint)
AI_API_KEY=gsk_your_groq_api_key_here
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=llama-3.3-70b-versatile

# PayPal Developer API & Sandbox
NEXT_PUBLIC_PAYPAL_CLIENT_ID=your_paypal_sandbox_client_id
PAYPAL_CLIENT_ID=your_paypal_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_paypal_sandbox_client_secret
PAYPAL_ENVIRONMENT=sandbox

# Base URL
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

---

### 4. Supabase Database Setup
1. Log in to your [Supabase Dashboard](https://supabase.com/dashboard) and create a new project.
2. Navigate to the **SQL Editor** in the left sidebar.
3. Open `supabase/migrations/001_initial_schema.sql` from this repository.
4. Copy the entire SQL content, paste it into the Supabase SQL Editor, and click **Run**.
5. Open `supabase/migrations/002_security_fixes.sql` from this repository, paste it into the SQL Editor, and click **Run**.
6. This sets up:
   - `profiles`, `customers`, `invoices`, `invoice_items`, `payments` tables
   - Auto-updating `updated_at` triggers
   - User profile auto-creation trigger on user signup (`auth.users`)
   - Strict Row Level Security (RLS) policies for user data isolation
   - Hardened public invoice access via secure token RPC `get_public_invoice_by_token`
   - High-performance composite database indexes.

---

### 5. Groq API Key Setup
1. Navigate to [Groq Cloud Console](https://console.groq.com/keys).
2. Create an API key and paste it as `AI_API_KEY` in `.env.local`.

---

### 6. PayPal Sandbox Setup
1. Navigate to [PayPal Developer Portal](https://developer.paypal.com/dashboard/applications/sandbox).
2. Create a REST API app under **Sandbox**.
3. Copy the **Client ID** and **Secret** to `PAYPAL_CLIENT_ID`, `NEXT_PUBLIC_PAYPAL_CLIENT_ID`, and `PAYPAL_CLIENT_SECRET` in `.env.local`.
4. Ensure `PAYPAL_ENVIRONMENT=sandbox` during testing.

---

### 7. Run the Local Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

### 8. Run Production Build & Typecheck
```bash
# Validate TypeScript compilation
npx tsc --noEmit

# Compile production bundle
npm run build

# Start production server
npm run start
```

---

## 🔒 Security Architecture
- **Zero Client-Side Secrets**: Groq API keys, Supabase Service Role keys, and PayPal Client Secrets are handled strictly server-side in API routes.
- **Row Level Security (RLS)**: Enforced directly at the PostgreSQL layer. Authenticated users cannot read, edit, or delete another user's customers, invoices, or transactions.
- **Tamper-Proof Payments**: Invoices are never marked as paid based on frontend signals. The server captures and validates the transaction with PayPal's REST API before committing any status changes to PostgreSQL.

---

## 📄 License
MIT License. Built for modern freelancers and small business owners.
