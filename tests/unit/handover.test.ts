import { describe, expect, it } from "vitest";
import {
  decryptOtpForClaimant,
  encryptOtpForClaimant,
  generateSixDigitOtp,
  hashHandoverOtp,
  suggestSafePublicVenue,
  verifyHandoverOtp,
} from "@/domain/handover";

describe("handover domain logic", () => {
  const pepper = "test-secret-pepper-32-chars-minimum";

  it("suggests closest safe public venue near lost/found midpoint", () => {
    const venue = suggestSafePublicVenue(
      { lat: 37.778, lng: -122.416, label: "Library" },
      { lat: 37.779, lng: -122.415, label: "Civic Plaza" }
    );
    expect(venue.venueName).toContain("Civic Center Public Library");
  });

  it("generates 6-digit OTP, verifies HMAC hash in constant time, and rejects wrong codes", () => {
    const otp = generateSixDigitOtp();
    expect(otp).toMatch(/^\d{6}$/);
    const hash = hashHandoverOtp("claim-1", otp, pepper);

    expect(verifyHandoverOtp("claim-1", otp, hash, pepper)).toBe(true);
    expect(verifyHandoverOtp("claim-1", "000000", hash, pepper)).toBe(otp === "000000");
    expect(verifyHandoverOtp("claim-2", otp, hash, pepper)).toBe(false);
  });

  it("encrypts and decrypts OTP for verified claimant only", () => {
    const encrypted = encryptOtpForClaimant("482910", pepper);
    expect(encrypted).not.toContain("482910");
    expect(decryptOtpForClaimant(encrypted, pepper)).toBe("482910");
    expect(decryptOtpForClaimant(encrypted, "wrong-pepper")).toBeNull();
  });
});
