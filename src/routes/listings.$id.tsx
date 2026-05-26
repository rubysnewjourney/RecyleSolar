import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { getListing } from "@/lib/listings.functions";
import { GradeBadge, VerifiedBadge } from "@/components/GradeBadge";
import { fmtUSD, fmtInt } from "@/lib/format";
import { getFreightQuote } from "@/lib/freight";
import { panelImageFor } from "@/lib/panel-image";
import { useAuth } from "@/lib/auth";
import { ArrowRight, MapPin, Calendar, Package, ShieldCheck, ScanLine } from "lucide-react";

const listingQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: () => getListing({ data: { id } }),
  });

export const Route = createFileRoute("/listings/$id")({
  head: ({ params, loaderData }: { params: { id: string }; loaderData?: { listing?: { brand: string; model: string; wattage: number; quantity: number; condition_grade: string; price_per_unit: number; location_city: string; location_state: string; photo_urls?: string[] | null } } }) => {
    const l = loaderData?.listing;
    const url = `https://sun-second-life.lovable.app/listings/${params.id}`;
    const title = l ? `${l.brand} ${l.model} ${l.wattage}W solar panel — Recycle Solar` : "Listing — Recycle Solar";
    const desc = l ? `${l.quantity} units · Grade ${l.condition_grade} · ${fmtUSD(l.price_per_unit)}/ea · ${l.location_city}, ${l.location_state}` : "Second-life solar panel listing.";
    const img = l?.photo_urls?.[0];
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "product" },
        { property: "og:url", content: url },
        ...(img ? [{ property: "og:image", content: img }, { name: "twitter:image", content: img }] : []),
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: desc },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: l ? [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: `${l.brand} ${l.model} ${l.wattage}W Solar Panel`,
          brand: { "@type": "Brand", name: l.brand },
          description: desc,
          ...(img ? { image: img } : {}),
          offers: {
            "@type": "Offer",
            price: l.price_per_unit,
            priceCurrency: "USD",
            availability: l.quantity > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            url,
          },
        }),
      }] : [],
    };
  },
  loader: ({ context, params }) => context.queryClient.ensureQueryData(listingQueryOptions(params.id)),
  component: ListingPage,
});


function ListingPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(listingQueryOptions(id));
  const { user } = useAuth();
  const navigate = useNavigate();
  const listing = data.listing;
  const report = listing.condition_reports?.[0];
  const buyerZip = user.city.includes("Bend") ? "97701" : "97201";
  const freight = getFreightQuote({
    quantity: listing.quantity,
    originZip: listing.location_zip,
    destZip: buyerZip,
  });
  const img = panelImageFor(listing.photo_urls, listing.id);

  return (
    <main className="max-w-7xl mx-auto px-6 py-10">
      <Link to="/browse" className="text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground mb-6 inline-block">
        ← Back to marketplace
      </Link>

      <div className="grid lg:grid-cols-5 gap-10">
        <div className="lg:col-span-3 space-y-4">
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-muted ring-1 ring-border">
            <img src={img} alt={`${listing.brand} ${listing.model}`} className="w-full h-full object-cover" loading="lazy" />
            <div className="absolute top-4 right-4 flex gap-2">
              <GradeBadge grade={listing.condition_grade} />
            </div>
            {listing.verified ? (
              <div className="absolute bottom-4 left-4"><VerifiedBadge /></div>
            ) : null}
          </div>

          {/* AI Condition Report */}
          {report ? (
            <div className="border border-border rounded-xl bg-card p-6">
              <div className="flex items-center gap-2 mb-4">
                <ScanLine className="size-4 text-primary" />
                <h2 className="font-bold uppercase tracking-tight text-sm">AI Condition Report</h2>
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-mono ml-auto">
                  {report.ai_generated ? "Model: Gemini Vision" : "Manual"}
                </span>
              </div>
              <div className="flex items-center gap-3 mb-4">
                <GradeBadge grade={report.grade} />
                <span className="text-sm text-muted-foreground">
                  Fair price range: <span className="font-mono font-bold text-foreground">{fmtUSD(Number(report.price_low))} – {fmtUSD(Number(report.price_high))}</span> /unit
                </span>
              </div>
              <p className="text-sm leading-relaxed text-foreground/90 mb-4">{report.notes}</p>
              {Array.isArray(report.defects) && report.defects.length > 0 ? (
                <div>
                  <div className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-2">Detected defects</div>
                  <ul className="flex flex-wrap gap-2">
                    {(report.defects as unknown as string[]).map((d, i) => (
                      <li key={i} className="text-xs px-2 py-1 bg-warning/10 text-foreground border border-warning/30 rounded">
                        {String(d)}
                      </li>
                    ))}
                  </ul>

                </div>
              ) : (
                <div className="text-xs text-accent font-medium">✓ No defects detected</div>
              )}
            </div>
          ) : null}
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-2 space-y-4">
          <div className="border border-border rounded-xl bg-card p-6">
            <p className="text-xs uppercase tracking-widest text-muted-foreground font-bold mb-1">{listing.brand}</p>
            <h1 className="text-2xl font-bold tracking-tight mb-1">{listing.brand} {listing.model} Solar Panel</h1>
            <p className="text-sm text-muted-foreground mb-4">{listing.wattage}W · Mfg {listing.mfg_year ?? "—"}</p>
            <div className="flex items-baseline gap-2 mb-1">
              <span className="text-4xl font-bold font-mono">{fmtUSD(listing.price_per_unit)}</span>
              <span className="text-sm text-muted-foreground">/ unit</span>
            </div>
            <p className="text-xs text-muted-foreground mb-6">
              {fmtUSD(listing.price_per_unit * listing.quantity)} total for {fmtInt(listing.quantity)} units
            </p>
            <button
              onClick={() => navigate({ to: "/checkout/$id", params: { id: listing.id } })}
              className="w-full py-3.5 bg-primary text-primary-foreground font-bold uppercase text-sm tracking-tight rounded hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
            >
              Buy now <ArrowRight className="size-4" />
            </button>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground text-center mt-3">
              Funds held in escrow until delivery
            </p>
          </div>

          <div className="border border-border rounded-xl bg-card p-6 space-y-3">
            <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Logistics</h3>
            <Row icon={<MapPin className="size-4" />} label="Origin" value={`${listing.location_city}, ${listing.location_state}`} />
            <Row icon={<Package className="size-4" />} label="Pallets" value={`${freight.pallets} (4 panels/pallet)`} />
            <Row icon={<Calendar className="size-4" />} label="Transit" value={`~${freight.transitDays} days · ${freight.miles} mi`} />
            <div className="pt-3 border-t border-border flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-widest text-muted-foreground">Freight estimate</span>
              <span className="font-mono font-bold">{fmtUSD(freight.cost)}</span>
            </div>
          </div>

          {listing.seller ? (
            <div className="border border-border rounded-xl bg-card p-6">
              <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-3">Seller</h3>
              <div className="flex items-center gap-3 mb-2">
                <div className="size-10 rounded-full bg-muted grid place-items-center font-bold">
                  {listing.seller.display_name.charAt(0)}
                </div>
                <div>
                  <div className="font-medium">{listing.seller.display_name}</div>
                  <div className="text-xs text-muted-foreground">{listing.seller.city}, {listing.seller.state} · ⭐ {listing.seller.rating}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-accent font-medium pt-3 border-t border-border mt-3">
                <ShieldCheck className="size-3.5" /> Identity verified
              </div>
            </div>
          ) : null}

          {listing.description ? (
            <div className="border border-border rounded-xl bg-card p-6">
              <h3 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-3">Seller notes</h3>
              <p className="text-sm leading-relaxed">{listing.description}</p>
            </div>
          ) : null}
        </aside>
      </div>
    </main>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-muted-foreground">{icon}</span>
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto font-medium">{value}</span>
    </div>
  );
}
