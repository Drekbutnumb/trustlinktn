// SYNCED FROM frontend/src/lib/api/uploads.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Presigned evidence upload (api map 2.4), fully typed from schema.d.ts:
 *
 *   1. `POST /evidence/uploads {kind, mime, size_bytes}` -> `{evidence, upload_url,
 *      method, headers, expires_in}` (15 min);
 *   2. `PUT upload_url` with exactly `headers` and the exact bytes, straight to
 *      storage, **no Authorization header** (a raw XHR so the per-file progress bar
 *      is real; never the API client, whose middleware adds the Bearer token);
 *   3. `POST /evidence/{id}/complete` -> `EvidenceOut` (`status: "uploaded"`,
 *      `processing_status: "pending"` until the worker is done);
 *   4. the caller passes `evidence.id` to `POST /claims`, entries, ratings,
 *      originals, the ownership screenshot. Each file is usable once, by its uploader.
 *
 * Errors (`ApiError.code`): step 1 `invalid_kind`, `invalid_file_type`,
 * `file_too_large`, `rate_limited` (60 / day / user); step 2 `upload_missing` (storage
 * refused or the network dropped: redo the PUT); step 3 `not_found`, `upload_missing`
 * (PUT never landed: `uploadEvidence` redoes step 2 once), `upload_mismatch` (size
 * differs), `invalid_file_type` (content does not match the mime), `evidence_rejected`.
 * Translate them by code (`errors.codes.*`).
 *
 * `kind` values come from `GET /reference` `evidence_kinds` (never a hard-coded
 * list); size limits from `reference.limits` (`checkEvidenceFile` pre-checks so the
 * user learns before the upload starts, the backend re-checks anyway).
 */
import { api, unwrap, type ApiClient } from "./client";
import { ApiError, toApiError } from "./errors";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type EvidenceUploadIn = Schemas["UploadIn"];
export type EvidenceUploadTicket = Schemas["UploadOut"];
export type Evidence = Schemas["EvidenceOut"];
/** `GET /reference` -> `limits` (`evidence_max_image_mb`, `evidence_max_video_mb`, `evidence_max_pdf_mb`...). */
export type ReferenceLimits = Schemas["ReferenceOut"]["limits"];

/** Codes a screen with an upload must handle (api map 2.4). */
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

/** Mime types the backend accepts, and the `limits` key that caps each (api map 2.4). */
export const EVIDENCE_MIME_LIMIT_KEY = {
  "image/jpeg": "evidence_max_image_mb",
  "image/png": "evidence_max_image_mb",
  "image/webp": "evidence_max_image_mb",
  "image/heic": "evidence_max_image_mb",
  "video/mp4": "evidence_max_video_mb",
  "video/quicktime": "evidence_max_video_mb",
  // what a browser's camera recorder writes (the proof locker's recorder; Chrome, Firefox)
  "video/webm": "evidence_max_video_mb",
  "application/pdf": "evidence_max_pdf_mb",
} as const satisfies Record<string, string>;

export type EvidenceMime = keyof typeof EVIDENCE_MIME_LIMIT_KEY;
export const EVIDENCE_MIMES = Object.keys(EVIDENCE_MIME_LIMIT_KEY) as EvidenceMime[];

export function isEvidenceMime(mime: string): mime is EvidenceMime {
  return mime in EVIDENCE_MIME_LIMIT_KEY;
}

/** `accept` attribute for a file input. */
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

/** A `File` or a `Blob` with an optional name (what a file input gives). */
export type UploadSource = Blob & { name?: string };

/**
 * The mime to declare: the browser's `file.type`, else a guess from the extension
 * (phones often give an empty type for `.heic` / `.mov`). Lower-cased.
 */
export function fileMime(file: UploadSource): string {
  const own = (file.type || "").toLowerCase().trim();
  if (own) return own === "image/heif" ? "image/heic" : own;
  const extension = (file.name ?? "").toLowerCase().split(".").pop() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "";
}

/** Bytes allowed for a mime, from `reference.limits`; `null` when the mime is not accepted or the limit is unknown. */
export function evidenceLimitBytes(
  mime: string,
  limits: ReferenceLimits | null | undefined,
): number | null {
  if (!isEvidenceMime(mime) || !limits) return null;
  const mb = limits[EVIDENCE_MIME_LIMIT_KEY[mime]];
  return typeof mb === "number" && mb > 0 ? Math.round(mb * 1024 * 1024) : null;
}

