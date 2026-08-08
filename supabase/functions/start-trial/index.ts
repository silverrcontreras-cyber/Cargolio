import Stripe from 'npm:stripe@17.7.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const stripeSecretKey = Deno.env.get('STRIPE_SECRET_KEY')!;

    const stripe = new Stripe(stripeSecretKey);

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonError('Missing authorization header', 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return jsonError('Unauthorized', 401);
    }

    const body = await req.json();

    // ── Action: setup_intent — create a SetupIntent for saving a card ──────
    if (body.action === 'setup_intent') {
      const adminClient = createClient(supabaseUrl, supabaseServiceKey);

      // Find or create Stripe customer
      const { data: existingCustomer } = await adminClient
        .from('stripe_customers')
        .select('customer_id')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .maybeSingle();

      let customerId: string;

      if (existingCustomer?.customer_id) {
        customerId = existingCustomer.customer_id;
      } else {
        const customer = await stripe.customers.create({
          email: user.email!,
          metadata: { user_id: user.id },
        });
        customerId = customer.id;
        await adminClient.from('stripe_customers').insert({
          user_id: user.id,
          customer_id: customerId,
        });
      }

      const setupIntent = await stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ['card'],
        usage: 'off_session',
        metadata: { user_id: user.id, purpose: 'trial_signup' },
      });

      return new Response(
        JSON.stringify({ client_secret: setupIntent.client_secret }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── Action: create_tenant_only — create tenant without trial (for Subscribe Now flow) ─
    if (body.action === 'create_tenant_only') {
      const { plan_id, registration_data } = body;

      if (!plan_id || !registration_data) {
        return jsonError('Missing required fields', 400);
      }

      if (registration_data.userId !== user.id) {
        return jsonError('User ID mismatch', 403);
      }

      if (!user.email_confirmed_at) {
        return jsonError('Email not verified', 403);
      }

      const adminClient = createClient(supabaseUrl, supabaseServiceKey);

      // Create or retrieve Stripe customer
      const { data: existingCustomer } = await adminClient
        .from('stripe_customers')
        .select('customer_id')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .maybeSingle();

      let stripeCustomerId: string;

      if (existingCustomer?.customer_id) {
        stripeCustomerId = existingCustomer.customer_id;
      } else {
        const customer = await stripe.customers.create({
          email: user.email!,
          name: `${registration_data.firstName} ${registration_data.lastName}`.trim(),
          metadata: {
            user_id: user.id,
            company_name: registration_data.companyName,
          },
        });
        stripeCustomerId = customer.id;

        await adminClient.from('stripe_customers').insert({
          user_id: user.id,
          customer_id: stripeCustomerId,
        });
      }

      // Create the tenant
      const { data: rpcData, error: rpcErr } = await adminClient.rpc('register_new_tenant', {
        p_company_name: registration_data.companyName,
        p_company_slug: registration_data.companySlug,
        p_admin_user_id: registration_data.userId,
        p_first_name: registration_data.firstName,
        p_last_name: registration_data.lastName,
        p_email: registration_data.email,
      });

      if (rpcErr) {
        return jsonError(rpcErr.message, 500);
      }

      const result = rpcData as { error?: string; tenant_id?: string };
      if (result?.error) {
        return jsonError(result.error, 400);
      }

      const tenantId = result.tenant_id!;

      // Update tenant with plan + Stripe info (no trial, billing starts immediately)
      await adminClient.from('tenants').update({
        plan_id: plan_id,
        stripe_customer_id: stripeCustomerId,
        subscription_status: 'active',
        billing_status: 'active',
      }).eq('id', tenantId);

      // Log billing event
      await adminClient.from('billing_events').insert({
        tenant_id: tenantId,
        event_type: 'subscription_activated',
        plan_id: plan_id,
        description: 'Workspace created for immediate subscription — awaiting Stripe checkout',
        performed_by: user.id,
      });

      return new Response(
        JSON.stringify({
          success: true,
          tenant_id: tenantId,
          stripe_customer_id: stripeCustomerId,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── Action: start_trial — save payment method + create tenant + start trial ─
    if (body.action === 'start_trial' || (body.plan_id && body.registration_data && !body.action)) {
      const { plan_id, payment_method_id, registration_data } = body;

      if (!plan_id || !registration_data) {
        return jsonError('Missing required fields', 400);
      }

      if (registration_data.userId !== user.id) {
        return jsonError('User ID mismatch', 403);
      }

      if (!user.email_confirmed_at) {
        return jsonError('Email not verified', 403);
      }

      const adminClient = createClient(supabaseUrl, supabaseServiceKey);

      // ── Load the plan ──────────────────────────────────────────────────
      const { data: plan, error: planErr } = await adminClient
        .from('subscription_plans')
        .select('*')
        .eq('id', plan_id)
        .eq('is_active', true)
        .maybeSingle();

      if (planErr || !plan) {
        return jsonError('Plan not found or inactive', 400);
      }

      // ── Resolve trial settings (plan override → platform default) ──────
      const { data: settingsRows } = await adminClient
        .from('platform_settings')
        .select('key, value')
        .in('key', [
          'trial_enabled', 'trial_duration_days',
          'trial_credit_card_required', 'trial_auto_convert_to_paid',
          'trial_grace_period_days', 'trial_reminder_schedule',
        ]);

      const settings: Record<string, string> = {};
      for (const row of settingsRows ?? []) {
        settings[row.key] = row.value;
      }

      const trialEnabled = plan.trial_enabled ?? (settings.trial_enabled === 'true');
      if (!trialEnabled) {
        return jsonError('Trial is not enabled for this plan', 400);
      }

      const trialDays = plan.trial_length_days ?? parseInt(settings.trial_duration_days || '30');
      if (isNaN(trialDays) || trialDays <= 0) {
        return jsonError('Invalid trial duration', 400);
      }

      const creditCardRequired = plan.credit_card_required ?? (settings.trial_credit_card_required === 'true');
      if (creditCardRequired && !payment_method_id) {
        return jsonError('Credit card is required to start this trial', 400);
      }

      const autoConvert = plan.auto_convert_to_paid ?? (settings.trial_auto_convert_to_paid === 'true');

      // ── Create or retrieve Stripe customer ─────────────────────────────
      const { data: existingCustomer } = await adminClient
        .from('stripe_customers')
        .select('customer_id')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .maybeSingle();

      let stripeCustomerId: string;

      if (existingCustomer?.customer_id) {
        stripeCustomerId = existingCustomer.customer_id;
      } else {
        const customer = await stripe.customers.create({
          email: user.email!,
          name: `${registration_data.firstName} ${registration_data.lastName}`.trim(),
          metadata: {
            user_id: user.id,
            company_name: registration_data.companyName,
          },
        });
        stripeCustomerId = customer.id;

        await adminClient.from('stripe_customers').insert({
          user_id: user.id,
          customer_id: stripeCustomerId,
        });
      }

      // ── Attach payment method to customer ──────────────────────────────
      if (payment_method_id) {
        await stripe.paymentMethods.attach(payment_method_id, {
          customer: stripeCustomerId,
        });
        await stripe.customers.update(stripeCustomerId, {
          invoice_settings: { default_payment_method: payment_method_id },
        });
      }

      // ── Create the tenant ─────────────────────────────────────────────
      const trialStartsAt = new Date();
      const trialEndsAt = new Date();
      trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

      const { data: rpcData, error: rpcErr } = await adminClient.rpc('register_new_tenant', {
        p_company_name: registration_data.companyName,
        p_company_slug: registration_data.companySlug,
        p_admin_user_id: registration_data.userId,
        p_first_name: registration_data.firstName,
        p_last_name: registration_data.lastName,
        p_email: registration_data.email,
      });

      if (rpcErr) {
        return jsonError(rpcErr.message, 500);
      }

      const result = rpcData as { error?: string; tenant_id?: string };
      if (result?.error) {
        return jsonError(result.error, 400);
      }

      const tenantId = result.tenant_id!;

      // ── Update tenant with trial + Stripe info ─────────────────────────
      await adminClient.from('tenants').update({
        plan_id: plan_id,
        trial_plan_id: plan_id,
        stripe_customer_id: stripeCustomerId,
        trial_payment_method_id: payment_method_id || null,
        trial_auto_convert: autoConvert,
        trial_starts_at: trialStartsAt.toISOString(),
        trial_ends_at: trialEndsAt.toISOString(),
        subscription_status: 'trial',
        billing_status: 'trial',
        trial_reminder_sent: [],
      }).eq('id', tenantId);

      // ── Log billing event ─────────────────────────────────────────────
      await adminClient.from('billing_events').insert({
        tenant_id: tenantId,
        event_type: 'trial_started',
        plan_id: plan_id,
        description: `Free trial started for ${plan.name} plan (${trialDays} days)`,
        metadata: {
          trial_days: trialDays,
          auto_convert: autoConvert,
          payment_method_attached: !!payment_method_id,
        },
        performed_by: user.id,
      });

      return new Response(
        JSON.stringify({
          success: true,
          tenant_id: tenantId,
          trial_ends_at: trialEndsAt.toISOString(),
          trial_days: trialDays,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    return jsonError('Invalid action', 400);
  } catch (err) {
    return jsonError((err as Error).message || 'An unexpected error occurred', 500);
  }
});

function jsonError(message: string, status: number) {
  return new Response(
    JSON.stringify({ error: message }),
    { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}
