import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { analyzeCondition } from "@/lib/ai.functions";
import { createListing, publishListing } from "@/lib/listings.functions";
import { GradeBadge } from "@/components/GradeBadge";
import { fmtUSD } from "@/lib/format";
import { Sparkles, Upload, ArrowRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/sell")({
  head: () => ({
    meta: [
      { title: "Sell solar panels — Recycle Solar" },
      { name: "description", content: "List your decommissioned solar panels in minutes. AI-generated condition report and price suggestion." },
      { property: "og:title", content: "Sell second-life solar panels — Recycle Solar" },
      { property: "og:description", content: "List in minutes. Get an AI condition report and fair price range before you publish." },
      { property: "og:url", content: "https://sun-second-life.lovable.app/sell" },
      { name: "twitter:title", content: "Sell second-life solar panels — Recycle Solar" },
      { name: "twitter:description", content: "List in minutes. Get an AI condition report and fair price range before you publish." },
    ],
    links: [{ rel: "canonical", href: "https://sun-second-life.lovable.app/sell" }],
  }),
  component: SellPage,
});

type Report = Awaited<ReturnType<typeof analyzeCondition>>;

function SellPage() {
  const { userId, user, profile, loading } = useAuth();
  if (loading) return <div className="max-w-7xl mx-auto px-6 py-10 text-sm text-muted-foreground">Loading…</div>;
  if (!userId) {
    if (typeof window !== "undefined") window.location.replace("/login?redirect=/sell");
    return null;
  }
  if (profile && profile.role !== "seller" && profile.role !== "both") {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center">
        <h1 className="text-2xl font-extrabold uppercase tracking-tight mb-3">Sellers only</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Your account is set up as a buyer. Only sellers can list panels for sale. Update your role in your profile to start selling, or head to Verified Panel Listing to find panels.
        </p>
        <div className="flex gap-3 justify-center">
          <a href="/browse" className="px-4 py-2.5 bg-primary text-primary-foreground rounded text-xs font-bold uppercase tracking-widest">Find inventory</a>
          <a href="/dashboard" className="px-4 py-2.5 border border-border rounded text-xs font-bold uppercase tracking-widest">Go to dashboard</a>
        </div>
      </div>
    );
  }
  return <SellForm userId={userId} userCity={user.city} />;
}