/**
 * Client-side pre-check before step 1 (the backend re-checks): returns an
 * `ApiError` with `invalid_file_type` (422) or `file_too_large` (422, `details`
 * hold `max_bytes` / `size_bytes` / `max_mb`), or `null` when the file may go.
 */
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

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

export interface UploadCallOptions {
  signal?: AbortSignal;
  /** Tests / server: a client other than the app one. */
  client?: ApiClient;
}

/** Step 1 (`createEvidenceUpload`): the evidence record + the presigned PUT. */
export function createEvidenceUpload(
  input: EvidenceUploadIn,
  options: UploadCallOptions = {},
): Promise<EvidenceUploadTicket> {
  const client = options.client ?? api;
  return unwrap(client.POST("/api/v1/evidence/uploads", { body: input, signal: options.signal }));
}

/** Step 3 (`completeEvidenceUpload`): the server checks the bytes and queues processing. */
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
  /** Exactly the ticket's headers (Content-Type...). Never an Authorization header. */
  headers: Readonly<Record<string, string>>;
  body: Blob;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

export interface PutResult {
  status: number;
  ok: boolean;
}

/** How the bytes reach storage; `xhrPut` in the browser (progress events), `fetchPut` elsewhere. */
export type PutTransport = (request: PutRequest) => Promise<PutResult>;

/** XHR: the only browser API with upload progress. No credentials, no extra headers. */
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

/** `fetch` fallback (no progress events): server code, tests, exotic browsers. */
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
    // Storage signs the request itself; a Bearer token must never travel to it.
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

/**
 * Step 2: the bytes to `upload_url`. Throws `ApiError` `upload_missing` (the same
 * remedy as the backend's code: redo the PUT) with `details.step = "put"` and the
 * storage status when it answered; `aborted` when the signal fired.
 */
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

/* ------------------------------------------------------------------ */
/* The whole flow                                                      */
/* ------------------------------------------------------------------ */

export type UploadPhase = "ticket" | "upload" | "complete" | "done";

export interface UploadProgress {
  phase: UploadPhase;
  /** Bytes sent to storage so far. */
  loaded: number;
  /** File size in bytes. */
  total: number;
  /** 0..1 over the whole flow (ticket 0, bytes up to 0.95, complete 0.95, done 1). */
  ratio: number;
}

export interface UploadEvidenceOptions extends UploadCallOptions, Pick<PutBytesOptions, "put"> {
  /** An evidence kind code from `reference.evidence_kinds` (`chat_screenshot`, `delivery_slip`...). */
  kind: string;
  /** Declared mime; default `fileMime(file)`. */
  mime?: string;
  onProgress?: (progress: UploadProgress) => void;
  /** Extra PUT + complete rounds when the server says the PUT never landed (default 1). */
  retries?: number;
}

/**
 * Steps 1 -> 2 -> 3 for one file, with progress. Resolves with the `EvidenceOut`
 * whose `id` goes into the claim / entry / rating. Throws an `ApiError` (codes above).
 *
 *   const evidence = await uploadEvidence(file, {
 *     kind: "chat_screenshot",
 *     onProgress: (p) => setProgress(p.ratio),
 *     signal: controller.signal,
 *   });
 */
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
      // The bytes did not reach storage after all: the ticket is still valid, PUT again.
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
  /** Files in flight at once (api map 2.4: "upload several files in parallel"; default 3). */
  concurrency?: number;
  onProgress?: (index: number, progress: UploadProgress) => void;
  /** Called as each file finishes (fulfilled or rejected). */
  onSettled?: (index: number, result: PromiseSettledResult<Evidence>) => void;
  retries?: number;
}

/**
 * Several files with a small pool; one failure does not stop the others. Results
 * keep the input order (`PromiseSettledResult`, like `Promise.allSettled`).
 */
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

/* ---- pictures (community posts and replies, store pictures, product photos) ---- */

export type Media = components["schemas"]["MediaOut"];

/**
 * A picture: `POST /media/uploads` (a ticket), the bytes PUT to storage, then
 * `POST /media/{id}/complete` (the automatic check runs: a visible number or face is proposed for
 * masking). The media id then goes where the picture belongs (a reply, a product, a logo).
 */
export async function uploadMedia(file: File): Promise<Media> {
  const ticket = await unwrap(
    api.POST("/api/v1/media/uploads", {
      body: { mime: file.type || "image/jpeg", size_bytes: file.size },
    }),
  );
  // The PUT helper takes an evidence ticket; a media ticket has the same parts (its `media`
  // stands in for `evidence`, which the helper names in its "upload_missing" error).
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
