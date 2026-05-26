import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "seller" | "buyer" | "both";

export type AuthProfile = {
  id: string;
  display_name: string;
  role: AppRole;
  city: string | null;
  state: string | null;
};

type AuthState = {
  loading: boolean;
  session: Session | null;
  authUser: User | null;
  profile: AuthProfile | null;
  // Backward-compatible shape (matches former useMockUser)
  userId: string | null;
  user: { name: string; role: AppRole; city: string };
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

function profileFromMeta(u: User): AuthProfile {
  const m = (u.user_metadata ?? {}) as Record<string, string | undefined>;
  return {
    id: u.id,
    display_name: m.display_name || m.full_name || u.email?.split("@")[0] || "Account",
    role: (m.role as AppRole) || "buyer",
    city: m.city ?? null,
    state: m.state ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      setAuthUser(sess?.user ?? null);
      if (sess?.user) {
        // seed instantly from metadata; refine from DB after.
        setProfile(profileFromMeta(sess.user));
        setTimeout(() => {
          void (async () => {
            // If the user just signed up via OAuth, apply the role/profile
            // fields they picked on the signup form before OAuth redirected.
            let pending: { role?: AppRole; display_name?: string; city?: string; state?: string } | null = null;
            try {
              const raw = localStorage.getItem("pendingSignupProfile");
              if (raw) pending = JSON.parse(raw);
            } catch {
              /* ignore */
            }
            if (pending && (pending.role || pending.display_name || pending.city || pending.state)) {
              const updates: { role?: string; display_name?: string; city?: string; state?: string } = {};
              if (pending.role) updates.role = pending.role;
              if (pending.display_name) updates.display_name = pending.display_name;
              if (pending.city) updates.city = pending.city;
              if (pending.state) updates.state = pending.state;
              await supabase.from("profiles").update(updates).eq("id", sess.user.id);
              try { localStorage.removeItem("pendingSignupProfile"); } catch { /* ignore */ }
            }
            const { data } = await supabase
              .from("profiles")
              .select("id, display_name, role, city, state")
              .eq("id", sess.user.id)
              .maybeSingle();
            if (data) setProfile(data as AuthProfile);
          })();
        }, 0);
      } else {
        setProfile(null);
      }
      router.invalidate();
      queryClient.invalidateQueries();
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthUser(data.session?.user ?? null);
      if (data.session?.user) setProfile(profileFromMeta(data.session.user));
      setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  const displayCity = profile
    ? [profile.city, profile.state].filter(Boolean).join(", ") || "—"
    : "";

  const value: AuthState = {
    loading,
    session,
    authUser,
    profile,
    userId: authUser?.id ?? null,
    user: {
      name: profile?.display_name ?? "",
      role: profile?.role ?? "buyer",
      city: displayCity,
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
