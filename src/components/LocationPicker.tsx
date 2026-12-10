"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import type { GeoLocation } from "@/domain/schemas";
import { getClientEnv } from "@/config/env";

const LOCATION_PRESETS: readonly GeoLocation[] = [
  { label: "Central Transit Hub — Main Concourse", lat: 37.7897, lng: -122.4014 },
  { label: "Civic Library — North Entrance", lat: 37.7786, lng: -122.4159 },
  { label: "University Student Union Plaza", lat: 37.7219, lng: -122.4782 },
  { label: "City Waterfront Ferry Terminal", lat: 37.7955, lng: -122.3937 },
];

interface LocationPickerProps {
  value: GeoLocation;
  onChange: (next: GeoLocation) => void;
}

export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const [showMap, setShowMap] = useState(false);
  const [mapStatus, setMapStatus] = useState<string>("");
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markerInstanceRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const latestValueRef = useRef(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const env = getClientEnv();
  const hasMapsKey = Boolean(env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

  useEffect(() => {
    if (!showMap) {
      mapInstanceRef.current = null;
      markerInstanceRef.current = null;
      return;
    }
    if (!hasMapsKey || !mapContainerRef.current) return;

    let cancelled = false;

    async function loadGoogleMap() {
      setMapStatus("Loading interactive Google Map…");
      try {
        const { Loader } = await import("@googlemaps/js-api-loader");
        const loader = new Loader({
          apiKey: env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
          version: "weekly",
        });

        const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([
          loader.importLibrary("maps"),
          loader.importLibrary("marker"),
        ]);

        if (cancelled || !mapContainerRef.current) return;

        const initial = latestValueRef.current;
        const center = { lat: initial.lat, lng: initial.lng };
        const map = new Map(mapContainerRef.current, {
          center,
          zoom: 14,
          mapId: env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID",
        });

        const marker = new AdvancedMarkerElement({
          map,
          position: center,
          title: initial.label || "Selected location",
        });

        mapInstanceRef.current = map;
        markerInstanceRef.current = marker;

        map.addListener("click", (e: google.maps.MapMouseEvent) => {
          if (!e.latLng) return;
          const nextLat = Number(e.latLng.lat().toFixed(6));
          const nextLng = Number(e.latLng.lng().toFixed(6));
          marker.position = { lat: nextLat, lng: nextLng };
          onChangeRef.current({
            lat: nextLat,
            lng: nextLng,
            label: latestValueRef.current.label || `Pinned (${nextLat}, ${nextLng})`,
          });
          setMapStatus(`Pinned coordinates ${nextLat}, ${nextLng}`);
        });

        setMapStatus("Map loaded. Click anywhere on the map to adjust the pin.");
      } catch (err) {
        if (!cancelled) {
          setMapStatus(
            err instanceof Error
              ? `Could not load Google Maps (${err.message}). Use the text location fields below.`
              : "Could not load Google Maps. Use the text location fields below."
          );
        }
      }
    }

    void loadGoogleMap();
    return () => {
      cancelled = true;
    };
  }, [
    showMap,
    hasMapsKey,
    env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID,
  ]);

  useEffect(() => {
    if (!showMap || !mapInstanceRef.current || !markerInstanceRef.current) return;
    const pos = { lat: value.lat, lng: value.lng };
    markerInstanceRef.current.position = pos;
    mapInstanceRef.current.panTo(pos);
  }, [showMap, value.lat, value.lng]);

  function useCurrentBrowserLocation() {
    if (!navigator.geolocation) {
      setMapStatus("Browser geolocation is unavailable. Enter a landmark or coordinates below.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange({
          lat,
          lng,
          label: value.label || `Current location (${lat}, ${lng})`,
        });
        setMapStatus(`Updated coordinates from device GPS: ${lat}, ${lng}`);
      },
      () => {
        setMapStatus("Location permission denied. Use the preset or coordinate inputs below.");
      }
    );
  }

  return (
    <fieldset className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        Location (Text Alternative &amp; Interactive Map)
      </legend>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="location-preset" className="block text-xs font-semibold text-slate-700">
            Quick landmark preset (keyboard &amp; screen-reader friendly)
          </label>
          <select
            id="location-preset"
            value=""
            onChange={(e) => {
              const chosen = LOCATION_PRESETS.find((p) => p.label === e.target.value);
              if (chosen) onChange(chosen);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Choose a nearby landmark…</option>
            {LOCATION_PRESETS.map((preset) => (
              <option key={preset.label} value={preset.label}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={useCurrentBrowserLocation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Use my GPS</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMap((prev) => !prev)}
            aria-expanded={showMap}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showMap ? "Hide map" : "Open interactive map"}</span>
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="location-label" className="block text-xs font-semibold text-slate-700">
          Place description / landmark *
        </label>
        <input
          id="location-label"
          type="text"
          required
          minLength={2}
          maxLength={200}
          value={value.label}
          onChange={(e) => onChange({ ...value, label: e.target.value })}
          placeholder="e.g., Central Station Ticket Counter, 2nd Floor"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="location-lat" className="block text-xs font-semibold text-slate-700">
            Latitude *
          </label>
          <input
            id="location-lat"
            type="number"
            step="0.000001"
            min={-90}
            max={90}
            required
            value={value.lat}
            onChange={(e) => onChange({ ...value, lat: Number(e.target.value) })}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>
        <div>
          <label htmlFor="location-lng" className="block text-xs font-semibold text-slate-700">
            Longitude *
          </label>
          <input
            id="location-lng"
            type="number"
            step="0.000001"
            min={-180}
            max={180}
            required
            value={value.lng}
            onChange={(e) => onChange({ ...value, lng: Number(e.target.value) })}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>
      </div>

      {showMap && (
        <div className="space-y-2">
          {hasMapsKey ? (
            <div
              ref={mapContainerRef}
              role="region"
              aria-label="Interactive Google Map location picker"
              className="h-64 w-full rounded-lg border border-slate-300 bg-slate-200"
            />
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> is not set. Use the landmark preset or
              latitude/longitude inputs above as the accessible text alternative.
            </p>
          )}
        </div>
      )}

      {mapStatus && (
        <p aria-live="polite" className="text-xs font-medium text-slate-700">
          {mapStatus}
        </p>
      )}
    </fieldset>
  );
}
