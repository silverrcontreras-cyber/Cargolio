/*
# Add cancellation_reason to delivery_orders

1. Modified Tables
   - `delivery_orders`: adds `cancellation_reason` (text, nullable) to store the dispatcher's
     reason when an order is cancelled. Also adds `cancelled_at` (timestamptz) to record when
     the cancellation occurred.

2. Notes
   - Both columns are nullable — existing rows and non-cancelled orders leave them NULL.
   - No RLS changes needed; existing policies on delivery_orders already cover these columns.
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'cancellation_reason'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN cancellation_reason text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'cancelled_at'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN cancelled_at timestamptz;
  END IF;
END $$;
