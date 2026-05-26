/**
 * Static security regression tests.
 *
 * Source-level guarantees that prevent regressions to previously-found issues:
 *  - every mutating / user-scoped server fn declares `requireSupabaseAuth`
 *  - server fns never return `stripe_session_id` to clients
 *  - server fns never trust client-supplied buyer_id / seller_id for authorization
 *  - listings + AI only accept photo URLs from our own panel-photos bucket
 *  - payment return_url is validated against the app origin
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(p), "utf8");

const PROTECTED_FNS: Array<{ file: string; names: string[] }> = [
  {
    file: "src/lib/listings.functions.ts",
    names: ["createListing", "listMyListings", "listMyOrders"],
  },
  {
    file: "src/lib/orders.functions.ts",
    names: ["createOrder", "getOrder"],
  },
  {
    file: "src/lib/payments.functions.ts",
    names: ["createCheckoutSession", "confirmCheckoutSession", "refundOrder"],
  },
  {
    file: "src/lib/ai.functions.ts",
    names: ["analyzeCondition"],
  },
];

describe("server fns require auth middleware", () => {
  for (const { file, names } of PROTECTED_FNS) {
    for (const name of names) {
      it(`${name} in ${file} uses requireSupabaseAuth`, () => {
        const src = read(file);
        const re = new RegExp(
          `export\\s+const\\s+${name}\\s*=\\s*createServerFn[\\s\\S]*?\\.handler\\(`,
        );
        const match = src.match(re);
        expect(match, `${name} not found`).toBeTruthy();
        expect(match![0]).toMatch(/\.middleware\(\[\s*requireSupabaseAuth\s*\]\)/);
      });
    }
  }
});

describe("orders client projection never includes stripe_session_id", () => {
  it("listings.functions.ts ORDER_CLIENT_COLUMNS allowlist excludes stripe_session_id", () => {
    const src = read("src/lib/listings.functions.ts");
    const m = src.match(/ORDER_CLIENT_COLUMNS\s*=\s*"([^"]+)"/);
    expect(m).toBeTruthy();
    expect(m![1]).not.toMatch(/stripe_session_id/);
  });

  it("orders.functions.ts getOrder select does not request stripe_session_id", () => {
    const src = read("src/lib/orders.functions.ts");
    const selects = src.match(/\.select\(("[^"]+"|`[^`]+`)\)/g) ?? [];
    expect(selects.length).toBeGreaterThan(0);
    for (const s of selects) {
      expect(s).not.toMatch(/stripe_session_id/);
      expect(s).not.toMatch(/select\(["`]\*/);
    }
  });
});

describe("authorization is derived from context.userId, not client input", () => {
  it("createOrder schema does not accept buyer_id", () => {
    const src = read("src/lib/orders.functions.ts");
    const schema = src.match(/CreateOrderSchema[\s\S]*?\}\);/)?.[0] ?? "";
    expect(schema).not.toMatch(/buyer_id/);
  });

  it("createOrder insert sets buyer_id from context.userId", () => {
    const src = read("src/lib/orders.functions.ts");
    expect(src).toMatch(/buyer_id:\s*context\.userId/);
  });

  it("createListing schema does not accept seller_id", () => {
    const src = read("src/lib/listings.functions.ts");
    const schema = src.match(/CreateListingSchema[\s\S]*?\}\);/)?.[0] ?? "";
    expect(schema).not.toMatch(/seller_id/);
  });

  it("createListing insert sets seller_id from context.userId", () => {
    const src = read("src/lib/listings.functions.ts");
    expect(src).toMatch(/seller_id:\s*context\.userId/);
  });

  it("payments functions compare ownership against context.userId", () => {
    const src = read("src/lib/payments.functions.ts");
    expect(src).toMatch(/buyer_id\s*!==\s*context\.userId/);
  });
});

describe("photo URL allowlist", () => {
  it("listings.functions.ts validates panel-photos storage prefix", () => {
    const src = read("src/lib/listings.functions.ts");
    expect(src).toMatch(/panel-photos/);
    expect(src).toMatch(/photo_urls\.some\(\(u\)\s*=>\s*!u\.startsWith\(prefix\)\)/);
  });

  it("ai.functions.ts filters image URLs to panel-photos prefix", () => {
    const src = read("src/lib/ai.functions.ts");
    expect(src).toMatch(/panel-photos/);
    expect(src).toMatch(/photo_urls\.filter\(/);
  });
});

describe("payments return_url is origin-validated", () => {
  it("createCheckoutSession calls assertSameOriginReturnUrl", () => {
    const src = read("src/lib/payments.functions.ts");
    expect(src).toMatch(/assertSameOriginReturnUrl\(/);
  });

  it("assertSameOriginReturnUrl does not trust Origin or Referer request headers", () => {
    const src = read("src/lib/payments.functions.ts");
    const fn = src.match(/function assertSameOriginReturnUrl[\s\S]*?\n\}/)?.[0] ?? "";
    expect(fn).not.toMatch(/getRequestHeader\(\s*["']origin["']\s*\)/i);
    expect(fn).not.toMatch(/getRequestHeader\(\s*["']referer["']\s*\)/i);
  });
});

describe("attachSupabaseAuth is wired as global functionMiddleware", () => {
  it("src/start.ts imports and registers attachSupabaseAuth", () => {
    const src = read("src/start.ts");
    expect(src).toMatch(/from\s+["']@\/integrations\/supabase\/auth-attacher["']/);
    expect(src).toMatch(/functionMiddleware:\s*\[[^\]]*attachSupabaseAuth/);
  });
});

describe("server fn input validators enforce a schema (no no-op validators)", () => {
  it("getListing uses a zod schema", () => {
    const src = read("src/lib/listings.functions.ts");
    const m = src.match(/getListing[\s\S]*?\.handler\(/)?.[0] ?? "";
    expect(m).toMatch(/z\.object\(/);
    expect(m).not.toMatch(/\.inputValidator\(\s*\(\s*d\s*:\s*\{\s*id:\s*string\s*\}\s*\)\s*=>\s*d\s*\)/);
  });
});

describe("Stripe webhook signature comparison is timing-safe", () => {
  it("webhook uses timingSafeEqual, not Array.includes", () => {
    const src = read("src/routes/api/public/payments/webhook.ts");
    expect(src).toMatch(/timingSafeEqual/);
    expect(src).not.toMatch(/v1Signatures\.includes\(/);
  });
});

