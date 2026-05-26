# Recycle Solar — Product & Day-2 Support Documentation

> A reference for Day-2 support, operations, and on-call engineers.
> Audience: someone who did **not** build the product but must keep it
> running, triage incidents, and onboard new features safely.

---

## 1. What the product is

**Recycle Solar** is a B2B marketplace for **second-life (decommissioned) solar panels**.

- **Sellers** — decommissioners, EPCs, asset owners — list pallets of used panels.
- **Buyers** — off-grid installers, refurbishers, secondary-market integrators — purchase them.
- Every listing carries an **AI-generated condition report** (grade A/B/C, defects, fair-price band) derived from seller-uploaded photos.
- Payments are held in **escrow** and released only when the buyer confirms delivery.
- Pallet **freight is quoted inline** (mocked heuristic today — see §6 Known Limitations).

Public URL: <https://sun-second-life.lovable.app>

---

## 2. Tech stack at a glance

| Layer | Choice |
|---|---|
| Framework | **TanStack Start v1** (React 19, Vite 7), file-based routing in `src/routes/` |
| Runtime | Cloudflare Workers (edge) via Wrangler |
| Backend | **Lovable Cloud** (managed Supabase: Postgres + Auth + Storage) |
| Server logic | **`createServerFn`** in `src/lib/*.functions.ts` — not Supabase Edge Functions |
| Auth | Supabase Auth (email/password + Google OAuth) |
| Payments | **Stripe** embedded checkout + webhooks |
| AI | Lovable AI Gateway (Gemini models) for condition reports |
| Styling | Tailwind v4 + shadcn/ui, semantic tokens in `src/styles.css` |
| Testing | Vitest (`tests/security/*`) + GitHub Actions CI |

---

## 3. Repository map

```
src/
├── routes/                    # File-based routes (TanStack)
│   ├── __root.tsx             # Root layout, providers, head/meta
│   ├── index.tsx              # Marketing home page
│   ├── browse.tsx             # "Verified Panel Listing" marketplace
│   ├── listings.$id.tsx       # Public listing detail
│   ├── sell.tsx               # Seller: list panels + AI report + publish
│   ├── checkout.$id.tsx       # Stripe embedded checkout
│   ├── orders.$id.tsx         # Order detail + lifecycle actions
│   ├── dashboard.tsx          # Buyer/seller dashboard
│   ├── login.tsx, signup.tsx  # Auth
│   └── api/public/payments/webhook.ts   # Stripe webhook (signature-verified)
│
├── lib/
│   ├── auth.tsx               # AuthProvider, useAuth(), profile hydration
│   ├── listings.functions.ts  # createListing, publishListing, listMyListings…
│   ├── orders.functions.ts    # createOrder, markOrderShipped, confirmOrderReceipt…
│   ├── payments.functions.ts  # Stripe session creation
│   ├── ai.functions.ts        # AI condition report generation
│   ├── freight.ts             # Mock freight quote calculator
│   └── account.functions.ts   # Profile updates
│
├── integrations/supabase/     # AUTO-GENERATED — do not edit
│   ├── client.ts              # Browser client (anon key)
│   ├── client.server.ts       # Admin client (service role) — server-only!
│   ├── auth-middleware.ts     # requireSupabaseAuth
│   └── auth-attacher.ts       # Attaches bearer token to serverFn RPCs
│
└── components/                # UI + shadcn primitives

supabase/migrations/           # SQL migrations (apply in order)
tests/security/                # Role/RLS/auth regression tests
.github/workflows/ci.yml       # Runs role-enforcement tests on every PR
```

---

## 4. Core domain model

### Tables (public schema)

| Table | Purpose | Key columns |
|---|---|---|
| `profiles` | One row per auth user | `id`, `display_name`, `role` (`buyer` \| `seller` \| `both`), `city`, `state` |
| `listings` | Panel listings | `seller_id`, `brand`, `model`, `wattage`, `quantity`, `price_per_unit`, `condition_grade`, `photo_urls[]`, `status` (`draft` \| `active` \| `inactive`) |
| `condition_reports` | AI grading | `listing_id`, `grade`, `defects[]`, `notes`, `price_low`, `price_high`, `ai_generated` |
| `orders` | Purchase + escrow | `listing_id`, `buyer_id`, `quantity`, `subtotal`, `platform_fee`, `freight_cost`, `carbon_cert_fee`, `total`, `status`, `shipped_at`, `received_at`, `stripe_session_id` |

### Status state machines

