/**
 * A refusal from the backend, keeping the parts a page can act on.
 *
 * Still an Error whose message is the server's sentence, so every caller that
 * shows `error.message` behaves exactly as before. The code is what lets a page
 * tell "today's games are used up" apart from a failure without matching on
 * wording.
 */
export class ApiError extends Error {
  readonly status: number;
  /** Machine-readable reason, when the backend sends one. */
  readonly code: string | null;
  /** ISO instant the refusal stops applying, when the backend sends one. */
  readonly resetsAt: string | null;

  constructor(
    message: string,
    {
      status,
      code = null,
      resetsAt = null,
    }: { status: number; code?: string | null; resetsAt?: string | null },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.resetsAt = resetsAt;
  }
}

/** The error for a response that was not ok, built from its JSON body. */
export function toApiError(status: number, body: unknown): ApiError {
  const fields =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const message =
    typeof fields.error === "string"
      ? fields.error
      : `Request failed with ${status}`;

  return new ApiError(message, {
    status,
    code: typeof fields.code === "string" ? fields.code : null,
    resetsAt: typeof fields.resetsAt === "string" ? fields.resetsAt : null,
  });
}
