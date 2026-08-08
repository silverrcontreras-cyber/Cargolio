import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Find all tenants with their dispatch lead time
    const { data: tenants, error: tenantError } = await supabase
      .from("tenants")
      .select("id, dispatch_lead_time_minutes");

    if (tenantError) throw tenantError;

    const now = new Date();
    let dispatchedCount = 0;
    const dispatchedOrders: { orderId: string; driverId: string | null }[] = [];

    for (const tenant of tenants ?? []) {
      const leadTimeMinutes = tenant.dispatch_lead_time_minutes ?? 30;
      const dispatchThreshold = new Date(now.getTime() + leadTimeMinutes * 60 * 1000);

      // Find scheduled orders with assigned drivers whose dispatch time has arrived
      const { data: scheduledOrders, error: ordersError } = await supabase
        .from("delivery_orders")
        .select("id, assigned_driver_id, assigned_driver_name, scheduled_at, tenant_id")
        .eq("tenant_id", tenant.id)
        .eq("status", "scheduled")
        .not("scheduled_at", "is", null)
        .lte("scheduled_at", dispatchThreshold.toISOString());

      if (ordersError) throw ordersError;

      for (const order of scheduledOrders ?? []) {
        // Move to pending (Awaiting Acceptance)
        const { error: updateError } = await supabase
          .from("delivery_orders")
          .update({ status: "pending" })
          .eq("id", order.id);

        if (updateError) {
          console.error(`Failed to dispatch order ${order.id}:`, updateError.message);
          continue;
        }

        dispatchedCount++;
        dispatchedOrders.push({
          orderId: order.id,
          driverId: order.assigned_driver_id,
        });

        // Insert a notification for the assigned driver
        if (order.assigned_driver_id) {
          await supabase.from("notifications").insert({
            user_id: order.assigned_driver_id,
            tenant_id: tenant.id,
            title: "Scheduled Delivery Ready for Acceptance",
            body: `Your scheduled delivery is ready to accept. Dispatch time has been reached.`,
            type: "scheduled_dispatch",
            related_id: order.id,
          });
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        dispatched: dispatchedCount,
        orders: dispatchedOrders,
        timestamp: now.toISOString(),
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    console.error("Auto-dispatch error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
