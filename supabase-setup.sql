-- =============================================================================
-- WEIGHING SCALE BUSINESS MANAGEMENT SYSTEM - SUPABASE SETUP SCRIPT
-- =============================================================================
-- Run this entire script in your Supabase Dashboard -> SQL Editor.
-- It creates all tables, relationships, indexes, triggers, stock calculation
-- functions, transactional RPCs, Row Level Security (RLS) policies, and
-- seeds the 11 predefined instruments and default shop types.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. UTILITY TRIGGER FOR updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. CORE TABLES
-- -----------------------------------------------------------------------------

-- 2.1 Profiles (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT 'Business Owner',
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 Business Settings (single-row configuration)
CREATE TABLE IF NOT EXISTS public.business_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name text NOT NULL DEFAULT 'Weighing Scale Store',
  logo_url text DEFAULT '',
  address text DEFAULT '',
  contact_number text DEFAULT '',
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 Shop Types
CREATE TABLE IF NOT EXISTS public.shop_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.4 Instruments
CREATE TABLE IF NOT EXISTS public.instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  brand text DEFAULT '',
  capacity text DEFAULT '',
  notes text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.5 Customers (unique mobile number prevents duplicate customers)
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  mobile text NOT NULL UNIQUE,
  shop_type text NOT NULL DEFAULT 'General Store',
  address text NOT NULL DEFAULT '',
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.6 Dealers
CREATE TABLE IF NOT EXISTS public.dealers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  mobile text DEFAULT '',
  business_name text DEFAULT '',
  address text DEFAULT '',
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.7 Purchases (header)
CREATE TABLE IF NOT EXISTS public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_no text NOT NULL UNIQUE,
  purchase_date date NOT NULL,
  dealer_id uuid REFERENCES public.dealers(id) ON DELETE RESTRICT,
  dealer_name text NOT NULL,
  invoice_number text DEFAULT '',
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'cancelled')),
  cancelled_at timestamptz,
  cancellation_reason text DEFAULT '',
  idempotency_key text UNIQUE,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.8 Purchase Items (line items)
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  instrument_id uuid NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) CHECK (unit_price IS NULL OR unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.9 Sales (header)
CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no text NOT NULL UNIQUE,
  sale_date date NOT NULL,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  customer_name text NOT NULL,
  customer_mobile text NOT NULL,
  shop_type text NOT NULL,
  customer_address text NOT NULL DEFAULT '',
  payment_status text NOT NULL DEFAULT 'Paid' CHECK (payment_status IN ('Paid', 'Unpaid', 'Partial')),
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'cancelled')),
  cancelled_at timestamptz,
  cancellation_reason text DEFAULT '',
  idempotency_key text UNIQUE,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.10 Sale Items (line items)
CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  instrument_id uuid NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) CHECK (unit_price IS NULL OR unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.11 Opening Stock (one-time pre-system balance per instrument)
CREATE TABLE IF NOT EXISTS public.opening_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id uuid NOT NULL UNIQUE REFERENCES public.instruments(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  effective_date date NOT NULL,
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.12 Stock Adjustments
CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id uuid NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  adjustment_date date NOT NULL,
  quantity_delta integer NOT NULL,
  reason text DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.13 Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  reason text DEFAULT '',
  performed_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. INDEXES
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_purchases_date ON public.purchases(purchase_date);
CREATE INDEX IF NOT EXISTS idx_purchases_status ON public.purchases(status);
CREATE INDEX IF NOT EXISTS idx_purchases_dealer_id ON public.purchases(dealer_id);
CREATE INDEX IF NOT EXISTS idx_purchases_created_by ON public.purchases(created_by);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON public.purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_instrument_id ON public.purchase_items(instrument_id);

CREATE INDEX IF NOT EXISTS idx_sales_date ON public.sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_sales_status ON public.sales(status);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_by ON public.sales(created_by);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_instrument_id ON public.sale_items(instrument_id);

CREATE INDEX IF NOT EXISTS idx_customers_mobile ON public.customers(mobile);
CREATE INDEX IF NOT EXISTS idx_customers_name ON public.customers(name);
CREATE INDEX IF NOT EXISTS idx_dealers_name ON public.dealers(name);
CREATE INDEX IF NOT EXISTS idx_adjustments_inst_date ON public.stock_adjustments(instrument_id, adjustment_date);
CREATE INDEX IF NOT EXISTS idx_adjustments_created_by ON public.stock_adjustments(created_by);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_by ON public.audit_logs(performed_by);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. TRIGGERS
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_business_settings_updated_at ON public.business_settings;
CREATE TRIGGER trg_business_settings_updated_at BEFORE UPDATE ON public.business_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_shop_types_updated_at ON public.shop_types;
CREATE TRIGGER trg_shop_types_updated_at BEFORE UPDATE ON public.shop_types FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_instruments_updated_at ON public.instruments;
CREATE TRIGGER trg_instruments_updated_at BEFORE UPDATE ON public.instruments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_dealers_updated_at ON public.dealers;
CREATE TRIGGER trg_dealers_updated_at BEFORE UPDATE ON public.dealers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_purchases_updated_at ON public.purchases;
CREATE TRIGGER trg_purchases_updated_at BEFORE UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_purchase_items_updated_at ON public.purchase_items;
CREATE TRIGGER trg_purchase_items_updated_at BEFORE UPDATE ON public.purchase_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_updated_at ON public.sales;
CREATE TRIGGER trg_sales_updated_at BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_sale_items_updated_at ON public.sale_items;
CREATE TRIGGER trg_sale_items_updated_at BEFORE UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_opening_stock_updated_at ON public.opening_stock;
CREATE TRIGGER trg_opening_stock_updated_at BEFORE UPDATE ON public.opening_stock FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_stock_adjustments_updated_at ON public.stock_adjustments;
CREATE TRIGGER trg_stock_adjustments_updated_at BEFORE UPDATE ON public.stock_adjustments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile when a new Supabase Auth user is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_owner boolean;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.profiles WHERE role = 'owner') INTO v_has_owner;
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'User'), '@', 1)),
    CASE WHEN v_has_owner THEN 'staff' ELSE 'owner' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for any auth users created before running this SQL
