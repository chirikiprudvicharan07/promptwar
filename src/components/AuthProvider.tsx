"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/repositories/supabaseClients";
import { getClientEnv } from "@/config/env";
import { isDemoRoleSwitchEnabled, isE2EAuthMockEnabled } from "@/lib/demoAccess";

export type JudgeRole = "LOSER" | "FINDER" | "REVIEWER";

interface AuthContextValue {
  user: AuthenticatedClientUser | null;
  loading: boolean;
  configured: boolean;
  activeRole: JudgeRole;
  setActiveRole: (role: JudgeRole) => void;
  demoRoleSwitchEnabled: boolean;
  signOutUser: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (
    email: string,
    password: string
  ) => Promise<{ requiresEmailConfirmation: boolean }>;
  getIdToken: () => Promise<string | null>;
  authError: string | null;
}

export interface AuthenticatedClientUser {
  uid: string;
  displayName: string;
  accessToken?: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const playwrightAuthMockEnabled = isE2EAuthMockEnabled(
  process.env.NODE_ENV,
  process.env.NEXT_PUBLIC_E2E_AUTH_MOCK === "true"
);

function resolvePlaywrightMockUser(): AuthenticatedClientUser | null {
  if (!playwrightAuthMockEnabled || typeof window === "undefined") {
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
  const demoRoleSwitchEnabled = isDemoRoleSwitchEnabled(
    process.env.NODE_ENV,
    env.NEXT_PUBLIC_ENABLE_DEMO_ROLE_SWITCH
  );

  useEffect(() => {
    if (playwrightAuthMockEnabled) {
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

  async function signOutUser(): Promise<void> {
    setAuthError(null);
    if (!configured) return;
    const { error } = await getSupabaseBrowserClient().auth.signOut();
    if (error) setAuthError(error.message);
  }

  async function signInWithPassword(email: string, password: string): Promise<void> {
    setAuthError(null);
    if (!configured) {
      throw new Error("Supabase is not configured. Add the public Supabase URL and key.");
    }
    const { error } = await getSupabaseBrowserClient().auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  }

  async function signUpWithPassword(
    email: string,
    password: string
  ): Promise<{ requiresEmailConfirmation: boolean }> {
    setAuthError(null);
    if (!configured) {
      throw new Error("Supabase is not configured. Add the public Supabase URL and key.");
    }
    const { data, error } = await getSupabaseBrowserClient().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: new URL("/auth", env.NEXT_PUBLIC_SITE_URL).toString() },
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
    return { requiresEmailConfirmation: !data.session };
  }

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    if (playwrightAuthMockEnabled && user.accessToken) {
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
        signOutUser,
        signInWithPassword,
        signUpWithPassword,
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