**Listing**
```
draft  ──publishListing──▶  active  ──removeListing──▶  inactive
                                          ▲
                                          └──reactivateListing──┘
```
Drafts and inactive listings are **never** returned by the public marketplace query (`listListings` filters `status = 'active'`).

**Order**
```
pending ──Stripe payment──▶ in_escrow ──markOrderShipped──▶ shipped ──confirmOrderReceipt──▶ completed
   (seller)                    (held)         (seller)                       (buyer)         (escrow released)
```
Server validates every transition; the client only sends the action verb, never the target status.

---

## 5. Key features and where they live

| Feature | Entry point | Server fn(s) |
|---|---|---|
| Sign up (email or Google) | `routes/signup.tsx` | Supabase Auth + `auth.tsx` profile hydration |
| Role selection (Buyer/Seller/Both) | Signup form; for OAuth, cached in `localStorage.pendingSignupProfile` and applied on first `onAuthStateChange` | `auth.tsx` |
| Create listing | `routes/sell.tsx` | `createListing` → status `draft` |
| AI condition report | `sell.tsx` (calls before submit) | `ai.functions.ts` → Lovable AI Gateway |
| Publish / re-activate / remove | Dashboard | `publishListing`, `reactivateListing`, `removeListing` |
| Browse marketplace | `routes/browse.tsx` (labeled **"Verified Panel Listing"**) | `listListings` |
| Buy panels | `routes/checkout.$id.tsx` | `createOrder` → `createCheckoutSession` |
| Payment confirmation | `api/public/payments/webhook.ts` | Stripe webhook moves `pending → in_escrow` |
| Mark shipped / confirm receipt | `routes/orders.$id.tsx`, `dashboard.tsx` | `markOrderShipped`, `confirmOrderReceipt` |
| Freight estimate | Inline on listing + checkout | `lib/freight.ts` (mocked) |

---

## 6. Security model — read this before changing anything

1. **All write paths go through `createServerFn` with `requireSupabaseAuth`.** The browser holds only the anon key. The service-role key lives in `client.server.ts` and is **never** imported by client code.
2. **RLS is restrictive by default**: `condition_reports` and `orders` block all client access (`USING false`). They are reachable only via server functions that use `supabaseAdmin`.
3. **Roles are stored on `profiles.role`** and validated server-side in `createListing` (must be `seller` or `both`). Lifecycle transitions check ownership (`seller_id === userId` for sellers, `buyer_id === userId` for buyers).
4. **Photo URLs are pinned** to the project's `panel-photos` bucket prefix in `createListing` — attackers cannot inject arbitrary image hosts.
5. **Stripe webhooks verify HMAC signature** before any DB write (`api/public/payments/webhook.ts`).
6. **Regression coverage** lives in `tests/security/role-enforcement.test.ts` and is enforced by `.github/workflows/ci.yml` on every PR.

> **Day-2 rule:** never widen RLS on `orders` or `condition_reports`. Add a server function instead.

---

## 7. Environment & secrets

