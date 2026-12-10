"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, Bell, ShieldCheck, FilePlus2, LogIn, LogOut } from "lucide-react";
import { useAuth, type JudgeRole } from "./AuthProvider";

const NAV_LINKS = [
  { href: "/", label: "Case Board", icon: Search },
  { href: "/report", label: "Report Item", icon: FilePlus2 },
  { href: "/inbox", label: "Inbox", icon: Bell },
  { href: "/review", label: "Review Queue", icon: ShieldCheck },
] as const;

const ROLES: readonly { value: JudgeRole; label: string }[] = [
  { value: "LOSER", label: "Owner / Loser" },
  { value: "FINDER", label: "Finder" },
  { value: "REVIEWER", label: "Reviewer" },
];

export function Navbar() {
  const pathname = usePathname();
  const {
    user,
    loading,
    configured,
    activeRole,
    setActiveRole,
    demoRoleSwitchEnabled,
    signInWithGoogle,
    signOutUser,
    authError,
  } = useAuth();

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-amber-400"
            >
              <Search className="h-4 w-4" />
            </span>
            <span>Lost &amp; Found Detective</span>
          </Link>

          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 ${
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {demoRoleSwitchEnabled && (
            <div className="flex items-center gap-2">
              <label htmlFor="judge-role-select" className="text-xs font-semibold text-slate-700">
                View as
              </label>
              <select
                id="judge-role-select"
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value as JudgeRole)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <span className="text-sm text-slate-600">Checking session…</span>
          ) : user ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                {user.displayName || `Detective ${user.uid.slice(0, 6)}`}
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={!configured}
              title={
                configured
                  ? "Sign in with Google"
                  : "Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable Google Sign-In"
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {authError && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-sm font-medium text-red-900"
        >
          {authError}
        </div>
      )}
    </header>
  );
}
