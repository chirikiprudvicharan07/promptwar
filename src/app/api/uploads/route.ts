import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/services/authService";
import { enforceRateLimit } from "@/services/rateLimitService";
import { validateAndSanitizeImage } from "@/lib/imageSanitizer";
import { uploadSanitizedImage } from "@/repositories/storageRepo";
import { ValidationError } from "@/domain/errors";
import { toErrorResponse } from "@/lib/http";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    enforceRateLimit("upload", user.uid);

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new ValidationError("Missing 'file' field in multipart upload.");
    }

    const arrayBuffer = await file.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);
    const sanitized = await validateAndSanitizeImage(rawBuffer);

    const uploadId = randomUUID();
    const storagePath = await uploadSanitizedImage(
      user.uid,
      uploadId,
      sanitized.buffer,
      sanitized.mimeType
    );

    return NextResponse.json(
      {
        storagePath,
        mimeType: sanitized.mimeType,
        width: sanitized.width,
        height: sanitized.height,
        sizeBytes: sanitized.buffer.byteLength,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
