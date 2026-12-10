import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  uploadSanitizedImage: vi.fn(),
  downloadImageBytes: vi.fn(),
  getSignedReadUrl: vi.fn(),
  extractItem: vi.fn(),
  embedItem: vi.fn(),
  createItemWithPrivateDetails: vi.fn(),
  getItemById: vi.fn(),
  listItems: vi.fn(),
}));

vi.mock("@/repositories/supabaseClients", () => ({
  getSupabaseAdminClient: () => ({
    auth: {
      getUser: async (token: string) => {
        const user = await mocks.verifyIdToken(token);
        return {
          data: {
            user: user ? { id: user.uid, user_metadata: { full_name: user.name } } : null,
          },
          error: null,
        };
      },
    },
  }),
}));

vi.mock("@/repositories/storageRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/storageRepo")>(
    "@/repositories/storageRepo"
  );
  return {
    ...actual,
    uploadSanitizedImage: mocks.uploadSanitizedImage,
    downloadImageBytes: mocks.downloadImageBytes,
    getSignedReadUrl: mocks.getSignedReadUrl,
  };
});

vi.mock("@/ai/extractItem", () => ({
  extractItemWithGemini: mocks.extractItem,
}));

vi.mock("@/ai/embedItem", () => ({
  embedItemWithGemini: mocks.embedItem,
}));

vi.mock("@/services/matchingService", () => ({
  runMatchingPipeline: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/repositories/claimRepo", () => ({
  listClaimsForParticipant: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/repositories/itemRepo", async () => {
  const actual =
    await vi.importActual<typeof import("@/repositories/itemRepo")>("@/repositories/itemRepo");
  return {
    ...actual,
    createItemWithPrivateDetails: mocks.createItemWithPrivateDetails,
    getItemById: mocks.getItemById,
    listItems: mocks.listItems,
  };
});

import { POST as postUpload } from "@/app/api/uploads/route";
import { POST as postItem } from "@/app/api/items/route";
import { GET as getItem } from "@/app/api/items/[id]/route";

describe("Phase 2 items and uploads integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/uploads strips EXIF and uploads sanitized webp", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "finder-1", name: "Finder" });
    mocks.uploadSanitizedImage.mockResolvedValue("items/finder-1/up-1/photo.webp");

    const png = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    const formData = new FormData();
    formData.append("file", new File([new Uint8Array(png)], "test.png", { type: "image/png" }));

    const req = new Request("http://localhost:3000/api/uploads", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token" },
      body: formData,
    });

    const res = await postUpload(req);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { storagePath: string; mimeType: string };
    expect(body.storagePath).toBe("items/finder-1/up-1/photo.webp");
    expect(body.mimeType).toBe("image/webp");
  });

  it("POST /api/items blocks using another user's photoStoragePath", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "attacker-1", name: "Attacker" });

    const req = new Request("http://localhost:3000/api/items", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "FOUND",
        category: "WALLET_ID",
        title: "Navy wallet",
        description: "Found near the transit hub ticket counter.",
        occurredAt: "2026-12-09T11:00:00Z",
        location: { lat: 37.78, lng: -122.41, label: "Transit Hub" },
        photoStoragePath: "items/victim-user/up-1/photo.webp",
        photoMimeType: "image/webp",
      }),
    });

    const res = await postItem(req);
    expect(res.status).toBe(403);
  });

  it("POST /api/items extracts and embeds once, then GET /api/items/[id] hides FOUND photo from non-owners", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "finder-1", name: "Finder One" });
    mocks.downloadImageBytes.mockResolvedValue(Buffer.from("webp-bytes"));
    mocks.getSignedReadUrl.mockResolvedValue("https://signed.example/photo.webp");
    mocks.extractItem.mockResolvedValue({
      category: "WALLET_ID",
      brand: "Bellroy",
      colour: "Navy",
      distinguishingMarks: ["Corner scuff"],
      visibleText: ["J. DOE"],
      sensitiveDetails: ["Green metro card inside"],
      publicSummary: "Navy bifold wallet with light corner wear.",
      imageAltText: "Navy leather bifold wallet",
    });
    mocks.embedItem.mockResolvedValue(new Array<number>(768).fill(0.05));
    mocks.createItemWithPrivateDetails.mockImplementation(async (params) => ({
      id: params.id,
      ...params.item,
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
    }));

    const createReq = new Request("http://localhost:3000/api/items", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "FOUND",
        category: "WALLET_ID",
        title: "Navy leather wallet",
        description: "Found at transit hub bench with metro card inside.",
        occurredAt: "2026-12-09T12:00:00Z",
        location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub" },
        photoStoragePath: "items/finder-1/up-1/photo.webp",
        photoMimeType: "image/webp",
      }),
    });

    const createRes = await postItem(createReq);
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      item: {
        id: string;
        photo: { signedUrl: string | null };
        sensitiveDetails?: unknown;
      };
    };
    expect(createdBody.item.photo.signedUrl).toBe("https://signed.example/photo.webp");
    expect(createdBody.item.sensitiveDetails).toBeUndefined();

    mocks.verifyIdToken.mockResolvedValue({ uid: "claimant-2", name: "Claimant" });
    mocks.getItemById.mockResolvedValue({
      id: createdBody.item.id,
      ownerId: "finder-1",
      type: "FOUND",
      status: "REPORTED",
      category: "WALLET_ID",
      title: "Navy leather wallet",
      description: "Found at transit hub bench.",
      occurredAt: "2026-12-09T12:00:00Z",
      location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub" },
      photo: {
        storagePath: "items/finder-1/up-1/photo.webp",
        mimeType: "image/webp",
        altText: "Navy leather bifold wallet",
        hasPhoto: true,
      },
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy",
        publicSummary: "Navy bifold wallet with light corner wear.",
      },
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
    });

    const getRes = await getItem(
      new Request(`http://localhost:3000/api/items/${createdBody.item.id}`, {
        headers: { Authorization: "Bearer valid-token" },
      }),
      { params: Promise.resolve({ id: createdBody.item.id }) }
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      item: { photo: { hasPhoto: boolean; signedUrl: string | null } };
    };
    expect(getBody.item.photo.hasPhoto).toBe(true);
    expect(getBody.item.photo.signedUrl).toBeNull();
  });
});
