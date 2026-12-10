"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  getClientAuth,
  getGoogleProvider,
  isFirebaseConfigured,
} from "@/repositories/firebaseClient";
import { getClientEnv } from "@/config/env";

export type JudgeRole = "LOSER" | "FINDER" | "REVIEWER";

interface AuthContextValue {
  user: User | null;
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

const AuthContext = createContext<AuthContextValue | null>(null);

function resolvePlaywrightMockUser(): User | null {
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
    getIdToken: async () => mock.token,
  } as unknown as User;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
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

    const auth = getClientAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setUser(firebaseUser);
        setLoading(false);
      },
      (err) => {
        setAuthError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [configured]);

  async function signInWithGoogle(): Promise<void> {
    setAuthError(null);
    if (!configured) {
      setAuthError(
        "Firebase Web SDK keys are not configured. Set NEXT_PUBLIC_FIREBASE_* in .env.local."
      );
      return;
    }
    try {
      await signInWithPopup(getClientAuth(), getGoogleProvider());
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to sign in with Google.");
    }
  }

  async function signOutUser(): Promise<void> {
    setAuthError(null);
    if (!configured) return;
    await signOut(getClientAuth());
  }

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    return user.getIdToken();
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

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
