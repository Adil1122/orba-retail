-- ============================================================================
-- Migration: 0015_sell_pos_atomic_checkout.sql
-- Purpose:   Atomic transactional POS sale completion RPC (pos_complete_sale_tx)
--            with idempotency (client_sync_id), row-level stock locking
--            (FOR UPDATE in deterministic variant_id order), server-side
--            pricing/totals verification, stock_movements logging, khata
--            balance updates, held_bill resumption, and receipt snapshot creation.
-- Notes:     Additive only. Reuses existing sales, sale_items, sale_discounts,
--            sale_payments, held_bills, receipts, stock_levels, stock_movements,
--            and customers tables without duplicating schema.
-- ============================================================================

BEGIN;

-- Helpful lookup indexes for POS register queries
CREATE INDEX IF NOT EXISTS idx_sales_business_branch_sold_at
  ON public.sales (business_id, branch_id, sold_at DESC);

CREATE INDEX IF NOT EXISTS idx_held_bills_business_branch_status
  ON public.held_bills (business_id, branch_id, status, held_at DESC);

CREATE INDEX IF NOT EXISTS idx_customers_business_active_name
  ON public.customers (business_id, full_name)
  WHERE deleted_at IS NULL AND is_active = true;

-- Atomic server-authoritative POS checkout RPC (callable ONLY by service_role)
CREATE OR REPLACE FUNCTION public.pos_complete_sale_tx(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_business_id       UUID := (p_payload->>'business_id')::UUID;
  v_branch_id         UUID := (p_payload->>'branch_id')::UUID;
  v_cashier_member_id UUID := NULLIF(p_payload->>'cashier_member_id', '')::UUID;
  v_customer_id       UUID := NULLIF(p_payload->>'customer_id', '')::UUID;
  v_held_bill_id      UUID := NULLIF(p_payload->>'held_bill_id', '')::UUID;
  v_shift_id          UUID := NULLIF(p_payload->>'shift_id', '')::UUID;
  v_client_sync_id    TEXT := NULLIF(trim(COALESCE(p_payload->>'client_sync_id', '')), '');
  v_notes             TEXT := NULLIF(trim(COALESCE(p_payload->>'notes', '')), '');
  v_can_high_discount BOOLEAN := COALESCE((p_payload->>'can_high_discount')::BOOLEAN, false);
  v_render_format     TEXT := COALESCE(NULLIF(trim(COALESCE(p_payload->>'render_format', '')), ''), 'thermal_80mm');
  v_items             JSONB := p_payload->'items';
  v_payments          JSONB := p_payload->'payments';
  v_bill_discount     JSONB := p_payload->'bill_discount';

  v_existing_sale     RECORD;
  v_branch            RECORD;
  v_business          RECORD;
  v_customer          RECORD;

  v_item_rec          RECORD;
  v_variant           RECORD;
  v_sl                RECORD;
  v_pay               JSONB;

  v_sale_id           UUID;
  v_bill_number       BIGINT;
  v_receipt_number    TEXT;
  v_sale_item_id      UUID;

  v_qty               NUMERIC(14,3);
  v_unit_price        NUMERIC(14,2);
  v_orig_price        NUMERIC(14,2);
  v_unit_cost         NUMERIC(14,4);
  v_line_disc         NUMERIC(14,2);
  v_line_gross        NUMERIC(14,2);
  v_line_total        NUMERIC(14,2);
  v_available         NUMERIC(14,3);

  v_subtotal          NUMERIC(14,2) := 0;
  v_line_disc_sum     NUMERIC(14,2) := 0;
  v_bill_disc_mode    TEXT;
  v_bill_disc_val     NUMERIC(14,2) := 0;
  v_bill_disc_amt     NUMERIC(14,2) := 0;
  v_bill_disc_reason  TEXT;
  v_total_discount    NUMERIC(14,2) := 0;
  v_total_amount      NUMERIC(14,2) := 0;

  v_pay_code          TEXT;
  v_pay_amt           NUMERIC(14,2);
  v_pay_tendered      NUMERIC(14,2);
  v_pay_ref           TEXT;
  v_paid_non_khata    NUMERIC(14,2) := 0;
  v_khata_amount      NUMERIC(14,2) := 0;
  v_cash_tendered     NUMERIC(14,2) := 0;
  v_cash_allocated    NUMERIC(14,2) := 0;
  v_change_given      NUMERIC(14,2) := 0;
  v_due_amount        NUMERIC(14,2) := 0;
  v_paid_amount       NUMERIC(14,2) := 0;

  v_receipt_items     JSONB := '[]'::JSONB;
  v_receipt_payments  JSONB := '[]'::JSONB;
  v_receipt_payload   JSONB;
  v_receipt_id        UUID;
BEGIN
  IF v_business_id IS NULL OR v_branch_id IS NULL THEN
    RAISE EXCEPTION 'business_id and branch_id are required';
  END IF;

  IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'At least one cart item is required';
  END IF;

  IF v_payments IS NULL OR jsonb_typeof(v_payments) <> 'array' OR jsonb_array_length(v_payments) = 0 THEN
    RAISE EXCEPTION 'At least one payment method is required';
  END IF;

  -- Verify business & branch ownership
  SELECT id, name, currency INTO v_business
  FROM public.businesses
  WHERE id = v_business_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active business not found';
  END IF;

  SELECT id, name, address, city, phone INTO v_branch
  FROM public.branches
  WHERE id = v_branch_id AND business_id = v_business_id AND is_active = true AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active branch does not belong to this business';
  END IF;

  -- Verify cashier membership if provided
  IF v_cashier_member_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_members bm
    WHERE bm.id = v_cashier_member_id
      AND bm.business_id = v_business_id
      AND bm.status = 'active'
      AND bm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cashier membership is not valid for this business';
  END IF;

  -- Verify customer ownership if attached
  IF v_customer_id IS NOT NULL THEN
    SELECT id, full_name, phone, khata_balance INTO v_customer
    FROM public.customers
    WHERE id = v_customer_id
      AND business_id = v_business_id
      AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected customer does not belong to this business';
    END IF;
  END IF;

  -- Idempotency check: prevent duplicate checkout from double-click/retry
  IF v_client_sync_id IS NOT NULL THEN
    SELECT id, bill_number, status, total_amount, paid_amount, due_amount, change_given, sold_at
    INTO v_existing_sale
    FROM public.sales
    WHERE business_id = v_business_id AND client_sync_id = v_client_sync_id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'idempotent', true,
        'sale_id', v_existing_sale.id,
        'bill_number', v_existing_sale.bill_number,
        'status', v_existing_sale.status,
        'total_amount', v_existing_sale.total_amount,
        'paid_amount', v_existing_sale.paid_amount,
        'due_amount', v_existing_sale.due_amount,
        'change_given', v_existing_sale.change_given,
        'sold_at', v_existing_sale.sold_at
      );
    END IF;
  END IF;

  -- Serialize per-branch bill_number allocation cleanly within this transaction
  PERFORM pg_advisory_xact_lock(hashtext('zyro_bill_seq_' || v_branch_id::TEXT));

  SELECT COALESCE(MAX(bill_number), 1000) + 1 INTO v_bill_number
  FROM public.sales
  WHERE branch_id = v_branch_id;

  -- Lock & aggregate requested variants in deterministic variant_id order to prevent deadlocks & overselling
  CREATE TEMP TABLE IF NOT EXISTS _pos_checkout_lines (
    seq               INTEGER,
    product_id        UUID,
    variant_id        UUID,
    product_name      TEXT,
    variant_label     TEXT,
    sku               TEXT,
    unit_cost         NUMERIC(14,4),
    original_price    NUMERIC(14,2),
    unit_price        NUMERIC(14,2),
    quantity          NUMERIC(14,3),
    line_discount     NUMERIC(14,2),
    line_total        NUMERIC(14,2),
    note              TEXT
  ) ON COMMIT DROP;
  TRUNCATE TABLE _pos_checkout_lines;

  FOR v_item_rec IN
    SELECT
      MIN(ord)::INTEGER AS seq,
      (elem->>'variant_id')::UUID AS variant_id,
      SUM((elem->>'quantity')::NUMERIC(14,3)) AS quantity,
      SUM(COALESCE((elem->>'line_discount')::NUMERIC(14,2), 0)) AS line_discount,
      STRING_AGG(NULLIF(trim(COALESCE(elem->>'note', '')), ''), ' · ') AS note
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(elem, ord)
    GROUP BY (elem->>'variant_id')::UUID
    ORDER BY (elem->>'variant_id')::UUID
  LOOP
    v_qty := v_item_rec.quantity;
    v_line_disc := COALESCE(v_item_rec.line_discount, 0);

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero';
    END IF;
    IF v_line_disc < 0 THEN
      RAISE EXCEPTION 'Line discount cannot be negative';
    END IF;

    -- Fetch authoritative product + variant pricing (NEVER trust client price)
    SELECT
      pv.id AS variant_id,
      pv.product_id,
      pv.sku AS variant_sku,
      pv.variant_name,
      pv.colour_name,
      pv.size_name,
      pv.cost_price AS var_cost,
      pv.selling_price AS var_selling,
      pv.sale_price AS var_sale,
      pv.is_active AS var_active,
      pv.is_archived AS var_archived,
      p.name AS product_name,
      p.sku AS product_sku,
      p.base_cost_price,
      p.base_selling_price,
      p.sale_price AS prod_sale,
      p.is_active AS prod_active,
      p.archived_at AS prod_archived_at
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id AND p.business_id = v_business_id
    WHERE pv.id = v_item_rec.variant_id
      AND pv.business_id = v_business_id
      AND pv.deleted_at IS NULL
      AND p.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product variant % not found in your catalogue', v_item_rec.variant_id;
    END IF;

    IF v_variant.prod_archived_at IS NOT NULL OR v_variant.var_archived = true OR v_variant.prod_active = false OR v_variant.var_active = false THEN
      RAISE EXCEPTION 'Product "%" is archived or inactive and cannot be sold', v_variant.product_name;
    END IF;

    -- Lock stock row for this branch & variant
    SELECT * INTO v_sl
    FROM public.stock_levels
    WHERE business_id = v_business_id
      AND branch_id = v_branch_id
      AND variant_id = v_variant.variant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK: "%" (%) has 0 available in this branch',
        v_variant.product_name, COALESCE(v_variant.variant_name, v_variant.size_name, 'Standard');
    END IF;

    v_available := GREATEST(
      COALESCE(v_sl.quantity_on_hand, 0)
      - COALESCE(v_sl.quantity_reserved, 0)
      - COALESCE(v_sl.quantity_quarantined, 0),
      0
    );

    IF v_available < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK: "%" (%) only has % available (requested %)',
        v_variant.product_name,
        COALESCE(v_variant.variant_name, v_variant.size_name, 'Standard'),
        v_available,
        v_qty;
    END IF;

    v_orig_price := COALESCE(v_variant.var_selling, v_variant.base_selling_price, 0);
    v_unit_price := COALESCE(v_variant.var_sale, v_variant.var_selling, v_variant.prod_sale, v_variant.base_selling_price, 0);
    IF v_unit_price <= 0 THEN
      RAISE EXCEPTION 'Product "%" has no valid selling price configured', v_variant.product_name;
    END IF;

    v_unit_cost := COALESCE(NULLIF(v_sl.average_cost, 0), v_variant.var_cost, v_variant.base_cost_price, 0);
    v_line_gross := ROUND((v_unit_price * v_qty)::NUMERIC, 2);

    IF v_line_disc > v_line_gross THEN
      RAISE EXCEPTION 'Line discount for "%" exceeds line total', v_variant.product_name;
    END IF;

    IF NOT v_can_high_discount AND v_line_disc > 200 THEN
      RAISE EXCEPTION 'Line discount above Rs 200 requires owner or manager role';
    END IF;

    v_line_total := ROUND((v_line_gross - v_line_disc)::NUMERIC, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_line_disc_sum := v_line_disc_sum + v_line_disc;

    INSERT INTO _pos_checkout_lines VALUES (
      v_item_rec.seq,
      v_variant.product_id,
      v_variant.variant_id,
      v_variant.product_name,
      COALESCE(
        NULLIF(trim(COALESCE(v_variant.variant_name, '')), ''),
        NULLIF(concat_ws(' · ', v_variant.colour_name, v_variant.size_name), ''),
        'Standard'
      ),
      COALESCE(v_variant.variant_sku, v_variant.product_sku, ''),
      v_unit_cost,
      v_orig_price,
      v_unit_price,
      v_qty,
      v_line_disc,
      v_line_total,
      v_item_rec.note
    );
  END LOOP;

  -- Compute bill-level discount server-side
  IF v_bill_discount IS NOT NULL AND jsonb_typeof(v_bill_discount) = 'object' THEN
    v_bill_disc_mode := lower(COALESCE(v_bill_discount->>'mode', ''));
    v_bill_disc_val := COALESCE((v_bill_discount->>'value')::NUMERIC(14,2), 0);
    v_bill_disc_reason := NULLIF(trim(COALESCE(v_bill_discount->>'reason', '')), '');

    IF v_bill_disc_val > 0 THEN
      IF v_bill_disc_mode IN ('pct', 'percent') THEN
        IF v_bill_disc_val > 100 THEN
          RAISE EXCEPTION 'Percentage discount cannot exceed 100%%';
        END IF;
        IF NOT v_can_high_discount AND v_bill_disc_val > 10 THEN
          RAISE EXCEPTION 'Discounts above 10%% require owner or manager permissions';
        END IF;
        v_bill_disc_amt := ROUND((v_subtotal * v_bill_disc_val / 100.0)::NUMERIC, 2);
        v_bill_disc_mode := 'percent';
      ELSIF v_bill_disc_mode IN ('rs', 'fixed') THEN
        IF v_bill_disc_val > v_subtotal THEN
          RAISE EXCEPTION 'Bill discount cannot exceed subtotal';
        END IF;
        IF NOT v_can_high_discount AND v_bill_disc_val > 1000 THEN
          RAISE EXCEPTION 'Discounts above Rs 1,000 require owner or manager permissions';
        END IF;
        v_bill_disc_amt := ROUND(v_bill_disc_val::NUMERIC, 2);
        v_bill_disc_mode := 'fixed';
      ELSE
        RAISE EXCEPTION 'Invalid discount mode';
      END IF;
    END IF;
  END IF;

  v_total_discount := ROUND((v_line_disc_sum + v_bill_disc_amt)::NUMERIC, 2);
  v_total_amount := GREATEST(ROUND((v_subtotal - v_bill_disc_amt)::NUMERIC, 2), 0);

  -- Validate payment legs
  FOR v_pay IN SELECT * FROM jsonb_array_elements(v_payments)
  LOOP
    v_pay_code := lower(trim(COALESCE(v_pay->>'method_code', '')));
    v_pay_amt := ROUND(COALESCE((v_pay->>'amount')::NUMERIC(14,2), 0), 2);
    v_pay_tendered := NULLIF(v_pay->>'tendered_amount', '')::NUMERIC(14,2);
    v_pay_ref := NULLIF(trim(COALESCE(v_pay->>'reference_no', '')), '');

    IF v_pay_code NOT IN ('cash', 'card', 'bank_transfer', 'jazzcash', 'easypaisa', 'raast', 'khata') THEN
      RAISE EXCEPTION 'Unsupported payment method: %', v_pay_code;
    END IF;
    IF v_pay_amt <= 0 AND v_total_amount > 0 THEN
      RAISE EXCEPTION 'Payment amount must be greater than zero';
    END IF;

    IF v_pay_code = 'khata' THEN
      IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Khata payment requires selecting a customer';
      END IF;
      v_khata_amount := v_khata_amount + v_pay_amt;
    ELSE
      v_paid_non_khata := v_paid_non_khata + v_pay_amt;
      IF v_pay_code = 'cash' THEN
        v_cash_allocated := v_cash_allocated + v_pay_amt;
        v_cash_tendered := v_cash_tendered + GREATEST(COALESCE(v_pay_tendered, v_pay_amt), v_pay_amt);
      END IF;
    END IF;
  END LOOP;

  IF ROUND((v_paid_non_khata + v_khata_amount)::NUMERIC, 2) < v_total_amount THEN
    RAISE EXCEPTION 'Payment total (Rs %) is less than bill total (Rs %)',
      ROUND((v_paid_non_khata + v_khata_amount)::NUMERIC, 2), v_total_amount;
  END IF;

  v_due_amount := ROUND(v_khata_amount::NUMERIC, 2);
  v_paid_amount := LEAST(ROUND(v_paid_non_khata::NUMERIC, 2), GREATEST(v_total_amount - v_due_amount, 0));
  v_change_given := GREATEST(ROUND((v_cash_tendered - v_cash_allocated)::NUMERIC, 2), 0);

  -- Insert Sale Header
  INSERT INTO public.sales (
    business_id, branch_id, shift_id, customer_id, cashier_member_id,
    bill_number, status,
    subtotal_amount, discount_amount, tax_amount, total_amount,
    paid_amount, due_amount, change_given, refunded_amount,
    fbr_status, client_sync_id, offline_pending, notes, sold_at
  ) VALUES (
    v_business_id, v_branch_id, v_shift_id, v_customer_id, v_cashier_member_id,
    v_bill_number, 'completed',
    ROUND((v_subtotal + v_line_disc_sum)::NUMERIC, 2),
    v_total_discount,
    0,
    v_total_amount,
    v_paid_amount,
    v_due_amount,
    v_change_given,
    0,
    'not_required',
    v_client_sync_id,
    false,
    v_notes,
    now()
  ) RETURNING id INTO v_sale_id;

  -- Insert Sale Items + Deduct Stock + Insert Stock Movements
  FOR v_item_rec IN SELECT * FROM _pos_checkout_lines ORDER BY seq ASC
  LOOP
    INSERT INTO public.sale_items (
      business_id, sale_id, product_id, variant_id,
      product_name_snapshot, variant_label_snapshot, sku_snapshot,
      unit_cost_snapshot, unit_price, original_unit_price,
      quantity, line_discount_amount, tax_amount, line_total, note
    ) VALUES (
      v_business_id, v_sale_id, v_item_rec.product_id, v_item_rec.variant_id,
      v_item_rec.product_name, v_item_rec.variant_label, v_item_rec.sku,
      v_item_rec.unit_cost, v_item_rec.unit_price, v_item_rec.original_price,
      v_item_rec.quantity, v_item_rec.line_discount, 0, v_item_rec.line_total, v_item_rec.note
    ) RETURNING id INTO v_sale_item_id;

    IF v_item_rec.line_discount > 0 THEN
      INSERT INTO public.sale_discounts (
        business_id, sale_id, sale_item_id, discount_scope, discount_mode,
        discount_value, discount_amount, reason, applied_by
      ) VALUES (
        v_business_id, v_sale_id, v_sale_item_id, 'item', 'fixed',
        v_item_rec.line_discount, v_item_rec.line_discount,
        COALESCE(v_item_rec.note, 'Line discount'), v_cashier_member_id
      );
    END IF;

    UPDATE public.stock_levels
    SET quantity_on_hand = quantity_on_hand - v_item_rec.quantity,
        updated_at = now()
    WHERE business_id = v_business_id
      AND branch_id = v_branch_id
      AND variant_id = v_item_rec.variant_id;

    INSERT INTO public.stock_movements (
      business_id, branch_id, variant_id, movement_type,
      quantity_delta, unit_cost, reference_type, reference_id,
      reason, performed_by
    ) VALUES (
      v_business_id, v_branch_id, v_item_rec.variant_id, 'sale',
      -v_item_rec.quantity, v_item_rec.unit_cost, 'sale', v_sale_id,
      'POS Sale Bill #' || v_bill_number, v_cashier_member_id
    );

    v_receipt_items := v_receipt_items || jsonb_build_array(jsonb_build_object(
      'sale_item_id', v_sale_item_id,
      'product_id', v_item_rec.product_id,
      'variant_id', v_item_rec.variant_id,
      'name', v_item_rec.product_name,
      'variant', v_item_rec.variant_label,
      'sku', v_item_rec.sku,
      'quantity', v_item_rec.quantity,
      'unit_price', v_item_rec.unit_price,
      'original_unit_price', v_item_rec.original_price,
      'line_discount', v_item_rec.line_discount,
      'line_total', v_item_rec.line_total,
      'note', v_item_rec.note
    ));
  END LOOP;

  -- Record bill-level discount if applied
  IF v_bill_disc_amt > 0 THEN
    INSERT INTO public.sale_discounts (
      business_id, sale_id, sale_item_id, discount_scope, discount_mode,
      discount_value, discount_amount, reason, applied_by
    ) VALUES (
      v_business_id, v_sale_id, NULL, 'bill', v_bill_disc_mode,
      v_bill_disc_val, v_bill_disc_amt,
      COALESCE(v_bill_disc_reason, 'Bill discount'), v_cashier_member_id
    );
  END IF;

  -- Insert Sale Payments
  FOR v_pay IN SELECT * FROM jsonb_array_elements(v_payments)
  LOOP
    v_pay_code := lower(trim(COALESCE(v_pay->>'method_code', '')));
    v_pay_amt := ROUND(COALESCE((v_pay->>'amount')::NUMERIC(14,2), 0), 2);
    v_pay_tendered := NULLIF(v_pay->>'tendered_amount', '')::NUMERIC(14,2);
    v_pay_ref := NULLIF(trim(COALESCE(v_pay->>'reference_no', '')), '');

    INSERT INTO public.sale_payments (
      business_id, branch_id, sale_id, shift_id,
      method_code, amount, tendered_amount, reference_no,
      status, recorded_by, paid_at
    ) VALUES (
      v_business_id, v_branch_id, v_sale_id, v_shift_id,
      v_pay_code, v_pay_amt,
      CASE WHEN v_pay_code = 'cash' THEN COALESCE(v_pay_tendered, v_pay_amt) ELSE v_pay_amt END,
      v_pay_ref,
      'completed', v_cashier_member_id, now()
    );

    v_receipt_payments := v_receipt_payments || jsonb_build_array(jsonb_build_object(
      'method_code', v_pay_code,
      'amount', v_pay_amt,
      'tendered_amount', CASE WHEN v_pay_code = 'cash' THEN COALESCE(v_pay_tendered, v_pay_amt) ELSE v_pay_amt END,
      'reference_no', v_pay_ref
    ));
  END LOOP;

  -- Update customer khata balance & last_activity_at if attached
  IF v_customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET khata_balance = COALESCE(khata_balance, 0) + v_due_amount,
        last_activity_at = now(),
        updated_at = now()
    WHERE id = v_customer_id AND business_id = v_business_id;
  END IF;

  -- Mark held bill resumed if checkout originated from a parked bill
  IF v_held_bill_id IS NOT NULL THEN
    UPDATE public.held_bills
    SET status = 'resumed',
        resumed_at = now(),
        updated_at = now()
    WHERE id = v_held_bill_id
      AND business_id = v_business_id
      AND branch_id = v_branch_id
      AND status = 'held';
  END IF;

  -- Persist immutable receipt snapshot
  v_receipt_number := 'RCP-' || v_bill_number::TEXT;
  v_receipt_payload := jsonb_build_object(
    'bill_number', v_bill_number,
    'receipt_number', v_receipt_number,
    'shop', jsonb_build_object(
      'name', v_business.name,
      'branch', v_branch.name,
      'address', v_branch.address,
      'city', v_branch.city,
      'phone', v_branch.phone,
      'currency', COALESCE(v_business.currency, 'PKR')
    ),
    'customer', CASE
      WHEN v_customer_id IS NOT NULL THEN jsonb_build_object(
        'id', v_customer.id,
        'name', v_customer.full_name,
        'phone', v_customer.phone
      )
      ELSE NULL
    END,
    'items', v_receipt_items,
    'payments', v_receipt_payments,
    'subtotal_amount', ROUND((v_subtotal + v_line_disc_sum)::NUMERIC, 2),
    'discount_amount', v_total_discount,
    'bill_discount_amount', v_bill_disc_amt,
    'bill_discount_reason', v_bill_disc_reason,
    'total_amount', v_total_amount,
    'paid_amount', v_paid_amount,
    'due_amount', v_due_amount,
    'change_given', v_change_given,
    'notes', v_notes,
    'sold_at', now()
  );

  INSERT INTO public.receipts (
    business_id, branch_id, sale_id, receipt_number, render_format, payload, generated_at
  ) VALUES (
    v_business_id, v_branch_id, v_sale_id, v_receipt_number, v_render_format, v_receipt_payload, now()
  ) RETURNING id INTO v_receipt_id;

  RETURN jsonb_build_object(
    'idempotent', false,
    'sale_id', v_sale_id,
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number,
    'bill_number', v_bill_number,
    'status', 'completed',
    'subtotal_amount', ROUND((v_subtotal + v_line_disc_sum)::NUMERIC, 2),
    'discount_amount', v_total_discount,
    'total_amount', v_total_amount,
    'paid_amount', v_paid_amount,
    'due_amount', v_due_amount,
    'change_given', v_change_given,
    'sold_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.pos_complete_sale_tx(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_complete_sale_tx(JSONB) TO service_role;

COMMIT;