Auto-provisioned in `.env` (do **not** hand-edit):
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`

Server-only (read via `process.env` inside `.handler()`):
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `LOVABLE_API_KEY` (AI Gateway)

If a secret is missing, the corresponding feature fails fast with a logged `[db]` / `[stripe]` error. Use the Secrets panel to add/rotate.

---

## 8. Build, run, deploy

- **Build/typecheck** runs automatically in the Lovable harness — do not run `npm run build` manually.
- **Tests:** `bunx vitest run tests/security` (also runs in CI).
- **Migrations:** add a new file under `supabase/migrations/` and apply via the migration tool. Every `CREATE TABLE public.*` **must** include matching `GRANT` statements (PostgREST does not grant defaults). See `<public-schema-grants>` rule.
- **Publish:** Lovable → Publish. Cloudflare Workers deploy is automatic.

Stable URLs (use for Stripe webhook config, never the preview URL):
- Production: `project--27c3f2d1-6fbb-4218-b90b-bad804bb8d7d.lovable.app`
- Preview: `project--27c3f2d1-6fbb-4218-b90b-bad804bb8d7d-dev.lovable.app`

---

## 9. Common Day-2 issues & how to triage

| Symptom | Likely cause | First action |
|---|---|---|
| `Unauthorized: No authorization header provided` from a serverFn | `attachSupabaseAuth` missing from `src/start.ts` `functionMiddleware` | Verify import + registration in `src/start.ts` |
| Public list endpoint returns 0 rows | All listings are still `draft` (new default) | Seller must Publish from dashboard |
| "Your account is not authorized to create listings" | `profiles.role = 'buyer'` | Update role in dashboard / DB |
| OAuth signup created account as Buyer despite Seller choice | `localStorage.pendingSignupProfile` cleared before OAuth round-trip (e.g. private window) | Have user switch role on dashboard; verify in `auth.tsx` first-auth handler |
| Order stuck in `pending` after Stripe payment | Webhook not reaching us, or signature mismatch | Check Stripe dashboard → webhook delivery; verify `STRIPE_WEBHOOK_SECRET` |
| Order stuck in `in_escrow` indefinitely | Seller hasn't clicked **Mark as shipped** | Notify seller; no auto-transition exists |
| Order stuck in `shipped` indefinitely | Buyer hasn't clicked **Confirm receipt** | Today there is **no auto-release timer** — see §10 |
| Build fails with "Failed to resolve import" | Local file referenced before created, or missing dep | Re-check the failing import path |
| `[unenv] X is not implemented` at runtime | Used Node-only API in a serverFn (Cloudflare Workers) | Swap for Web-standard or fetch-based API |
| `permission denied for table public.X` | New table missing `GRANT` to `authenticated`/`service_role` | Add grants in a migration |
| AI condition report fails | `LOVABLE_API_KEY` missing or model deprecated | Check secrets; pick a supported model from the gateway list |

---

## 10. Potential issues that need attention (technical debt / roadmap risks)

1. **No escrow auto-release / dispute flow.** If a buyer never confirms receipt, the order sits in `shipped` forever and the seller is never paid out. Add a time-based auto-release (e.g. 14 days after `shipped_at`) and a dispute path.
2. **No order cancellation.** Once `createOrder` runs, the row exists. A `pending` order that never gets paid is harmless but clutters the dashboard. Consider a TTL sweeper.
3. **Freight pricing is mocked.** `src/lib/freight.ts` uses a hard-coded ZIP→lat/long table and a `$85/pallet + $0.40/mi` heuristic. Replace with a real carrier API (uShip / FreightQuote / Echo) before scaling.
4. **No admin role.** Operations have no in-app surface for verifying sellers, flagging listings, refunding, or impersonating. Today everything happens via the Lovable Cloud backend console.
5. **Photo storage size unchecked.** `createListing` caps to 10 URLs but does not validate file size or content type. Add a server-side check or rely on a presigned-upload policy.
6. **AI condition report is the seller's own input.** A seller could upload misleading photos. There is no human verification loop or buyer-side dispute mechanism tied to the report.
7. **Single-region only.** Wattage/price/location are free text for state. Currency is implicit USD. Internationalization will need schema changes.
8. **No rate limiting** on serverFns. `createOrder` and AI calls can be spammed by an authenticated user. Add per-user throttling (or rely on Lovable Cloud limits).
9. **OAuth role-selection edge case** (see §9). Users who block `localStorage` will always land as Buyer.
10. **No structured logging / observability.** Errors go to `console.error("[db]", …)`. There is no Sentry/Logtail wiring; production debugging relies on Cloudflare Worker logs.
11. **Stripe is in test mode** (see `PaymentTestModeBanner`). Going live requires switching keys **and** re-pointing the webhook to the production URL.
12. **Email notifications are absent.** No "you've been paid", "your order shipped", "please confirm receipt" emails. Buyers/sellers must poll the dashboard.
13. **`condition_reports` table is insert-only via server.** There is no update path if a seller re-uploads photos. Currently they would need to delete and recreate the listing.
14. **`listings.seller_id` is `text`, not `uuid`** (and no FK to `profiles`). This is intentional today (auth uses text IDs) but means orphan rows are possible.

---

## 11. Glossary

- **Verified Panel Listing** — user-facing label for the marketplace page (`/browse`). Was previously "Browse" / "Featured Inventory".
- **Condition grade** — A (near-new, >90% rated output), B (light wear, 75-90%), C (functional, <75% / cosmetic defects).
- **Escrow** — payment held by Stripe in the platform account between `in_escrow` and `completed`.
- **Carbon cert** — optional $4.99 add-on at checkout (currently a line item only; no certificate is generated yet).

---

## 12. Where to look first when something breaks

1. **Cloudflare Worker logs** — runtime errors from server functions.
2. **Lovable Cloud → Database** — inspect `listings.status`, `orders.status`.
3. **Stripe dashboard** — payment + webhook delivery history.
4. **`tests/security/role-enforcement.test.ts`** — run locally to confirm auth invariants still hold after a change.
5. **`.lovable/plan.md`** — historical context for the listing/escrow lifecycle design.

---

_Last updated: 2026-05-26._
