import { NextResponse } from "next/server";
import { z, type ZodError } from "zod";
import { ProviderGatewayError, type ProviderErrorCategory } from "@/lib/ai/provider";

export type ApiErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "bad_request"
  | "validation_error"
  | "unprocessable_entity"
  | "internal_error"
  | ProviderErrorCategory;

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
  fieldErrors?: Record<string, string[]>;
}

export function apiError(
  status: number,
  code: ApiErrorCode,
  error: string,
  fieldErrors?: Record<string, string[]>
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = { error, code };
  if (fieldErrors && Object.keys(fieldErrors).length > 0) {
    body.fieldErrors = fieldErrors;
  }
  return NextResponse.json(body, { status });
}

export function validationError(zodError: ZodError): NextResponse<ApiErrorBody> {
  const flattened = z.flattenError(zodError);
  const fieldErrors: Record<string, string[]> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      fieldErrors[key] = messages;
    }
  }

  if (flattened.formErrors.length > 0) {
    fieldErrors._form = flattened.formErrors;
  }

  return apiError(400, "validation_error", "Invalid request parameters", fieldErrors);
}

export async function parseJsonBody(
  req: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse<ApiErrorBody> }> {
  try {
    const data: unknown = await req.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: apiError(400, "bad_request", "Invalid JSON request body"),
    };
  }
}

export function gatewayErrorResponse(err: ProviderGatewayError): NextResponse<ApiErrorBody> {
  switch (err.category) {
    case "rate_limit":
      return apiError(
        429,
        err.category,
        "AI rate limit reached. Please wait a moment and try again."
      );
    case "timeout":
    case "deadline_exceeded":
      return apiError(
        504,
        err.category,
        "The AI provider timed out before responding. Please try again."
      );
    case "auth":
    case "client_error":
      return apiError(
        502,
        err.category,
        "Upstream AI provider rejected the request."
      );
    case "server_error":
    case "network":
    case "all_failed":
    default:
      return apiError(
        503,
        err.category,
        "AI service is temporarily unavailable. Please try again shortly."
      );
  }
}

export function handleRouteError(logTag: string, error: unknown): NextResponse<ApiErrorBody> {
  console.error(logTag, error);
  if (error instanceof ProviderGatewayError) {
    return gatewayErrorResponse(error);
  }
  return apiError(500, "internal_error", "Internal server error");
}
