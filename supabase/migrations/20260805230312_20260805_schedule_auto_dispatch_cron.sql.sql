/*
# Schedule Auto-Dispatch Edge Function

## Summary
Sets up a pg_cron job that calls the `auto-dispatch-scheduled` edge function
every minute. The edge function checks for scheduled orders whose dispatch
threshold has been reached (based on each tenant's `dispatch_lead_time_minutes`
setting) and moves them from "scheduled" to "pending" (Awaiting Acceptance),
then sends a notification to the assigned driver.

## Changes
- Enables the `pg_cron` and `pg_net` extensions if not already enabled.
- Creates a cron job that runs every minute, calling the edge function via
  the Supabase functions URL.

## Security
- The cron job runs with service-role privileges.
- The edge function uses the service role key to perform the dispatch.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'auto-dispatch-scheduled',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://wxplhimibofgzdvalkxv.supabase.co/functions/v1/auto-dispatch-scheduled',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
