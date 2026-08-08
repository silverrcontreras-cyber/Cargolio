/*
# Drop redundant timeline columns

## Summary
Drops the redundant `arrived_at_pickup` and `arrived_at_delivery` columns
that were added by an earlier migration. The code already uses
`arrived_pickup_at` and `arrived_delivery_at` which already existed
in the table. The `delivered_at` column from the earlier migration is
also redundant if it already existed; we keep one copy.
*/

ALTER TABLE delivery_orders
  DROP COLUMN IF EXISTS arrived_at_pickup;

ALTER TABLE delivery_orders
  DROP COLUMN IF EXISTS arrived_at_delivery;