INSERT INTO public.profiles (id, full_name, role)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'full_name', split_part(COALESCE(u.email, 'User'), '@', 1)),
  'owner'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. SEED INITIAL DATA
-- -----------------------------------------------------------------------------

INSERT INTO public.business_settings (id, business_name, address, contact_number, low_stock_threshold)
VALUES (1, 'Weighing Scale Business', '', '', 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.shop_types (name, is_default) VALUES
  ('Rice Mill', true),
  ('Grocery Store', true),
  ('Vegetable Store', true),
  ('Kirana Store', true),
  ('Wholesale Shop', true),
  ('Jewellery Shop', true),
  ('General Store', true),
  ('Retail Shop', true),
  ('Other', true)
ON CONFLICT (name) DO NOTHING;

-- Exact 11 predefined instruments (spellings preserved strictly)
INSERT INTO public.instruments (name, brand, capacity, notes, is_active) VALUES
  ('SANSUIANS 20 kg', 'SANSUIANS', '20 kg', 'Preloaded standard model', true),
  ('SANSUIANS 30 kg', 'SANSUIANS', '30 kg', 'Preloaded standard model', true),
  ('SANSUIANS 100 kg', 'SANSUIANS', '100 kg', 'Preloaded standard model', true),
  ('SANSIANS 200 kg', 'SANSIANS', '200 kg', 'Preloaded standard model', true),
  ('PHILIPS 100 kg', 'PHILIPS', '100 kg', 'Preloaded standard model', true),
  ('SANSUIANS 50 kg', 'SANSUIANS', '50 kg', 'Preloaded standard model', true),
  ('PHOENIX 20 kg', 'PHOENIX', '20 kg', 'Preloaded standard model', true),
  ('PHOENIX 30 kg', 'PHOENIX', '30 kg', 'Preloaded standard model', true),
  ('RAJALAXMI 100 kg', 'RAJALAXMI', '100 kg', 'Preloaded standard model', true),
  ('RAJALAXMI 20 kg', 'RAJALAXMI', '20 kg', 'Preloaded standard model', true),
  ('RAJALAXMI 30 kg', 'RAJALAXMI', '30 kg', 'Preloaded standard model', true)
ON CONFLICT (name) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. AUTHORIZATION HELPER
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_authorized_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('owner', 'manager', 'staff')
    );
$$;

-- -----------------------------------------------------------------------------
-- 7. STOCK CALCULATION FUNCTIONS
-- -----------------------------------------------------------------------------

