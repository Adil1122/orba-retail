-- ============================================================================
-- Migration: 0014_business_categories_and_stock_dynamic.sql
-- Purpose:   1. Add normalized many-to-many business categories
--               (business_categories + business_category_assignments) so a
--               business can select multiple categories (Footwear, Bags, etc.)
--               during registration and retrieve them dynamically across apps.
--            2. Add dynamic size_sets table for Footwear & Bags size matrices.
--            3. Add additive columns & indexes on products, categories,
--               product_variants, and goods_receipts for full dynamic Stock.
--            4. Add atomic transactional RPCs for category assignment,
--               stock receiving (direct & PO-linked without double-counting),
--               stock adjustments (with negative-stock guard), and inter-branch
--               transfers.
-- Notes:     100% additive & idempotent on top of migrations 0001-0013.
--            Zero destructive DROP TABLE / column drops.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 0. Ensure shared updated_at trigger helper exists
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.zyro_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. MULTI-CATEGORY BUSINESS REGISTRATION (M:N WITH public.businesses)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.business_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  icon_key TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_business_categories_updated_at ON public.business_categories;
CREATE TRIGGER trg_business_categories_updated_at
  BEFORE UPDATE ON public.business_categories
  FOR EACH ROW EXECUTE FUNCTION public.zyro_touch_updated_at();

ALTER TABLE public.business_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS business_categories_select_all ON public.business_categories;
CREATE POLICY business_categories_select_all ON public.business_categories
  FOR SELECT USING (is_active = true);

-- Seed initial selectable categories (idempotent, extensible later)
INSERT INTO public.business_categories (slug, name, description, icon_key, sort_order, is_active)
VALUES
  ('footwear', 'Footwear', 'Shoes, chappals, khussas, sandals, joggers and shoe care', 'shoe', 1, true),
  ('bags', 'Bags', 'Handbags, clutches, backpacks, school and travel bags', 'bag', 2, true)
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon_key = EXCLUDED.icon_key,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.business_category_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.business_categories(id) ON DELETE RESTRICT,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_business_category_assignments_pair UNIQUE (business_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_bca_business_id
  ON public.business_category_assignments (business_id);
CREATE INDEX IF NOT EXISTS idx_bca_category_id
  ON public.business_category_assignments (category_id);

ALTER TABLE public.business_category_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bca_select_member ON public.business_category_assignments;
CREATE POLICY bca_select_member ON public.business_category_assignments
  FOR SELECT USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS bca_manage_settings ON public.business_category_assignments;
CREATE POLICY bca_manage_settings ON public.business_category_assignments
  FOR ALL
  USING (public.has_permission(business_id, 'settings.manage'))
  WITH CHECK (public.has_permission(business_id, 'settings.manage'));

-- Safe backfill: assign 'footwear' to existing businesses without assignments yet
INSERT INTO public.business_category_assignments (business_id, category_id, is_primary)
SELECT b.id, bc.id, true
FROM public.businesses b
JOIN public.business_categories bc ON bc.slug = 'footwear'
WHERE b.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.business_category_assignments existing
    WHERE existing.business_id = b.id
  )
ON CONFLICT (business_id, category_id) DO NOTHING;

