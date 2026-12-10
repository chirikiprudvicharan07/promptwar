import { describe, expect, it } from "vitest";
import {
  AppError,
  ConflictError,
  ExternalServiceError,
  ForbiddenError,
  InvalidStateTransitionError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/domain/errors";

describe("domain error classes", () => {
  it("constructs typed errors with expected HTTP status codes", () => {
    expect(new UnauthorizedError().statusCode).toBe(401);
    expect(new ForbiddenError().statusCode).toBe(403);
    expect(new NotFoundError("Item").statusCode).toBe(404);
    expect(new ValidationError("Bad input", { field: "title" }).statusCode).toBe(400);
    expect(new ConflictError("Duplicate claim").statusCode).toBe(409);
    expect(new InvalidStateTransitionError("REPORTED", "RECOVERED").statusCode).toBe(409);
    expect(new RateLimitError(30).retryAfterSeconds).toBe(30);
    expect(new ExternalServiceError("Gemini", "Timeout").statusCode).toBe(502);
    expect(new AppError("INTERNAL_ERROR", "Oops", 500)).toBeInstanceOf(Error);
  });
});
