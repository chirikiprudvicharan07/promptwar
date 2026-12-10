"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Navigation } from "lucide-react";
import type { GeoLocation } from "@/domain/schemas";
import { getClientEnv } from "@/config/env";

const LOCATION_PRESETS: readonly GeoLocation[] = [
  { label: "Central Transit Hub — Main Concourse", lat: 37.7897, lng: -122.4014 },
  { label: "Civic Library — North Entrance", lat: 37.7786, lng: -122.4159 },
  { label: "University Student Union Plaza", lat: 37.7219, lng: -122.4782 },
  { label: "City Waterfront Ferry Terminal", lat: 37.7955, lng: -122.3937 },
];

function getManualLocationLabel(label: string): string {
  return /^(Current device location|Pinned location) \(/.test(label)
    ? "Manually entered location"
    : label;
}

interface LocationPickerProps {
  value: GeoLocation;
  onChange: (next: GeoLocation) => void;
  onConfirmChange: (confirmed: boolean) => void;
}

export function LocationPicker({ value, onChange, onConfirmChange }: LocationPickerProps) {
  const [showMap, setShowMap] = useState(false);
  const [mapStatus, setMapStatus] = useState<string>("");
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gettingGps, setGettingGps] = useState(false);
  const [coordinateDraft, setCoordinateDraft] = useState({
    lat: value.label ? String(value.lat) : "",
    lng: value.label ? String(value.lng) : "",
  });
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
          setCoordinateDraft({ lat: String(nextLat), lng: String(nextLng) });
          setGpsAccuracy(null);
          marker.position = { lat: nextLat, lng: nextLng };
          onChangeRef.current({
            lat: nextLat,
            lng: nextLng,
            label: `Pinned location (${nextLat}, ${nextLng})`,
          });
          onConfirmChange(true);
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
    onConfirmChange,
  ]);

  useEffect(() => {
    if (!showMap || !mapInstanceRef.current || !markerInstanceRef.current) return;
    const pos = { lat: value.lat, lng: value.lng };
    markerInstanceRef.current.position = pos;
    mapInstanceRef.current.panTo(pos);
  }, [showMap, value.lat, value.lng]);

  function useCurrentBrowserLocation() {
    if (!navigator.geolocation) {
      setMapStatus(
        "Device location is unavailable. Check that this page uses HTTPS and that location services are enabled."
      );
      return;
    }
    setGettingGps(true);
    setMapStatus("Requesting a fresh, high-accuracy device location…");
    setGpsAccuracy(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.max(1, Math.round(pos.coords.accuracy));
        setGettingGps(false);
        setCoordinateDraft({ lat: String(lat), lng: String(lng) });
        onChange({
          lat,
          lng,
          label: `Current device location (${lat}, ${lng})`,
        });
        onConfirmChange(true);
        setGpsAccuracy(accuracy);
        mapInstanceRef.current?.setZoom(17);
        setMapStatus(
          `Device location updated. The device reports an accuracy radius of about ${accuracy} meters. Accuracy depends on your device and surroundings.`
        );
      },
      (error) => {
        setGettingGps(false);
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access in your browser and try again."
            : error.code === error.POSITION_UNAVAILABLE
              ? "Your device could not determine a location. Check device location services or enter coordinates manually."
              : "Getting a location timed out. Try again outdoors or enter coordinates manually.";
        setMapStatus(message);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 }
    );
  }

  function confirmManualLocation() {
    const lat = Number(coordinateDraft.lat);
    const lng = Number(coordinateDraft.lng);
    if (
      !value.label.trim() ||
      !coordinateDraft.lat.trim() ||
      !coordinateDraft.lng.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setMapStatus("Enter a place description and valid latitude and longitude before confirming.");
      onConfirmChange(false);
      return;
    }

    onChange({
      ...value,
      lat,
      lng,
      label: getManualLocationLabel(value.label.trim()),
    });
    onConfirmChange(true);
    setGpsAccuracy(null);
    setMapStatus("Location confirmed from the place description and coordinates you entered.");
  }

  return (
    <fieldset className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        Location (Text Alternative &amp; Interactive Map)
      </legend>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="location-preset" className="block text-xs font-semibold text-slate-700">
            Example landmark preset (San Francisco)
          </label>
          <select
            id="location-preset"
            value=""
            onChange={(e) => {
              const chosen = LOCATION_PRESETS.find((p) => p.label === e.target.value);
              if (chosen) {
                setCoordinateDraft({ lat: String(chosen.lat), lng: String(chosen.lng) });
                setGpsAccuracy(null);
                onChange(chosen);
                onConfirmChange(true);
                setMapStatus(
                  "Example San Francisco location selected. Confirm it matches your report."
                );
              }
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Choose an example location…</option>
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
            disabled={gettingGps}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            {gettingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{gettingGps ? "Getting location…" : "Use my GPS"}</span>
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
          onChange={(e) => {
            onChange({ ...value, label: e.target.value });
            onConfirmChange(false);
          }}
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
            value={coordinateDraft.lat}
            onChange={(e) => {
              const lat = e.target.value;
              setCoordinateDraft((current) => ({ ...current, lat }));
              onConfirmChange(false);
              setGpsAccuracy(null);
              if (lat.trim() && coordinateDraft.lng.trim()) {
                onChange({
                  ...value,
                  label: getManualLocationLabel(value.label),
                  lat: Number(lat),
                  lng: Number(coordinateDraft.lng),
                });
              }
            }}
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
            value={coordinateDraft.lng}
            onChange={(e) => {
              const lng = e.target.value;
              setCoordinateDraft((current) => ({ ...current, lng }));
              onConfirmChange(false);
              setGpsAccuracy(null);
              if (coordinateDraft.lat.trim() && lng.trim()) {
                onChange({
                  ...value,
                  label: getManualLocationLabel(value.label),
                  lat: Number(coordinateDraft.lat),
                  lng: Number(lng),
                });
              }
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={confirmManualLocation}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
      >
        Confirm entered location
      </button>

      {gpsAccuracy !== null && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
          Device-reported accuracy: approximately {gpsAccuracy} m. This is an estimated radius, not
          a guarantee; accuracy can be worse indoors or when location services use network data.
        </p>
      )}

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
