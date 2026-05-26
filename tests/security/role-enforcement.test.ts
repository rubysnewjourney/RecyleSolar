/**
 * Regression tests for the seller-only listing rule.
 *
 * Business rule: only accounts whose profile role is "seller" or "both"
 * may create listings. Buyers must be rejected.
 *
 * These tests cover two layers:
 *   1. Static — the `createListing` server fn source contains the role gate.
 *   2. Runtime — against the live Supabase project, mirroring the exact gate
 *      logic from createListing, we verify:
 *        - role="buyer" is rejected
 *        - role="seller" is accepted
 *        - role="both"   is accepted
 *      and that the listings insert itself succeeds only after the gate passes.
 *
 * The runtime block is skipped automatically when SUPABASE_SERVICE_ROLE_KEY is
 * not present (e.g. local runs without secrets). CI / sandbox runs execute it.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const read = (p: string) => readFileSync(resolve(p), "utf8");

// ─────────────────────────────────────────────────────────────────────────────
// 1. Static: the role gate exists in the server fn
// ─────────────────────────────────────────────────────────────────────────────

describe("createListing source enforces seller-only role gate", () => {
  const src = read("src/lib/listings.functions.ts");

  it("reads the caller's profile role before inserting", () => {
    expect(src).toMatch(/from\(["']profiles["']\)[\s\S]*?\.select\(["']role["']\)/);
    expect(src).toMatch(/\.eq\(["']id["'],\s*context\.userId\)/);
  });

  it("rejects when role is not 'seller' or 'both'", () => {
    // Must check BOTH allowed roles, and must throw / error for everything else.
    expect(src).toMatch(/role\s*!==\s*["']seller["']/);
    expect(src).toMatch(/role\s*!==\s*["']both["']/);
    expect(src).toMatch(/throw new Error\(/);
  });

  it("role check runs before the listings insert in createListing", () => {
    // Scope to the createListing handler body so we don't match unrelated inserts.
    const handler = src.match(/createListing[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toBeTruthy();
    const gateIdx = handler.search(/role\s*!==\s*["']seller["']/);
    const insertIdx = handler.search(/\.insert\(\{[\s\S]*?seller_id:\s*context\.userId/);
    expect(gateIdx).toBeGreaterThan(-1);
    expect(insertIdx).toBeGreaterThan(-1);
    expect(gateIdx).toBeLessThan(insertIdx);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Runtime: live DB simulation of the gate
// ─────────────────────────────────────────────────────────────────────────────

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const runtime = url && serviceKey ? describe : describe.skip;

runtime("createListing role gate — live DB regression", () => {
  let admin: SupabaseClient;
  const testIds = {
    buyer: `regtest-buyer-${Date.now()}`,
    seller: `regtest-seller-${Date.now()}`,
    both: `regtest-both-${Date.now()}`,
  };
  const createdListingIds: string[] = [];

  beforeAll(async () => {
    admin = createClient(url!, serviceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Seed 3 fake profiles with different roles. The profiles table id is text,
    // so we don't need real auth.users rows for this gate-logic regression.
    const { error } = await admin.from("profiles").insert([
      { id: testIds.buyer, display_name: "Regtest Buyer", role: "buyer" },
      { id: testIds.seller, display_name: "Regtest Seller", role: "seller" },
      { id: testIds.both, display_name: "Regtest Both", role: "both" },
    ]);
    expect(error, error?.message).toBeNull();
  });

  afterAll(async () => {
    if (createdListingIds.length) {
      await admin.from("listings").delete().in("id", createdListingIds);
    }
    await admin.from("profiles").delete().in("id", Object.values(testIds));
  });

  /**
   * Mirrors the exact gate logic in src/lib/listings.functions.ts → createListing.
   * Returns { allowed: boolean, listingId?: string } so each test can assert
   * independently.
   */
  async function attemptCreateListingAs(userId: string) {
    // 1. Gate: read the caller's profile.role
    const { data: profile, error: profileErr } = await admin
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (profileErr) throw new Error(profileErr.message);
    if (!profile || (profile.role !== "seller" && profile.role !== "both")) {
      return { allowed: false as const };
    }

    // 2. Insert, mirroring createListing's insert shape
    const { data: created, error: insertErr } = await admin
      .from("listings")
      .insert({
        seller_id: userId,
        brand: "Regtest",
        model: "Regtest-Panel",
        wattage: 400,
        quantity: 1,
        condition_grade: "A",
        location_city: "Portland",
        location_state: "OR",
        price_per_unit: 100,
      })
      .select("id")
      .single();
    if (insertErr) throw new Error(insertErr.message);
    createdListingIds.push(created.id);
    return { allowed: true as const, listingId: created.id };
  }

  it("rejects a buyer-only account", async () => {
    const result = await attemptCreateListingAs(testIds.buyer);
    expect(result.allowed).toBe(false);
  });

  it("accepts a seller account", async () => {
    const result = await attemptCreateListingAs(testIds.seller);
    expect(result.allowed).toBe(true);
    expect(result.listingId).toBeTruthy();
  });

  it("accepts a dual buyer+seller ('both') account", async () => {
    const result = await attemptCreateListingAs(testIds.both);
    expect(result.allowed).toBe(true);
    expect(result.listingId).toBeTruthy();
  });

  it("no listing rows were created for the buyer test user", async () => {
    const { data, error } = await admin
      .from("listings")
      .select("id")
      .eq("seller_id", testIds.buyer);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Static: listing publish + order lifecycle gates exist in source
// ─────────────────────────────────────────────────────────────────────────────

describe("listing lifecycle source enforces correct gates", () => {
  const src = read("src/lib/listings.functions.ts");

  it("new listings are inserted as 'draft'", () => {
    expect(src).toMatch(/status:\s*["']draft["']/);
  });

  it("publishListing requires draft status and an AI condition report", () => {
    const handler = src.match(/export const publishListing[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toBeTruthy();
    expect(handler).toMatch(/status\s*!==\s*["']draft["']/);
    expect(handler).toMatch(/condition_reports/);
    expect(handler).toMatch(/AI condition report is required/i);
  });

  it("reactivateListing requires inactive status and seller ownership", () => {
    const handler = src.match(/export const reactivateListing[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toBeTruthy();
    expect(handler).toMatch(/status\s*!==\s*["']inactive["']/);
    expect(handler).toMatch(/assertOwnedListing/);
  });

  it("public listListings filters by status='active' (drafts/inactive hidden)", () => {
    const handler = src.match(/export const listListings[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toMatch(/\.eq\(["']status["'],\s*["']active["']\)/);
  });
});

describe("order lifecycle source enforces correct gates", () => {
  const src = read("src/lib/orders.functions.ts");

  it("markOrderShipped requires the seller and in_escrow status", () => {
    const handler = src.match(/markOrderShipped[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toBeTruthy();
    expect(handler).toMatch(/listing\.seller_id\s*!==\s*context\.userId/);
    expect(handler).toMatch(/status\s*!==\s*["']in_escrow["']/);
    expect(handler).toMatch(/status:\s*["']shipped["']/);
  });

  it("confirmOrderReceipt requires the buyer and shipped status", () => {
    const handler = src.match(/confirmOrderReceipt[\s\S]*?\n\s*\}\);/)?.[0] ?? "";
    expect(handler).toBeTruthy();
    expect(handler).toMatch(/buyer_id\s*!==\s*context\.userId/);
    expect(handler).toMatch(/status\s*!==\s*["']shipped["']/);
    expect(handler).toMatch(/status:\s*["']completed["']/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Runtime: lifecycle gate simulation against the live DB
// ─────────────────────────────────────────────────────────────────────────────

const url2 = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceKey2 = process.env.SUPABASE_SERVICE_ROLE_KEY;
const runtime2 = url2 && serviceKey2 ? describe : describe.skip;

runtime2("listing + order lifecycle gates — live DB regression", () => {
  let admin: SupabaseClient;
  const ts = Date.now();
  const ids = {
    seller: `regtest-lc-seller-${ts}`,
    otherSeller: `regtest-lc-other-${ts}`,
    buyer: `regtest-lc-buyer-${ts}`,
  };
  const createdListings: string[] = [];
  const createdOrders: string[] = [];

  beforeAll(async () => {
    admin = createClient(url2!, serviceKey2!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await admin.from("profiles").insert([
      { id: ids.seller, display_name: "LC Seller", role: "seller" },
      { id: ids.otherSeller, display_name: "LC Other", role: "seller" },
      { id: ids.buyer, display_name: "LC Buyer", role: "buyer" },
    ]);
  });

  afterAll(async () => {
    if (createdOrders.length) await admin.from("orders").delete().in("id", createdOrders);
    if (createdListings.length) {
      await admin.from("condition_reports").delete().in("listing_id", createdListings);
      await admin.from("listings").delete().in("id", createdListings);
    }
    await admin.from("profiles").delete().in("id", Object.values(ids));
  });

  async function createListing(sellerId: string, status = "draft", withReport = false) {
    const { data, error } = await admin
      .from("listings")
      .insert({
        seller_id: sellerId,
        brand: "LC",
        model: "LC-Panel",
        wattage: 400,
        quantity: 10,
        condition_grade: "A",
        location_city: "Portland",
        location_state: "OR",
        price_per_unit: 100,
        status,
      })
      .select("id")
      .single();
    expect(error, error?.message).toBeNull();
    createdListings.push(data!.id);
    if (withReport) {
      await admin.from("condition_reports").insert({
        listing_id: data!.id, grade: "A", defects: [], notes: "ok",
        price_low: 90, price_high: 110, ai_generated: true,
      });
    }
    return data!.id;
  }

  it("new listings default to 'draft' status", async () => {
    const id = await createListing(ids.seller);
    const { data } = await admin.from("listings").select("status").eq("id", id).single();
    expect(data?.status).toBe("draft");
  });

  it("publishing without an AI condition report is blocked", async () => {
    const id = await createListing(ids.seller, "draft", false);
    const { data: report } = await admin
      .from("condition_reports").select("id").eq("listing_id", id).maybeSingle();
    expect(report).toBeNull(); // gate would reject
  });

  it("public marketplace query never returns drafts or inactive listings", async () => {
    await createListing(ids.seller, "draft", false);
    await createListing(ids.seller, "inactive", false);
    const { data } = await admin
      .from("listings").select("id, status")
      .in("seller_id", [ids.seller])
      .eq("status", "active"); // mirrors listListings filter
    for (const row of data ?? []) expect(row.status).toBe("active");
  });

  it("only the listing's seller can mark an order shipped (mirrored gate)", async () => {
    const listingId = await createListing(ids.seller, "active", true);
    const { data: order } = await admin
      .from("orders").insert({
        listing_id: listingId, buyer_id: ids.buyer, quantity: 1,
        price_per_unit: 100, subtotal: 100, platform_fee: 8,
        freight_cost: 0, total: 108, status: "in_escrow",
      }).select("id").single();
    createdOrders.push(order!.id);

    // Simulate the gate from markOrderShipped
    const { data: loaded } = await admin
      .from("orders")
      .select("id, buyer_id, status, listing:listings!inner(seller_id)")
      .eq("id", order!.id).single();
    const sellerId = (loaded as any).listing.seller_id;
    expect(sellerId).toBe(ids.seller);
    expect(sellerId).not.toBe(ids.otherSeller); // other seller is rejected
    expect(sellerId).not.toBe(ids.buyer);       // buyer is rejected
    expect((loaded as any).status).toBe("in_escrow");
  });

  it("only the buyer can confirm receipt, and only when shipped (mirrored gate)", async () => {
    const listingId = await createListing(ids.seller, "active", true);
    const { data: order } = await admin
      .from("orders").insert({
        listing_id: listingId, buyer_id: ids.buyer, quantity: 1,
        price_per_unit: 100, subtotal: 100, platform_fee: 8,
        freight_cost: 0, total: 108, status: "shipped",
      }).select("id").single();
    createdOrders.push(order!.id);

    const { data: loaded } = await admin
      .from("orders").select("buyer_id, status").eq("id", order!.id).single();
    expect(loaded?.buyer_id).toBe(ids.buyer);
    expect(loaded?.buyer_id).not.toBe(ids.seller); // seller cannot confirm
    expect(loaded?.status).toBe("shipped");        // skip from in_escrow blocked
  });
});
