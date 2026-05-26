import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listListings } from "@/lib/listings.functions";
import { ListingCard } from "@/components/ListingCard";
import { Search } from "lucide-react";

const browseQueryOptions = queryOptions({
  queryKey: ["listings", "browse"],
  queryFn: () => listListings(),
});

export const Route = createFileRoute("/browse")({
  head: () => ({
    meta: [
      { title: "Verified Panel Listing — Recycle Solar" },
      { name: "description", content: "Browse verified, decommissioned solar panels for sale. Filter by brand, wattage, condition, and location." },
      { property: "og:title", content: "Verified Panel Listing of second-life solar panels — Recycle Solar" },
      { property: "og:description", content: "Live marketplace of AI-graded, escrow-protected solar panels ready to ship." },
      { property: "og:url", content: "https://sun-second-life.lovable.app/browse" },
      { name: "twitter:title", content: "Verified Panel Listing of second-life solar panels — Recycle Solar" },
      { name: "twitter:description", content: "Live marketplace of AI-graded, escrow-protected solar panels ready to ship." },
    ],
    links: [
      { rel: "canonical", href: "https://sun-second-life.lovable.app/browse" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Second-life solar panel marketplace",
          description: "Verified, decommissioned solar panels available for purchase.",
          url: "https://sun-second-life.lovable.app/browse",
        }),
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(browseQueryOptions),
  component: BrowsePage,
});

function BrowsePage() {
  const { data } = useSuspenseQuery(browseQueryOptions);
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState<string>("all");
  const [brand, setBrand] = useState<string>("all");

  const brands = useMemo(() => Array.from(new Set(data.listings.map((l) => l.brand))).sort(), [data.listings]);

  const filtered = data.listings.filter((l) => {
    if (grade !== "all" && l.condition_grade !== grade) return false;
    if (brand !== "all" && l.brand !== brand) return false;
    if (q) {
      const hay = `${l.brand} ${l.model} ${l.location_city} ${l.location_state}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  return (
    <main className="max-w-7xl mx-auto px-6 py-10">
      <header className="mb-8">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight uppercase">Verified Panel Listing</h1>
        <p className="text-muted-foreground mt-1 text-sm">{filtered.length} listings available</p>
      </header>

      <div className="flex flex-wrap gap-3 mb-8 items-stretch">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search brand, model, location..."
            aria-label="Search listings by brand, model, or location"
            className="w-full pl-10 pr-3 py-2.5 bg-card border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          aria-label="Filter by condition grade"
          className="px-3 py-2.5 bg-card border border-border rounded-md text-sm font-medium"
        >
          <option value="all">All grades</option>
          <option value="A">Grade A</option>
          <option value="B">Grade B</option>
          <option value="C">Grade C</option>
        </select>
        <select
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          aria-label="Filter by brand"
          className="px-3 py-2.5 bg-card border border-border rounded-md text-sm font-medium"
        >
          <option value="all">All brands</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">No listings match your filters.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((l) => <ListingCard key={l.id} listing={l} />)}
        </div>
      )}
    </main>
  );
}