function SellForm({ userId, userCity }: { userId: string; userCity: string }) {
  const navigate = useNavigate();
  const analyze = useServerFn(analyzeCondition);
  const create = useServerFn(createListing);
  const publishFn = useServerFn(publishListing);

  const [form, setForm] = useState({
    brand: "SunPower",
    model: "",
    wattage: 400,
    quantity: 100,
    condition_grade: "A" as "A" | "B" | "C",
    location_city: userCity.split(",")[0]?.trim() || "Portland",
    location_state: userCity.split(",")[1]?.trim() || "OR",
    location_zip: "97201",
    mfg_year: 2020,
    description: "",
    serial_numbers: "",
  });

  const [report, setReport] = useState<Report | null>(null);
  const [price, setPrice] = useState<number>(120);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 5)) {
        if (!file.type.startsWith("image/")) {
          toast.error(`${file.name} is not an image`);
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} exceeds 10MB`);
          continue;
        }
        const ext = file.name.split(".").pop() || "jpg";
        const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage.from("panel-photos").upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (error) {
          console.error(error);
          toast.error(`Upload failed: ${file.name}`);
          continue;
        }
        const { data } = supabase.storage.from("panel-photos").getPublicUrl(path);
        uploaded.push(data.publicUrl);
      }
      if (uploaded.length) {
        setPhotoUrls((p) => [...p, ...uploaded]);
        toast.success(`Uploaded ${uploaded.length} photo${uploaded.length > 1 ? "s" : ""}`);
      }
    } finally {
      setUploading(false);
    }
  }


  const update = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function runAnalysis() {
    setLoading(true);
    try {
      const r = await analyze({
        data: {
          brand: form.brand,
          model: form.model,
          wattage: Number(form.wattage),
          quantity: Number(form.quantity),
          seller_grade: form.condition_grade,
          mfg_year: Number(form.mfg_year),
          photo_urls: photoUrls,
        },
      });
      setReport(r);
      setPrice(Math.round(((r.price_low + r.price_high) / 2) * 100) / 100);
      toast.success("AI condition report ready");
    } catch (e) {
      toast.error("Analysis failed");
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  async function publish(opts: { publishNow: boolean }) {
    if (!report) return;
    setPublishing(true);
    try {
      const result = await create({
        data: {
          brand: form.brand,
          model: form.model,
          wattage: Number(form.wattage),
          quantity: Number(form.quantity),
          condition_grade: form.condition_grade,
          location_city: form.location_city,
          location_state: form.location_state,
          location_zip: form.location_zip || null,
          price_per_unit: Number(price),
          mfg_year: Number(form.mfg_year) || null,
          description: form.description || null,
          serial_numbers: form.serial_numbers || null,
          photo_urls: photoUrls,
          ai_report: {
            grade: report.grade,
            defects: report.defects,
            notes: report.notes,
            price_low: report.price_low,
            price_high: report.price_high,
          },
        },
      });
      if (opts.publishNow) {
        await publishFn({ data: { id: result.id } });
        toast.success("Listing published");
        navigate({ to: "/listings/$id", params: { id: result.id } });
      } else {
        toast.success("Saved as draft. Publish from your dashboard when ready.");
        navigate({ to: "/dashboard" });
      }
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to save listing");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-6 py-10">
      <header className="mb-10">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight uppercase">List your panels</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Fill in the details. AI generates a condition report and price range. You set the final price.
        </p>
      </header>

      <div className="grid lg:grid-cols-5 gap-8">
        <section className="lg:col-span-3 space-y-6">
          <div className="border border-border rounded-xl bg-card p-6 space-y-5">
            <h2 className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Panel details</h2>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Brand">
                <input className={inputCls} value={form.brand} onChange={(e) => update("brand", e.target.value)} />
              </Field>
              <Field label="Model">
                <input className={inputCls} value={form.model} onChange={(e) => update("model", e.target.value)} placeholder="e.g. Maxeon 3" />
              </Field>
              <Field label="Wattage (W)">
                <input type="number" className={inputCls} value={form.wattage} onChange={(e) => update("wattage", Number(e.target.value))} />
              </Field>
              <Field label="Quantity">
                <input type="number" className={inputCls} value={form.quantity} onChange={(e) => update("quantity", Number(e.target.value))} />
              </Field>
              <Field label="Mfg year">
                <input type="number" className={inputCls} value={form.mfg_year} onChange={(e) => update("mfg_year", Number(e.target.value))} />
              </Field>
              <Field label="Self-assessed grade">
                <select className={inputCls} value={form.condition_grade} onChange={(e) => update("condition_grade", e.target.value as "A" | "B" | "C")}>
                  <option value="A">A — Excellent</option>
                  <option value="B">B — Good (cosmetic wear)</option>
                  <option value="C">C — Functional (visible wear)</option>
                </select>
              </Field>
            </div>
          </div>

          <div className="border border-border rounded-xl bg-card p-6 space-y-5">
            <h2 className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Location</h2>
            <div className="grid grid-cols-3 gap-4">
              <Field label="City"><input className={inputCls} value={form.location_city} onChange={(e) => update("location_city", e.target.value)} /></Field>
              <Field label="State"><input className={inputCls} value={form.location_state} onChange={(e) => update("location_state", e.target.value)} /></Field>
              <Field label="ZIP"><input className={inputCls} value={form.location_zip} onChange={(e) => update("location_zip", e.target.value)} /></Field>
            </div>
          </div>

          <div className="border border-border rounded-xl bg-card p-6 space-y-5">
            <h2 className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Additional info</h2>
            <Field label="Description (optional)">
              <textarea className={`${inputCls} min-h-[80px]`} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Provenance, removal context, anything a buyer should know..." />
            </Field>
            <Field label="Serial numbers (optional)">
              <textarea className={`${inputCls} min-h-[60px] font-mono text-xs`} value={form.serial_numbers} onChange={(e) => update("serial_numbers", e.target.value)} placeholder="SN001, SN002..." />
            </Field>
            <Field label="Photos (up to 5, max 10MB each)">
              <label className="block border-2 border-dashed border-border rounded-lg p-6 text-center text-xs text-muted-foreground cursor-pointer hover:border-primary/50 hover:bg-accent/30 transition">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={uploading || photoUrls.length >= 5}
                  onChange={(e) => {
                    handleFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                {uploading ? (
                  <><Loader2 className="size-5 mx-auto mb-2 animate-spin" /> Uploading...</>
                ) : (
                  <><Upload className="size-5 mx-auto mb-2 opacity-60" /> Click to upload panel photos</>
                )}
              </label>
              {photoUrls.length > 0 && (
                <div className="grid grid-cols-4 gap-2 mt-3">
                  {photoUrls.map((url, i) => (
                    <div key={url} className="relative group aspect-square rounded-md overflow-hidden border border-border">
                      <img src={url} alt={`Panel ${i + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoUrls((p) => p.filter((u) => u !== url))}
                        className="absolute top-1 right-1 bg-background/90 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition"
                        aria-label="Remove"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Field>
          </div>
        </section>

        <aside className="lg:col-span-2 space-y-4">
          {!report ? (
            <div className="border border-border rounded-xl bg-card p-6">
              <div className="flex items-center gap-2 mb-2">
                <Sparkles className="size-4 text-primary" />
                <h2 className="font-bold uppercase tracking-tight text-sm">AI Condition Report</h2>
              </div>
              <p className="text-sm text-muted-foreground mb-5">
                Run analysis to generate a verified condition report and price range for this listing.
              </p>
              <button
                onClick={runAnalysis}
                disabled={loading || !form.model}
                className="w-full py-3 bg-foreground text-background font-bold uppercase text-xs tracking-widest rounded hover:bg-foreground/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? <><Loader2 className="size-4 animate-spin" /> Analyzing...</> : <>Generate AI Report</>}
              </button>
            </div>
          ) : (
            <>
              <div className="border border-border rounded-xl bg-card p-6">
                <div className="flex items-center gap-2 mb-4">
                  <Sparkles className="size-4 text-primary" />
                  <h2 className="font-bold uppercase tracking-tight text-sm">AI Condition Report</h2>
                </div>
                <div className="flex items-center gap-3 mb-4">
                  <GradeBadge grade={report.grade} />
                  <span className="text-xs text-muted-foreground">Verified grade</span>
                </div>
                <p className="text-sm leading-relaxed mb-4">{report.notes}</p>
                {report.defects.length > 0 && (
                  <div>
                    <div className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-2">Defects detected</div>
                    <ul className="flex flex-wrap gap-2">
                      {report.defects.map((d, i) => (
                        <li key={i} className="text-xs px-2 py-1 bg-warning/10 border border-warning/30 rounded">{d}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-4 pt-4 border-t border-border">
                  <div className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-1">Fair price range</div>
                  <div className="font-mono font-bold">{fmtUSD(report.price_low)} – {fmtUSD(report.price_high)} /unit</div>
                </div>
              </div>

              <div className="border border-border rounded-xl bg-card p-6">
                <Field label="Your price per unit (USD)">
                  <input type="number" step="0.01" className={inputCls} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
                </Field>
                <p className="text-xs text-muted-foreground mt-2">
                  Total: <span className="font-mono font-bold text-foreground">{fmtUSD(price * Number(form.quantity))}</span>
                </p>
                <div className="grid grid-cols-2 gap-2 mt-5">
                  <button
                    onClick={() => publish({ publishNow: false })}
                    disabled={publishing}
                    className="py-3.5 border border-border font-bold uppercase text-xs tracking-widest rounded hover:bg-accent/30 disabled:opacity-50"
                  >
                    Save draft
                  </button>
                  <button
                    onClick={() => publish({ publishNow: true })}
                    disabled={publishing}
                    className="py-3.5 bg-primary text-primary-foreground font-bold uppercase text-sm tracking-tight rounded hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {publishing ? <><Loader2 className="size-4 animate-spin" /> Publishing...</> : <>Publish <ArrowRight className="size-4" /></>}
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}

const inputCls = "w-full px-3 py-2.5 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}
