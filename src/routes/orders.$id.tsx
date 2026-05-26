import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getOrder } from "@/lib/orders.functions";
import { confirmCheckoutSession, refundOrder } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { toast } from "sonner";
import { useState } from "react";
import { useAuth } from "@/lib/auth";


import { fmtUSD } from "@/lib/format";
import { GradeBadge } from "@/components/GradeBadge";
import { panelImageFor } from "@/lib/panel-image";
import { CheckCircle2, Truck, ShieldCheck, Leaf } from "lucide-react";

const orderQueryOptions = (id: string, buyerId: string) =>
  queryOptions({
    queryKey: ["order", id, buyerId],
    queryFn: () => getOrder({ data: { id } }),
  });

export const Route = createFileRoute("/orders/$id")({
  head: () => ({
    meta: [
      { title: "Order confirmation — Recycle Solar" },
      { name: "description", content: "Your second-life solar panel order: escrow status, freight tracking, and carbon certificate." },
      { property: "og:title", content: "Order confirmation — Recycle Solar" },
      { property: "og:description", content: "Escrow status, freight tracking, and carbon certificate for your order." },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({ session_id: typeof s.session_id === "string" ? s.session_id : undefined }),
  component: OrderPage,
});


function OrderPage() {
  const { id } = Route.useParams();
  const { session_id } = Route.useSearch();
  const { userId, loading } = useAuth();
  if (loading) return <main className="max-w-5xl mx-auto px-6 py-10 text-sm text-muted-foreground">Loading…</main>;
  if (!userId) {
    if (typeof window !== "undefined") window.location.replace(`/login?redirect=/orders/${id}`);
    return null;
  }
  return <OrderContent id={id} session_id={session_id} userId={userId} />;
}

function OrderContent({ id, session_id, userId }: { id: string; session_id?: string; userId: string }) {
  const { data } = useSuspenseQuery(orderQueryOptions(id, userId));
  const order = data.order;
  const listing = order.listing;
  const qc = useQueryClient();
  const confirm = useServerFn(confirmCheckoutSession);
  const refund = useServerFn(refundOrder);
  const [refunding, setRefunding] = useState(false);
  const ran = useRef(false);

  async function handleRefund() {
    if (!window.confirm("Issue a full refund for this order? This will reverse the Stripe charge.")) return;
    setRefunding(true);
    try {
      await refund({ data: { order_id: id, environment: getStripeEnvironment() } });
      toast.success("Refund issued");
      qc.invalidateQueries({ queryKey: ["order", id, userId] });

    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Refund failed");
    } finally {
      setRefunding(false);
    }
  }


  useEffect(() => {
    if (!session_id || ran.current || order.status === "paid") return;
    ran.current = true;
    confirm({ data: { session_id, order_id: id, environment: getStripeEnvironment() } })
      .then((r) => { if (r.paid) qc.invalidateQueries({ queryKey: ["order", id, userId] }); })
      .catch(console.error);
  }, [session_id, order.status, id, confirm, qc, userId]);



  return (
    <main className="max-w-3xl mx-auto px-6 py-10">
      <div className="border border-border rounded-xl bg-card p-8 mb-6 text-center">
        <div className="size-14 rounded-full bg-accent/15 grid place-items-center mx-auto mb-4">
          <CheckCircle2 className="size-7 text-accent" />
        </div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight mb-2">
          {order.status === "paid" ? "Order confirmed" : "Confirming payment…"}
        </h1>
        <p className="text-muted-foreground text-sm">Order ID <code className="font-mono text-xs">{order.id.slice(0, 8)}</code></p>
      </div>


      {/* Escrow status */}
      <div className="border border-border rounded-xl bg-card p-6 mb-6">
        <h2 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-4">Escrow status</h2>
        <div className="space-y-3">
          <StatusStep done label="Payment received" detail={fmtUSD(Number(order.total))} />
          <StatusStep done label="Funds held in escrow" detail="Released on delivery confirmation" />
          <StatusStep label="Awaiting shipment" detail={`Seller is preparing freight`} />
          <StatusStep label="In transit" />
          <StatusStep label="Delivered & escrow released" />
        </div>
      </div>

      {/* Order details */}
      {listing ? (
        <div className="border border-border rounded-xl bg-card p-6 mb-6">
          <h2 className="text-xs uppercase tracking-widest font-bold text-muted-foreground mb-4">Items</h2>
          <div className="flex gap-4 mb-5">
            <img src={panelImageFor(listing.photo_urls, listing.id)} alt={listing.model} className="size-20 rounded object-cover" loading="lazy" />
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="font-bold uppercase tracking-tight">{listing.brand}</h3>
                <GradeBadge grade={listing.condition_grade} />
              </div>
              <p className="text-sm text-muted-foreground">{listing.model} · {listing.wattage}W</p>
              <p className="text-xs text-muted-foreground mt-1">{order.quantity} units × {fmtUSD(Number(order.price_per_unit))}</p>
            </div>
          </div>
          <dl className="space-y-1.5 text-sm">
            <Row label="Subtotal" value={fmtUSD(Number(order.subtotal))} />
            <Row label={`Freight`} value={fmtUSD(Number(order.freight_cost))} />
            <Row label="Platform fee" value={fmtUSD(Number(order.platform_fee))} />
            {order.carbon_cert ? <Row label="Carbon certificate" value={fmtUSD(Number(order.carbon_cert_fee))} /> : null}
            <div className="border-t border-border pt-2 mt-2 flex justify-between font-bold">
              <span>Total</span>
              <span className="font-mono">{fmtUSD(Number(order.total))}</span>
            </div>
          </dl>
        </div>
      ) : null}

      {/* Trust / tracking row */}
      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <div className="border border-border rounded-xl bg-card p-5">
          <Truck className="size-4 text-primary mb-2" />
          <h3 className="font-bold text-sm uppercase tracking-tight">Tracking</h3>
          <p className="text-xs text-muted-foreground mt-1">Tracking link will be emailed when the seller ships.</p>
        </div>
        <div className="border border-border rounded-xl bg-card p-5">
          <ShieldCheck className="size-4 text-primary mb-2" />
          <h3 className="font-bold text-sm uppercase tracking-tight">Damage protection</h3>
          <p className="text-xs text-muted-foreground mt-1">Report damage on delivery to pause escrow release.</p>
        </div>
      </div>

      {/* Carbon certificate */}
      {order.carbon_cert ? (
        <div className="border-2 border-accent/40 rounded-xl bg-accent/5 p-6 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Leaf className="size-5 text-accent" />
            <h3 className="font-bold uppercase tracking-tight">Carbon Certificate</h3>
          </div>
          <p className="text-sm mb-4">
            By choosing second-life panels, this order avoided an estimated{" "}
            <span className="font-mono font-bold">{Math.round(order.quantity * 280)} kg CO₂e</span> of emissions vs. new manufacture.
          </p>
          <button
            onClick={() => window.print()}
            className="text-xs font-bold uppercase tracking-widest px-4 py-2 border border-accent text-accent rounded hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            Download certificate (print)
          </button>
        </div>
      ) : null}

      <div className="flex gap-3 flex-wrap">
        <Link to="/browse" className="px-5 py-3 bg-foreground text-background font-bold uppercase text-xs tracking-widest rounded hover:bg-foreground/90">Find more panels</Link>
        <Link to="/dashboard" className="px-5 py-3 bg-card border border-border font-bold uppercase text-xs tracking-widest rounded hover:bg-muted">My orders</Link>
        {order.status === "paid" && (
          <button
            onClick={handleRefund}
            disabled={refunding}
            className="px-5 py-3 bg-card border border-destructive text-destructive font-bold uppercase text-xs tracking-widest rounded hover:bg-destructive/10 disabled:opacity-50"
          >
            {refunding ? "Refunding…" : "Report damage & refund"}
          </button>
        )}
      </div>
    </main>
  );
}


function StatusStep({ done = false, label, detail }: { done?: boolean; label: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className={`size-5 rounded-full grid place-items-center shrink-0 mt-0.5 ${done ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground border border-border"}`}>
        {done ? <CheckCircle2 className="size-3.5" /> : <span className="size-1.5 bg-muted-foreground rounded-full" />}
      </div>
      <div className="flex-1">
        <div className={`text-sm ${done ? "font-medium" : "text-muted-foreground"}`}>{label}</div>
        {detail ? <div className="text-xs text-muted-foreground mt-0.5">{detail}</div> : null}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono">{value}</dd>
    </div>
  );
}
