import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, RateLimitError, ValidationError } from "@/domain/errors";

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      },
      {
        status: err.statusCode,
        headers: { "Retry-After": String(err.retryAfterSeconds) },
      }
    );
  }

  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    const validationErr = new ValidationError("Request validation failed.", {
      issues: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return NextResponse.json(
      {
        error: {
          code: validationErr.code,
          message: validationErr.message,
          details: validationErr.details,
        },
      },
      { status: 400 }
    );
  }

  console.error("Unhandled API error:", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred.",
      },
    },
    { status: 500 }
  );
}

export async function parseJsonBody<T>(
  request: Request,
  schema: { parse: (input: unknown) => T }
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }
  return schema.parse(raw);
}
