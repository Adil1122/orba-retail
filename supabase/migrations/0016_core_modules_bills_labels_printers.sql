-- ============================================================================
-- Migration: 0016_core_modules_bills_labels_printers.sql
-- Purpose:   Support production Bill Book (partial/additional payments & fast
--            bill filtering), Labels (extended template visibility options),
--            and Printers (persistent printer profiles, paper dimensions,
--            margins, orientation, copies, and browser print job tracking).
-- Notes:     Fully idempotent & additive on top of migrations 0001-0015.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTEND public.printers WITH LAYOUT & WORKFLOW CONFIGURATION
-- ============================================================================

ALTER TABLE public.printers
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS printer_role TEXT NOT NULL DEFAULT 'receipt',
  ADD COLUMN IF NOT EXISTS dpi INTEGER NOT NULL DEFAULT 203,
  ADD COLUMN IF NOT EXISTS label_media_size TEXT DEFAULT '38x25',
  ADD COLUMN IF NOT EXISTS print_mode TEXT NOT NULL DEFAULT 'browser',
  ADD COLUMN IF NOT EXISTS network_host TEXT,
  ADD COLUMN IF NOT EXISTS network_port INTEGER,
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS paper_width_mm INTEGER NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS paper_height_mm NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS margins_mm NUMERIC(6,2) NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS orientation TEXT NOT NULL DEFAULT 'portrait',
  ADD COLUMN IF NOT EXISTS default_copies INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS auto_print BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quick_next_sale BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_printers_orientation' AND conrelid = 'public.printers'::regclass
  ) THEN
    ALTER TABLE public.printers
      ADD CONSTRAINT chk_printers_orientation CHECK (orientation IN ('portrait', 'landscape'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_printers_default_copies' AND conrelid = 'public.printers'::regclass
  ) THEN
    ALTER TABLE public.printers
      ADD CONSTRAINT chk_printers_default_copies CHECK (default_copies >= 1 AND default_copies <= 10);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_printers_business_branch_role
  ON public.printers (business_id, branch_id, printer_role, is_active);

-- ============================================================================
-- 2. EXTEND public.label_templates WITH COLOR & BARCODE FIELD VISIBILITY
-- ============================================================================

ALTER TABLE public.label_templates
  ADD COLUMN IF NOT EXISTS show_color BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_barcode_text BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS label_width_mm NUMERIC(6,2) NOT NULL DEFAULT 38,
  ADD COLUMN IF NOT EXISTS label_height_mm NUMERIC(6,2) NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS margins_mm NUMERIC(6,2) NOT NULL DEFAULT 1;

-- ============================================================================
-- 3. EXTEND public.print_jobs WITH DOCUMENT TYPE & METADATA
-- ============================================================================

ALTER TABLE public.print_jobs
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'receipt',
  ADD COLUMN IF NOT EXISTS copies INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS media_size TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_print_jobs_business_created
  ON public.print_jobs (business_id, created_at DESC);

-- ============================================================================
-- 4. BILL BOOK PERFORMANCE INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_sales_business_branch_sold_at
  ON public.sales (business_id, branch_id, sold_at DESC);

CREATE INDEX IF NOT EXISTS idx_sales_business_due_amount
  ON public.sales (business_id, due_amount)
  WHERE due_amount > 0;

CREATE INDEX IF NOT EXISTS idx_sale_payments_business_sale_paid_at
  ON public.sale_payments (business_id, sale_id, paid_at DESC);

-- ============================================================================
-- 5. ATOMIC BILL BOOK ADDITIONAL PAYMENT RPC
-- ============================================================================
-- Records a partial or full follow-up payment against an existing sale/bill,
-- locks the sale row with FOR UPDATE to prevent race conditions or overpayment,
-- inserts a settled sale_payments record, updates sales.paid_amount and
-- sales.due_amount, and decrements customer khata_balance accordingly.

CREATE OR REPLACE FUNCTION public.bill_record_payment_tx(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id UUID := (p_payload->>'business_id')::UUID;
  v_branch_id   UUID := (p_payload->>'branch_id')::UUID;
  v_sale_id     UUID := (p_payload->>'sale_id')::UUID;
  v_member_id   UUID := NULLIF(p_payload->>'recorded_by', '')::UUID;
  v_method_code TEXT := lower(trim(COALESCE(p_payload->>'method_code', 'cash')));
  v_amount      NUMERIC(14,2) := ROUND(COALESCE((p_payload->>'amount')::NUMERIC, 0), 2);
  v_ref         TEXT := NULLIF(trim(COALESCE(p_payload->>'reference_no', '')), '');
  v_now         TIMESTAMPTZ := now();

  v_sale        RECORD;
  v_new_paid    NUMERIC(14,2);
  v_new_due     NUMERIC(14,2);
  v_payment_id  UUID;
BEGIN
  IF v_business_id IS NULL OR v_sale_id IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: business_id and sale_id are required.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Payment amount must be greater than zero.';
  END IF;

  IF v_method_code NOT IN ('cash', 'jazzcash', 'easypaisa', 'raast', 'card', 'bank') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Unsupported payment method "%".', v_method_code;
  END IF;

  -- Lock the sale row so concurrent payments cannot overpay the remaining due balance
  SELECT id, branch_id, customer_id, status, total_amount, paid_amount, due_amount
  INTO v_sale
  FROM public.sales
  WHERE id = v_sale_id
    AND business_id = v_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SALE_NOT_FOUND: Bill not found for this business.';
  END IF;

  IF v_sale.status IN ('voided', 'cancelled') THEN
    RAISE EXCEPTION 'INVALID_BILL_STATUS: Cannot record payment on a voided or cancelled bill.';
  END IF;

  IF COALESCE(v_sale.due_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'ALREADY_PAID: This bill is already paid in full.';
  END IF;

  IF v_amount > COALESCE(v_sale.due_amount, 0) THEN
    RAISE EXCEPTION 'OVERPAYMENT: Payment amount (Rs %) exceeds remaining balance (Rs %).',
      v_amount, v_sale.due_amount;
  END IF;

  INSERT INTO public.sale_payments (
    business_id,
    branch_id,
    sale_id,
    method_code,
    amount,
    tendered_amount,
    reference_no,
    status,
    recorded_by,
    paid_at
  ) VALUES (
    v_business_id,
    COALESCE(v_branch_id, v_sale.branch_id),
    v_sale_id,
    v_method_code,
    v_amount,
    v_amount,
    v_ref,
    'settled',
    v_member_id,
    v_now
  )
  RETURNING id INTO v_payment_id;

  v_new_paid := ROUND(COALESCE(v_sale.paid_amount, 0) + v_amount, 2);
  v_new_due  := GREATEST(0, ROUND(COALESCE(v_sale.due_amount, 0) - v_amount, 2));

  UPDATE public.sales
  SET paid_amount = v_new_paid,
      due_amount  = v_new_due,
      updated_at  = v_now
  WHERE id = v_sale_id
    AND business_id = v_business_id;

  IF v_sale.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET khata_balance    = GREATEST(0, ROUND(COALESCE(khata_balance, 0) - v_amount, 2)),
        last_activity_at = v_now,
        updated_at       = v_now
    WHERE id = v_sale.customer_id
      AND business_id = v_business_id;
  END IF;

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'sale_id', v_sale_id,
    'paid_amount', v_new_paid,
    'due_amount', v_new_due,
    'paid_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bill_record_payment_tx(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bill_record_payment_tx(JSONB) TO service_role;

COMMIT;
