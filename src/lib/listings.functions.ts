import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ORDER_CLIENT_COLUMNS =
  "id, listing_id, buyer_id, quantity, price_per_unit, subtotal, platform_fee, freight_cost, carbon_cert, carbon_cert_fee, total, status, created_at";

function storagePrefix() {
  return `${(process.env.SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/panel-photos/`;
}

export const listListings = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await supabaseAdmin
    .from("listings")
    .select("*, condition_reports(*), seller:profiles!listings_seller_id_fkey(*)")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
  return { listings: data ?? [] };
});

export const getListing = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { data: row, error } = await supabaseAdmin
      .from("listings")
      .select("*, condition_reports(*), seller:profiles!listings_seller_id_fkey(*)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    if (!row) throw new Error("Listing not found");
    return { listing: row };
  });

const CreateListingSchema = z.object({
  brand: z.string().min(1).max(80),
  model: z.string().min(1).max(120),
  wattage: z.number().int().min(50).max(1000),
  quantity: z.number().int().min(1).max(100000),
  condition_grade: z.enum(["A", "B", "C"]),
  location_city: z.string().min(1).max(80),
  location_state: z.string().min(1).max(40),
  location_zip: z.string().max(10).optional().nullable(),
  price_per_unit: z.number().min(1).max(10000),
  mfg_year: z.number().int().min(1990).max(2030).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  photo_urls: z.array(z.string().url().max(2000)).max(10).default([]),
  serial_numbers: z.string().max(2000).optional().nullable(),
  ai_report: z.object({
    grade: z.string(),
    defects: z.array(z.string()),
    notes: z.string(),
    price_low: z.number(),
    price_high: z.number(),
  }).optional(),
});

export const createListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CreateListingSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { ai_report, ...listingRow } = data;
    // SECURITY: only allow photo URLs from our own panel-photos storage bucket
    const prefix = storagePrefix();
    if (listingRow.photo_urls.some((u) => !u.startsWith(prefix))) {
      throw new Error("Photo URLs must be uploaded to listing storage.");
    }
    // SECURITY: only sellers (or both) may create listings
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileErr) { console.error("[db]", profileErr); throw new Error("An internal error occurred. Please try again."); }
    if (!profile || (profile.role !== "seller" && profile.role !== "both")) {
      throw new Error("Your account is not authorized to create listings. Switch to a seller account to list panels.");
    }
    // SECURITY: seller_id is derived from the verified auth context — never trust client input
    // Status: new listings start as 'draft'. Seller must explicitly publish via publishListing.
    const { data: created, error } = await supabaseAdmin
      .from("listings")
      .insert({ ...listingRow, seller_id: context.userId, status: "draft" })
      .select()
      .single();
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }

    if (ai_report) {
      await supabaseAdmin.from("condition_reports").insert({
        listing_id: created.id,
        grade: ai_report.grade,
        defects: ai_report.defects,
        notes: ai_report.notes,
        price_low: ai_report.price_low,
        price_high: ai_report.price_high,
        ai_generated: true,
      });
    }
    return { id: created.id };
  });

async function assertOwnedListing(id: string, userId: string) {
  const { data: listing, error } = await supabaseAdmin
    .from("listings")
    .select("seller_id, status")
    .eq("id", id)
    .maybeSingle();
  if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
  if (!listing) throw new Error("Listing not found");
  if (listing.seller_id !== userId) throw new Error("You can only modify your own listings.");
  return listing;
}

export const publishListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const listing = await assertOwnedListing(data.id, context.userId);
    if (listing.status !== "draft") throw new Error("Only draft listings can be published.");
    const { data: report, error: reportErr } = await supabaseAdmin
      .from("condition_reports")
      .select("id")
      .eq("listing_id", data.id)
      .maybeSingle();
    if (reportErr) { console.error("[db]", reportErr); throw new Error("An internal error occurred. Please try again."); }
    if (!report) throw new Error("An AI condition report is required before publishing.");
    const { error } = await supabaseAdmin
      .from("listings")
      .update({ status: "active" })
      .eq("id", data.id);
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { ok: true };
  });

export const reactivateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const listing = await assertOwnedListing(data.id, context.userId);
    if (listing.status !== "inactive") throw new Error("Only inactive listings can be re-activated.");
    const { error } = await supabaseAdmin
      .from("listings")
      .update({ status: "active" })
      .eq("id", data.id);
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { ok: true };
  });

export const listMyListings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: rows, error } = await supabaseAdmin
      .from("listings")
      .select("*, condition_reports(*)")
      .eq("seller_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { listings: rows ?? [] };
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select(`${ORDER_CLIENT_COLUMNS}, listing:listings(*)`)
      .eq("buyer_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { orders: rows ?? [] };
  });

export const removeListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Verify ownership
    const { data: listing, error: fetchErr } = await supabaseAdmin
      .from("listings")
      .select("seller_id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (fetchErr) { console.error("[db]", fetchErr); throw new Error("An internal error occurred. Please try again."); }
    if (!listing) throw new Error("Listing not found");
    if (listing.seller_id !== context.userId) throw new Error("You can only remove your own listings.");
    if (listing.status !== "active") throw new Error("Only active listings can be removed.");

    // Block if there are in-flight orders on this listing
    const { data: activeOrders, error: orderErr } = await supabaseAdmin
      .from("orders")
      .select("id, status")
      .eq("listing_id", data.id)
      .in("status", ["pending", "in_escrow", "paid", "shipped"]);
    if (orderErr) { console.error("[db]", orderErr); throw new Error("An internal error occurred. Please try again."); }
    if (activeOrders && activeOrders.length > 0) {
      throw new Error("This listing has active orders and cannot be removed until they are completed or cancelled.");
    }

    const { error } = await supabaseAdmin
      .from("listings")
      .update({ status: "inactive" })
      .eq("id", data.id);
    if (error) { console.error("[db]", error); throw new Error("An internal error occurred. Please try again."); }
    return { ok: true };
  });
