import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createStripeClient, type StripeEnv } from "@/lib/stripe.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const envSchema = z.enum(["sandbox", "live"]);

function assertSameOriginReturnUrl(returnUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(returnUrl);
  } catch {
    throw new Error("Invalid return URL");
  }
  // SECURITY: only trust server-controlled origins. Origin/Referer headers are
  // attacker-controlled on direct RPC calls and must never seed the allowlist.
  const allowed = new Set<string>();
  const envOrigins = (process.env.APP_ORIGIN ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const o of envOrigins) {
    try { allowed.add(new URL(o).origin); } catch { /* ignore */ }
  }
  // Dev-only fallback: trust the server's own Host header if APP_ORIGIN is unset.
  if (allowed.size === 0) {
    const host = getRequestHeader("host");
    if (host) allowed.add(`https://${host}`);
  }
  if (allowed.size === 0 || !allowed.has(parsed.origin)) {
    throw new Error("return_url must be on the application's own origin");
  }
}


export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        order_id: z.string().uuid(),
        return_url: z.string().url(),
        environment: envSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // SECURITY: prevent post-payment phishing via attacker-controlled return URLs
    assertSameOriginReturnUrl(data.return_url);

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("*, listing:listings(brand, model, wattage, condition_grade)")
      .eq("id", data.order_id)
      .maybeSingle();
    if (error) {
      console.error("[payments] DB error fetching order:", error);
      throw new Error("Could not start checkout");
    }
    if (!order) throw new Error("Order not found");
    // SECURITY: only the buyer who placed the order may create/refresh its
    // Stripe checkout session. Authorization derived from verified session,
    // never from client input.
    if (order.buyer_id !== context.userId) {
      throw new Error("Not authorized to check out this order");
    }

    const listing = order.listing as
      | { brand: string; model: string; wattage: number; condition_grade: string }
      | null;
    const name = listing
      ? `${listing.brand} ${listing.model} ${listing.wattage}W (Grade ${listing.condition_grade})`
      : "Used solar panels";

    const subtotalCents = Math.round(Number(order.subtotal) * 100);
    const feeCents =
      Math.round(Number(order.platform_fee) * 100) +
      Math.round(Number(order.freight_cost) * 100) +
      Math.round(Number(order.carbon_cert_fee || 0) * 100);

    const stripe = createStripeClient(data.environment as StripeEnv);

    const session = await stripe.checkout.sessions.create({
      ui_mode: "embedded_page",
      mode: "payment",
      return_url: data.return_url,

      line_items: [
        {
          quantity: order.quantity,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(subtotalCents / order.quantity),
            product_data: { name },
          },
        },
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: feeCents,
            product_data: { name: "Freight + platform fee" },
          },
        },
      ],
      payment_intent_data: { description: name },
      metadata: { order_id: order.id, buyer_id: order.buyer_id },
    });

    await supabaseAdmin
      .from("orders")
      .update({ stripe_session_id: session.id })
      .eq("id", order.id);

    if (!session.client_secret) throw new Error("Stripe did not return a client_secret");
    return { client_secret: session.client_secret };
  });

export const confirmCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().min(1).max(256),
        order_id: z.string().uuid(),
        environment: envSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // SECURITY: verify the caller owns the order before flipping status
    const { data: orderRow, error: orderErr } = await supabaseAdmin
      .from("orders")
      .select("buyer_id")
      .eq("id", data.order_id)
      .maybeSingle();
    if (orderErr) { console.error("[db]", orderErr); throw new Error("An internal error occurred. Please try again."); }
    if (!orderRow) throw new Error("Order not found");
    if (orderRow.buyer_id !== context.userId) {
      throw new Error("Not authorized to confirm this order");
    }

    const stripe = createStripeClient(data.environment as StripeEnv);
    const session = await stripe.checkout.sessions.retrieve(data.session_id);
    const paid = session.payment_status === "paid" || session.status === "complete";
    if (!paid) return { paid: false as const };

    // SECURITY: bind the Stripe session to this exact order — prevents using a paid
    // session for Order A to mark Order B as paid.
    const sessionOrderId = session.metadata?.order_id;
    if (!sessionOrderId || sessionOrderId !== data.order_id) {
      throw new Error("Session does not belong to this order");
    }

    // Atomically flip pending -> paid. Only proceed with side effects if we won the race.
    const { data: updated } = await supabaseAdmin
      .from("orders")
      .update({ status: "paid" })
      .eq("id", data.order_id)
      .eq("stripe_session_id", data.session_id)
      .eq("status", "pending")
      .select("listing_id, quantity")
      .maybeSingle();


    if (updated) {
      // Decrement listing inventory; auto-close if it hits 0.
      const { data: listing } = await supabaseAdmin
        .from("listings")
        .select("quantity")
        .eq("id", updated.listing_id)
        .maybeSingle();
      if (listing) {
        const remaining = Math.max(0, listing.quantity - updated.quantity);
        await supabaseAdmin
          .from("listings")
          .update({
            quantity: remaining,
            ...(remaining === 0 ? { status: "sold" } : {}),
          })
          .eq("id", updated.listing_id);
      }
    }
    return { paid: true as const };
  });

export const refundOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        order_id: z.string().uuid(),
        environment: envSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("stripe_session_id, status, buyer_id")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order) throw new Error("Order not found");
    // SECURITY: only the buyer who placed the order may issue a refund.
    // Authorization derived from verified session, never from client input.
    if (order.buyer_id !== context.userId) throw new Error("Not authorized to refund this order");
    if (!order.stripe_session_id) throw new Error("Order has no Stripe session");
    if (order.status !== "paid") throw new Error("Only paid orders can be refunded");

    const stripe = createStripeClient(data.environment as StripeEnv);
    const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id);
    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
    if (!paymentIntentId) throw new Error("No payment intent on session");

    await stripe.refunds.create({ payment_intent: paymentIntentId });
    await supabaseAdmin.from("orders").update({ status: "refunded" }).eq("id", data.order_id);
    return { ok: true as const };
  });
