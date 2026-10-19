import { api, unwrap, type ApiClient } from "./client";
import { ApiError, toApiError } from "./errors";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type EvidenceUploadIn = Schemas["UploadIn"];
export type EvidenceUploadTicket = Schemas["UploadOut"];
export type Evidence = Schemas["EvidenceOut"];
export type ReferenceLimits = Schemas["ReferenceOut"]["limits"];

export const UPLOAD_ERROR_CODES = [
  "invalid_kind",
  "invalid_file_type",
  "file_too_large",
  "rate_limited",
  "upload_missing",
  "upload_mismatch",
  "evidence_rejected",
  "not_found",
] as const;
export type UploadErrorCode = (typeof UPLOAD_ERROR_CODES)[number];

export const EVIDENCE_MIME_LIMIT_KEY = {
  "image/jpeg": "evidence_max_image_mb",
  "image/png": "evidence_max_image_mb",
  "image/webp": "evidence_max_image_mb",
  "image/heic": "evidence_max_image_mb",
  "video/mp4": "evidence_max_video_mb",
  "video/quicktime": "evidence_max_video_mb",
  "video/webm": "evidence_max_video_mb",
  "application/pdf": "evidence_max_pdf_mb",
} as const satisfies Record<string, string>;

export type EvidenceMime = keyof typeof EVIDENCE_MIME_LIMIT_KEY;
export const EVIDENCE_MIMES = Object.keys(EVIDENCE_MIME_LIMIT_KEY) as EvidenceMime[];

export function isEvidenceMime(mime: string): mime is EvidenceMime {
  return mime in EVIDENCE_MIME_LIMIT_KEY;
}

export const EVIDENCE_ACCEPT = [...EVIDENCE_MIMES, ".heic", ".heif", ".mov"].join(",");

const MIME_BY_EXTENSION: Record<string, EvidenceMime> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heic",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
};

export type UploadSource = Blob & { name?: string };

export function fileMime(file: UploadSource): string {
  const own = (file.type || "").toLowerCase().trim();
  if (own) return own === "image/heif" ? "image/heic" : own;
  const extension = (file.name ?? "").toLowerCase().split(".").pop() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "";
}

export function evidenceLimitBytes(
  mime: string,
  limits: ReferenceLimits | null | undefined,
): number | null {
  if (!isEvidenceMime(mime) || !limits) return null;
  const mb = limits[EVIDENCE_MIME_LIMIT_KEY[mime]];
  return typeof mb === "number" && mb > 0 ? Math.round(mb * 1024 * 1024) : null;
}

export function checkEvidenceFile(
  file: UploadSource,
  limits: ReferenceLimits | null | undefined,
): ApiError | null {
  const mime = fileMime(file);
  if (!isEvidenceMime(mime)) {
    return new ApiError({
      status: 422,
      code: "invalid_file_type",
      message: `file type not accepted: ${mime || "unknown"}`,
      details: { mime },
    });
  }
  const max = evidenceLimitBytes(mime, limits);
  if (max !== null && file.size > max) {
    return new ApiError({
      status: 422,
      code: "file_too_large",
      message: `file is ${file.size} bytes, limit ${max}`,
      details: { size_bytes: file.size, max_bytes: max, max_mb: max / (1024 * 1024) },
    });
  }
  return null;
}

export interface UploadCallOptions {
  signal?: AbortSignal;
  client?: ApiClient;
}

export function createEvidenceUpload(
  input: EvidenceUploadIn,
  options: UploadCallOptions = {},
): Promise<EvidenceUploadTicket> {
  const client = options.client ?? api;
  return unwrap(client.POST("/api/v1/evidence/uploads", { body: input, signal: options.signal }));
}

export function completeEvidenceUpload(
  evidenceId: string,
  options: UploadCallOptions = {},
): Promise<Evidence> {
  const client = options.client ?? api;
  return unwrap(
    client.POST("/api/v1/evidence/{evidence_id}/complete", {
      params: { path: { evidence_id: evidenceId } },
      signal: options.signal,
    }),
  );
}

export interface PutRequest {
  url: string;
  method: string;
  headers: Readonly<Record<string, string>>;
  body: Blob;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

export interface PutResult {
  status: number;
  ok: boolean;
}

export type PutTransport = (request: PutRequest) => Promise<PutResult>;

export const xhrPut: PutTransport = (request) =>
  new Promise<PutResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(request.method, request.url, true);
    xhr.withCredentials = false;
    for (const [name, value] of Object.entries(request.headers)) xhr.setRequestHeader(name, value);
    const total = request.body.size;
    xhr.upload.onprogress = (event) => {
      request.onProgress?.(event.loaded, event.lengthComputable ? event.total : total);
    };
    xhr.onload = () => {
      request.onProgress?.(total, total);
      resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300 });
    };
    xhr.onerror = () => reject(new TypeError("upload failed (network)"));
    xhr.ontimeout = () => reject(new TypeError("upload timed out"));
    xhr.onabort = () => reject(new DOMException("upload aborted", "AbortError"));
    if (request.signal) {
      if (request.signal.aborted) {
        reject(new DOMException("upload aborted", "AbortError"));
        return;
      }
      request.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(request.body);
  });

