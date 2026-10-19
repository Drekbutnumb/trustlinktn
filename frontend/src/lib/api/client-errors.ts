import { DASHBOARD_TABS, ROUTES, SETTINGS_SECTIONS } from "@/lib/routes";

import { api } from "./client";
import { isApiError } from "./errors";
import type { components } from "./schema";

export type ClientErrorBody = components["schemas"]["ClientErrorIn"];
export type ClientErrorSource = ClientErrorBody["source"];

export const CLIENT_ERROR_CONTEXTS = [
  "global_error",
  "page_error",
  "boundary",
  "app_global",
  "app_boundary",
] as const;
export type ClientErrorContext = (typeof CLIENT_ERROR_CONTEXTS)[number];

export const CLIENT_ERROR_LIMITS = {
  message: 500,
  stack: 4000,
  stackLines: 8,
  build: 64,
  perPage: 5,
} as const;

const LOCALE_SEGMENTS: readonly string[] = ["fr", "ar", "en"];

const EXTRA_SEGMENTS: readonly string[] = [
  "lab",
  "profile",
  "posts",
  "products",
  "claims",
  "evidence",
  "users",
  "appeals",
  "tickets",
  "identity",
  "system",
  "ai",
  "community",
  "reviews",
  "buyer-reports",
  "new",
  "o",
  "r",
  "c",
];

export const STATIC_SEGMENTS: ReadonlySet<string> = new Set([
  ...Object.values(ROUTES).flatMap((path) => path.split("/").filter(Boolean)),
  ...DASHBOARD_TABS,
  ...SETTINGS_SECTIONS,
  ...EXTRA_SEGMENTS,
]);

export function routeTemplate(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const parts = (pathname.split(/[?#]/)[0] ?? "").split("/").filter(Boolean);
  if (parts.length > 0 && LOCALE_SEGMENTS.includes(parts[0]!)) parts.shift();
  return `/${parts.map((part) => (STATIC_SEGMENTS.has(part) ? part : ":id")).join("/")}`;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.trim();
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

function stackOf(error: unknown): string | null {
  if (!(error instanceof Error) || !error.stack) return null;
  return error.stack
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .slice(0, CLIENT_ERROR_LIMITS.stackLines)
    .join("\n")
    .slice(0, CLIENT_ERROR_LIMITS.stack);
}

export interface ClientErrorReport {
  source: ClientErrorSource;
  context: ClientErrorContext;
  error: unknown;
  pathname?: string | null;
  build?: string | null;
}

export function clientErrorBody(report: ClientErrorReport): ClientErrorBody {
  const message = messageOf(report.error).slice(0, CLIENT_ERROR_LIMITS.message) || "(empty)";
  const requestId = isApiError(report.error) ? report.error.requestId : null;
  return {
    source: report.source,
    context: report.context,
    message,
    stack: stackOf(report.error),
    route: routeTemplate(report.pathname),
    build: report.build ? report.build.slice(0, CLIENT_ERROR_LIMITS.build) : null,
    request_id: requestId && /^[A-Za-z0-9._-]{8,64}$/.test(requestId) ? requestId : null,
  };
}

export type ClientErrorSender = (body: ClientErrorBody) => Promise<boolean>;

async function postClientError(body: ClientErrorBody): Promise<boolean> {
  if (process.env.NODE_ENV === "test") return false;
  try {
    const { response } = await api.POST("/api/v1/client-errors", { body });
    return response.ok;
  } catch {
    return false;
  }
}

const sent = new Set<string>();

export function resetClientErrorReports(): void {
  sent.clear();
}

export async function reportClientError(
  report: ClientErrorReport,
  send: ClientErrorSender = postClientError,
): Promise<boolean> {
  const body = clientErrorBody(report);
  const key = `${body.context}|${body.message}|${body.route ?? ""}`;
  if (sent.has(key) || sent.size >= CLIENT_ERROR_LIMITS.perPage) return false;
  sent.add(key);
  try {
    return await send(body);
  } catch {
    return false;
  }
}
