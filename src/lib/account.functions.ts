import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BLOCKING_ORDER_STATUSES = ["pending", "in_escrow", "paid", "shipped"];

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = context.userId;

    // Block if user has any active listings
    const { data: activeListings, error: lErr } = await supabaseAdmin
      .from("listings")
      .select("id")
      .eq("seller_id", userId)
      .eq("status", "active");
    if (lErr) { console.error("[db]", lErr); throw new Error("An internal error occurred. Please try again."); }
    if ((activeListings ?? []).length > 0) {
      throw new Error(`You still have ${activeListings!.length} active listing(s). Cancel them from your dashboard before deleting your account.`);
    }

    // Block if user has any in-flight orders (as buyer or seller)
    const { data: buyerOrders, error: boErr } = await supabaseAdmin
      .from("orders")
      .select("id, status")
      .eq("buyer_id", userId)
      .in("status", BLOCKING_ORDER_STATUSES);
    if (boErr) { console.error("[db]", boErr); throw new Error("An internal error occurred. Please try again."); }

    const { data: sellerListingIds } = await supabaseAdmin
      .from("listings")
      .select("id")
      .eq("seller_id", userId);
    const ids = (sellerListingIds ?? []).map((l) => l.id);
    let sellerOrdersCount = 0;
    if (ids.length > 0) {
      const { data: sellerOrders, error: soErr } = await supabaseAdmin
        .from("orders")
        .select("id")
        .in("listing_id", ids)
        .in("status", BLOCKING_ORDER_STATUSES);
      if (soErr) { console.error("[db]", soErr); throw new Error("An internal error occurred. Please try again."); }
      sellerOrdersCount = (sellerOrders ?? []).length;
    }

    const inFlight = (buyerOrders ?? []).length + sellerOrdersCount;
    if (inFlight > 0) {
      throw new Error(`You have ${inFlight} in-flight order(s). Wait for them to complete or be cancelled before deleting your account.`);
    }

    // Delete profile (completed orders/listings stay with the orphaned id)
    const { error: pErr } = await supabaseAdmin.from("profiles").delete().eq("id", userId);
    if (pErr) { console.error("[db]", pErr); throw new Error("An internal error occurred. Please try again."); }

    // Delete auth user
    const { error: aErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (aErr) { console.error("[auth]", aErr); throw new Error("Failed to delete account. Please contact support."); }

    return { ok: true };
  });