export const fetchPut: PutTransport = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
    credentials: "omit",
  });
  request.onProgress?.(request.body.size, request.body.size);
  return { status: response.status, ok: response.ok };
};

export function defaultPutTransport(): PutTransport {
  return typeof XMLHttpRequest === "function" ? xhrPut : fetchPut;
}

function ticketHeaders(ticket: EvidenceUploadTicket): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(ticket.headers ?? {})) {
    if (name.toLowerCase() === "authorization") continue;
    headers[name] = value;
  }
  return headers;
}

export interface PutBytesOptions {
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
  put?: PutTransport;
}

export async function putUploadBytes(
  ticket: EvidenceUploadTicket,
  file: UploadSource,
  options: PutBytesOptions = {},
): Promise<void> {
  const put = options.put ?? defaultPutTransport();
  let result: PutResult;
  try {
    result = await put({
      url: ticket.upload_url,
      method: (ticket.method || "PUT").toUpperCase(),
      headers: ticketHeaders(ticket),
      body: file,
      signal: options.signal,
      onProgress: options.onProgress,
    });
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.code === "aborted") throw apiError;
    throw new ApiError({
      status: 0,
      code: "upload_missing",
      message: `upload PUT failed: ${apiError.message}`,
      details: { step: "put", evidence_id: ticket.evidence.id },
      cause: error,
    });
  }
  if (!result.ok) {
    throw new ApiError({
      status: result.status,
      code: "upload_missing",
      message: `storage answered ${result.status} to the upload PUT`,
      details: { step: "put", storage_status: result.status, evidence_id: ticket.evidence.id },
    });
  }
}

export type UploadPhase = "ticket" | "upload" | "complete" | "done";

export interface UploadProgress {
  phase: UploadPhase;
  loaded: number;
  total: number;
  ratio: number;
}

export interface UploadEvidenceOptions extends UploadCallOptions, Pick<PutBytesOptions, "put"> {
  kind: string;
  mime?: string;
  onProgress?: (progress: UploadProgress) => void;
  retries?: number;
}

export async function uploadEvidence(
  file: UploadSource,
  options: UploadEvidenceOptions,
): Promise<Evidence> {
  const { kind, signal, client, put, onProgress, retries = 1 } = options;
  const mime = options.mime ?? fileMime(file);
  const total = file.size;
  const report = (phase: UploadPhase, loaded: number, ratio: number) =>
    onProgress?.({ phase, loaded, total, ratio: Math.min(1, Math.max(0, ratio)) });

  report("ticket", 0, 0);
  const ticket = await createEvidenceUpload({ kind, mime, size_bytes: total }, { signal, client });

  for (let attempt = 0; ; attempt += 1) {
    await putUploadBytes(ticket, file, {
      signal,
      put,
      onProgress: (loaded, size) =>
        report("upload", loaded, 0.02 + 0.93 * (size > 0 ? loaded / size : 1)),
    });
    report("complete", total, 0.95);
    try {
      const evidence = await completeEvidenceUpload(ticket.evidence.id, { signal, client });
      report("done", total, 1);
      return evidence;
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.is("upload_missing") && attempt < retries) continue;
      throw apiError;
    }
  }
}

export interface UploadEntry {
  file: UploadSource;
  kind: string;
  mime?: string;
}

export interface UploadManyOptions extends UploadCallOptions, Pick<PutBytesOptions, "put"> {
  concurrency?: number;
  onProgress?: (index: number, progress: UploadProgress) => void;
  onSettled?: (index: number, result: PromiseSettledResult<Evidence>) => void;
  retries?: number;
}

export async function uploadEvidenceFiles(
  entries: readonly UploadEntry[],
  options: UploadManyOptions = {},
): Promise<PromiseSettledResult<Evidence>[]> {
  const { concurrency = 3, onProgress, onSettled, ...rest } = options;
  const results: PromiseSettledResult<Evidence>[] = new Array(entries.length);
  let next = 0;

  async function worker() {
    while (next < entries.length) {
      const index = next;
      next += 1;
      const entry = entries[index];
      try {
        const value = await uploadEvidence(entry.file, {
          ...rest,
          kind: entry.kind,
          mime: entry.mime,
          onProgress: onProgress ? (p) => onProgress(index, p) : undefined,
        });
        results[index] = { status: "fulfilled", value };
      } catch (reason) {
        results[index] = { status: "rejected", reason: toApiError(reason) };
      }
      onSettled?.(index, results[index]);
    }
  }

  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, entries.length)) },
    worker,
  );
  await Promise.all(workers);
  return results;
}

export type Media = components["schemas"]["MediaOut"];

export async function uploadMedia(file: File): Promise<Media> {
  const ticket = await unwrap(
    api.POST("/api/v1/media/uploads", {
      body: { mime: file.type || "image/jpeg", size_bytes: file.size },
    }),
  );
  await putUploadBytes(
    {
      evidence: ticket.media,
      upload_url: ticket.upload_url,
      method: ticket.method,
      headers: ticket.headers,
      expires_in: ticket.expires_in,
    } as unknown as Parameters<typeof putUploadBytes>[0],
    file,
  );
  return unwrap(
    api.POST("/api/v1/media/{media_id}/complete", {
      params: { path: { media_id: ticket.media.id } },
    }),
  );
}
