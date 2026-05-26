import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getListing } from "@/lib/listings.functions";
import { createOrder } from "@/lib/orders.functions";
import { getFreightQuote } from "@/lib/freight";
import { useAuth } from "@/lib/auth";
import { fmtUSD } from "@/lib/format";
import { GradeBadge } from "@/components/GradeBadge";
import { panelImageFor } from "@/lib/panel-image";
import { ShieldCheck, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { StripeEmbeddedCheckoutPanel } from "@/components/StripeEmbeddedCheckout";



const listingQueryOptions = (id: string) =>
  queryOptions({ queryKey: ["listing", id], queryFn: () => getListing({ data: { id } }) });

export const Route = createFileRoute("/checkout/$id")({
  head: () => ({
    meta: [
      { title: "Checkout — Recycle Solar" },
      { name: "description", content: "Review your second-life solar panel order, freight, and escrow terms before paying securely with Stripe." },
      { property: "og:title", content: "Secure checkout — Recycle Solar" },
      { property: "og:description", content: "Escrow-protected checkout for second-life solar panels." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(listingQueryOptions(params.id)),
  component: CheckoutPage,
});

function CheckoutPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(listingQueryOptions(id));
  const { userId, user, loading } = useAuth();
  const create = useServerFn(createOrder);
  const listing = data.listing;

  if (loading) return <main className="max-w-5xl mx-auto px-6 py-10 text-sm text-muted-foreground">Loading…</main>;
  if (!userId) {
    if (typeof window !== "undefined") window.location.replace(`/login?redirect=/checkout/${id}`);
    return null;
  }


  const [qty, setQty] = useState<number>(Math.min(20, listing.quantity));
  const [carbonCert, setCarbonCert] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  const buyerZip = user.city.includes("Bend") ? "97701" : "97201";
  const freight = getFreightQuote({ quantity: qty, originZip: listing.location_zip, destZip: buyerZip });
  const subtotal = qty * Number(listing.price_per_unit);
  const platformFee = Math.round(subtotal * 0.08 * 100) / 100;
  const carbonFee = carbonCert ? 4.99 : 0;
  const total = Math.round((subtotal + platformFee + freight.cost + carbonFee) * 100) / 100;

  async function placeOrder() {
    setPlacing(true);
    try {
      const result = await create({
        data: {
          listing_id: listing.id,
          quantity: qty,
          dest_zip: buyerZip,
          carbon_cert: carbonCert,
        },
      });
      setOrderId(result.id);
    } catch (e) {
      console.error(e);
      toast.error("Could not start checkout");
      setPlacing(false);
    }
  }




  const img = panelImageFor(listing.photo_urls, listing.id);

  return (
    <main className="max-w-5xl mx-auto px-6 py-10">
      <h1 className="text-3xl md:text-4xl font-bold tracking-tight uppercase mb-8">Checkout</h1>

      <div className="grid lg:grid-cols-5 gap-8">
        <section className="lg:col-span-3 space-y-6">
          <div className="border border-border rounded-xl bg-card p-6 flex gap-4">
            <img src={img} alt={listing.model} className="size-24 rounded object-cover" loading="lazy" />
            <div className="flex-1">
              <div className="flex items-start gap-3 mb-1">
                <h2 className="font-bold uppercase tracking-tight">{listing.brand}</h2>
                <GradeBadge grade={listing.condition_grade} />
              </div>
              <p className="text-sm text-muted-foreground">{listing.model} · {listing.wattage}W</p>
              <p className="text-xs text-muted-foreground mt-1">{listing.location_city}, {listing.location_state}</p>
            </div>
          </div>

          <div className="border border-border rounded-xl bg-card p-6 space-y-5">
            <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Order</h3>
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1.5 block">Quantity (max {listing.quantity})</span>
              <input
                type="number"
                min={1}
                max={listing.quantity}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(listing.quantity, Number(e.target.value))))}
                className="w-full px-3 py-2.5 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </label>

            <label className="flex items-start gap-3 p-4 border border-border rounded-md cursor-pointer hover:bg-muted/40 transition-colors">
              <input type="checkbox" checked={carbonCert} onChange={(e) => setCarbonCert(e.target.checked)} className="mt-1" />
              <div className="flex-1">
                <div className="font-medium text-sm">Carbon offset certificate</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  Receive a per-transaction carbon savings certificate. <span className="font-mono">+$4.99</span>
                </div>
              </div>
            </label>
          </div>

          <div className="border border-border rounded-xl bg-card p-6">
            <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-4">Payment</h3>
            {orderId ? (
              <StripeEmbeddedCheckoutPanel
                orderId={orderId}
                returnUrl={`${window.location.origin}/orders/${orderId}?session_id={CHECKOUT_SESSION_ID}`}
              />
            ) : (
              <div className="text-sm space-y-3">
                <p className="flex items-center gap-2 text-accent">
                  <Lock className="size-4" /> Secured by Stripe — test mode
                </p>
                <p className="text-muted-foreground text-xs">
                  Click "Continue to payment" to load the secure Stripe form. Use test card{" "}
                  <code className="font-mono">4242 4242 4242 4242</code>, any future expiry, any CVC.
                </p>
              </div>
            )}
          </div>

        </section>

        <aside className="lg:col-span-2">
          <div className="border border-border rounded-xl bg-card p-6 lg:sticky lg:top-20">
            <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-4">Summary</h3>
            <SumRow label={`${qty} × ${fmtUSD(Number(listing.price_per_unit))}`} value={fmtUSD(subtotal)} />
            <SumRow label={`Freight (${freight.pallets} pallet${freight.pallets > 1 ? "s" : ""})`} value={fmtUSD(freight.cost)} />
            <SumRow label="Platform fee (8%)" value={fmtUSD(platformFee)} />
            {carbonCert && <SumRow label="Carbon certificate" value={fmtUSD(carbonFee)} />}
            <div className="border-t border-border mt-3 pt-3 flex justify-between items-baseline">
              <span className="text-sm font-bold uppercase tracking-tight">Total</span>
              <span className="text-2xl font-mono font-bold">{fmtUSD(total)}</span>
            </div>
            <button
              onClick={placeOrder}
              disabled={placing || !!orderId}
              className="w-full mt-5 py-3.5 bg-primary text-primary-foreground font-bold uppercase text-sm tracking-tight rounded hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {orderId ? <>Complete payment below ↓</> : placing ? <><Loader2 className="size-4 animate-spin" /> Creating order...</> : <>Continue to payment · {fmtUSD(total)}</>}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-widest text-muted-foreground mt-3">
              <ShieldCheck className="size-3" /> Escrow protected
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function SumRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm py-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
