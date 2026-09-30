// @vitest-environment node
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import { createAuthStore } from "../../auth/session";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import type { components } from "../schema";
import {
  checkEvidenceFile,
  completeEvidenceUpload,
  createEvidenceUpload,
  EVIDENCE_ACCEPT,
  evidenceLimitBytes,
  fetchPut,
  fileMime,
  putUploadBytes,
  uploadEvidence,
  uploadEvidenceFiles,
  xhrPut,
  type Evidence,
  type EvidenceUploadTicket,
  type PutRequest,
  type PutTransport,
  type UploadProgress,
} from "../uploads";
import { envelope, json, routedFetch } from "./helpers";

const BASE = "http://api.test";
const STORAGE_URL = "http://storage.test/evidence/ev1?X-Amz-Signature=abc";

const EVIDENCE: Evidence = {
  id: "ev1",
  kind: "chat_screenshot",
  mime: "image/png",
  size_bytes: 100,
  status: "pending",
  strength_level: 1,
  reused_elsewhere: false,
  uploaded_at: null,
  processing_status: "pending",
  viewable: true,
  shared_with_other_party: false,
};

const TICKET: EvidenceUploadTicket = {
  evidence: EVIDENCE,
  upload_url: STORAGE_URL,
  method: "PUT",
  headers: { "Content-Type": "image/png" },
  expires_in: 900,
};

const UPLOADED: Evidence = { ...EVIDENCE, status: "uploaded", uploaded_at: "2026-09-30T10:00:00Z" };

function pngFile(size = 100, name = "chat.png"): File {
  return new File([new Uint8Array(size)], name, { type: "image/png" });
}

function makeClient(routes: Parameters<typeof routedFetch>[0]) {
  const net = routedFetch(routes);
  const store = createAuthStore({ channel: false });
  store.setToken("tok");
  const client = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });
  return { net, client };
}

