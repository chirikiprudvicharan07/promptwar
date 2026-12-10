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
          Add the item details, photo, and location. When the live backend is configured, Gemini
          extracts matching attributes while private ownership clues stay hidden from public
          listings.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <ItemForm initialType={initialType} />
      </section>
    </div>
  );
}
