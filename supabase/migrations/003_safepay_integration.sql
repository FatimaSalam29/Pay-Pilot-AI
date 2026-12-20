-- ==============================================================================
-- PayPilot AI - Supabase PostgreSQL Migration 003: Safepay Sandbox Integration
-- ==============================================================================
-- Non-destructive migration. Reuses public.payments and adds Safepay columns,
-- webhook idempotency tracking, and service_role UPDATE policy.
-- Run this in Supabase SQL Editor or via Supabase CLI (`supabase db push`).
-- Do NOT run automatically against production without review and backup.
-- ==============================================================================

-- 1. Extend public.payments with gateway & Safepay tracking fields
ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS gateway TEXT NOT NULL DEFAULT 'paypal',
    ADD COLUMN IF NOT EXISTS safepay_tracker TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS safepay_transaction_ref TEXT,
    ADD COLUMN IF NOT EXISTS safepay_state TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill gateway from payment_method for any pre-existing rows
UPDATE public.payments
SET gateway = LOWER(payment_method)
WHERE payment_method IS NOT NULL
  AND LOWER(payment_method) <> 'paypal'
  AND gateway = 'paypal';

-- 2. Extend payments status CHECK constraint to include EXPIRED and CANCELLED
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'payments_status_check'
          AND conrelid = 'public.payments'::regclass
    ) THEN
        ALTER TABLE public.payments DROP CONSTRAINT payments_status_check;
    END IF;
END $$;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_status_check
    CHECK (status IN ('COMPLETED', 'PENDING', 'FAILED', 'REFUNDED', 'EXPIRED', 'CANCELLED'));

-- 3. Indexes for fast Safepay lookups
CREATE INDEX IF NOT EXISTS idx_payments_gateway ON public.payments(gateway);
CREATE INDEX IF NOT EXISTS idx_payments_safepay_tracker ON public.payments(safepay_tracker);

-- 4. Keep payments.updated_at in sync using existing handle_updated_at() trigger
DROP TRIGGER IF EXISTS set_payments_updated_at ON public.payments;
CREATE TRIGGER set_payments_updated_at
BEFORE UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. Allow only service_role to update payment records (prevent client tampering)
DROP POLICY IF EXISTS "Only service role can update payments" ON public.payments;
CREATE POLICY "Only service role can update payments"
    ON public.payments FOR UPDATE
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- 6. Prevent duplicate COMPLETED payments per invoice at the database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_completed_per_invoice
    ON public.payments(invoice_id)
    WHERE status = 'COMPLETED';

-- 7. Webhook event idempotency log (prevents duplicate processing on retries)
CREATE TABLE IF NOT EXISTS public.safepay_webhook_events (
    event_token TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    tracker TEXT,
    invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    payload JSONB
);

CREATE INDEX IF NOT EXISTS idx_safepay_webhook_events_tracker
    ON public.safepay_webhook_events(tracker);

ALTER TABLE public.safepay_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only service role can manage safepay webhook events" ON public.safepay_webhook_events;
CREATE POLICY "Only service role can manage safepay webhook events"
    ON public.safepay_webhook_events FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');
