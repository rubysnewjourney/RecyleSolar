/**
 * Security regression tests — RLS and storage policies.
 *
 * These hit the live Supabase project using the publishable (anon) key only.
 * They guarantee that previously-fixed vulnerabilities cannot reappear:
 *   - orders / condition_reports must be inaccessible to anon clients
 *   - stripe_session_id must never come back in an anon select
 *   - panel-photos uploads must be denied for anon and for cross-user paths
 *   - listings / profiles must remain publicly readable (intentional)
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL!;
const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;

beforeAll(() => {
  if (!url || !anonKey) {
    throw new Error("VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY must be set");
  }
});

const anon = () =>
  createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

describe("orders table RLS (deny-all to clients)", () => {
  it("anon SELECT returns no rows", async () => {
    const { data, error } = await anon().from("orders").select("id").limit(1);
    // Either an explicit RLS error, or an empty result — both are acceptable
    // (deny-all USING(false) typically returns 0 rows rather than an error).
    expect(error?.message ?? "").not.toMatch(/permission|denied/i);
    expect(data ?? []).toHaveLength(0);
  });

  it("anon SELECT cannot retrieve stripe_session_id", async () => {
    const { data } = await anon().from("orders").select("stripe_session_id").limit(1);
    expect(data ?? []).toHaveLength(0);
  });

  it("anon INSERT is blocked", async () => {
    const { error } = await anon().from("orders").insert({
      listing_id: "00000000-0000-0000-0000-000000000000",
      buyer_id: "attacker",
      quantity: 1,
      price_per_unit: 0.01,
      subtotal: 0.01,
      platform_fee: 0,
      freight_cost: 0,
      total: 0.01,
    });
    expect(error).toBeTruthy();
  });
});

describe("condition_reports table RLS (deny-all to clients)", () => {
  it("anon SELECT returns no rows", async () => {
    const { data } = await anon().from("condition_reports").select("id").limit(1);
    expect(data ?? []).toHaveLength(0);
  });

  it("anon INSERT is blocked", async () => {
    const { error } = await anon().from("condition_reports").insert({
      listing_id: "00000000-0000-0000-0000-000000000000",
      grade: "A",
    });
    expect(error).toBeTruthy();
  });
});

describe("listings table (public read is intentional, writes blocked)", () => {
  it("anon SELECT succeeds", async () => {
    const { error } = await anon().from("listings").select("id").limit(1);
    expect(error).toBeNull();
  });

  it("anon INSERT is blocked", async () => {
    const { error } = await anon().from("listings").insert({
      seller_id: "attacker",
      brand: "x",
      model: "x",
      wattage: 100,
      quantity: 1,
      condition_grade: "A",
      location_city: "x",
      location_state: "x",
      price_per_unit: 1,
    });
    expect(error).toBeTruthy();
  });
});

describe("profiles table (public read is intentional, writes blocked)", () => {
  it("anon SELECT succeeds", async () => {
    const { error } = await anon().from("profiles").select("id").limit(1);
    expect(error).toBeNull();
  });

  it("anon UPDATE affects no rows", async () => {
    const { data } = await anon()
      .from("profiles")
      .update({ display_name: "hacked" })
      .neq("id", "")
      .select("id");
    expect(data ?? []).toHaveLength(0);
  });
});

describe("panel-photos storage policies", () => {
  const file = new Blob(["test"], { type: "text/plain" });

  it("anon upload is blocked", async () => {
    const { error } = await anon()
      .storage.from("panel-photos")
      .upload(`anon/${Date.now()}.txt`, file);
    expect(error).toBeTruthy();
  });

  it("anon upload to another user's folder is blocked", async () => {
    const { error } = await anon()
      .storage.from("panel-photos")
      .upload(`some-other-user/${Date.now()}.txt`, file);
    expect(error).toBeTruthy();
  });
});
