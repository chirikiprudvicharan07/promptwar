import { ItemForm } from "@/components/ItemForm";
import type { ItemType } from "@/domain/schemas";

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const params = await searchParams;
  const initialType: ItemType = params.type === "FOUND" ? "FOUND" : "LOST";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Report a Lost or Found Item
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          Gemini extracts structured attributes and generates a 768-dimension embedding so potential
          matches are discovered automatically while private details remain hidden.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <ItemForm initialType={initialType} />
      </section>
    </div>
  );
}
