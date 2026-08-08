
-- The trg_order_number trigger has WHEN (new.order_number = ''), but the column
-- has no DEFAULT, so new.order_number arrives as NULL on every client insert.
-- NULL = '' evaluates to NULL (not TRUE), so the trigger never fires and the
-- NOT NULL constraint raises a 400 error.
--
-- Fix: give order_number a DEFAULT of '' so the trigger WHEN condition fires.

ALTER TABLE delivery_orders ALTER COLUMN order_number SET DEFAULT '';
