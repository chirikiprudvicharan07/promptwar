"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, Loader2, AlertCircle } from "lucide-react";
import {
  ITEM_CATEGORIES,
  type GeoLocation,
  type ItemCategory,
  type ItemType,
  type RouteStop,
} from "@/domain/schemas";
import { compressImageInBrowser } from "@/lib/imageCompression";
import { useAuth } from "./AuthProvider";
import { LocationPicker } from "./LocationPicker";
import { RouteStopsEditor } from "./RouteStopsEditor";
import { VoiceRecorderPanel } from "./VoiceRecorderPanel";

const CATEGORY_LABELS: Record<ItemCategory, string> = {
  ELECTRONICS: "Electronics (phone, laptop, earbuds)",
  WALLET_ID: "Wallet, Purse, or ID Card",
  KEYS: "Keys & Keychains",
  BAG: "Bag, Backpack, or Luggage",
  JEWELRY: "Jewelry or Watch",
  DOCUMENTS: "Documents or Books",
  CLOTHING: "Clothing or Eyewear",
  OTHER: "Other Personal Item",
};

interface ItemFormProps {
  initialType?: ItemType;
}

export function ItemForm({ initialType = "LOST" }: ItemFormProps) {
  const router = useRouter();
  const { user, getIdToken, signInWithGoogle, configured } = useAuth();

  const [type, setType] = useState<ItemType>(initialType);
  const [category, setCategory] = useState<ItemCategory>("ELECTRONICS");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [location, setLocation] = useState<GeoLocation>({
    label: "",
    lat: 0,
    lng: 0,
  });
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!user) {
      setError("Please sign in with Google before submitting a report.");
      return;
    }

    if (!locationConfirmed) {
      setError(
        "Choose your actual location with GPS, the map, a preset, or enter and confirm coordinates."
      );
      return;
    }

    if (type === "FOUND" && !selectedFile) {
      setError("A photo is required when reporting a found item.");
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error("Could not acquire authentication token.");
      }

      let photoStoragePath: string | null = null;
      let photoMimeType: "image/webp" | null = null;

      if (selectedFile) {
        setStatusMessage("Compressing photo and stripping EXIF metadata…");
        const compressedBlob = await compressImageInBrowser(selectedFile);
        const formData = new FormData();
        formData.append("file", compressedBlob, "item.webp");

        setStatusMessage("Uploading sanitized photo securely…");
        const uploadRes = await fetch("/api/uploads", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        const uploadJson = (await uploadRes.json()) as {
          storagePath?: string;
          mimeType?: "image/webp";
          error?: { message: string };
        };

        if (!uploadRes.ok || !uploadJson.storagePath) {
          throw new Error(uploadJson.error?.message || "Photo upload failed.");
        }
        photoStoragePath = uploadJson.storagePath;
        photoMimeType = uploadJson.mimeType ?? "image/webp";
      }

      setStatusMessage("Extracting attributes with Gemini and indexing vector embedding…");
      const isoOccurredAt = new Date(occurredAt).toISOString();

      const res = await fetch("/api/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type,
          category,
          title,
          description,
          occurredAt: isoOccurredAt,
          location,
          routeStops: type === "LOST" && routeStops.length > 0 ? routeStops : undefined,
          photoStoragePath,
          photoMimeType,
        }),
      });

      const data = (await res.json()) as {
        item?: { id: string };
        error?: { message: string };
      };

      if (!res.ok || !data.item) {
        throw new Error(data.error?.message || "Failed to save item report.");
      }

      setStatusMessage("Report saved! Opening item case view…");
      router.push(`/items/${data.item.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
      setStatusMessage("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6" noValidate>
      {!user && (
        <div
          role="note"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <span>Sign in with Google to submit a lost or found report.</span>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={!configured}
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:bg-slate-400"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <VoiceRecorderPanel
        disabled={!user || submitting}
        getIdToken={getIdToken}
        onTranscribed={(ext) => {
          setType(ext.type);
          setCategory(ext.category);
          setTitle(ext.title);
          setDescription(ext.description);
          if (ext.locationLabel) {
            setLocation((prev) => ({ ...prev, label: ext.locationLabel! }));
          }
        }}
      />

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-slate-900">Report Type *</legend>
        <div className="grid grid-cols-2 gap-3">
          {(["LOST", "FOUND"] as const).map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-center justify-center rounded-xl border px-4 py-3 text-sm font-semibold transition-colors motion-reduce:transition-none ${
                type === option
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="itemType"
                value={option}
                checked={type === option}
                onChange={() => setType(option)}
                className="sr-only"
              />
              <span>{option === "LOST" ? "I Lost an Item" : "I Found an Item"}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="item-category" className="block text-sm font-semibold text-slate-900">
            Category *
          </label>
          <select
            id="item-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as ItemCategory)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="item-occurred-at" className="block text-sm font-semibold text-slate-900">
            Date &amp; Time {type === "LOST" ? "Lost" : "Found"} *
          </label>
          <input
            id="item-occurred-at"
            type="datetime-local"
            required
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>
      </div>

      <div>
        <label htmlFor="item-title" className="block text-sm font-semibold text-slate-900">
          Short Title *
        </label>
        <input
          id="item-title"
          type="text"
          required
          minLength={3}
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Navy leather Bellroy wallet or Silver noise-cancelling headphones"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
      </div>

      <div>
        <label htmlFor="item-description" className="block text-sm font-semibold text-slate-900">
          Detailed Description *
        </label>
        <p id="description-hint" className="mt-0.5 text-xs text-slate-600">
          Include brand, colour, scratches, stickers, or hidden marks. Sensitive details are
          protected on the server for ownership verification.
        </p>
        <textarea
          id="item-description"
          aria-describedby="description-hint"
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe distinguishing marks, serials, or contents so Gemini can verify true ownership…"
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
      </div>

      <div>
        <label htmlFor="item-photo" className="block text-sm font-semibold text-slate-900">
          Item Photo{" "}
          {type === "FOUND" ? "* (Required for Found Items)" : "(Optional for Lost Items)"}
        </label>
        <p id="photo-hint" className="mt-0.5 text-xs text-slate-600">
          JPEG, PNG, or WebP up to 5 MB. EXIF GPS metadata is automatically stripped before upload.
          Found item photos stay hidden from claimants until ownership is verified.
        </p>
        <div className="mt-2 flex items-center gap-3">
          <input
            id="item-photo"
            aria-describedby="photo-hint"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required={type === "FOUND"}
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
          />
        </div>
        {selectedFile && (
          <p className="mt-1 text-xs font-medium text-slate-700">
            Selected: {selectedFile.name} ({Math.round(selectedFile.size / 1024)} KB)
          </p>
        )}
      </div>

      <LocationPicker
        value={location}
        onChange={(next) => {
          setLocation(next);
          setLocationConfirmed(false);
        }}
        onConfirmChange={setLocationConfirmed}
      />

      {type === "LOST" && <RouteStopsEditor stops={routeStops} onChange={setRouteStops} />}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
        <p aria-live="polite" className="text-sm font-medium text-slate-700">
          {statusMessage}
        </p>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {submitting ? (
            <Loader2
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <Upload className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{submitting ? "Processing…" : "Submit Report"}</span>
        </button>
      </div>
    </form>
  );
}
