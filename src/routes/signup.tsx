import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";
import { Loader2, Sun } from "lucide-react";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create account — Recycle Solar" },
      { name: "description", content: "Create a seller or buyer account on Recycle Solar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SignupPage,
});

type Role = "seller" | "buyer" | "both";

function SignupPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [role, setRole] = useState<Role>("buyer");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { display_name: displayName, role, city, state },
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (!data.session) {
      toast.success("Check your email to confirm your account");
      navigate({ to: "/login" });
      return;
    }
    toast.success(`Welcome to Recycle Solar, ${displayName}`);
    navigate({ to: "/dashboard" });
  }

  async function onGoogle() {
    try {
      localStorage.setItem(
        "pendingSignupProfile",
        JSON.stringify({ role, display_name: displayName, city, state }),
      );
    } catch {
      /* ignore storage errors */
    }
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + "/dashboard",
    });
    if (result.error) toast.error("Google sign-in failed");
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] grid place-items-center px-6 py-12">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-6">
          <div className="size-12 bg-foreground rounded flex items-center justify-center mb-3">
            <Sun className="size-6 text-primary" strokeWidth={2.5} />
          </div>
          <h1 className="text-2xl font-bold uppercase tracking-tight">Create account</h1>
          <p className="text-sm text-muted-foreground mt-1">Sell or buy second-life solar panels</p>
        </div>

        <button
          onClick={onGoogle}
          type="button"
          className="w-full mb-4 py-2.5 border border-border rounded-md text-sm font-medium hover:bg-muted transition-colors"
        >
          Continue with Google
        </button>

        <div className="flex items-center gap-3 my-4 text-[10px] uppercase tracking-widest text-muted-foreground">
          <div className="flex-1 h-px bg-border" /> or <div className="flex-1 h-px bg-border" />
        </div>

        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1.5 block">I want to</span>
            <div className="grid grid-cols-3 gap-2">
              {(["buyer", "seller", "both"] as Role[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`py-2 text-xs uppercase tracking-widest font-bold rounded border transition-colors ${
                    role === r
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  {r === "both" ? "Both" : r === "buyer" ? "Buy" : "Sell"}
                </button>
              ))}
            </div>
          </div>

          <Field label="Display name">
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="input" />
          </Field>
          <Field label="Email">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
          </Field>
          <Field label="Password (min 6 chars)">
            <input required type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="input" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City">
              <input value={city} onChange={(e) => setCity(e.target.value)} className="input" />
            </Field>
            <Field label="State">
              <input value={state} onChange={(e) => setState(e.target.value)} maxLength={2} className="input uppercase" />
            </Field>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-primary text-primary-foreground font-bold uppercase text-sm tracking-tight rounded hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-muted-foreground mt-6">
          Already have an account?{" "}
          <Link to="/login" className="text-primary font-bold">
            Sign in
          </Link>
        </p>
      </div>

      <style>{`
        .input { width: 100%; padding: 0.625rem 0.75rem; background: hsl(var(--background)); border: 1px solid hsl(var(--input)); border-radius: 0.375rem; font-size: 0.875rem; }
        .input:focus { outline: none; box-shadow: 0 0 0 2px hsl(var(--ring)); }
      `}</style>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}
