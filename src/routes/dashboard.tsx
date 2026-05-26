import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2, CheckCircle2, Truck, Rocket, RotateCcw } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  listMyListings,
  listMyOrders,
  removeListing,
  publishListing,
  reactivateListing,
} from "@/lib/listings.functions";
import {
  listMySalesOrders,
  markOrderShipped,
  confirmOrderReceipt,
} from "@/lib/orders.functions";
import { deleteMyAccount } from "@/lib/account.functions";
import { GradeBadge } from "@/components/GradeBadge";
import { fmtUSD, fmtInt } from "@/lib/format";
import { panelImageFor } from "@/lib/panel-image";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Recycle Solar" },
      { name: "description", content: "Manage your second-life solar panel listings and track orders, escrow status, and shipments in one place." },
      { property: "og:title", content: "Your Recycle Solar dashboard" },
      { property: "og:description", content: "Track listings, orders, escrow, and shipments." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { userId, loading } = useAuth();
  if (loading) return <div className="max-w-7xl mx-auto px-6 py-10 text-sm text-muted-foreground">Loading…</div>;
  if (!userId) {
    if (typeof window !== "undefined") window.location.replace("/login?redirect=/dashboard");
    return null;
  }
  return <DashboardContent userId={userId} />;
}

type ListingRow = {
  id: string;
  brand: string;
  model: string;
  wattage: number;
  quantity: number;
  condition_grade: string;
  price_per_unit: number | string;
  status: string;
  photo_urls: string[];
};