/** A fake storage: records the PUT, reports progress in two steps, answers `status`. */
function fakePut(status = 200) {
  const requests: PutRequest[] = [];
  const put = vi.fn<PutTransport>(async (request) => {
    requests.push(request);
    request.onProgress?.(50, request.body.size);
    request.onProgress?.(request.body.size, request.body.size);
    return { status, ok: status >= 200 && status < 300 };
  });
  return { put, requests };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadEvidence (api map 2.4)", () => {
  it("asks for a ticket, PUTs the exact bytes with the ticket headers and no Authorization, then completes", async () => {
    const { net, client } = makeClient({
      "/api/v1/evidence/uploads": () => json(200, TICKET),
      "/api/v1/evidence/ev1/complete": () => json(200, UPLOADED),
    });
    const storage = fakePut();
    const progress: UploadProgress[] = [];
    const file = pngFile(100);

    const evidence = await uploadEvidence(file, {
      kind: "chat_screenshot",
      client,
      put: storage.put,
      onProgress: (p) => progress.push(p),
    });

    expectTypeOf(evidence).toEqualTypeOf<components["schemas"]["EvidenceOut"]>();
    expect(evidence.id).toBe("ev1");
    expect(evidence.status).toBe("uploaded");

    // Step 1: the ticket request carries kind / mime / exact size, through the API client (Bearer).
    const ticket = net.callsTo("/api/v1/evidence/uploads")[0];
    expect(ticket.method).toBe("POST");
    expect(ticket.headers.get("authorization")).toBe("Bearer tok");
    await expect(ticket.json()).resolves.toEqual({
      kind: "chat_screenshot",
      mime: "image/png",
      size_bytes: 100,
    });

    // Step 2: straight to storage, exactly the ticket's headers, never a token.
    expect(storage.put).toHaveBeenCalledTimes(1);
    const put = storage.requests[0];
    expect(put.url).toBe(STORAGE_URL);
    expect(put.method).toBe("PUT");
    expect(put.headers).toEqual({ "Content-Type": "image/png" });
    expect(Object.keys(put.headers).map((k) => k.toLowerCase())).not.toContain("authorization");
    expect(put.body).toBe(file);
    expect(put.body.size).toBe(100);

    // Step 3: complete, after the PUT.
    const complete = net.callsTo("/api/v1/evidence/ev1/complete");
    expect(complete).toHaveLength(1);
    expect(complete[0].method).toBe("POST");

    // Progress: ticket -> upload (monotonic) -> complete -> done.
    expect(progress.map((p) => p.phase)).toEqual([
      "ticket",
      "upload",
      "upload",
      "complete",
      "done",
    ]);
    expect(progress[0].ratio).toBe(0);
    expect(progress[1].ratio).toBeGreaterThan(0);
    expect(progress[2].ratio).toBeGreaterThan(progress[1].ratio);
    expect(progress[2].ratio).toBeLessThan(1);
    expect(progress.at(-1)).toMatchObject({ phase: "done", loaded: 100, total: 100, ratio: 1 });
  });

  it("strips a stray Authorization header a ticket could carry", async () => {
    const storage = fakePut();
    await putUploadBytes(
      { ...TICKET, headers: { "Content-Type": "image/png", Authorization: "Bearer leak" } },
      pngFile(),
      { put: storage.put },
    );
    expect(storage.requests[0].headers).toEqual({ "Content-Type": "image/png" });
  });

  it("fails before any PUT when the ticket is refused (invalid_kind / file_too_large / rate_limited)", async () => {
    for (const [status, code] of [
      [422, "invalid_kind"],
      [422, "file_too_large"],
      [429, "rate_limited"],
    ] as const) {
      const { net, client } = makeClient({
        "/api/v1/evidence/uploads": () => envelope(status, code, { retry_after_seconds: 30 }),
      });
      const storage = fakePut();
      const promise = uploadEvidence(pngFile(), { kind: "x", client, put: storage.put });
      await expect(promise).rejects.toBeInstanceOf(ApiError);
      await promise.catch((e: ApiError) => {
        expect(e.code).toBe(code);
        expect(e.status).toBe(status);
      });
      expect(storage.put).not.toHaveBeenCalled();
      expect(net.callsTo("/api/v1/evidence/ev1/complete")).toHaveLength(0);
    }
  });

  it("turns a storage refusal into upload_missing and never calls complete", async () => {
    const { net, client } = makeClient({
      "/api/v1/evidence/uploads": () => json(200, TICKET),
      "/api/v1/evidence/ev1/complete": () => json(200, UPLOADED),
    });
    const storage = fakePut(403);
    const promise = uploadEvidence(pngFile(), {
      kind: "chat_screenshot",
      client,
      put: storage.put,
    });
    await expect(promise).rejects.toMatchObject({
      code: "upload_missing",
      status: 403,
      details: { step: "put", storage_status: 403, evidence_id: "ev1" },
    });
    expect(net.callsTo("/api/v1/evidence/ev1/complete")).toHaveLength(0);
  });

  it("wraps a network failure during the PUT into upload_missing (status 0) and keeps aborts as aborted", async () => {
    const failing: PutTransport = async () => {
      throw new TypeError("network down");
    };
    await expect(putUploadBytes(TICKET, pngFile(), { put: failing })).rejects.toMatchObject({
      code: "upload_missing",
      status: 0,
      details: { step: "put" },
    });

    const aborting: PutTransport = async () => {
      throw new DOMException("upload aborted", "AbortError");
    };
    await expect(putUploadBytes(TICKET, pngFile(), { put: aborting })).rejects.toMatchObject({
      code: "aborted",
    });
  });

  it("redoes the PUT once when complete says upload_missing, then gives up", async () => {
    const { net, client } = makeClient({
      "/api/v1/evidence/uploads": () => json(200, TICKET),
      "/api/v1/evidence/ev1/complete": (_request, hit) =>
        hit === 1 ? envelope(400, "upload_missing") : json(200, UPLOADED),
    });
    const storage = fakePut();
    const evidence = await uploadEvidence(pngFile(), {
      kind: "chat_screenshot",
      client,
      put: storage.put,
    });
    expect(evidence.status).toBe("uploaded");
    expect(storage.put).toHaveBeenCalledTimes(2);
    expect(net.callsTo("/api/v1/evidence/ev1/complete")).toHaveLength(2);
    expect(net.callsTo("/api/v1/evidence/uploads")).toHaveLength(1);

    const always = makeClient({
      "/api/v1/evidence/uploads": () => json(200, TICKET),
      "/api/v1/evidence/ev1/complete": () => envelope(400, "upload_missing"),
    });
    const storage2 = fakePut();
    await expect(
      uploadEvidence(pngFile(), {
        kind: "chat_screenshot",
        client: always.client,
        put: storage2.put,
      }),
    ).rejects.toMatchObject({ code: "upload_missing", status: 400 });
    expect(storage2.put).toHaveBeenCalledTimes(2);
  });

  it("propagates the complete step's other errors (upload_mismatch, invalid_file_type, evidence_rejected)", async () => {
    for (const [status, code] of [
      [422, "upload_mismatch"],
      [422, "invalid_file_type"],
      [400, "evidence_rejected"],
    ] as const) {
      const { client } = makeClient({
        "/api/v1/evidence/uploads": () => json(200, TICKET),
        "/api/v1/evidence/ev1/complete": () => envelope(status, code),
      });
      const storage = fakePut();
      await expect(
        uploadEvidence(pngFile(), { kind: "chat_screenshot", client, put: storage.put }),
      ).rejects.toMatchObject({ code, status });
      expect(storage.put).toHaveBeenCalledTimes(1);
    }
  });

  it("exposes the single steps with the schema types", async () => {
    const { client } = makeClient({
      "/api/v1/evidence/uploads": () => json(200, TICKET),
      "/api/v1/evidence/ev1/complete": () => json(200, UPLOADED),
    });
    const ticket = await createEvidenceUpload(
      { kind: "delivery_slip", mime: "application/pdf", size_bytes: 10 },
      { client },
    );
    expectTypeOf(ticket).toEqualTypeOf<components["schemas"]["UploadOut"]>();
    expect(ticket.upload_url).toBe(STORAGE_URL);
    const done = await completeEvidenceUpload(ticket.evidence.id, { client });
    expect(done.status).toBe("uploaded");
  });
});

