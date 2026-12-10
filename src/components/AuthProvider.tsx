"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/repositories/supabaseClients";
import { getClientEnv } from "@/config/env";

export type JudgeRole = "LOSER" | "FINDER" | "REVIEWER";

interface AuthContextValue {
  user: AuthenticatedClientUser | null;
  loading: boolean;
  configured: boolean;
  activeRole: JudgeRole;
  setActiveRole: (role: JudgeRole) => void;
  demoRoleSwitchEnabled: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  authError: string | null;
}

export interface AuthenticatedClientUser {
  uid: string;
  displayName: string;
  accessToken?: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolvePlaywrightMockUser(): AuthenticatedClientUser | null {
  if (process.env.NEXT_PUBLIC_E2E_AUTH_MOCK !== "true" || typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    __E2E_MOCK_USER__?: { uid: string; displayName: string; token: string };
  };
  if (!win.__E2E_MOCK_USER__) return null;
  const mock = win.__E2E_MOCK_USER__;
  return {
    uid: mock.uid,
    displayName: mock.displayName,
    accessToken: mock.token,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<AuthenticatedClientUser | null>(null);
  const [loading, setLoading] = useState(configured);
  const [activeRole, setActiveRole] = useState<JudgeRole>("LOSER");
  const [authError, setAuthError] = useState<string | null>(null);

  const env = getClientEnv();
  const demoRoleSwitchEnabled = env.NEXT_PUBLIC_ENABLE_DEMO_ROLE_SWITCH;

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_E2E_AUTH_MOCK === "true") {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (cancelled) return;
        const mockUser = resolvePlaywrightMockUser();
        if (mockUser) {
          setUser(mockUser);
        }
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    if (!configured) {
      return;
    }

    const supabase = getSupabaseBrowserClient();
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) throw error;
        if (data.session?.user) setUser(toAuthenticatedUser(data.session.user));
      })
      .catch((err: unknown) => {
        setAuthError(err instanceof Error ? err.message : "Could not restore Supabase session.");
      })
      .finally(() => setLoading(false));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? toAuthenticatedUser(session.user) : null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [configured]);

  async function signInWithGoogle(): Promise<void> {
    setAuthError(null);
    if (!configured) {
      setAuthError(
        "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }
    try {
      const { error } = await getSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to sign in with Google.");
    }
  }

  async function signOutUser(): Promise<void> {
    setAuthError(null);
    if (!configured) return;
    const { error } = await getSupabaseBrowserClient().auth.signOut();
    if (error) setAuthError(error.message);
  }

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    if (process.env.NEXT_PUBLIC_E2E_AUTH_MOCK === "true" && user.accessToken) {
      return user.accessToken;
    }
    const { data, error } = await getSupabaseBrowserClient().auth.getSession();
    if (error) throw error;
    return data.session?.access_token ?? null;
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        configured,
        activeRole,
        setActiveRole,
        demoRoleSwitchEnabled,
        signInWithGoogle,
        signOutUser,
        getIdToken,
        authError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function toAuthenticatedUser(user: User): AuthenticatedClientUser {
  const displayName =
    typeof user.user_metadata.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata.name === "string"
        ? user.user_metadata.name
        : "";
  return { uid: user.id, displayName };
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
