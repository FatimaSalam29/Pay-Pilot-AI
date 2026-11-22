# PayPilot AI — Architecture & Development Plan

## 1. Executive Summary & Architecture Overview
**PayPilot AI** is an AI-powered invoicing and payment management platform engineered specifically for freelancers, independent professionals, consultants, and small business owners. It streamlines the financial lifecycle: automated client management, intelligent AI invoice creation from natural language descriptions, professional PDF generation, public invoice sharing with direct PayPal payment acceptance, real-time dashboard analytics, and an interactive AI financial assistant that queries real database records.

### Technology Stack
- **Full-Stack Framework**: Next.js 14 (App Router) + TypeScript. Technically justified over TanStack Start due to native Vercel zero-config serverless deployment, battle-tested edge/Node.js API routes (`/api/...`), and seamless integration with Supabase SSR helpers.
- **Styling & UI**: Tailwind CSS + shadcn/ui design patterns with Lucide React icons for a high-end, clean SaaS aesthetic.
- **Database**: Supabase PostgreSQL with strict Row Level Security (RLS) policies, foreign key integrity, cascaded deletes, and automated updated_at triggers.
- **Authentication**: Supabase Auth (`@supabase/ssr`) with server-side cookie management, middleware route protection, login, signup, password recovery, and profile sync.
- **AI Engine**: Groq API (OpenAI-compatible) powered by `llama-3.3-70b-versatile` or `mixtral-8x7b-32768` for sub-second structured JSON invoice extraction and conversational financial Q&A.
- **Payment Processing**: PayPal Developer API & PayPal JavaScript SDK (`@paypal/react-paypal-js`), featuring secure server-side order creation (`/api/paypal/create-order`) and server-side payment capture (`/api/paypal/capture-order`) with transactional verification.
- **PDF Generation**: jsPDF with jsPDF-AutoTable for client-side and server-ready rendering of branded, print-ready PDF invoices.
- **Charts & Metrics**: Recharts for dynamic monthly revenue, status breakdown, and cash-flow monitoring.

---

## 2. Supabase PostgreSQL Database Architecture

### Entities & Schema Design
1. **`profiles`**
   - `id` UUID PRIMARY KEY REFERENCES `auth.users(id)` ON DELETE CASCADE
   - `business_name` TEXT
   - `full_name` TEXT
   - `email` TEXT
   - `phone` TEXT
   - `address` TEXT
   - `currency` TEXT DEFAULT 'USD'
   - `tax_id` TEXT
   - `logo_url` TEXT
   - `created_at` TIMESTAMPTZ DEFAULT now()
   - `updated_at` TIMESTAMPTZ DEFAULT now()

2. **`customers`**
   - `id` UUID PRIMARY KEY DEFAULT gen_random_uuid()
   - `user_id` UUID NOT NULL REFERENCES `profiles(id)` ON DELETE CASCADE
   - `name` TEXT NOT NULL
   - `email` TEXT NOT NULL
   - `phone` TEXT
   - `business_name` TEXT
   - `billing_address` TEXT
   - `notes` TEXT
   - `created_at` TIMESTAMPTZ DEFAULT now()
   - `updated_at` TIMESTAMPTZ DEFAULT now()

3. **`invoices`**
   - `id` UUID PRIMARY KEY DEFAULT gen_random_uuid()
   - `user_id` UUID NOT NULL REFERENCES `profiles(id)` ON DELETE CASCADE
   - `customer_id` UUID REFERENCES `customers(id)` ON DELETE SET NULL
   - `invoice_number` TEXT NOT NULL
   - `issue_date` DATE NOT NULL DEFAULT CURRENT_DATE
   - `due_date` DATE NOT NULL
   - `status` TEXT NOT NULL CHECK (status IN ('draft', 'sent', 'pending', 'paid', 'overdue', 'cancelled')) DEFAULT 'draft'
   - `subtotal` NUMERIC(12, 2) NOT NULL DEFAULT 0.00
   - `tax_rate` NUMERIC(5, 2) DEFAULT 0.00
   - `tax_amount` NUMERIC(12, 2) DEFAULT 0.00
   - `discount_amount` NUMERIC(12, 2) DEFAULT 0.00
   - `total_amount` NUMERIC(12, 2) NOT NULL DEFAULT 0.00
   - `currency` TEXT NOT NULL DEFAULT 'USD'
   - `notes` TEXT
   - `terms` TEXT
   - `share_token` TEXT UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex')
   - `created_at` TIMESTAMPTZ DEFAULT now()
   - `updated_at` TIMESTAMPTZ DEFAULT now()

4. **`invoice_items`**
   - `id` UUID PRIMARY KEY DEFAULT gen_random_uuid()
   - `invoice_id` UUID NOT NULL REFERENCES `invoices(id)` ON DELETE CASCADE
   - `description` TEXT NOT NULL
   - `quantity` NUMERIC(10, 2) NOT NULL DEFAULT 1
   - `unit_price` NUMERIC(12, 2) NOT NULL DEFAULT 0.00
   - `total_price` NUMERIC(12, 2) NOT NULL DEFAULT 0.00
   - `order_index` INT NOT NULL DEFAULT 0

