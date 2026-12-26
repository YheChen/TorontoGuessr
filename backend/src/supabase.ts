import { loadEnv } from "./env.js";
import { recordDb } from "./observability.js";

loadEnv();

const rawSupabaseUrl = process.env.SUPABASE_URL ?? null;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? null;

/**
 * PostgREST filter written as an explicit operator, e.g. `{ op: "gte", value: ts }`.
 *
 * An array value is for the set operators, `in` above all: formatFilterValue
 * renders it as `(a,b,c)`, giving `user_id=in.(a,b,c)`. It has always done so;
 * only the type forbade it, so a set filter had to be cast at every call site.
 */
export interface FilterOperator {
  op: string;
  value: string | number | boolean | null | Array<string | number>;
}

export type FilterValue =
  | string
  | number
  | boolean
  | null
  | Array<string | number>
  | FilterOperator;

export type Filters = Record<string, FilterValue>;

export interface QueryOptions {
  columns?: string;
  filters?: Filters;
  order?: string;
  limit?: number;
  offset?: number;
}

interface RequestOptions {
  method?: string;
  query?: URLSearchParams;
  body?: unknown;
  preferCount?: boolean;
  preferRepresentation?: boolean;
}

function getSupabaseBaseUrl(): string {
  if (!rawSupabaseUrl) {
    throw new Error("Missing SUPABASE_URL for backend.");
  }

  return rawSupabaseUrl.endsWith("/") ? rawSupabaseUrl : `${rawSupabaseUrl}/`;
}

function getSupabaseKey(): string {
  if (!supabaseKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY for backend.");
  }

  return supabaseKey;
}

function isFilterOperator(value: FilterValue): value is FilterOperator {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "op" in value
  );
}

function formatFilterValue(value: FilterOperator["value"] | Array<string | number>): string {
  if (value === null) {
    return "null";
  }

  if (Array.isArray(value)) {
    return `(${value.map((entry) => String(entry)).join(",")})`;
  }

  return String(value);
}

function buildQueryString({
  columns = "*",
  filters = {},
  order,
  limit,
  offset,
}: QueryOptions = {}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("select", columns);

  for (const [field, value] of Object.entries(filters)) {
    if (isFilterOperator(value)) {
      params.set(field, `${value.op}.${formatFilterValue(value.value)}`);
      continue;
    }

    if (value === null) {
      params.set(field, "is.null");
      continue;
    }

    params.set(field, `eq.${value}`);
  }

  if (order) {
    params.set("order", order);
  }

  if (typeof limit === "number") {
    params.set("limit", String(limit));
  }

  if (typeof offset === "number") {
    params.set("offset", String(offset));
  }

  return params;
}

async function performSupabaseRequest(
  pathname: string,
  {
    method = "GET",
    query,
    body,
    preferCount = false,
    preferRepresentation = false,
  }: RequestOptions = {}
): Promise<{ payload: unknown; headers: Headers }> {
  const url = new URL(pathname, getSupabaseBaseUrl());
  if (query) {
    url.search = query.toString();
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    apikey: getSupabaseKey(),
    Authorization: `Bearer ${getSupabaseKey()}`,
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    headers.Prefer = "return=representation";
  }

  if (preferCount) {
    headers.Prefer = headers.Prefer
      ? `${headers.Prefer},count=exact`
      : "count=exact";
  }

  if (preferRepresentation && body === undefined) {
    headers.Prefer = headers.Prefer
      ? `${headers.Prefer},return=representation`
      : "return=representation";
  }

  const dbStartedAt = performance.now();
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  recordDb(
    performance.now() - dbStartedAt,
    method === "GET" || method === "HEAD" ? "read" : "write"
  );

  const payload: unknown =
    method === "HEAD" ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object"
        ? ((payload as Record<string, unknown>).message ??
          (payload as Record<string, unknown>).error_description ??
          (payload as Record<string, unknown>).error)
        : null;
    throw new Error(
      (typeof message === "string" && message) ||
        `Supabase request failed with ${response.status}.`
    );
  }

  return { payload, headers: response.headers };
}

async function supabaseRequest(
  pathname: string,
  options: RequestOptions = {}
): Promise<unknown> {
  const { payload } = await performSupabaseRequest(pathname, options);
  return payload;
}

export async function selectRows<T>(
  table: string,
  options: QueryOptions = {}
): Promise<T[]> {
  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    query: buildQueryString(options),
  });

  return Array.isArray(payload) ? (payload as T[]) : [];
}

export async function selectSingleRow<T>(
  table: string,
  options: QueryOptions = {}
): Promise<T | null> {
  const rows = await selectRows<T>(table, {
    ...options,
    limit: 1,
  });

  return rows[0] ?? null;
}

