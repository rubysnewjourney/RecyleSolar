# Plan: Listing publish flow + order escrow lifecycle

## 1. Database (single migration)

- `listings.status`: allow values `draft`, `active`, `inactive`. Change column default from `active` to `draft` so newly created listings start as drafts.
- `orders.status`: confirm allowed values `pending`, `in_escrow`, `shipped`, `paid`, `completed`. Add a CHECK-equivalent validation trigger if missing.
- Add `orders.shipped_at` and `orders.received_at` timestamps to record lifecycle transitions.
- No data backfill needed — existing `active` listings stay `active`.

## 2. Server functions

**`src/lib/listings.functions.ts`** (extend existing file)
- `createListing` — change to insert with `status: 'draft'` (instead of `active`).
- `publishListing({ id })` — seller-only; requires status `draft`; sets `active`. Validates AI condition report exists.
- `reactivateListing({ id })` — seller-only; requires status `inactive`; sets `active`.
- `listMyListings` — already returns seller's listings; ensure it includes drafts and inactive ones with their status.
- Public `listListings` / marketplace queries — filter to `status = 'active'` only (drafts and inactive hidden from buyers).

**`src/lib/orders.functions.ts`** (new or extend existing)
- `markOrderShipped({ orderId })` — seller-only (listing.seller_id must match userId); requires `in_escrow`; sets `shipped` + `shipped_at`.
- `confirmOrderReceipt({ orderId })` — buyer-only (order.buyer_id must match userId); requires `shipped`; sets `paid` then `completed` + `received_at`. This is the escrow release point.
- Existing payment flow continues to move `pending → in_escrow` when buyer pays.

All new functions use `requireSupabaseAuth` and validate role + ownership.

## 3. UI changes

**`src/routes/sell.tsx`** (create listing form)
- After submission, show a "Review & Publish" screen with the AI-generated condition report and listing preview, plus **Publish** and **Save as draft** buttons.

**`src/routes/dashboard.tsx`**
- Split "My Listings" into three sections: **Drafts** (with Review & Publish CTA), **Active** (existing Remove button), **Inactive** (Re-activate CTA, Remove already exists).
- Split "My Orders" rows by role with status-appropriate actions:
  - As **buyer**: show `Confirm receipt` when status is `shipped`.
  - As **seller**: show `Mark as shipped` when status is `in_escrow`.
  - Read-only status badges for other states.

**Marketplace listing route** (`src/routes/listings.tsx` or equivalent)
- Already filters by `status = 'active'`; verify drafts/inactive are excluded.

## 4. Regression tests

Extend `tests/security/role-enforcement.test.ts`:
- Buyer cannot call `publishListing`, `reactivateListing`, `markOrderShipped`.
- Seller cannot call `confirmOrderReceipt` on someone else's order.
- Public marketplace query never returns `draft` or `inactive` listings.
- Cannot publish a listing without an AI condition report.
- Cannot skip lifecycle states (e.g. `in_escrow → completed` directly).

## 5. Out of scope (explicitly NOT changing)

- No admin role / admin verification step (per your decision).
- No order cancellation (per your decision).
- No dispute handling (future feature).
- Payment integration itself — only the status transitions around it.

## Technical notes

- All status transitions are validated server-side; client only sends the action, never the target status.
- Server functions return updated row so React Query can refresh the dashboard without a refetch round-trip.
- Migration is additive only (no destructive changes), so rollback is trivial.

## Files touched

- `supabase/migrations/<new>.sql` (new)
- `src/lib/listings.functions.ts` (edit)
- `src/lib/orders.functions.ts` (new or edit)
- `src/routes/sell.tsx` (edit — add review/publish step)
- `src/routes/dashboard.tsx` (edit — drafts/inactive sections, order actions)
- `tests/security/role-enforcement.test.ts` (edit — new cases)

Approve and I'll start with the migration.