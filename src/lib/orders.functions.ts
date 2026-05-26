import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getFreightQuote } from "@/lib/freight";

const CreateOrderSchema = z.object({
  listing_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(100000),
  dest_zip: z.string().max(10).optional().nullable(),
  carbon_cert: z.boolean(),
});

export const createOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CreateOrderSchema.parse(d))
  .handler(async ({ data, context }) => {
    // SECURITY: fetch authoritative listing — never trust client-supplied prices
    const { data: listing, error: listingErr } = await supabaseAdmin
      .from("listings")
      .select("id, price_per_unit, quantity, status, location_zip")
      .eq("id", data.listing_id)
      .maybeSingle();
    if (listingErr || !listing) throw new Error("Listing not found");
    if (listing.status !== "active") throw new Error("Listing is not available");
    if (data.quantity > listing.quantity) throw new Error("Quantity exceeds availability");

    const price_per_unit = Number(listing.price_per_unit);
    const freight = getFreightQuote({
      quantity: data.quantity,
      originZip: listing.location_zip,
      destZip: data.dest_zip,
    });
    const freight_cost = freight.cost;

    const subtotal = Math.round(data.quantity * price_per_unit * 100) / 100;
    const platform_fee = Math.round(subtotal * 0.08 * 100) / 100;
    const carbon_cert_fee = data.carbon_cert ? 4.99 : 0;
    const total =
      Math.round((subtotal + platform_fee + freight_cost + carbon_cert_fee) * 100) / 100;

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .insert({
        listing_id: data.listing_id,
        buyer_id: context.userId,
        quantity: data.quantity,
        price_per_unit,
        subtotal,
        platform_fee,
        freight_cost,
        carbon_cert: data.carbon_cert,
        carbon_cert_fee,
        total,
        status: "pending",
      })
      .select()
      .single();
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { id: order.id };
  });

export const getOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await supabaseAdmin
      .from("orders")
      .select("id, listing_id, buyer_id, quantity, price_per_unit, subtotal, platform_fee, freight_cost, carbon_cert, carbon_cert_fee, total, status, shipped_at, received_at, created_at, listing:listings(*, seller:profiles!listings_seller_id_fkey(*))")
      .eq("id", data.id)
      .maybeSingle();
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    if (!row) throw new Error("Order not found");

    // SECURITY: only the buyer or the listing seller may view order details
    const listing = row.listing as { seller_id?: string } | null;
    const sellerId = listing?.seller_id;
    if (row.buyer_id !== context.userId && sellerId !== context.userId) {
      throw new Error("Not authorized to view this order");
    }
    return { order: row };
  });

const SALES_ORDER_COLUMNS =
  "id, listing_id, buyer_id, quantity, price_per_unit, total, status, shipped_at, received_at, created_at";

export const listMySalesOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // All orders against listings I own (seller view)
    const { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select(`${SALES_ORDER_COLUMNS}, listing:listings!inner(id, brand, model, wattage, seller_id, photo_urls)`)
      .eq("listing.seller_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { orders: rows ?? [] };
  });

async function loadOrderForLifecycle(orderId: string) {
  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select("id, buyer_id, status, listing:listings!inner(seller_id)")
    .eq("id", orderId)
    .maybeSingle();
  if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
  if (!order) throw new Error("Order not found");
  return order as unknown as { id: string; buyer_id: string; status: string; listing: { seller_id: string } };
}

export const markOrderShipped = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const order = await loadOrderForLifecycle(data.orderId);
    // SECURITY: only the listing's seller can mark shipped
    if (order.listing.seller_id !== context.userId) {
      throw new Error("Only the seller can mark this order as shipped.");
    }
    if (order.status !== "in_escrow") {
      throw new Error("Order must be paid into escrow before it can be shipped.");
    }
    const { error } = await supabaseAdmin
      .from("orders")
      .update({ status: "shipped", shipped_at: new Date().toISOString() })
      .eq("id", data.orderId);
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { ok: true };
  });

export const confirmOrderReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const order = await loadOrderForLifecycle(data.orderId);
    // SECURITY: only the buyer can confirm receipt
    if (order.buyer_id !== context.userId) {
      throw new Error("Only the buyer can confirm receipt of this order.");
    }
    if (order.status !== "shipped") {
      throw new Error("Order must be shipped before receipt can be confirmed.");
    }
    // Confirming receipt releases escrow and closes the order
    const { error } = await supabaseAdmin
      .from("orders")
      .update({ status: "completed", received_at: new Date().toISOString() })
      .eq("id", data.orderId);
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { ok: true };
  });