export async function insertRow<T>(
  table: string,
  values: Record<string, unknown>,
  { columns = "*" }: { columns?: string } = {}
): Promise<T> {
  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    method: "POST",
    query: buildQueryString({ columns }),
    body: values,
  });

  if (!Array.isArray(payload) || payload.length === 0) {
    throw new Error(`Supabase insert for ${table} did not return a row.`);
  }

  return payload[0] as T;
}

export async function insertRows<T>(
  table: string,
  values: Array<Record<string, unknown>>,
  { columns = "*" }: { columns?: string } = {}
): Promise<T[]> {
  if (!Array.isArray(values) || values.length === 0) {
    return [];
  }

  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    method: "POST",
    query: buildQueryString({ columns }),
    body: values,
  });

  return Array.isArray(payload) ? (payload as T[]) : [];
}

export async function updateSingleRow<T>(
  table: string,
  values: Record<string, unknown>,
  { filters = {}, columns = "*" }: { filters?: Filters; columns?: string } = {}
): Promise<T | null> {
  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    method: "PATCH",
    query: buildQueryString({ columns, filters }),
    body: values,
  });

  if (!Array.isArray(payload)) {
    return null;
  }

  return (payload[0] as T) ?? null;
}

/**
 * Update every row matching the filters.
 *
 * Same request updateSingleRow makes; the difference is honesty about the row
 * count. PostgREST has always applied a PATCH to all matching rows, so a caller
 * that meant "all of them" had to call a function named Single and discard the
 * rest, which reads as though only one row moved.
 *
 * Ask for a narrow `columns` when the rows are only being counted: the shared
 * request helper always sends Prefer: return=representation, so the whole
 * updated set comes back whether it is wanted or not.
 */
export async function updateRows<T>(
  table: string,
  values: Record<string, unknown>,
  { filters = {}, columns = "*" }: { filters?: Filters; columns?: string } = {}
): Promise<T[]> {
  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    method: "PATCH",
    query: buildQueryString({ columns, filters }),
    body: values,
  });

  return Array.isArray(payload) ? (payload as T[]) : [];
}

export async function countRows(
  table: string,
  { filters = {} }: { filters?: Filters } = {}
): Promise<number> {
  const { headers } = await performSupabaseRequest(`/rest/v1/${table}`, {
    method: "HEAD",
    query: buildQueryString({
      columns: "id",
      filters,
      limit: 1,
    }),
    preferCount: true,
  });

  const contentRange = headers.get("content-range");
  if (!contentRange) {
    throw new Error(`Supabase count for ${table} did not return content-range.`);
  }

  const total = Number(contentRange.split("/")[1]);
  if (!Number.isFinite(total)) {
    throw new Error(`Supabase count for ${table} returned an invalid total.`);
  }

  return total;
}

export async function deleteRows<T>(
  table: string,
  { filters = {}, columns = "*" }: { filters?: Filters; columns?: string } = {}
): Promise<T[]> {
  const payload = await supabaseRequest(`/rest/v1/${table}`, {
    method: "DELETE",
    query: buildQueryString({ columns, filters }),
    preferRepresentation: true,
  });

  return Array.isArray(payload) ? (payload as T[]) : [];
}

/** Call a Postgres function through PostgREST RPC. */
export async function callRpc<T>(
  functionName: string,
  args: Record<string, unknown> = {}
): Promise<T> {
  const payload = await supabaseRequest(`/rest/v1/rpc/${functionName}`, {
    method: "POST",
    body: args,
  });

  return payload as T;
}

/**
 * Remove an identity from Supabase Auth.
 *
 * The Auth admin API rather than PostgREST, because auth.users is not exposed
 * over /rest/v1 at all. It is hand-rolled here instead of through
 * performSupabaseRequest for two reasons: the response status has to be readable
 * (a 404 is a success, see below), and Auth reports its errors under `msg` where
 * PostgREST uses `message`.
 *
 * A missing user is not an error. Auth answers 404 for an id it has never heard
 * of, which is exactly the state a retried account deletion is trying to reach,
 * so treating it as a failure would strand a client that lost the first
 * response to a dropped connection.
 */
export async function deleteAuthUser(userId: string): Promise<void> {
  const url = new URL(
    `/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    getSupabaseBaseUrl()
  );
  const key = getSupabaseKey();

  const startedAt = performance.now();
  const response = await fetch(url, {
    method: "DELETE",
    headers: {
      Accept: "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  recordDb(performance.now() - startedAt, "write");

  if (response.ok || response.status === 404) {
    return;
  }

  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const message = payload
    ? (payload.msg ?? payload.message ?? payload.error_description ?? payload.error)
    : null;
  throw new Error(
    (typeof message === "string" && message) ||
      `Supabase auth admin request failed with ${response.status}.`
  );
}
