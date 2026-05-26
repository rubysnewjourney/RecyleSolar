import { Link } from "@tanstack/react-router";
import { GradeBadge, VerifiedBadge } from "./GradeBadge";
import { fmtUSD, fmtInt } from "@/lib/format";
import { panelImageFor } from "@/lib/panel-image";

type Listing = {
  id: string;
  brand: string;
  model: string;
  wattage: number;
  quantity: number;
  condition_grade: string;
  location_city: string;
  location_state: string;
  price_per_unit: number;
  mfg_year: number | null;
  photo_urls: string[];
  verified: boolean | null;
};

export function ListingCard({ listing }: { listing: Listing }) {
  const img = panelImageFor(listing.photo_urls, listing.id);
  return (
    <Link
      to="/listings/$id"
      params={{ id: listing.id }}
      className="group block bg-card border border-border rounded-lg overflow-hidden hover:shadow-2xl hover:shadow-foreground/5 transition-all"
    >
      <div className="relative aspect-[4/3] bg-muted overflow-hidden">
        <img
          src={img}
          alt={`${listing.brand} ${listing.model}`}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute top-3 right-3">
          <GradeBadge grade={listing.condition_grade} />
        </div>
        {listing.verified ? (
          <div className="absolute bottom-3 left-3">
            <VerifiedBadge />
          </div>
        ) : null}
      </div>
      <div className="p-5">
        <div className="flex justify-between items-start mb-3 gap-3">
          <h3 className="font-bold text-base leading-tight uppercase tracking-tight">{listing.brand}</h3>
          <span className="font-mono text-sm text-primary font-bold whitespace-nowrap">{fmtUSD(listing.price_per_unit)}/ea</span>
        </div>
        <p className="text-xs text-muted-foreground mb-4 truncate">{listing.model}</p>
        <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
          <Detail label="Wattage" value={`${listing.wattage}W`} mono />
          <Detail label="Quantity" value={`${fmtInt(listing.quantity)} units`} mono />
          <Detail label="Location" value={`${listing.location_city}, ${listing.location_state}`} />
          <Detail label="Mfg Year" value={listing.mfg_year ? String(listing.mfg_year) : "—"} mono />
        </div>
      </div>
    </Link>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="border-l-2 border-muted pl-2.5">
      <div className="text-[9px] text-muted-foreground uppercase tracking-widest">{label}</div>
      <div className={mono ? "font-mono font-medium" : "font-medium"}>{value}</div>
    </div>
  );
}
