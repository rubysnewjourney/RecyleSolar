import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { listListings } from "@/lib/listings.functions";
import { ListingCard } from "@/components/ListingCard";
import { ArrowRight, ShieldCheck, Truck, ScanLine } from "lucide-react";
import heroImg from "@/assets/hero.jpg";

const featuredQueryOptions = queryOptions({
  queryKey: ["listings", "featured"],
  queryFn: () => listListings(),
});

const OG_IMAGE = "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/1dac6a9a-c663-4fe0-b8db-a1a66df48931/id-preview-4b88d7cd--27c3f2d1-6fbb-4218-b90b-bad804bb8d7d.lovable.app-1779564610986.png";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Buy & sell second-life solar panels | Recycle Solar" },
      { name: "description", content: "Trusted marketplace for second-life solar panels. AI condition reports, escrow payments, freight handled. Make the circular solar economy real." },
      { property: "og:title", content: "Buy & sell second-life solar panels | Recycle Solar" },
      { property: "og:description", content: "AI-graded panels, escrow payments, freight-ready. The circular solar marketplace." },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:url", content: "https://sun-second-life.lovable.app/" },
      { name: "twitter:title", content: "Buy & sell second-life solar panels | Recycle Solar" },
      { name: "twitter:description", content: "AI-graded panels, escrow payments, freight-ready. The circular solar marketplace." },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [
      { rel: "canonical", href: "https://sun-second-life.lovable.app/" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(featuredQueryOptions),
  component: HomePage,
});

function HomePage() {
  const { data } = useSuspenseQuery(featuredQueryOptions);
  const featured = data.listings.slice(0, 6);

  return (
    <main>
      {/* Hero */}
      <section className="px-6 pt-16 pb-20 lg:pt-24 lg:pb-28 max-w-7xl mx-auto">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-[10px] font-bold tracking-widest uppercase mb-6">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
              </span>
              Circular Energy Economy
            </div>
            <h1 className="text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-balance leading-[0.95] mb-6">
              Second-life solar. <span className="text-muted-foreground">First-class data.</span>
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-[48ch] mb-10 text-pretty">
              The trusted marketplace for decommissioned solar panels. Every listing is AI-graded, escrow-protected, and freight-ready.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/browse"
                className="inline-flex items-center gap-2 px-7 py-3.5 bg-primary text-primary-foreground font-bold rounded shadow-lg shadow-primary/20 hover:-translate-y-0.5 transition-all uppercase text-sm tracking-tight"
              >
                View listings <ArrowRight className="size-4" />
              </Link>
              <Link
                to="/sell"
                className="inline-flex items-center px-7 py-3.5 bg-card border border-border font-bold rounded hover:bg-muted transition-all uppercase text-sm tracking-tight"
              >
                Sell panels
              </Link>
            </div>
          </div>
          <div className="relative">
            <div className="aspect-[4/3] rounded-xl overflow-hidden ring-1 ring-foreground/10 relative">
              <img src={heroImg} alt="Solar panel inspection facility" className="w-full h-full object-cover" width={1280} height={1024} fetchPriority="high" decoding="async" />
              <div className="absolute inset-0 bg-gradient-to-tr from-primary/15 to-transparent pointer-events-none" />
              <div className="absolute top-0 left-0 w-full h-1 bg-primary/40 scan-line" />
            </div>
            <div className="absolute -bottom-5 -left-5 bg-card p-5 rounded-lg shadow-xl border border-border hidden md:block">
              <div className="flex items-center gap-3">
                <div className="text-2xl font-bold font-mono">98.4%</div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground leading-tight">
                  Avg yield<br />accuracy
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-y border-border bg-card">
        <div className="max-w-7xl mx-auto px-6 py-10">
          <h2 className="sr-only">Marketplace Protections</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <TrustItem icon={<ScanLine className="size-5 text-primary" />} title="AI Condition Reports" body="Vision-model analysis detects cracks, hot spots, and frame damage from seller photos." />
            <TrustItem icon={<ShieldCheck className="size-5 text-primary" />} title="Escrow Protection" body="Funds are held until delivery is confirmed by the buyer. No counterparty risk." />
            <TrustItem icon={<Truck className="size-5 text-primary" />} title="Freight Handled" body="Pre-negotiated pallet rates. Quote at listing, quote at checkout. No carrier juggling." />
          </div>
        </div>
      </section>

      {/* Demo video */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="grid lg:grid-cols-[1fr_2fr] gap-10 lg:gap-16 items-center">
          <div>
            <div className="text-[10px] font-bold tracking-widest uppercase text-primary mb-3">
              / Product Tour
            </div>
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight uppercase leading-tight mb-4">
              See it work, end to end.
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed max-w-sm">
              A 26-second walkthrough: browse AI-graded inventory, review the condition report,
              checkout through escrow, and track freight from warehouse to rooftop.
            </p>
          </div>
          <div className="relative aspect-video rounded-xl overflow-hidden ring-1 ring-foreground/10 bg-foreground shadow-2xl shadow-primary/10">
            <video
              src="https://gbzhrkbkcblyttulgfld.supabase.co/storage/v1/object/public/panel-photos/demo/sun-second-life-demo.mp4"
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-cover"
              aria-label="Recycle Solar product demo video"
            />
          </div>
        </div>
      </section>



      {/* Featured listings */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="flex items-end justify-between mb-10">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight uppercase">Verified Panel Listing</h2>
            <p className="text-muted-foreground mt-1 text-sm">Real-time availability from verified sellers.</p>
          </div>
          <Link to="/browse" className="text-xs font-bold text-primary flex items-center gap-2 hover:gap-3 transition-all uppercase tracking-widest">
            View all <ArrowRight className="size-3" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featured.map((l) => <ListingCard key={l.id} listing={l} />)}
        </div>
      </section>

      {/* Protocol section */}
      <section className="bg-foreground text-background py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-extrabold uppercase tracking-tight mb-12 max-w-md leading-tight">
            The Circular Protocol
          </h2>
          <div className="grid md:grid-cols-3 gap-10">
            {[
              { n: "01", t: "List Inventory", d: "Sellers upload panel specs and photos. AI generates a condition report and fair price range in seconds." },
              { n: "02", t: "AI Verification", d: "Every photo is scanned for cracks, discoloration, hot spots, and frame damage. Grades are assigned A, B, or C." },
              { n: "03", t: "Secure Fulfillment", d: "Buyers pay through escrow. We coordinate pallet freight. Funds release on delivery confirmation." },
            ].map((s) => (
              <div key={s.n}>
                <div className="font-mono text-primary text-lg font-bold mb-3">{s.n}</div>
                <h3 className="text-xl font-bold uppercase mb-3">{s.t}</h3>
                <p className="text-background/80 text-sm leading-relaxed max-w-sm">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-border bg-card py-10 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between gap-4 text-xs text-muted-foreground">
          <span>© 2026 Recycle Solar. Built for the Portland Marketplace Hackathon.</span>
          <span className="font-mono uppercase tracking-widest">MVP // Demo Mode</span>
        </div>
      </footer>
    </main>
  );
}

function TrustItem({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex gap-4">
      <div className="size-10 bg-muted rounded grid place-items-center shrink-0">{icon}</div>
      <div>
        <h3 className="font-bold text-sm uppercase tracking-tight">{title}</h3>
        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{body}</p>
      </div>
    </div>
  );
}
