-- ==============================================================================
-- PayPilot AI - Supabase PostgreSQL Migration 002: Security & RLS Hardening
-- ==============================================================================

-- 1. Remove insecure public SELECT policy that permitted dumping all invoices
DROP POLICY IF EXISTS "Public can view invoice by valid share token" ON public.invoices;

-- 2. Restrict invoice_items SELECT strictly to authenticated invoice owners
DROP POLICY IF EXISTS "Users can view invoice items for their invoices" ON public.invoice_items;
DROP POLICY IF EXISTS "Users can view their own invoice items" ON public.invoice_items;
CREATE POLICY "Users can view their own invoice items"
    ON public.invoice_items FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.invoices
            WHERE public.invoices.id = public.invoice_items.invoice_id
            AND public.invoices.user_id = auth.uid()
        )
    );

-- 3. Restrict payments INSERT strictly to service_role (prevent client-side forgery)
DROP POLICY IF EXISTS "Service role and authenticated users can insert payments" ON public.payments;
DROP POLICY IF EXISTS "Only service role can insert payments" ON public.payments;
CREATE POLICY "Only service role can insert payments"
    ON public.payments FOR INSERT
    WITH CHECK (auth.role() = 'service_role');

-- 4. Secure RPC function for single public invoice retrieval by exact unguessable share token
CREATE OR REPLACE FUNCTION public.get_public_invoice_by_token(p_token TEXT)
RETURNS JSONB AS $$
DECLARE
    v_result JSONB;
BEGIN
    IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_build_object(
        'id', inv.id,
        'invoice_number', inv.invoice_number,
        'issue_date', inv.issue_date,
        'due_date', inv.due_date,
        'status', inv.status,
        'subtotal', inv.subtotal,
        'tax_rate', inv.tax_rate,
        'tax_amount', inv.tax_amount,
        'discount_amount', inv.discount_amount,
        'total_amount', inv.total_amount,
        'currency', inv.currency,
        'notes', inv.notes,
        'terms', inv.terms,
        'share_token', inv.share_token,
        'profiles', jsonb_build_object(
            'business_name', prof.business_name,
            'full_name', prof.full_name,
            'email', prof.email,
            'phone', prof.phone,
            'address', prof.address,
            'tax_id', prof.tax_id
        ),
        'customers', jsonb_build_object(
            'name', cust.name,
            'business_name', cust.business_name,
            'email', cust.email,
            'phone', cust.phone,
            'billing_address', cust.billing_address
        ),
        'invoice_items', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', it.id,
                        'description', it.description,
                        'quantity', it.quantity,
                        'unit_price', it.unit_price,
                        'total_price', it.total_price,
                        'order_index', it.order_index
                    ) ORDER BY it.order_index ASC
                )
                FROM public.invoice_items it
                WHERE it.invoice_id = inv.id
            ),
            '[]'::jsonb
        )
    ) INTO v_result
    FROM public.invoices inv
    LEFT JOIN public.profiles prof ON prof.id = inv.user_id
    LEFT JOIN public.customers cust ON cust.id = inv.customer_id
    WHERE inv.share_token = trim(p_token);

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Additional Composite Indexes for High Performance Queries
CREATE INDEX IF NOT EXISTS idx_invoices_user_status ON public.invoices(user_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_user_created ON public.invoices(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payments(user_id, created_at DESC);
