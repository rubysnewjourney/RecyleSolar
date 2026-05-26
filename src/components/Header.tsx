import { Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { ChevronDown, Sun, LogOut, User as UserIcon } from "lucide-react";
import { useState } from "react";

export function Header() {
  const { userId, user, profile, signOut, loading } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <nav className="sticky top-0 z-50 w-full bg-background/85 backdrop-blur-md border-b border-border">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="size-8 bg-foreground rounded flex items-center justify-center">
            <Sun className="size-4 text-primary" strokeWidth={2.5} />
          </div>
          <span className="font-extrabold tracking-tighter text-lg uppercase">Recycle Solar</span>
        </Link>

        <div className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
          <Link to="/browse" className="hover:text-foreground transition-colors" activeProps={{ className: "text-foreground" }}>Verified Panel Listing</Link>
          {userId && (profile?.role === "seller" || profile?.role === "both") ? (
            <Link to="/sell" className="hover:text-foreground transition-colors" activeProps={{ className: "text-foreground" }}>Sell Panels</Link>
          ) : null}
          {userId ? (
            <Link to="/dashboard" className="hover:text-foreground transition-colors" activeProps={{ className: "text-foreground" }}>Dashboard</Link>
          ) : null}
        </div>

        {loading ? (
          <div className="h-9 w-24" />
        ) : userId ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="flex items-center gap-2 text-xs font-medium px-3 py-2 border border-border rounded-md hover:bg-muted transition-colors"
            >
              <div className="size-6 rounded-full bg-muted grid place-items-center">
                <UserIcon className="size-3" />
              </div>
              <span className="font-bold">{user.name}</span>
              <ChevronDown className="size-3" />
            </button>
            {open ? (
              <div className="absolute right-0 mt-2 w-56 bg-popover border border-border rounded-lg shadow-xl py-1 z-50">
                <div className="px-3 py-2 border-b border-border">
                  <div className="font-medium text-sm">{user.name}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {user.role}{user.city ? ` · ${user.city}` : ""}
                  </div>
                </div>
                <Link
                  to="/dashboard"
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2 text-sm hover:bg-muted transition-colors"
                >
                  Dashboard
                </Link>
                <button
                  onClick={async () => {
                    setOpen(false);
                    await signOut();
                    navigate({ to: "/" });
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2 text-destructive"
                >
                  <LogOut className="size-3.5" /> Sign out
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/login" className="text-xs font-bold uppercase tracking-widest px-3 py-2 hover:text-foreground text-muted-foreground transition-colors">
              Sign in
            </Link>
            <Link to="/signup" className="text-xs font-bold uppercase tracking-widest px-3 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors">
              Create account
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
