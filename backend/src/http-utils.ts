import type { IncomingMessage, ServerResponse } from "node:http";

/** Error carrying an HTTP status code for the router's error handler. */
export interface HttpError extends Error {
  statusCode: number;
  /**
   * Extra fields for the JSON error body, sent beside `error`. For refusals a
   * client acts on rather than just displays, such as the daily game limit's
   * code and reset time.
   */
  details?: Record<string, unknown>;
}

export function createHttpError(
  statusCode: number,
  message: string,
  details?: Record<string, unknown>
): HttpError {
  return Object.assign(new Error(message), {
    statusCode,
    ...(details ? { details } : {}),
  });
}

export function isHttpError(error: unknown): error is HttpError {
  return (
    error instanceof Error &&
    "statusCode" in error &&
    typeof (error as { statusCode: unknown }).statusCode === "number"
  );
}

export function setCorsHeaders(response: ServerResponse): void {
  response.setHeader("Access-Control-Allow-Origin", "*");
  // X-Player-Token authenticates a lobby player, X-Play-Token the player whose
  // single-player game it is. Both must be listed here or the browser's preflight
  // rejects every authenticated request (curl does not preflight, so a missing
  // entry passes every command-line test and fails only in a real browser).
  // X-Client-Id is the browser's own random id, used only to allow one daily
  // challenge attempt per player per day.
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Admin-Token, X-Client-Id, X-Play-Token, X-Player-Token, Authorization"
  );
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,PATCH,DELETE,OPTIONS"
  );
  // Let browsers cache the preflight so gameplay POSTs pay it at most once
  // per day instead of before every request.
  response.setHeader("Access-Control-Max-Age", "86400");
}

export function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  setCorsHeaders(response);
  response.writeHead(statusCode, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

export function sendError(
  response: ServerResponse,
  statusCode: number,
  message: string,
  details?: Record<string, unknown>
): void {
  // `error` last, so a detail can never replace the message.
  sendJson(response, statusCode, { ...details, error: message });
}

export async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function matchRoute(
  pathname: string,
  pattern: string
): Record<string, string> | null {
  const pathParts = pathname.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);

  if (pathParts.length !== patternParts.length) {
    return null;
  }

  const params: Record<string, string> = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const patternPart = patternParts[index];
    const pathPart = pathParts[index];

    if (patternPart === undefined || pathPart === undefined) {
      return null;
    }

    if (patternPart.startsWith(":")) {
      params[patternPart.slice(1)] = pathPart;
      continue;
    }

    if (patternPart !== pathPart) {
      return null;
    }
  }

  return params;
}

export function normalizePathname(pathname: string): string {
  if (pathname === "/api" || pathname === "/api/") {
    return "/";
  }

  if (pathname.startsWith("/api/")) {
    return pathname.slice(4);
  }

  return pathname;
}