-- 7.1 Monthly Inventory Calculation (Carry-Forward from Previous Months)
CREATE OR REPLACE FUNCTION public.get_monthly_inventory(p_year integer, p_month integer)
RETURNS TABLE (
  instrument_id uuid,
  instrument_name text,
  brand text,
  capacity text,
  is_active boolean,
  opening_stock integer,
  purchased integer,
  total_available integer,
  sold integer,
  adjustments integer,
  closing_stock integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start date;
  v_month_end date;
BEGIN
  IF p_month < 1 OR p_month > 12 OR p_year < 2000 OR p_year > 2100 THEN
    RAISE EXCEPTION 'INVALID_PERIOD: Invalid month or year.';
  END IF;

  v_month_start := make_date(p_year, p_month, 1);
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;

  RETURN QUERY
  WITH open_bal AS (
    SELECT os.instrument_id, os.quantity
    FROM public.opening_stock os
    WHERE os.effective_date <= v_month_end
  ),
  prior_pur AS (
    SELECT pi.instrument_id, SUM(pi.quantity)::integer AS qty
    FROM public.purchase_items pi
    JOIN public.purchases p ON p.id = pi.purchase_id
    WHERE p.status = 'valid' AND p.purchase_date < v_month_start
    GROUP BY pi.instrument_id
  ),
  prior_sal AS (
    SELECT si.instrument_id, SUM(si.quantity)::integer AS qty
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE s.status = 'valid' AND s.sale_date < v_month_start
    GROUP BY si.instrument_id
  ),
  prior_adj AS (
    SELECT sa.instrument_id, SUM(sa.quantity_delta)::integer AS qty
    FROM public.stock_adjustments sa
    WHERE sa.adjustment_date < v_month_start
    GROUP BY sa.instrument_id
  ),
  curr_pur AS (
    SELECT pi.instrument_id, SUM(pi.quantity)::integer AS qty
    FROM public.purchase_items pi
    JOIN public.purchases p ON p.id = pi.purchase_id
    WHERE p.status = 'valid' AND p.purchase_date BETWEEN v_month_start AND v_month_end
    GROUP BY pi.instrument_id
  ),
  curr_sal AS (
    SELECT si.instrument_id, SUM(si.quantity)::integer AS qty
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE s.status = 'valid' AND s.sale_date BETWEEN v_month_start AND v_month_end
    GROUP BY si.instrument_id
  ),
  curr_adj AS (
    SELECT sa.instrument_id, SUM(sa.quantity_delta)::integer AS qty
    FROM public.stock_adjustments sa
    WHERE sa.adjustment_date BETWEEN v_month_start AND v_month_end
    GROUP BY sa.instrument_id
  )
  SELECT
    i.id AS instrument_id,
    i.name AS instrument_name,
    COALESCE(i.brand, '') AS brand,
    COALESCE(i.capacity, '') AS capacity,
    i.is_active,
    (COALESCE(ob.quantity, 0) + COALESCE(pp.qty, 0) - COALESCE(ps.qty, 0) + COALESCE(pa.qty, 0))::integer AS opening_stock,
    COALESCE(cp.qty, 0)::integer AS purchased,
    (COALESCE(ob.quantity, 0) + COALESCE(pp.qty, 0) - COALESCE(ps.qty, 0) + COALESCE(pa.qty, 0) + COALESCE(cp.qty, 0))::integer AS total_available,
    COALESCE(cs.qty, 0)::integer AS sold,
    COALESCE(ca.qty, 0)::integer AS adjustments,
    (COALESCE(ob.quantity, 0) + COALESCE(pp.qty, 0) - COALESCE(ps.qty, 0) + COALESCE(pa.qty, 0) + COALESCE(cp.qty, 0) - COALESCE(cs.qty, 0) + COALESCE(ca.qty, 0))::integer AS closing_stock
  FROM public.instruments i
  LEFT JOIN open_bal ob ON ob.instrument_id = i.id
  LEFT JOIN prior_pur pp ON pp.instrument_id = i.id
  LEFT JOIN prior_sal ps ON ps.instrument_id = i.id
  LEFT JOIN prior_adj pa ON pa.instrument_id = i.id
  LEFT JOIN curr_pur cp ON cp.instrument_id = i.id
  LEFT JOIN curr_sal cs ON cs.instrument_id = i.id
  LEFT JOIN curr_adj ca ON ca.instrument_id = i.id
  ORDER BY i.name ASC;
END;
$$;

-- 7.2 Single Instrument Summary for Sales Form
CREATE OR REPLACE FUNCTION public.get_instrument_month_summary(
  p_instrument_id uuid,
  p_year integer,
  p_month integer
)
RETURNS TABLE (
  instrument_id uuid,
  instrument_name text,
  opening_stock integer,
  purchased integer,
  total_available integer,
  sold integer,
  adjustments integer,
  closing_stock integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    inv.instrument_id,
    inv.instrument_name,
    inv.opening_stock,
    inv.purchased,
    inv.total_available,
    inv.sold,
    inv.adjustments,
    inv.closing_stock
  FROM public.get_monthly_inventory(p_year, p_month) inv
  WHERE inv.instrument_id = p_instrument_id;
$$;

-- 7.3 Internal Stock Guard (prevents negative inventory across target & future months)
CREATE OR REPLACE FUNCTION public.validate_no_negative_stock(
  p_instrument_ids uuid[],
  p_from_date date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inst_id uuid;
  v_inst_name text;
  v_start_month date;
  v_end_month date;
  v_m date;
  v_month_end date;
  v_closing integer;
BEGIN
  v_start_month := date_trunc('month', p_from_date)::date;

  SELECT GREATEST(
    v_start_month,
    date_trunc('month', CURRENT_DATE)::date,
    COALESCE((SELECT MAX(date_trunc('month', purchase_date)::date) FROM public.purchases WHERE status = 'valid'), v_start_month),
    COALESCE((SELECT MAX(date_trunc('month', sale_date)::date) FROM public.sales WHERE status = 'valid'), v_start_month),
    COALESCE((SELECT MAX(date_trunc('month', adjustment_date)::date) FROM public.stock_adjustments), v_start_month)
  ) INTO v_end_month;

  FOR v_inst_id IN
    SELECT DISTINCT unnest(p_instrument_ids) ORDER BY 1
  LOOP
    SELECT name INTO v_inst_name FROM public.instruments WHERE id = v_inst_id;

    v_m := v_start_month;
    WHILE v_m <= v_end_month LOOP
      v_month_end := (v_m + interval '1 month - 1 day')::date;

      SELECT
        COALESCE((SELECT os.quantity FROM public.opening_stock os WHERE os.instrument_id = v_inst_id AND os.effective_date <= v_month_end), 0)
        + COALESCE((SELECT SUM(pi.quantity) FROM public.purchase_items pi JOIN public.purchases p ON p.id = pi.purchase_id WHERE pi.instrument_id = v_inst_id AND p.status = 'valid' AND p.purchase_date <= v_month_end), 0)
        - COALESCE((SELECT SUM(si.quantity) FROM public.sale_items si JOIN public.sales s ON s.id = si.sale_id WHERE si.instrument_id = v_inst_id AND s.status = 'valid' AND s.sale_date <= v_month_end), 0)
        + COALESCE((SELECT SUM(sa.quantity_delta) FROM public.stock_adjustments sa WHERE sa.instrument_id = v_inst_id AND sa.adjustment_date <= v_month_end), 0)
      INTO v_closing;

      IF v_closing < 0 THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK: Not enough stock available for % in % (resulting balance: %).',
          COALESCE(v_inst_name, v_inst_id::text),
          to_char(v_m, 'Mon YYYY'),
          v_closing;
      END IF;

      v_m := (v_m + interval '1 month')::date;
    END LOOP;
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. TRANSACTIONAL RPCS (PURCHASES, SALES, OPENING STOCK)
-- -----------------------------------------------------------------------------

-- 8.1 Create Purchase (supports multiple instruments)
CREATE OR REPLACE FUNCTION public.create_purchase_tx(
  p_purchase_date date,
  p_dealer_id uuid,
  p_dealer_name text,
  p_invoice_number text,
  p_notes text,
  p_idempotency_key text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_existing_ref text;
  v_dealer_id uuid;
  v_dealer_name text;
  v_purchase_id uuid;
  v_ref_no text;
  v_item jsonb;
  v_inst_id uuid;
  v_qty integer;
  v_price numeric(12,2);
  v_inst_active boolean;
BEGIN
  IF p_purchase_date IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Purchase date is required.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id, reference_no INTO v_existing_id, v_existing_ref
    FROM public.purchases WHERE idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('id', v_existing_id, 'reference_no', v_existing_ref, 'duplicate', true);
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: At least one instrument is required.';
  END IF;

  v_dealer_name := trim(COALESCE(p_dealer_name, ''));
  IF p_dealer_id IS NOT NULL THEN
    SELECT id, name INTO v_dealer_id, v_dealer_name FROM public.dealers WHERE id = p_dealer_id;
    IF v_dealer_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_INPUT: Selected dealer was not found.';
    END IF;
  ELSE
    IF v_dealer_name = '' THEN
      RAISE EXCEPTION 'INVALID_INPUT: Dealer name is required.';
    END IF;
    SELECT id INTO v_dealer_id FROM public.dealers WHERE lower(name) = lower(v_dealer_name) LIMIT 1;
    IF v_dealer_id IS NULL THEN
      INSERT INTO public.dealers (name) VALUES (v_dealer_name) RETURNING id INTO v_dealer_id;
    END IF;
  END IF;

  v_ref_no := 'PUR-' || to_char(p_purchase_date, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.purchases (
    reference_no, purchase_date, dealer_id, dealer_name, invoice_number, notes, idempotency_key, created_by
  )
  VALUES (
    v_ref_no, p_purchase_date, v_dealer_id, v_dealer_name, trim(COALESCE(p_invoice_number, '')),
    trim(COALESCE(p_notes, '')), NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), auth.uid()
  )
  RETURNING id INTO v_purchase_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_inst_id := (v_item->>'instrument_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := CASE WHEN NULLIF(trim(COALESCE(v_item->>'unit_price', '')), '') IS NULL THEN NULL ELSE (v_item->>'unit_price')::numeric(12,2) END;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Purchase quantity must be greater than zero.';
    END IF;
    IF v_price IS NOT NULL AND v_price < 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Purchase price cannot be negative.';
    END IF;

    SELECT is_active INTO v_inst_active FROM public.instruments WHERE id = v_inst_id;
    IF v_inst_active IS NULL THEN
      RAISE EXCEPTION 'INVALID_INPUT: Selected instrument does not exist.';
    END IF;
    IF NOT v_inst_active THEN
      RAISE EXCEPTION 'INVALID_INPUT: Inactive instruments cannot be used for new purchases.';
    END IF;

    INSERT INTO public.purchase_items (purchase_id, instrument_id, quantity, unit_price)
    VALUES (v_purchase_id, v_inst_id, v_qty, v_price);
  END LOOP;

  INSERT INTO public.audit_logs (entity_type, entity_id, action, new_data, performed_by)
  VALUES (
    'purchase', v_purchase_id, 'CREATE',
    jsonb_build_object('reference_no', v_ref_no, 'purchase_date', p_purchase_date, 'dealer_name', v_dealer_name, 'items', p_items),
    auth.uid()
  );

  RETURN jsonb_build_object('id', v_purchase_id, 'reference_no', v_ref_no, 'duplicate', false);
END;
$$;

-- 8.2 Update Purchase
CREATE OR REPLACE FUNCTION public.update_purchase_tx(
  p_purchase_id uuid,
  p_purchase_date date,
  p_dealer_id uuid,
  p_dealer_name text,
  p_invoice_number text,
  p_notes text,
  p_items jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_purchase public.purchases%ROWTYPE;
  v_old_items jsonb;
  v_dealer_id uuid;
  v_dealer_name text;
  v_affected_ids uuid[];
  v_item jsonb;
  v_inst_id uuid;
  v_qty integer;
  v_price numeric(12,2);
BEGIN
  SELECT * INTO v_old_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
  IF v_old_purchase.id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Purchase record not found.';
  END IF;
  IF v_old_purchase.status = 'cancelled' THEN
    RAISE EXCEPTION 'INVALID_STATE: Cancelled purchases cannot be edited.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: At least one instrument is required.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('instrument_id', instrument_id, 'quantity', quantity, 'unit_price', unit_price)), '[]'::jsonb)
  INTO v_old_items FROM public.purchase_items WHERE purchase_id = p_purchase_id;

  -- Lock all old and new instruments deterministically
  SELECT array_agg(DISTINCT id ORDER BY id) INTO v_affected_ids
  FROM (
    SELECT instrument_id AS id FROM public.purchase_items WHERE purchase_id = p_purchase_id
    UNION
    SELECT (el->>'instrument_id')::uuid AS id FROM jsonb_array_elements(p_items) el
  ) t;

  PERFORM 1 FROM public.instruments WHERE id = ANY(v_affected_ids) ORDER BY id FOR UPDATE;

  v_dealer_name := trim(COALESCE(p_dealer_name, ''));
  IF p_dealer_id IS NOT NULL THEN
    SELECT id, name INTO v_dealer_id, v_dealer_name FROM public.dealers WHERE id = p_dealer_id;
  ELSE
    SELECT id INTO v_dealer_id FROM public.dealers WHERE lower(name) = lower(v_dealer_name) LIMIT 1;
    IF v_dealer_id IS NULL AND v_dealer_name <> '' THEN
      INSERT INTO public.dealers (name) VALUES (v_dealer_name) RETURNING id INTO v_dealer_id;
    END IF;
  END IF;

  IF v_dealer_name = '' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Dealer name is required.';
  END IF;

  UPDATE public.purchases
  SET purchase_date = p_purchase_date,
      dealer_id = v_dealer_id,
      dealer_name = v_dealer_name,
      invoice_number = trim(COALESCE(p_invoice_number, '')),
      notes = trim(COALESCE(p_notes, ''))
  WHERE id = p_purchase_id;

  DELETE FROM public.purchase_items WHERE purchase_id = p_purchase_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_inst_id := (v_item->>'instrument_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := CASE WHEN NULLIF(trim(COALESCE(v_item->>'unit_price', '')), '') IS NULL THEN NULL ELSE (v_item->>'unit_price')::numeric(12,2) END;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Purchase quantity must be greater than zero.';
    END IF;
    IF v_price IS NOT NULL AND v_price < 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Purchase price cannot be negative.';
    END IF;

    INSERT INTO public.purchase_items (purchase_id, instrument_id, quantity, unit_price)
    VALUES (p_purchase_id, v_inst_id, v_qty, v_price);
  END LOOP;

  PERFORM public.validate_no_negative_stock(v_affected_ids, LEAST(v_old_purchase.purchase_date, p_purchase_date));

  INSERT INTO public.audit_logs (entity_type, entity_id, action, old_data, new_data, reason, performed_by)
  VALUES (
    'purchase', p_purchase_id, 'UPDATE',
    jsonb_build_object('purchase_date', v_old_purchase.purchase_date, 'dealer_name', v_old_purchase.dealer_name, 'invoice_number', v_old_purchase.invoice_number, 'items', v_old_items),
    jsonb_build_object('purchase_date', p_purchase_date, 'dealer_name', v_dealer_name, 'invoice_number', p_invoice_number, 'items', p_items),
    trim(COALESCE(p_reason, 'Edited purchase transaction')),
    auth.uid()
  );

  RETURN jsonb_build_object('id', p_purchase_id, 'reference_no', v_old_purchase.reference_no);
END;
$$;

-- 8.3 Cancel Purchase
CREATE OR REPLACE FUNCTION public.cancel_purchase_tx(
  p_purchase_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase public.purchases%ROWTYPE;
  v_inst_ids uuid[];
BEGIN
  SELECT * INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
  IF v_purchase.id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Purchase record not found.';
  END IF;
  IF v_purchase.status = 'cancelled' THEN
    RETURN jsonb_build_object('id', p_purchase_id, 'status', 'cancelled');
  END IF;

  SELECT array_agg(DISTINCT instrument_id ORDER BY instrument_id) INTO v_inst_ids
  FROM public.purchase_items WHERE purchase_id = p_purchase_id;

  IF v_inst_ids IS NOT NULL THEN
    PERFORM 1 FROM public.instruments WHERE id = ANY(v_inst_ids) ORDER BY id FOR UPDATE;
  END IF;

  UPDATE public.purchases
  SET status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = trim(COALESCE(p_reason, ''))
  WHERE id = p_purchase_id;

  IF v_inst_ids IS NOT NULL THEN
    PERFORM public.validate_no_negative_stock(v_inst_ids, v_purchase.purchase_date);
  END IF;

  INSERT INTO public.audit_logs (entity_type, entity_id, action, old_data, new_data, reason, performed_by)
  VALUES (
    'purchase', p_purchase_id, 'CANCEL',
    jsonb_build_object('status', v_purchase.status, 'reference_no', v_purchase.reference_no),
    jsonb_build_object('status', 'cancelled'),
    trim(COALESCE(p_reason, '')),
    auth.uid()
  );

  RETURN jsonb_build_object('id', p_purchase_id, 'status', 'cancelled');
END;
$$;

-- 8.4 Create Sale (supports multiple instruments + concurrency-safe stock lock)
CREATE OR REPLACE FUNCTION public.create_sale_tx(
  p_sale_date date,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_mobile text,
  p_shop_type text,
  p_customer_address text,
  p_payment_status text,
  p_notes text,
  p_idempotency_key text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_existing_receipt text;
  v_customer_id uuid;
  v_mobile text;
  v_name text;
  v_shop_type text;
  v_address text;
  v_sale_id uuid;
  v_receipt_no text;
  v_inst_ids uuid[];
  v_item jsonb;
  v_inst_id uuid;
  v_qty integer;
  v_price numeric(12,2);
  v_inst_active boolean;
BEGIN
  IF p_sale_date IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Sale date is required.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id, receipt_no INTO v_existing_id, v_existing_receipt
    FROM public.sales WHERE idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('id', v_existing_id, 'receipt_no', v_existing_receipt, 'duplicate', true);
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: At least one instrument is required.';
  END IF;

  v_name := trim(COALESCE(p_customer_name, ''));
  v_mobile := regexp_replace(trim(COALESCE(p_customer_mobile, '')), '\s+', '', 'g');
  v_shop_type := COALESCE(NULLIF(trim(COALESCE(p_shop_type, '')), ''), 'General Store');
  v_address := trim(COALESCE(p_customer_address, ''));

  IF v_name = '' OR v_mobile = '' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Customer name and mobile number are required.';
  END IF;

  -- Upsert / match customer by ID or mobile so duplicates are prevented
  IF p_customer_id IS NOT NULL THEN
    SELECT id INTO v_customer_id FROM public.customers WHERE id = p_customer_id;
  END IF;
  IF v_customer_id IS NULL THEN
    SELECT id INTO v_customer_id FROM public.customers WHERE mobile = v_mobile;
  END IF;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (name, mobile, shop_type, address)
    VALUES (v_name, v_mobile, v_shop_type, v_address)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET name = v_name,
        mobile = v_mobile,
        shop_type = v_shop_type,
        address = CASE WHEN v_address <> '' THEN v_address ELSE address END
    WHERE id = v_customer_id;
  END IF;

  -- Lock all involved instruments in sorted order to prevent concurrent overselling
  SELECT array_agg(DISTINCT (el->>'instrument_id')::uuid ORDER BY (el->>'instrument_id')::uuid)
  INTO v_inst_ids
  FROM jsonb_array_elements(p_items) el;

  PERFORM 1 FROM public.instruments WHERE id = ANY(v_inst_ids) ORDER BY id FOR UPDATE;

  v_receipt_no := 'INV-' || to_char(p_sale_date, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.sales (
    receipt_no, sale_date, customer_id, customer_name, customer_mobile, shop_type,
    customer_address, payment_status, notes, idempotency_key, created_by
  )
  VALUES (
    v_receipt_no, p_sale_date, v_customer_id, v_name, v_mobile, v_shop_type,
    v_address, COALESCE(NULLIF(trim(COALESCE(p_payment_status, '')), ''), 'Paid'),
    trim(COALESCE(p_notes, '')), NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), auth.uid()
  )
  RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_inst_id := (v_item->>'instrument_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := CASE WHEN NULLIF(trim(COALESCE(v_item->>'unit_price', '')), '') IS NULL THEN NULL ELSE (v_item->>'unit_price')::numeric(12,2) END;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Sale quantity must be greater than zero.';
    END IF;
    IF v_price IS NOT NULL AND v_price < 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Selling price cannot be negative.';
    END IF;

    SELECT is_active INTO v_inst_active FROM public.instruments WHERE id = v_inst_id;
    IF v_inst_active IS NULL THEN
      RAISE EXCEPTION 'INVALID_INPUT: Selected instrument does not exist.';
    END IF;
    IF NOT v_inst_active THEN
      RAISE EXCEPTION 'INVALID_INPUT: Inactive instruments cannot be sold.';
    END IF;

    INSERT INTO public.sale_items (sale_id, instrument_id, quantity, unit_price)
    VALUES (v_sale_id, v_inst_id, v_qty, v_price);
  END LOOP;

  -- Enforce non-negative stock across this month and all subsequent months
  PERFORM public.validate_no_negative_stock(v_inst_ids, p_sale_date);

  INSERT INTO public.audit_logs (entity_type, entity_id, action, new_data, performed_by)
  VALUES (
    'sale', v_sale_id, 'CREATE',
    jsonb_build_object('receipt_no', v_receipt_no, 'sale_date', p_sale_date, 'customer_name', v_name, 'customer_mobile', v_mobile, 'items', p_items),
    auth.uid()
  );

  RETURN jsonb_build_object('id', v_sale_id, 'receipt_no', v_receipt_no, 'customer_id', v_customer_id, 'duplicate', false);
END;
$$;

-- 8.5 Update Sale
CREATE OR REPLACE FUNCTION public.update_sale_tx(
  p_sale_id uuid,
  p_sale_date date,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_mobile text,
  p_shop_type text,
  p_customer_address text,
  p_payment_status text,
  p_notes text,
  p_items jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_sale public.sales%ROWTYPE;
  v_old_items jsonb;
  v_customer_id uuid;
  v_mobile text;
  v_name text;
  v_shop_type text;
  v_address text;
  v_affected_ids uuid[];
  v_item jsonb;
  v_inst_id uuid;
  v_qty integer;
  v_price numeric(12,2);
BEGIN
  SELECT * INTO v_old_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF v_old_sale.id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Sale record not found.';
  END IF;
  IF v_old_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'INVALID_STATE: Cancelled sales cannot be edited.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: At least one instrument is required.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('instrument_id', instrument_id, 'quantity', quantity, 'unit_price', unit_price)), '[]'::jsonb)
  INTO v_old_items FROM public.sale_items WHERE sale_id = p_sale_id;

  SELECT array_agg(DISTINCT id ORDER BY id) INTO v_affected_ids
  FROM (
    SELECT instrument_id AS id FROM public.sale_items WHERE sale_id = p_sale_id
    UNION
    SELECT (el->>'instrument_id')::uuid AS id FROM jsonb_array_elements(p_items) el
  ) t;

  PERFORM 1 FROM public.instruments WHERE id = ANY(v_affected_ids) ORDER BY id FOR UPDATE;

  v_name := trim(COALESCE(p_customer_name, ''));
  v_mobile := regexp_replace(trim(COALESCE(p_customer_mobile, '')), '\s+', '', 'g');
  v_shop_type := COALESCE(NULLIF(trim(COALESCE(p_shop_type, '')), ''), 'General Store');
  v_address := trim(COALESCE(p_customer_address, ''));

  IF v_name = '' OR v_mobile = '' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Customer name and mobile number are required.';
  END IF;

  v_customer_id := COALESCE(p_customer_id, v_old_sale.customer_id);
  UPDATE public.customers
  SET name = v_name,
      mobile = v_mobile,
      shop_type = v_shop_type,
      address = CASE WHEN v_address <> '' THEN v_address ELSE address END
  WHERE id = v_customer_id;

  UPDATE public.sales
  SET sale_date = p_sale_date,
      customer_id = v_customer_id,
      customer_name = v_name,
      customer_mobile = v_mobile,
      shop_type = v_shop_type,
      customer_address = v_address,
      payment_status = COALESCE(NULLIF(trim(COALESCE(p_payment_status, '')), ''), 'Paid'),
      notes = trim(COALESCE(p_notes, ''))
  WHERE id = p_sale_id;

  DELETE FROM public.sale_items WHERE sale_id = p_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_inst_id := (v_item->>'instrument_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := CASE WHEN NULLIF(trim(COALESCE(v_item->>'unit_price', '')), '') IS NULL THEN NULL ELSE (v_item->>'unit_price')::numeric(12,2) END;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Sale quantity must be greater than zero.';
    END IF;
    IF v_price IS NOT NULL AND v_price < 0 THEN
      RAISE EXCEPTION 'INVALID_INPUT: Selling price cannot be negative.';
    END IF;

    INSERT INTO public.sale_items (sale_id, instrument_id, quantity, unit_price)
    VALUES (p_sale_id, v_inst_id, v_qty, v_price);
  END LOOP;

  PERFORM public.validate_no_negative_stock(v_affected_ids, LEAST(v_old_sale.sale_date, p_sale_date));

  INSERT INTO public.audit_logs (entity_type, entity_id, action, old_data, new_data, reason, performed_by)
  VALUES (
    'sale', p_sale_id, 'UPDATE',
    jsonb_build_object('sale_date', v_old_sale.sale_date, 'customer_name', v_old_sale.customer_name, 'payment_status', v_old_sale.payment_status, 'items', v_old_items),
    jsonb_build_object('sale_date', p_sale_date, 'customer_name', v_name, 'payment_status', p_payment_status, 'items', p_items),
    trim(COALESCE(p_reason, 'Edited sale transaction')),
    auth.uid()
  );

  RETURN jsonb_build_object('id', p_sale_id, 'receipt_no', v_old_sale.receipt_no);
END;
$$;

-- 8.6 Cancel Sale
CREATE OR REPLACE FUNCTION public.cancel_sale_tx(
  p_sale_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale public.sales%ROWTYPE;
BEGIN
  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF v_sale.id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Sale record not found.';
  END IF;
  IF v_sale.status = 'cancelled' THEN
    RETURN jsonb_build_object('id', p_sale_id, 'status', 'cancelled');
  END IF;

  UPDATE public.sales
  SET status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = trim(COALESCE(p_reason, ''))
  WHERE id = p_sale_id;

  INSERT INTO public.audit_logs (entity_type, entity_id, action, old_data, new_data, reason, performed_by)
  VALUES (
    'sale', p_sale_id, 'CANCEL',
    jsonb_build_object('status', v_sale.status, 'receipt_no', v_sale.receipt_no),
    jsonb_build_object('status', 'cancelled'),
    trim(COALESCE(p_reason, '')),
    auth.uid()
  );

  RETURN jsonb_build_object('id', p_sale_id, 'status', 'cancelled');
END;
$$;

-- 8.7 Upsert Opening Stock
CREATE OR REPLACE FUNCTION public.upsert_opening_stock_tx(
  p_instrument_id uuid,
  p_quantity integer,
  p_effective_date date,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_qty integer;
  v_id uuid;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Opening stock cannot be negative.';
  END IF;
  IF p_effective_date IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Effective date is required.';
  END IF;

  PERFORM 1 FROM public.instruments WHERE id = p_instrument_id FOR UPDATE;
  SELECT quantity INTO v_old_qty FROM public.opening_stock WHERE instrument_id = p_instrument_id;

  INSERT INTO public.opening_stock (instrument_id, quantity, effective_date, notes)
  VALUES (p_instrument_id, p_quantity, p_effective_date, trim(COALESCE(p_notes, '')))
  ON CONFLICT (instrument_id) DO UPDATE
    SET quantity = EXCLUDED.quantity,
        effective_date = EXCLUDED.effective_date,
        notes = EXCLUDED.notes
  RETURNING id INTO v_id;

  PERFORM public.validate_no_negative_stock(ARRAY[p_instrument_id], p_effective_date);

  INSERT INTO public.audit_logs (entity_type, entity_id, action, old_data, new_data, performed_by)
  VALUES (
    'opening_stock', v_id, CASE WHEN v_old_qty IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
    jsonb_build_object('quantity', v_old_qty),
    jsonb_build_object('instrument_id', p_instrument_id, 'quantity', p_quantity, 'effective_date', p_effective_date),
    auth.uid()
  );

  RETURN jsonb_build_object('id', v_id, 'quantity', p_quantity);
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opening_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "profiles_select_own_or_authorized" ON public.profiles;
CREATE POLICY "profiles_select_own_or_authorized" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (select auth.uid()));

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));

-- Business Settings
DROP POLICY IF EXISTS "business_settings_select" ON public.business_settings;
CREATE POLICY "business_settings_select" ON public.business_settings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "business_settings_write" ON public.business_settings;
CREATE POLICY "business_settings_write" ON public.business_settings
  FOR UPDATE TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Shop Types
DROP POLICY IF EXISTS "shop_types_all" ON public.shop_types;
CREATE POLICY "shop_types_all" ON public.shop_types
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Instruments
DROP POLICY IF EXISTS "instruments_all" ON public.instruments;
CREATE POLICY "instruments_all" ON public.instruments
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Customers
DROP POLICY IF EXISTS "customers_all" ON public.customers;
CREATE POLICY "customers_all" ON public.customers
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Dealers
DROP POLICY IF EXISTS "dealers_all" ON public.dealers;
CREATE POLICY "dealers_all" ON public.dealers
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Purchases & Purchase Items (read via RLS; mutations via secure RPCs)
DROP POLICY IF EXISTS "purchases_select" ON public.purchases;
CREATE POLICY "purchases_select" ON public.purchases
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "purchase_items_select" ON public.purchase_items;
CREATE POLICY "purchase_items_select" ON public.purchase_items
  FOR SELECT TO anon, authenticated USING (true);

-- Sales & Sale Items (read via RLS; mutations via secure RPCs)
DROP POLICY IF EXISTS "sales_select" ON public.sales;
CREATE POLICY "sales_select" ON public.sales
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "sale_items_select" ON public.sale_items;
CREATE POLICY "sale_items_select" ON public.sale_items
  FOR SELECT TO anon, authenticated USING (true);

-- Opening Stock (read via RLS; mutations via upsert_opening_stock_tx)
DROP POLICY IF EXISTS "opening_stock_select" ON public.opening_stock;
CREATE POLICY "opening_stock_select" ON public.opening_stock
  FOR SELECT TO anon, authenticated USING (true);

-- Stock Adjustments
DROP POLICY IF EXISTS "stock_adjustments_all" ON public.stock_adjustments;
CREATE POLICY "stock_adjustments_all" ON public.stock_adjustments
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Audit Logs (append-only via RPCs; read-only)
DROP POLICY IF EXISTS "audit_logs_select" ON public.audit_logs;
CREATE POLICY "audit_logs_select" ON public.audit_logs
  FOR SELECT TO anon, authenticated USING (true);

-- Revoke default PUBLIC execute on SECURITY DEFINER functions and grant to anon, authenticated
REVOKE ALL ON FUNCTION public.validate_no_negative_stock(uuid[], date) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_monthly_inventory(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_inventory(integer, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_instrument_month_summary(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_instrument_month_summary(uuid, integer, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.create_purchase_tx(date, uuid, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_purchase_tx(date, uuid, text, text, text, text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_purchase_tx(uuid, date, uuid, text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_purchase_tx(uuid, date, uuid, text, text, text, jsonb, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cancel_purchase_tx(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_tx(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.create_sale_tx(date, uuid, text, text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_sale_tx(date, uuid, text, text, text, text, text, text, text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_sale_tx(uuid, date, uuid, text, text, text, text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_sale_tx(uuid, date, uuid, text, text, text, text, text, text, jsonb, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cancel_sale_tx(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_sale_tx(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.upsert_opening_stock_tx(uuid, integer, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_opening_stock_tx(uuid, integer, date, text) TO anon, authenticated;
