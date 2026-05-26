import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { type StripeEnv } from "@/lib/stripe.server";

// HMAC-SHA256 verify Stripe signature without the SDK.
async function verifyWebhook(
  req: Request,
  env: StripeEnv,
): Promise<{ type: string; data: { object: any } }> {
  const signature = req.headers.get("stripe-signature");
  const body = await req.text();
  const secret =
    env === "sandbox"
      ? process.env.PAYMENTS_SANDBOX_WEBHOOK_SECRET
      : process.env.PAYMENTS_LIVE_WEBHOOK_SECRET;
  if (!signature || !body || !secret) throw new Error("Missing signature, body, or secret");

  let timestamp: string | undefined;
  const v1Signatures: string[] = [];
  for (const part of signature.split(",")) {
    const [k, v] = part.split("=", 2);
    if (k === "t") timestamp = v;
    if (k === "v1") v1Signatures.push(v);
  }
  if (!timestamp || v1Signatures.length === 0) throw new Error("Invalid signature format");
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    throw new Error("Webhook timestamp too old");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  const expectedBuf = Buffer.from(new Uint8Array(signed));
  // SECURITY: constant-time comparison to prevent timing attacks against the
  // webhook secret. Length is fixed (SHA-256 → 32 bytes), but we still guard.
  const matched = v1Signatures.some((sig) => {
    let sigBuf: Buffer;
    try {
      sigBuf = Buffer.from(sig, "hex");
    } catch {
      return false;
    }
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
  if (!matched) throw new Error("Invalid webhook signature");
  return JSON.parse(body);
}


// Mark order paid + decrement listing inventory. Idempotent: only flips
// pending -> paid, so duplicate webhook deliveries are safe.
async function markOrderPaid(orderId: string, sessionId: string) {
  const { data: updated } = await supabaseAdmin
    .from("orders")
    .update({ status: "paid" })
    .eq("id", orderId)
    .eq("stripe_session_id", sessionId)
    .eq("status", "pending")
    .select("listing_id, quantity")
    .maybeSingle();
  if (!updated) return;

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

async function markOrderRefunded(sessionId: string) {
  await supabaseAdmin
    .from("orders")
    .update({ status: "refunded" })
    .eq("stripe_session_id", sessionId);
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnv = new URL(request.url).searchParams.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") {
          console.error("[webhook] invalid env query:", rawEnv);
          return Response.json({ received: true, ignored: "invalid env" });
        }
        const env: StripeEnv = rawEnv;
        try {
          const event = await verifyWebhook(request, env);
          switch (event.type) {
            case "checkout.session.completed":
            case "checkout.session.async_payment_succeeded": {
              const session = event.data.object;
              const orderId = session.metadata?.order_id;
              if (orderId && session.id) await markOrderPaid(orderId, session.id);
              break;
            }
            case "charge.refunded": {
              // Safety net for refunds issued from the Stripe dashboard.
              // In-app refunds already update the row via refundOrder().
              const charge = event.data.object;
              const sessionId = charge.metadata?.checkout_session_id;
              if (sessionId) await markOrderRefunded(sessionId);
              break;
            }
            default:
              console.log("[webhook] unhandled:", event.type);
          }
          return Response.json({ received: true });
        } catch (e) {
          console.error("[webhook] error:", e);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