5. **`payments`**
   - `id` UUID PRIMARY KEY DEFAULT gen_random_uuid()
   - `user_id` UUID NOT NULL REFERENCES `profiles(id)` ON DELETE CASCADE
   - `invoice_id` UUID NOT NULL REFERENCES `invoices(id)` ON DELETE RESTRICT
   - `customer_id` UUID REFERENCES `customers(id)` ON DELETE SET NULL
   - `paypal_order_id` TEXT UNIQUE
   - `paypal_capture_id` TEXT UNIQUE
   - `amount` NUMERIC(12, 2) NOT NULL
   - `currency` TEXT NOT NULL DEFAULT 'USD'
   - `status` TEXT NOT NULL CHECK (status IN ('COMPLETED', 'PENDING', 'FAILED', 'REFUNDED')) DEFAULT 'COMPLETED'
   - `payment_method` TEXT DEFAULT 'paypal'
   - `payer_email` TEXT
   - `payer_name` TEXT
   - `raw_details` JSONB
   - `created_at` TIMESTAMPTZ DEFAULT now()

### Row Level Security (RLS) & Security Policies
- Strict RLS enabled on all 5 tables.
- Authenticated user reads/writes ONLY their own rows (`auth.uid() = user_id`).
- Special Public Policy on `invoices` and `invoice_items`: Unauthenticated read allowed ONLY when querying by `share_token` (for client payment link), preventing exposure of other user invoices or internal IDs.

---

## 3. Core Features & Implementation Details

### A. Authentication & User Profile
- Complete Supabase Auth integration using `@supabase/ssr`.
- Sign-up with automatic user profile creation via Postgres trigger.
- Login, password recovery, session persistence across cookies.
- Middleware protecting `/dashboard/*` routes and redirecting unauthenticated traffic to `/login`.

### B. Dynamic Financial Dashboard
- Computes actual real-time aggregations from Supabase:
  - Total Revenue (sum of all `payments` with status 'COMPLETED')
  - Total Paid Invoices, Pending Invoices, Overdue Invoices
  - Total Customers count
  - Visual monthly revenue chart (Recharts)
  - Recent invoices list with quick action status update
  - Recent payments feed

### C. Customer Management (CRUD)
- Modal & dedicated view for creating, editing, and archiving clients.
- Live client search and filtering.
- Client invoice history and payment timeline.

### D. Invoice Engine & PDF Generation
- Rich line-item editor with real-time reactive calculation (subtotal, percentage tax, absolute discount, total).
- Custom status badges and lifecycle management (`draft` -> `sent` -> `pending` -> `paid` / `overdue` / `cancelled`).
- One-click PDF generation using `jsPDF` + `autotable` with modern typographic layout, table borders, invoice totals, payment terms, and branding.
- Public Share Link generator with unique shareable tokens (`/pay/[token]`).

### E. AI Invoice Generator (Groq API)
- Natural language prompt ingestion (e.g., *"Bill TechCorp $2,500 for 50 hours of React Consulting at $50/hr, plus 10% tax, due in 2 weeks"*).
- Server-side route `/api/ai/generate-invoice` utilizing Groq's high-speed LLM.
- Guaranteed JSON schema response parsing with fallback validation.
- Auto-populates the interactive invoice creator for user review and approval before saving.

### F. AI Financial Assistant
- Server-side route `/api/ai/assistant` with context-grounding.
- Fetches real authenticated records (revenue, invoices, customers, payment logs).
- Feeds summarized context to Groq LLM without hallucinating figures.
- Provides crisp answers on revenue velocity, overdue bills, top clients, and cash projections.

### G. PayPal Sandbox End-to-End Payment Integration
- Server route `/api/paypal/create-order`: Validates invoice balance and generates PayPal order via PayPal REST API v2.
- Server route `/api/paypal/capture-order`: Executes capture server-side, verifies capture status, logs record in `payments`, updates invoice status to `paid`, and prevents duplicate captures.
- Customer-facing public checkout page (`/pay/[token]`) featuring PayPal JS SDK buttons, invoice summary, and instant receipt rendering.

### H. Payments Ledger
- Full audit log of all completed transactions with PayPal Order ID, Capture ID, customer name, date, and amount.
- Filter and search capabilities.

---

## 4. Execution Roadmap
1. Initialize Next.js project with TypeScript, Tailwind CSS, and essential libraries.
2. Establish database migration files (`supabase/migrations/001_initial_schema.sql`).
3. Set up Supabase client utilities (server, browser, middleware).
4. Implement UI design system components (Button, Input, Card, Modal, Table, Badge, Dropdown).
5. Build Landing Page & Auth Pages (`/login`, `/signup`, `/forgot-password`).
6. Build Dashboard layout, navigation sidebar, and real-time statistics cards.
7. Build Customer Management module.
8. Build Invoice Management module with line-item calculations, PDF export, and share links.
9. Implement AI Invoice Generator via Groq API.
10. Implement AI Financial Assistant conversational interface.
11. Implement PayPal Sandbox server endpoints & public checkout page.
12. Build Payments management ledger.
13. Perform TypeScript validation, build testing, and error handling verification.
14. Produce comprehensive `README.md`, `PROJECT_PROGRESS_REPORT.md`, and `NEXT_AI_HANDOVER_PROMPT.md`.
