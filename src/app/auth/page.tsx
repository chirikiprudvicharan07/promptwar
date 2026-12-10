import { AuthForm } from "@/components/AuthForm";

function getSafeNextPath(value: string | undefined): string {
  return value?.startsWith("/") && !value.startsWith("//") && !value.includes("\\")
    ? value
    : "/report";
}

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = getSafeNextPath(params.next);

  return (
    <section className="mx-auto max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Account access</h1>
        <p className="mt-1 text-sm text-slate-700">
          Sign in or create an account to submit and manage item reports.
        </p>
      </div>
      <AuthForm nextPath={nextPath} />
    </section>
  );
}