-- ============================================================================
-- 2. DYNAMIC SIZE SETS (SYSTEM DEFAULTS + BUSINESS CUSTOM SIZE RUNS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.size_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES public.businesses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  product_type TEXT NOT NULL CHECK (product_type IN ('shoe', 'bag', 'shoe_care')),
  audience TEXT CHECK (audience IS NULL OR audience IN ('men', 'women', 'kids', 'infants', 'unisex')),
  size_system TEXT NOT NULL DEFAULT 'EU',
  sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
  core_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_size_sets_scope_code
  ON public.size_sets (
    COALESCE(business_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(code)
  );

CREATE INDEX IF NOT EXISTS idx_size_sets_business_type
  ON public.size_sets (business_id, product_type, is_active);

DROP TRIGGER IF EXISTS trg_size_sets_updated_at ON public.size_sets;
CREATE TRIGGER trg_size_sets_updated_at
  BEFORE UPDATE ON public.size_sets
  FOR EACH ROW EXECUTE FUNCTION public.zyro_touch_updated_at();

ALTER TABLE public.size_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS size_sets_select ON public.size_sets;
CREATE POLICY size_sets_select ON public.size_sets
  FOR SELECT USING (
    is_system = true
    OR business_id IS NULL
    OR public.is_business_member(business_id)
  );

DROP POLICY IF EXISTS size_sets_manage ON public.size_sets;
CREATE POLICY size_sets_manage ON public.size_sets
  FOR ALL
  USING (
    business_id IS NOT NULL
    AND public.has_permission(business_id, 'inventory.manage')
  )
  WITH CHECK (
    business_id IS NOT NULL
    AND public.has_permission(business_id, 'inventory.manage')
  );

-- Seed system default size sets idempotently
INSERT INTO public.size_sets (business_id, code, name, product_type, audience, size_system, sizes, core_sizes, is_system, sort_order)
SELECT NULL, v.code, v.name, v.product_type, v.audience, v.size_system, v.sizes::jsonb, v.core_sizes::jsonb, true, v.sort_order
FROM (
  VALUES
    ('eu_men_39_45',    'Men EU 39–45',    'shoe', 'men',     'EU', '["39","40","41","42","43","44","45"]', '["40","41","42","43"]', 1),
    ('eu_men_40_46',    'Men EU 40–46',    'shoe', 'men',     'EU', '["40","41","42","43","44","45","46"]', '["41","42","43","44"]', 2),
    ('eu_women_36_41',  'Women EU 36–41',  'shoe', 'women',   'EU', '["36","37","38","39","40","41"]',      '["37","38","39"]',      3),
    ('eu_kids_28_35',   'Kids EU 28–35',   'shoe', 'kids',    'EU', '["28","29","30","31","32","33","34","35"]', '["30","31","32","33"]', 4),
    ('eu_infants_20_27','Infants EU 20–27','shoe', 'infants', 'EU', '["20","21","22","23","24","25","26","27"]', '["22","23","24","25"]', 5),
    ('uk_men_6_11',     'Men UK 6–11',     'shoe', 'men',     'UK', '["6","7","8","9","10","11"]',          '["7","8","9","10"]',    6),
    ('uk_women_3_8',    'Women UK 3–8',    'shoe', 'women',   'UK', '["3","4","5","6","7","8"]',            '["4","5","6"]',         7),
    ('bag_one_size',    'One Size',        'bag',  'unisex',  'STD','["One Size"]',                         '["One Size"]',          8),
    ('bag_sml',         'Small / Medium / Large', 'bag', 'unisex', 'STD', '["Small","Medium","Large"]',     '["Medium"]',            9)
) AS v(code, name, product_type, audience, size_system, sizes, core_sizes, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.size_sets ss
  WHERE ss.business_id IS NULL AND lower(ss.code) = lower(v.code)
);

-- ============================================================================
-- 3. ADDITIVE COLUMNS & INDEXES ON EXISTING STOCK TABLES
-- ============================================================================

-- 3.1 products: subcategory link + persisted size_run order
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS subcategory_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS size_run JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_products_business_subcategory
  ON public.products (business_id, subcategory_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_business_sku_lower
  ON public.products (business_id, lower(sku))
  WHERE sku IS NOT NULL AND deleted_at IS NULL;

-- 3.2 categories: soft archive timestamp + parent hierarchy index
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_categories_business_parent_sort
  ON public.categories (business_id, parent_id, sort_order)
  WHERE deleted_at IS NULL;

-- 3.3 product_variants: structured metadata for packaging/volume/attributes
ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3.4 goods_receipts: invoice & payment summary for Receive Stock auditability
ALTER TABLE public.goods_receipts
  ADD COLUMN IF NOT EXISTS supplier_invoice_number TEXT,
  ADD COLUMN IF NOT EXISTS total_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cash';

CREATE INDEX IF NOT EXISTS idx_goods_receipts_business_invoice
  ON public.goods_receipts (business_id, supplier_id, lower(supplier_invoice_number))
  WHERE supplier_invoice_number IS NOT NULL;

-- ============================================================================
-- 4. ATOMIC RPC: set_business_categories(p_business_id, p_slugs)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_business_categories(
  p_business_id UUID,
  p_slugs TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_slug TEXT;
  v_cat_id UUID;
  v_idx INTEGER := 0;
  v_result JSONB := '[]'::jsonb;
BEGIN
  IF p_business_id IS NULL THEN
    RAISE EXCEPTION 'business_id is required';
  END IF;
  IF p_slugs IS NULL OR array_length(p_slugs, 1) IS NULL OR array_length(p_slugs, 1) = 0 THEN
    RAISE EXCEPTION 'At least one business category slug is required';
  END IF;

  -- Remove assignments not in the new list
  DELETE FROM public.business_category_assignments bca
  WHERE bca.business_id = p_business_id
    AND bca.category_id NOT IN (
      SELECT id FROM public.business_categories
      WHERE slug = ANY(p_slugs) AND is_active = true
    );

  FOREACH v_slug IN ARRAY p_slugs LOOP
    SELECT id INTO v_cat_id
    FROM public.business_categories
    WHERE slug = lower(trim(v_slug)) AND is_active = true
    LIMIT 1;

    IF v_cat_id IS NOT NULL THEN
      v_idx := v_idx + 1;
      INSERT INTO public.business_category_assignments (business_id, category_id, is_primary)
      VALUES (p_business_id, v_cat_id, v_idx = 1)
      ON CONFLICT (business_id, category_id)
      DO UPDATE SET is_primary = (v_idx = 1);
    END IF;
  END LOOP;

  IF v_idx = 0 THEN
    RAISE EXCEPTION 'No valid active business categories supplied';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', bc.id,
        'slug', bc.slug,
        'name', bc.name,
        'isPrimary', bca.is_primary
      )
      ORDER BY bca.is_primary DESC, bc.sort_order ASC
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM public.business_category_assignments bca
  JOIN public.business_categories bc ON bc.id = bca.category_id
  WHERE bca.business_id = p_business_id;

  RETURN v_result;
END;
$$;

-- ============================================================================
-- 5. ATOMIC RPC: stock_adjust_inventory_tx(p_payload JSONB)
--    Server-side transactional stock adjustment, quarantine, and reservation.
--    Locks stock_levels row FOR UPDATE and enforces non-negative invariants.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.stock_adjust_inventory_tx(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_business_id UUID := (p_payload->>'business_id')::UUID;
  v_branch_id UUID := (p_payload->>'branch_id')::UUID;
  v_variant_id UUID := (p_payload->>'variant_id')::UUID;
  v_actor_member_id UUID := NULLIF(p_payload->>'actor_member_id', '')::UUID;
  v_operation TEXT := lower(trim(COALESCE(p_payload->>'operation', 'adjust')));
  v_qty NUMERIC(14,3) := (p_payload->>'quantity')::NUMERIC(14,3);
  v_reason TEXT := COALESCE(NULLIF(trim(p_payload->>'reason'), ''), 'Manual stock adjustment');
  v_notes TEXT := NULLIF(trim(p_payload->>'notes'), '');
  v_variant RECORD;
  v_sl RECORD;
  v_delta NUMERIC(14,3) := 0;
  v_new_on_hand NUMERIC(14,3);
  v_new_quarantined NUMERIC(14,3);
  v_new_reserved NUMERIC(14,3);
  v_move_type TEXT := 'manual_adjustment';
  v_ref_type TEXT := 'adjustment';
  v_ref_id UUID := NULL;
BEGIN
  IF v_business_id IS NULL OR v_branch_id IS NULL OR v_variant_id IS NULL THEN
    RAISE EXCEPTION 'business_id, branch_id, and variant_id are required';
  END IF;
  IF v_qty IS NULL THEN
    RAISE EXCEPTION 'quantity is required';
  END IF;

  SELECT pv.id, pv.cost_price, p.allow_negative_stock
  INTO v_variant
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id AND p.business_id = v_business_id
  WHERE pv.id = v_variant_id
    AND pv.business_id = v_business_id
    AND pv.deleted_at IS NULL
    AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product variant not found for this business';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches b
    WHERE b.id = v_branch_id AND b.business_id = v_business_id AND b.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Branch does not belong to this business';
  END IF;

  INSERT INTO public.stock_levels (business_id, branch_id, variant_id, quantity_on_hand, average_cost)
  VALUES (v_business_id, v_branch_id, v_variant_id, 0, COALESCE(v_variant.cost_price, 0))
  ON CONFLICT (branch_id, variant_id) DO NOTHING;

  SELECT * INTO v_sl
  FROM public.stock_levels
  WHERE branch_id = v_branch_id AND variant_id = v_variant_id AND business_id = v_business_id
  FOR UPDATE;

  v_new_on_hand := v_sl.quantity_on_hand;
  v_new_quarantined := v_sl.quantity_quarantined;
  v_new_reserved := v_sl.quantity_reserved;

  IF v_operation = 'add' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Add quantity must be positive'; END IF;
    v_delta := v_qty;
    v_new_on_hand := v_sl.quantity_on_hand + v_qty;
    v_move_type := 'adjustment_in';
  ELSIF v_operation = 'deduct' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Deduct quantity must be positive'; END IF;
    IF NOT v_variant.allow_negative_stock AND (v_sl.quantity_on_hand - v_sl.quantity_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient available stock to deduct % units', v_qty;
    END IF;
    v_delta := -v_qty;
    v_new_on_hand := v_sl.quantity_on_hand - v_qty;
    v_move_type := 'adjustment_out';
  ELSIF v_operation = 'set' THEN
    IF v_qty < 0 THEN RAISE EXCEPTION 'Stock level cannot be negative'; END IF;
    IF v_qty < v_sl.quantity_reserved THEN
      RAISE EXCEPTION 'New stock level cannot be less than reserved quantity (%)', v_sl.quantity_reserved;
    END IF;
    v_delta := v_qty - v_sl.quantity_on_hand;
    v_new_on_hand := v_qty;
    v_move_type := 'stocktake_adjustment';
  ELSIF v_operation = 'quarantine' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Quarantine quantity must be positive'; END IF;
    IF (v_sl.quantity_on_hand - v_sl.quantity_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient available stock to move % units to quarantine', v_qty;
    END IF;
    v_delta := -v_qty;
    v_new_on_hand := v_sl.quantity_on_hand - v_qty;
    v_new_quarantined := v_sl.quantity_quarantined + v_qty;
    v_move_type := 'quarantine_in';
    v_ref_type := 'quarantine_record';

    INSERT INTO public.quarantine_records (
      business_id, branch_id, variant_id, source_type, quantity,
      unit_cost, status, reason, disposition_note, created_by
    ) VALUES (
      v_business_id, v_branch_id, v_variant_id, 'manual', v_qty,
      v_sl.average_cost, 'open', v_reason, v_notes, v_actor_member_id
    ) RETURNING id INTO v_ref_id;
  ELSIF v_operation = 'release_quarantine' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Release quantity must be positive'; END IF;
    IF v_sl.quantity_quarantined < v_qty THEN
      RAISE EXCEPTION 'Insufficient quarantined stock (%)', v_sl.quantity_quarantined;
    END IF;
    v_delta := v_qty;
    v_new_on_hand := v_sl.quantity_on_hand + v_qty;
    v_new_quarantined := v_sl.quantity_quarantined - v_qty;
    v_move_type := 'quarantine_restock';
  ELSIF v_operation = 'writeoff_quarantine' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Write-off quantity must be positive'; END IF;
    IF v_sl.quantity_quarantined < v_qty THEN
      RAISE EXCEPTION 'Insufficient quarantined stock (%)', v_sl.quantity_quarantined;
    END IF;
    v_delta := -v_qty;
    v_new_quarantined := v_sl.quantity_quarantined - v_qty;
    v_move_type := 'damage_writeoff';
  ELSIF v_operation = 'reserve' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Reserve quantity must be positive'; END IF;
    IF (v_sl.quantity_on_hand - v_sl.quantity_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient available stock to reserve % units', v_qty;
    END IF;
    v_delta := 0;
    v_new_reserved := v_sl.quantity_reserved + v_qty;
    v_move_type := 'reservation_hold';
  ELSIF v_operation = 'release_reserve' THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Release reserve quantity must be positive'; END IF;
    IF v_sl.quantity_reserved < v_qty THEN
      RAISE EXCEPTION 'Cannot release more than reserved quantity (%)', v_sl.quantity_reserved;
    END IF;
    v_delta := 0;
    v_new_reserved := v_sl.quantity_reserved - v_qty;
    v_move_type := 'reservation_release';
  ELSE
    RAISE EXCEPTION 'Unsupported stock operation: %', v_operation;
  END IF;

  UPDATE public.stock_levels
  SET quantity_on_hand = v_new_on_hand,
      quantity_quarantined = v_new_quarantined,
      quantity_reserved = v_new_reserved,
      updated_at = now()
  WHERE id = v_sl.id;

  INSERT INTO public.stock_movements (
    business_id, branch_id, variant_id, movement_type, quantity_delta,
    unit_cost, reference_type, reference_id, reason, performed_by
  ) VALUES (
    v_business_id, v_branch_id, v_variant_id, v_move_type, v_delta,
    v_sl.average_cost, v_ref_type, v_ref_id,
    CASE WHEN v_notes IS NOT NULL THEN v_reason || ' — ' || v_notes ELSE v_reason END,
    v_actor_member_id
  );

  RETURN jsonb_build_object(
    'variant_id', v_variant_id,
    'branch_id', v_branch_id,
    'quantity_on_hand', v_new_on_hand,
    'quantity_reserved', v_new_reserved,
    'quantity_quarantined', v_new_quarantined,
    'quantity_available', GREATEST(v_new_on_hand - v_new_reserved, 0),
    'delta', v_delta,
    'movement_type', v_move_type,
    'reference_id', v_ref_id
  );
END;
$$;

-- ============================================================================
-- 6. ATOMIC RPC: stock_receive_inventory_tx(p_payload JSONB)
--    Receives stock directly OR against a Purchase Order.
--    Tracks purchase_order_items.quantity_received so PO inventory is NEVER
--    double-added. Recalculates weighted moving average cost & optionally
--    queues a pending label batch in label_batches / label_batch_items.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.stock_receive_inventory_tx(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_business_id UUID := (p_payload->>'business_id')::UUID;
  v_branch_id UUID := (p_payload->>'branch_id')::UUID;
  v_actor_member_id UUID := NULLIF(p_payload->>'actor_member_id', '')::UUID;
  v_supplier_id UUID := NULLIF(p_payload->>'supplier_id', '')::UUID;
  v_po_id UUID := NULLIF(p_payload->>'purchase_order_id', '')::UUID;
  v_invoice_no TEXT := NULLIF(trim(p_payload->>'invoice_number'), '');
  v_payment_method TEXT := COALESCE(NULLIF(trim(p_payload->>'payment_method'), ''), 'cash');
  v_paid_amount NUMERIC(14,2) := COALESCE(NULLIF(p_payload->>'paid_amount', '')::NUMERIC(14,2), 0);
  v_source_mode TEXT := COALESCE(NULLIF(trim(p_payload->>'source_mode'), ''), 'manual');
  v_create_labels BOOLEAN := COALESCE((p_payload->>'create_label_batch')::BOOLEAN, true);
  v_notes TEXT := NULLIF(trim(p_payload->>'notes'), '');
  v_items JSONB := p_payload->'items';
  v_grn_id UUID;
  v_grn_no TEXT;
  v_label_batch_id UUID;
  v_label_batch_no TEXT;
  v_item JSONB;
  v_variant_id UUID;
  v_po_item_id UUID;
  v_qty NUMERIC(14,3);
  v_unit_cost NUMERIC(14,4);
  v_cur_qty NUMERIC(14,3);
  v_cur_avg NUMERIC(14,4);
  v_new_avg NUMERIC(14,4);
  v_total_qty NUMERIC(14,3) := 0;
  v_total_cost NUMERIC(14,2) := 0;
  v_var RECORD;
  v_po_item RECORD;
  v_primary_barcode TEXT;
  v_remaining_po_items INTEGER;
BEGIN
  IF v_business_id IS NULL OR v_branch_id IS NULL THEN
    RAISE EXCEPTION 'business_id and branch_id are required';
  END IF;
  IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'At least one received line item is required';
  END IF;
  IF v_paid_amount < 0 THEN
    RAISE EXCEPTION 'paid_amount cannot be negative';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches b
    WHERE b.id = v_branch_id AND b.business_id = v_business_id AND b.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Branch does not belong to this business';
  END IF;

  IF v_po_id IS NOT NULL THEN
    SELECT po.supplier_id INTO v_supplier_id
    FROM public.purchase_orders po
    WHERE po.id = v_po_id AND po.business_id = v_business_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Purchase order not found for this business';
    END IF;
    v_source_mode := 'po';
  END IF;

  IF v_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.suppliers s
    WHERE s.id = v_supplier_id AND s.business_id = v_business_id AND s.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Supplier does not belong to this business';
  END IF;

  -- Duplicate supplier invoice guard
  IF v_supplier_id IS NOT NULL AND v_invoice_no IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.goods_receipts gr
      WHERE gr.business_id = v_business_id
        AND gr.supplier_id = v_supplier_id
        AND lower(gr.supplier_invoice_number) = lower(v_invoice_no)
    ) THEN
      RAISE EXCEPTION 'Invoice % has already been received for this supplier', v_invoice_no;
    END IF;
  END IF;

  v_grn_no := 'GRN-' || to_char(now(), 'YYYYMMDD-HH24MISS') || '-' || substring(gen_random_uuid()::text, 1, 4);

  INSERT INTO public.goods_receipts (
    business_id, branch_id, purchase_order_id, supplier_id,
    grn_number, source_mode, supplier_invoice_number, payment_method,
    paid_amount, received_by, notes
  ) VALUES (
    v_business_id, v_branch_id, v_po_id, v_supplier_id,
    v_grn_no, v_source_mode, v_invoice_no, v_payment_method,
    v_paid_amount, v_actor_member_id, v_notes
  ) RETURNING id INTO v_grn_id;

  IF v_create_labels THEN
    v_label_batch_no := 'LB-' || to_char(now(), 'YYYYMMDD-HH24MISS') || '-' || substring(gen_random_uuid()::text, 1, 4);
    INSERT INTO public.label_batches (
      business_id, branch_id, batch_number, source_type, source_id, status, notes, created_by
    ) VALUES (
      v_business_id, v_branch_id, v_label_batch_no, 'receive', v_grn_id, 'pending',
      COALESCE(v_invoice_no, v_grn_no), v_actor_member_id
    ) RETURNING id INTO v_label_batch_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_po_item_id := NULLIF(v_item->>'purchase_order_item_id', '')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC(14,3);
    v_unit_cost := COALESCE(NULLIF(v_item->>'unit_cost', '')::NUMERIC(14,4), 0);

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Received quantity must be greater than zero';
    END IF;
    IF v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Unit cost cannot be negative';
    END IF;

    SELECT pv.id, pv.sku, pv.variant_name, pv.selling_price, pv.sale_price, pv.cost_price,
           p.name AS product_name, p.base_selling_price, p.sale_price AS product_sale_price
    INTO v_var
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id AND p.business_id = v_business_id
    WHERE pv.id = v_variant_id AND pv.business_id = v_business_id AND pv.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Variant % not found for this business', v_variant_id;
    END IF;

    -- If linked to a PO, prevent over-receiving / double-adding stock
    IF v_po_id IS NOT NULL THEN
      SELECT poi.* INTO v_po_item
      FROM public.purchase_order_items poi
      WHERE poi.purchase_order_id = v_po_id
        AND poi.business_id = v_business_id
        AND (
          (v_po_item_id IS NOT NULL AND poi.id = v_po_item_id)
          OR (v_po_item_id IS NULL AND poi.variant_id = v_variant_id)
        )
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Purchase order line not found for variant %', v_variant_id;
      END IF;

      IF (COALESCE(v_po_item.quantity_received, 0) + v_qty) > v_po_item.quantity_ordered THEN
        RAISE EXCEPTION 'Cannot receive % units; only % remaining on PO',
          v_qty, (v_po_item.quantity_ordered - COALESCE(v_po_item.quantity_received, 0));
      END IF;

      UPDATE public.purchase_order_items
      SET quantity_received = COALESCE(quantity_received, 0) + v_qty
      WHERE id = v_po_item.id;
    END IF;

    INSERT INTO public.goods_receipt_items (
      business_id, goods_receipt_id, variant_id, quantity_received, actual_unit_cost
    ) VALUES (
      v_business_id, v_grn_id, v_variant_id, v_qty, v_unit_cost
    );

    INSERT INTO public.stock_levels (business_id, branch_id, variant_id, quantity_on_hand, average_cost)
    VALUES (v_business_id, v_branch_id, v_variant_id, 0, v_unit_cost)
    ON CONFLICT (branch_id, variant_id) DO NOTHING;

    SELECT quantity_on_hand, average_cost INTO v_cur_qty, v_cur_avg
    FROM public.stock_levels
    WHERE branch_id = v_branch_id AND variant_id = v_variant_id
    FOR UPDATE;

    IF (GREATEST(v_cur_qty, 0) + v_qty) > 0 THEN
      v_new_avg := ROUND(
        ((GREATEST(v_cur_qty, 0) * v_cur_avg) + (v_qty * v_unit_cost))
        / (GREATEST(v_cur_qty, 0) + v_qty),
        4
      );
    ELSE
      v_new_avg := v_unit_cost;
    END IF;

    UPDATE public.stock_levels
    SET quantity_on_hand = quantity_on_hand + v_qty,
        average_cost = v_new_avg,
        updated_at = now()
    WHERE branch_id = v_branch_id AND variant_id = v_variant_id;

    IF v_unit_cost > 0 THEN
      UPDATE public.product_variants
      SET cost_price = ROUND(v_unit_cost::numeric, 2), updated_at = now()
      WHERE id = v_variant_id AND business_id = v_business_id;
    END IF;

    INSERT INTO public.stock_movements (
      business_id, branch_id, variant_id, movement_type, quantity_delta,
      unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES (
      v_business_id, v_branch_id, v_variant_id,
      CASE WHEN v_po_id IS NOT NULL THEN 'purchase_receive' ELSE 'stock_receive' END,
      v_qty, v_unit_cost, 'goods_receipt', v_grn_id,
      COALESCE('Receive ' || v_invoice_no, 'Stock receive ' || v_grn_no),
      v_actor_member_id
    );

    v_total_qty := v_total_qty + v_qty;
    v_total_cost := v_total_cost + ROUND((v_qty * v_unit_cost)::numeric, 2);

    IF v_create_labels AND v_label_batch_id IS NOT NULL THEN
      SELECT pb.barcode INTO v_primary_barcode
      FROM public.product_barcodes pb
      WHERE pb.variant_id = v_variant_id
        AND pb.business_id = v_business_id
        AND COALESCE(pb.is_active, true) = true
      ORDER BY pb.is_primary DESC, pb.created_at ASC
      LIMIT 1;

      INSERT INTO public.label_batch_items (
        business_id, label_batch_id, variant_id, requested_qty,
        barcode_snapshot, sku_snapshot, product_name_snapshot, variant_label_snapshot,
        price_snapshot, sale_price_snapshot
      ) VALUES (
        v_business_id, v_label_batch_id, v_variant_id, GREATEST(1, ROUND(v_qty)::INTEGER),
        COALESCE(v_primary_barcode, v_var.sku, 'SKU-' || substring(v_variant_id::text, 1, 8)),
        v_var.sku, v_var.product_name, COALESCE(v_var.variant_name, 'Standard'),
        COALESCE(v_var.selling_price, v_var.base_selling_price, 0),
        COALESCE(v_var.sale_price, v_var.product_sale_price)
      );
    END IF;
  END LOOP;

  UPDATE public.goods_receipts
  SET total_cost = v_total_cost
  WHERE id = v_grn_id;

  IF v_po_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_remaining_po_items
    FROM public.purchase_order_items
    WHERE purchase_order_id = v_po_id
      AND COALESCE(quantity_received, 0) < quantity_ordered;

    UPDATE public.purchase_orders
    SET status = CASE WHEN v_remaining_po_items = 0 THEN 'received' ELSE 'partial' END,
        updated_at = now()
    WHERE id = v_po_id;

    INSERT INTO public.purchase_order_events (
      business_id, purchase_order_id, event_type, actor_member_id, payload
    ) VALUES (
      v_business_id, v_po_id,
      CASE WHEN v_remaining_po_items = 0 THEN 'received' ELSE 'partially_received' END,
      v_actor_member_id,
      jsonb_build_object('goods_receipt_id', v_grn_id, 'grn_number', v_grn_no, 'received_qty', v_total_qty)
    );
  END IF;

  RETURN jsonb_build_object(
    'goods_receipt_id', v_grn_id,
    'grn_number', v_grn_no,
    'total_quantity', v_total_qty,
    'total_cost', v_total_cost,
    'paid_amount', v_paid_amount,
    'payable_amount', GREATEST(v_total_cost - v_paid_amount, 0),
    'label_batch_id', v_label_batch_id,
    'label_batch_number', v_label_batch_no
  );
END;
$$;

-- ============================================================================
-- 7. ATOMIC RPC: stock_transfer_inventory_tx(p_payload JSONB)
--    Atomically transfers stock between two branches of the SAME business.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.stock_transfer_inventory_tx(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_business_id UUID := (p_payload->>'business_id')::UUID;
  v_from_branch_id UUID := (p_payload->>'from_branch_id')::UUID;
  v_to_branch_id UUID := (p_payload->>'to_branch_id')::UUID;
  v_actor_member_id UUID := NULLIF(p_payload->>'actor_member_id', '')::UUID;
  v_notes TEXT := NULLIF(trim(p_payload->>'notes'), '');
  v_items JSONB := p_payload->'items';
  v_transfer_id UUID;
  v_transfer_no TEXT;
  v_item JSONB;
  v_variant_id UUID;
  v_qty NUMERIC(14,3);
  v_src RECORD;
  v_total_qty NUMERIC(14,3) := 0;
BEGIN
  IF v_business_id IS NULL OR v_from_branch_id IS NULL OR v_to_branch_id IS NULL THEN
    RAISE EXCEPTION 'business_id, from_branch_id, and to_branch_id are required';
  END IF;
  IF v_from_branch_id = v_to_branch_id THEN
    RAISE EXCEPTION 'Source and destination branches must be different';
  END IF;
  IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'At least one transfer item is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches WHERE id = v_from_branch_id AND business_id = v_business_id AND deleted_at IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.branches WHERE id = v_to_branch_id AND business_id = v_business_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Both branches must belong to this business';
  END IF;

  v_transfer_no := 'TRF-' || to_char(now(), 'YYYYMMDD-HH24MISS') || '-' || substring(gen_random_uuid()::text, 1, 4);

  INSERT INTO public.stock_transfers (
    business_id, from_branch_id, to_branch_id, transfer_number,
    status, notes, created_by, received_by, dispatched_at, received_at
  ) VALUES (
    v_business_id, v_from_branch_id, v_to_branch_id, v_transfer_no,
    'received', v_notes, v_actor_member_id, v_actor_member_id, now(), now()
  ) RETURNING id INTO v_transfer_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC(14,3);

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Transfer quantity must be greater than zero';
    END IF;

    SELECT * INTO v_src
    FROM public.stock_levels
    WHERE branch_id = v_from_branch_id AND variant_id = v_variant_id AND business_id = v_business_id
    FOR UPDATE;

    IF NOT FOUND OR (v_src.quantity_on_hand - v_src.quantity_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient available stock in source branch for variant %', v_variant_id;
    END IF;

    UPDATE public.stock_levels
    SET quantity_on_hand = quantity_on_hand - v_qty, updated_at = now()
    WHERE id = v_src.id;

    INSERT INTO public.stock_levels (business_id, branch_id, variant_id, quantity_on_hand, average_cost)
    VALUES (v_business_id, v_to_branch_id, v_variant_id, v_qty, v_src.average_cost)
    ON CONFLICT (branch_id, variant_id)
    DO UPDATE SET
      quantity_on_hand = public.stock_levels.quantity_on_hand + EXCLUDED.quantity_on_hand,
      updated_at = now();

    INSERT INTO public.stock_transfer_items (
      business_id, transfer_id, variant_id, quantity_sent, quantity_received
    ) VALUES (
      v_business_id, v_transfer_id, v_variant_id, v_qty, v_qty
    );

    INSERT INTO public.stock_movements (
      business_id, branch_id, variant_id, movement_type, quantity_delta,
      unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES
      (v_business_id, v_from_branch_id, v_variant_id, 'transfer_out', -v_qty, v_src.average_cost, 'stock_transfer', v_transfer_id, COALESCE(v_notes, 'Transfer ' || v_transfer_no), v_actor_member_id),
      (v_business_id, v_to_branch_id,   v_variant_id, 'transfer_in',   v_qty, v_src.average_cost, 'stock_transfer', v_transfer_id, COALESCE(v_notes, 'Transfer ' || v_transfer_no), v_actor_member_id);

    v_total_qty := v_total_qty + v_qty;
  END LOOP;

  INSERT INTO public.stock_transfer_events (
    business_id, transfer_id, event_type, actor_member_id, payload
  ) VALUES (
    v_business_id, v_transfer_id, 'received', v_actor_member_id,
    jsonb_build_object('transfer_number', v_transfer_no, 'total_quantity', v_total_qty)
  );

  RETURN jsonb_build_object(
    'transfer_id', v_transfer_id,
    'transfer_number', v_transfer_no,
    'total_quantity', v_total_qty,
    'status', 'received'
  );
END;
$$;

COMMIT;
