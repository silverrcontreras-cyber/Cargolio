import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import Stripe from 'npm:stripe@17.7.0';
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  appInfo: { name: 'Cargolio Driver Payouts', version: '1.0.0' },
});

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function ok(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function err(msg: string, status = 400) {
  return new Response(JSON.stringify({ error: msg }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    // Authenticate the caller
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return err('Missing Authorization header', 401);
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) return err('Unauthorized', 401);

    const body = await req.json();
    const { action } = body;

    // ── create_account ──────────────────────────────────────────────────────
    if (action === 'create_account') {
      const { driver_id, driver_name, driver_email, tenant_id, return_url } = body;
      if (!driver_id || !tenant_id) return err('driver_id and tenant_id required');

      // Check if account already exists
      const { data: existing } = await supabase
        .from('driver_stripe_accounts')
        .select('stripe_account_id, account_status, onboarding_url')
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id)
        .maybeSingle();

      let accountId = existing?.stripe_account_id;

      if (!accountId) {
        // Create Stripe Express account
        const account = await stripe.accounts.create({
          type: 'express',
          email: driver_email || undefined,
          capabilities: { transfers: { requested: true } },
          business_type: 'individual',
          individual: driver_name ? { full_name_aliases: [driver_name] } : undefined,
          metadata: { driver_id, tenant_id },
        });
        accountId = account.id;
      }

      // Generate onboarding link
      const baseUrl = return_url || 'https://app.cargolio.com';
      const accountLink = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: `${baseUrl}/drivers/${driver_id}?tab=banking&stripe=refresh`,
        return_url: `${baseUrl}/drivers/${driver_id}?tab=banking&stripe=success`,
        type: 'account_onboarding',
      });

      // Upsert into driver_stripe_accounts
      await supabase.from('driver_stripe_accounts').upsert(
        {
          tenant_id,
          driver_id,
          driver_name: driver_name || '',
          driver_email: driver_email || null,
          stripe_account_id: accountId,
          account_status: 'pending',
          onboarding_url: accountLink.url,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'tenant_id,driver_id' },
      );

      return ok({ account_id: accountId, onboarding_url: accountLink.url });
    }

    // ── refresh_onboarding ──────────────────────────────────────────────────
    if (action === 'refresh_onboarding') {
      const { driver_id, tenant_id, return_url } = body;
      if (!driver_id || !tenant_id) return err('driver_id and tenant_id required');

      const { data: acct } = await supabase
        .from('driver_stripe_accounts')
        .select('stripe_account_id')
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id)
        .maybeSingle();

      if (!acct?.stripe_account_id) return err('No Stripe account found for this driver');

      const baseUrl = return_url || 'https://app.cargolio.com';
      const accountLink = await stripe.accountLinks.create({
        account: acct.stripe_account_id,
        refresh_url: `${baseUrl}/drivers/${driver_id}?tab=banking&stripe=refresh`,
        return_url: `${baseUrl}/drivers/${driver_id}?tab=banking&stripe=success`,
        type: 'account_onboarding',
      });

      await supabase.from('driver_stripe_accounts')
        .update({ onboarding_url: accountLink.url, updated_at: new Date().toISOString() })
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id);

      return ok({ onboarding_url: accountLink.url });
    }

    // ── check_status ────────────────────────────────────────────────────────
    if (action === 'check_status') {
      const { driver_id, tenant_id } = body;
      if (!driver_id || !tenant_id) return err('driver_id and tenant_id required');

      const { data: acct } = await supabase
        .from('driver_stripe_accounts')
        .select('stripe_account_id')
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id)
        .maybeSingle();

      if (!acct?.stripe_account_id) return ok({ status: 'not_connected' });

      const stripeAcct = await stripe.accounts.retrieve(acct.stripe_account_id);
      const status = stripeAcct.charges_enabled && stripeAcct.payouts_enabled
        ? 'active'
        : stripeAcct.requirements?.currently_due?.length
          ? 'verification_required'
          : 'pending';

      await supabase.from('driver_stripe_accounts').update({
        account_status: status,
        payout_enabled: stripeAcct.payouts_enabled ?? false,
        charges_enabled: stripeAcct.charges_enabled ?? false,
        last_status_check: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id);

      return ok({ status, payout_enabled: stripeAcct.payouts_enabled, charges_enabled: stripeAcct.charges_enabled });
    }

    // ── send_payout ─────────────────────────────────────────────────────────
    if (action === 'send_payout') {
      const { driver_id, tenant_id, net_pay, payroll_period_label, period_start, period_end,
        gross_pay, tips, bonuses, adjustments, driver_name, driver_email, reference_number } = body;

      if (!driver_id || !tenant_id || !net_pay) return err('driver_id, tenant_id, and net_pay required');

      const { data: acct } = await supabase
        .from('driver_stripe_accounts')
        .select('stripe_account_id, payout_enabled, account_status')
        .eq('tenant_id', tenant_id)
        .eq('driver_id', driver_id)
        .maybeSingle();

      if (!acct?.stripe_account_id) return err('Driver has no connected Stripe account');
      if (!acct.payout_enabled || acct.account_status !== 'active') {
        return err('Driver Stripe account is not ready for payouts. Complete onboarding first.');
      }

      // Create transfer from platform to connected account
      const transfer = await stripe.transfers.create({
        amount: Math.round(net_pay * 100),
        currency: 'usd',
        destination: acct.stripe_account_id,
        transfer_group: reference_number || `PAYROLL-${driver_id}-${Date.now()}`,
        description: `Driver payroll: ${payroll_period_label || period_start + ' to ' + period_end}`,
        metadata: { driver_id, tenant_id, payroll_period_label: payroll_period_label || '' },
      });

      // Record the payout
      const ref = reference_number || `PAY-${Date.now().toString().slice(-6)}`;
      await supabase.from('driver_payouts').insert({
        tenant_id,
        driver_id,
        driver_name: driver_name || '',
        driver_email: driver_email || null,
        payroll_period_label: payroll_period_label || '',
        period_start: period_start || null,
        period_end: period_end || null,
        gross_pay: gross_pay || 0,
        tips: tips || 0,
        bonuses: bonuses || 0,
        adjustments: adjustments || 0,
        net_pay,
        stripe_account_id: acct.stripe_account_id,
        stripe_transfer_id: transfer.id,
        payment_method: 'stripe',
        status: 'completed',
        reference_number: ref,
        processed_at: new Date().toISOString(),
      });

      return ok({ transfer_id: transfer.id, reference_number: ref, status: 'completed' });
    }

    return err('Unknown action. Valid actions: create_account, refresh_onboarding, check_status, send_payout');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Unexpected error';
    console.error('driver-payout error:', msg);
    return err(msg, 500);
  }
});