function DashboardContent({ userId }: { userId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSeller = user.role === "seller" || user.role === "both";

  const myListings = useSuspenseQuery(
    queryOptions({
      queryKey: ["my-listings", userId],
      queryFn: () => listMyListings(),
    }),
  );
  const myOrders = useSuspenseQuery(
    queryOptions({
      queryKey: ["my-orders", userId],
      queryFn: () => listMyOrders(),
    }),
  );
  const mySales = useSuspenseQuery(
    queryOptions({
      queryKey: ["my-sales", userId],
      queryFn: () => (isSeller ? listMySalesOrders() : Promise.resolve({ orders: [] })),
    }),
  );

  const removeFn = useServerFn(removeListing);
  const publishFn = useServerFn(publishListing);
  const reactivateFn = useServerFn(reactivateListing);
  const shipFn = useServerFn(markOrderShipped);
  const confirmFn = useServerFn(confirmOrderReceipt);
  const [pendingId, setPendingId] = useState<string | null>(null);

  function invalidateAll() {
    queryClient.invalidateQueries({ queryKey: ["my-listings", userId] });
    queryClient.invalidateQueries({ queryKey: ["my-orders", userId] });
    queryClient.invalidateQueries({ queryKey: ["my-sales", userId] });
  }

  async function runListingAction(id: string, fn: () => Promise<unknown>, successMsg: string) {
    setPendingId(id);
    try {
      await fn();
      toast.success(successMsg);
      invalidateAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setPendingId(null);
    }
  }

  const listings = myListings.data.listings as ListingRow[];
  const drafts = listings.filter((l) => l.status === "draft");
  const active = listings.filter((l) => l.status === "active");
  const inactive = listings.filter((l) => l.status === "inactive");

  return (
    <main className="max-w-7xl mx-auto px-6 py-10">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-widest text-muted-foreground font-bold mb-1">Acting as · {user.role}</p>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight uppercase">Dashboard — {user.name}</h1>
      </header>

      {isSeller && (
        <>
          <ListingSection
            title="Drafts"
            rows={drafts}
            emptyText="No drafts. Start a new listing on the Sell page."
            renderActions={(l) => (
              <button
                onClick={() => runListingAction(l.id, () => publishFn({ data: { id: l.id } }), "Listing published")}
                disabled={pendingId === l.id}
                className="text-xs font-bold uppercase tracking-widest text-primary hover:underline disabled:opacity-50 flex items-center gap-1"
              >
                {pendingId === l.id ? <Loader2 className="size-3 animate-spin" /> : <Rocket className="size-3" />}
                Publish
              </button>
            )}
            showNew
          />

          <ListingSection
            title="Active listings"
            rows={active}
            emptyText="No active listings. Publish a draft to put it on the marketplace."
            renderActions={(l) => (
              <button
                onClick={() => runListingAction(l.id, () => removeFn({ data: { id: l.id } }), "Listing removed")}
                disabled={pendingId === l.id}
                className="text-xs font-bold uppercase tracking-widest text-destructive hover:underline disabled:opacity-50 flex items-center gap-1"
              >
                {pendingId === l.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                Remove
              </button>
            )}
          />

          <ListingSection
            title="Inactive listings"
            rows={inactive}
            emptyText="No inactive listings."
            renderActions={(l) => (
              <button
                onClick={() => runListingAction(l.id, () => reactivateFn({ data: { id: l.id } }), "Listing re-activated")}
                disabled={pendingId === l.id}
                className="text-xs font-bold uppercase tracking-widest text-primary hover:underline disabled:opacity-50 flex items-center gap-1"
              >
                {pendingId === l.id ? <Loader2 className="size-3 animate-spin" /> : <RotateCcw className="size-3" />}
                Re-activate
              </button>
            )}
          />

          <section className="mb-10">
            <h2 className="text-lg font-bold uppercase tracking-tight mb-4">
              Sales <span className="text-muted-foreground font-mono font-normal">({mySales.data.orders.length})</span>
            </h2>
            {mySales.data.orders.length === 0 ? (
              <EmptyState text="No sales yet. Orders against your listings will show up here." />
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {mySales.data.orders.map((o: any) => (
                  <div key={o.id} className="border border-border rounded-xl bg-card p-5 flex gap-4">
                    {o.listing ? (
                      <img src={panelImageFor(o.listing.photo_urls, o.listing.id)} alt="" className="size-16 rounded object-cover" loading="lazy" />
                    ) : null}
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {o.listing ? <span className="font-bold uppercase tracking-tight text-sm">{o.listing.brand}</span> : null}
                        <StatusBadge status={o.status} />
                      </div>
                      <p className="text-xs text-muted-foreground">{o.quantity} units · {fmtUSD(Number(o.total))}</p>
                      <p className="text-[10px] text-muted-foreground mt-1 font-mono">{new Date(o.created_at).toLocaleDateString()}</p>
                      <div className="mt-3 flex items-center gap-3">
                        <Link to="/orders/$id" params={{ id: o.id }} className="text-xs font-bold uppercase tracking-widest text-primary">View →</Link>
                        {o.status === "in_escrow" && (
                          <button
                            onClick={() => runListingAction(o.id, () => shipFn({ data: { orderId: o.id } }), "Marked as shipped")}
                            disabled={pendingId === o.id}
                            className="text-xs font-bold uppercase tracking-widest text-primary hover:underline disabled:opacity-50 flex items-center gap-1"
                          >
                            {pendingId === o.id ? <Loader2 className="size-3 animate-spin" /> : <Truck className="size-3" />}
                            Mark as shipped
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <section>
        <h2 className="text-lg font-bold uppercase tracking-tight mb-4">
          My Orders <span className="text-muted-foreground font-mono font-normal">({myOrders.data.orders.length})</span>
        </h2>
        {myOrders.data.orders.length === 0 ? (
          <EmptyState text="No orders yet. Explore Verified Panel Listing to make your first purchase." />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {myOrders.data.orders.map((o: any) => (
              <div key={o.id} className="border border-border rounded-xl bg-card p-5 flex gap-4">
                {o.listing ? (
                  <img src={panelImageFor(o.listing.photo_urls, o.listing.id)} alt="" className="size-16 rounded object-cover" loading="lazy" />
                ) : null}
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    {o.listing ? <span className="font-bold uppercase tracking-tight text-sm">{o.listing.brand}</span> : null}
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">{o.quantity} units · {fmtUSD(Number(o.total))}</p>
                  <p className="text-[10px] text-muted-foreground mt-1 font-mono">{new Date(o.created_at).toLocaleDateString()}</p>
                  <div className="mt-3 flex items-center gap-3">
                    <Link to="/orders/$id" params={{ id: o.id }} className="text-xs font-bold uppercase tracking-widest text-primary">View →</Link>
                    {o.status === "shipped" && (
                      <button
                        onClick={() => runListingAction(o.id, () => confirmFn({ data: { orderId: o.id } }), "Receipt confirmed — escrow released")}
                        disabled={pendingId === o.id}
                        className="text-xs font-bold uppercase tracking-widest text-primary hover:underline disabled:opacity-50 flex items-center gap-1"
                      >
                        {pendingId === o.id ? <Loader2 className="size-3 animate-spin" /> : <CheckCircle2 className="size-3" />}
                        Confirm receipt
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DangerZone />
    </main>
  );
}

function ListingSection({
  title,
  rows,
  emptyText,
  renderActions,
  showNew = false,
}: {
  title: string;
  rows: ListingRow[];
  emptyText: string;
  renderActions: (l: ListingRow) => React.ReactNode;
  showNew?: boolean;
}) {
  return (
    <section className="mb-10">
      <div className="flex items-end justify-between mb-4">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {title} <span className="text-muted-foreground font-mono font-normal">({rows.length})</span>
        </h2>
        {showNew && (
          <Link to="/sell" className="text-xs font-bold uppercase tracking-widest text-primary">+ New listing</Link>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : (
        <div className="border border-border rounded-xl bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[10px] uppercase tracking-widest text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3">Panel</th>
                <th className="text-left px-4 py-3">Qty</th>
                <th className="text-left px-4 py-3">Grade</th>
                <th className="text-left px-4 py-3">Price</th>
                <th className="text-left px-4 py-3">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="px-4 py-3 flex items-center gap-3">
                    <img src={panelImageFor(l.photo_urls, l.id)} alt="" className="size-10 rounded object-cover" loading="lazy" />
                    <div>
                      <div className="font-medium">{l.brand}</div>
                      <div className="text-xs text-muted-foreground">{l.model} · {l.wattage}W</div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono">{fmtInt(l.quantity)}</td>
                  <td className="px-4 py-3"><GradeBadge grade={l.condition_grade} /></td>
                  <td className="px-4 py-3 font-mono">{fmtUSD(Number(l.price_per_unit))}</td>
                  <td className="px-4 py-3"><StatusBadge status={l.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <Link to="/listings/$id" params={{ id: l.id }} className="text-xs font-bold uppercase tracking-widest text-primary">View →</Link>
                      {renderActions(l)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className="text-[10px] uppercase tracking-widest font-bold px-2 py-1 bg-accent/15 text-accent rounded">
      {status.replace(/_/g, " ")}
    </span>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="border border-dashed border-border rounded-xl bg-card/50 p-10 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

function DangerZone() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const deleteFn = useServerFn(deleteMyAccount);
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  async function onDelete() {
    if (confirm !== "DELETE") {
      toast.error('Type DELETE to confirm');
      return;
    }
    setLoading(true);
    try {
      await deleteFn();
      await signOut();
      toast.success("Your account has been deleted");
      navigate({ to: "/" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete account");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-16 border border-destructive/40 rounded-xl bg-destructive/5 p-6">
      <h2 className="text-lg font-bold uppercase tracking-tight text-destructive mb-2">Danger Zone</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Permanently delete your account, profile, and login. Completed orders and historical listings are kept for the other party's records. You can't delete while you have active listings or in-flight orders.
      </p>
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="px-4 py-2 text-xs font-bold uppercase tracking-widest border border-destructive text-destructive rounded hover:bg-destructive hover:text-destructive-foreground transition-colors"
        >
          Delete my account
        </button>
      ) : (
        <div className="space-y-3 max-w-md">
          <label className="block">
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1.5 block">Type DELETE to confirm</span>
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full px-3 py-2 bg-background border border-input rounded text-sm"
              autoFocus
            />
          </label>
          <div className="flex gap-2">
            <button
              onClick={onDelete}
              disabled={loading || confirm !== "DELETE"}
              className="px-4 py-2 text-xs font-bold uppercase tracking-widest bg-destructive text-destructive-foreground rounded disabled:opacity-50 flex items-center gap-2"
            >
              {loading ? <Loader2 className="size-3 animate-spin" /> : null}
              Permanently delete
            </button>
            <button
              onClick={() => { setOpen(false); setConfirm(""); }}
              disabled={loading}
              className="px-4 py-2 text-xs font-bold uppercase tracking-widest border border-border rounded"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