describe("uploadEvidenceFiles", () => {
  it("uploads in parallel with a pool, keeps the order and isolates failures", async () => {
    let inFlight = 0;
    let peak = 0;
    const { client } = makeClient({
      "/api/v1/evidence/uploads": async (request) => {
        const body = (await request.json()) as { kind: string };
        if (body.kind === "bad") return envelope(422, "invalid_kind");
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight -= 1;
        return json(200, TICKET);
      },
      "/api/v1/evidence/ev1/complete": () => json(200, UPLOADED),
    });
    const storage = fakePut();
    const settled: number[] = [];
    const results = await uploadEvidenceFiles(
      [
        { file: pngFile(1), kind: "chat_screenshot" },
        { file: pngFile(2), kind: "bad" },
        { file: pngFile(3), kind: "chat_screenshot" },
        { file: pngFile(4), kind: "chat_screenshot" },
      ],
      { client, put: storage.put, concurrency: 2, onSettled: (i) => settled.push(i) },
    );
    expect(results.map((r) => r.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
    ]);
    expect((results[1] as PromiseRejectedResult).reason).toMatchObject({ code: "invalid_kind" });
    expect(settled.sort()).toEqual([0, 1, 2, 3]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(storage.put).toHaveBeenCalledTimes(3);
  });
});

describe("client-side checks", () => {
  const limits = { evidence_max_image_mb: 15, evidence_max_video_mb: 200, evidence_max_pdf_mb: 10 };

  it("reads the mime from the file, else from the extension (heic / mov from phones)", () => {
    expect(fileMime(pngFile())).toBe("image/png");
    expect(fileMime(new File([""], "IMG_1.HEIC", { type: "" }))).toBe("image/heic");
    expect(fileMime(new File([""], "clip.mov", { type: "" }))).toBe("video/quicktime");
    expect(fileMime(new File([""], "photo.heif", { type: "image/heif" }))).toBe("image/heic");
    expect(fileMime(new File([""], "notes.txt", { type: "" }))).toBe("");
    expect(EVIDENCE_ACCEPT).toContain("image/jpeg");
    expect(EVIDENCE_ACCEPT).toContain(".heic");
  });

  it("maps each mime to its reference limit", () => {
    expect(evidenceLimitBytes("image/jpeg", limits)).toBe(15 * 1024 * 1024);
    expect(evidenceLimitBytes("video/quicktime", limits)).toBe(200 * 1024 * 1024);
    expect(evidenceLimitBytes("application/pdf", limits)).toBe(10 * 1024 * 1024);
    expect(evidenceLimitBytes("text/plain", limits)).toBeNull();
    expect(evidenceLimitBytes("image/png", null)).toBeNull();
    expect(evidenceLimitBytes("image/png", {})).toBeNull();
  });

  it("refuses unknown types and oversized files with the backend's codes, accepts the rest", () => {
    expect(
      checkEvidenceFile(new File([""], "a.txt", { type: "text/plain" }), limits),
    ).toMatchObject({
      code: "invalid_file_type",
      status: 422,
    });
    const big = new File([new Uint8Array(11 * 1024 * 1024)], "big.pdf", {
      type: "application/pdf",
    });
    expect(checkEvidenceFile(big, limits)).toMatchObject({
      code: "file_too_large",
      details: { max_bytes: 10 * 1024 * 1024, max_mb: 10 },
    });
    expect(checkEvidenceFile(pngFile(1000), limits)).toBeNull();
    // Unknown limits: only the type is checked (the backend decides the size).
    expect(checkEvidenceFile(big, null)).toBeNull();
  });
});

describe("transports", () => {
  it("xhrPut sends the body with the headers, no credentials, and reports upload progress", async () => {
    const sent: {
      method: string;
      url: string;
      headers: Record<string, string>;
      body: unknown;
      withCredentials: boolean;
    }[] = [];
    class FakeXHR {
      static instances: FakeXHR[] = [];
      status = 0;
      withCredentials = true;
      upload = {
        onprogress: null as
          ((e: { loaded: number; total: number; lengthComputable: boolean }) => void) | null,
      };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onabort: (() => void) | null = null;
      private method = "";
      private url = "";
      private headers: Record<string, string> = {};
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
        FakeXHR.instances.push(this);
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      send(body: unknown) {
        sent.push({
          method: this.method,
          url: this.url,
          headers: this.headers,
          body,
          withCredentials: this.withCredentials,
        });
        this.upload.onprogress?.({ loaded: 40, total: 100, lengthComputable: true });
        this.status = 200;
        this.onload?.();
      }
      abort() {
        this.onabort?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXHR);

    const progress: [number, number][] = [];
    const body = pngFile(100);
    const result = await xhrPut({
      url: STORAGE_URL,
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body,
      onProgress: (loaded, total) => progress.push([loaded, total]),
    });

    expect(result).toEqual({ status: 200, ok: true });
    expect(sent[0]).toMatchObject({
      method: "PUT",
      url: STORAGE_URL,
      headers: { "Content-Type": "image/png" },
      withCredentials: false,
    });
    expect(sent[0].body).toBe(body);
    expect(progress).toEqual([
      [40, 100],
      [100, 100],
    ]);
  });

  it("xhrPut rejects with an AbortError when the signal fires", async () => {
    class HangingXHR {
      status = 0;
      withCredentials = true;
      upload = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      send() {}
      abort() {
        this.onabort?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", HangingXHR);
    const controller = new AbortController();
    const promise = xhrPut({
      url: STORAGE_URL,
      method: "PUT",
      headers: {},
      body: pngFile(),
      signal: controller.signal,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });

  it("fetchPut uses fetch with credentials omitted and the exact headers", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = pngFile();
    const result = await fetchPut({
      url: STORAGE_URL,
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body,
    });
    expect(result).toEqual({ status: 200, ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(STORAGE_URL);
    expect(init).toMatchObject({
      method: "PUT",
      credentials: "omit",
      headers: { "Content-Type": "image/png" },
    });
    expect(init.body).toBe(body);
  });
});
