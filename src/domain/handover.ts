import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { haversineDistanceKm } from "./filters";
import type { GeoLocation } from "./schemas";

export interface PublicVenueSuggestion {
  venueName: string;
  venueAddress: string;
  lat: number;
  lng: number;
}

const SAFE_PUBLIC_VENUES: readonly PublicVenueSuggestion[] = [
  {
    venueName: "Central Transit Security & Lost Property Desk",
    venueAddress: "Main Concourse Level 1, Gate B Information Booth",
    lat: 37.7897,
    lng: -122.4014,
  },
  {
    venueName: "Civic Center Public Library Security Lobby",
    venueAddress: "100 Larkin St, Ground Floor Guard Desk",
    lat: 37.7786,
    lng: -122.4159,
  },
  {
    venueName: "University Campus Safety Front Desk",
    venueAddress: "Student Union Building, Room 101",
    lat: 37.7219,
    lng: -122.4782,
  },
  {
    venueName: "Waterfront Ferry Terminal Information Counter",
    venueAddress: "Embarcadero Pier 1, Main Waiting Hall",
    lat: 37.7955,
    lng: -122.3937,
  },
];

/**
 * Picks the closest staffed safe public venue to the midpoint between lost and found reports.
 */
export function suggestSafePublicVenue(
  lostLocation: GeoLocation,
  foundLocation: GeoLocation
): PublicVenueSuggestion {
  const midpoint: GeoLocation = {
    lat: (lostLocation.lat + foundLocation.lat) / 2,
    lng: (lostLocation.lng + foundLocation.lng) / 2,
    label: "Midpoint",
  };

  let best = SAFE_PUBLIC_VENUES[0]!;
  let bestDist = Infinity;

  for (const venue of SAFE_PUBLIC_VENUES) {
    const dist = haversineDistanceKm(midpoint, {
      lat: venue.lat,
      lng: venue.lng,
      label: venue.venueName,
    });
    if (dist < bestDist) {
      bestDist = dist;
      best = venue;
    }
  }

  return best;
}

export function generateSixDigitOtp(): string {
  return String(randomInt(100_000, 1_000_000));
}

export function hashHandoverOtp(claimId: string, otpCode: string, pepper: string): string {
  return createHmac("sha256", pepper).update(`${claimId}:${otpCode}`).digest("hex");
}

export function verifyHandoverOtp(
  claimId: string,
  providedOtp: string,
  storedHash: string,
  pepper: string
): boolean {
  if (!/^\d{6}$/.test(providedOtp)) return false;
  const candidate = hashHandoverOtp(claimId, providedOtp, pepper);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function deriveAesKey(pepper: string): Buffer {
  return createHash("sha256").update(pepper).digest();
}

export function encryptOtpForClaimant(otpCode: string, pepper: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveAesKey(pepper), iv);
  const encrypted = Buffer.concat([cipher.update(otpCode, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptOtpForClaimant(payload: string, pepper: string): string | null {
  try {
    const [ivHex, tagHex, dataHex] = payload.split(":");
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveAesKey(pepper),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
