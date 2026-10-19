import { ApiError, ApiErrorCode, toApiError } from "./errors";

export const OUTAGE_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 504]);
export const OUTAGE_STREAK = 2;

export interface OutageState {
  readonly error: ApiError | null;
}

const HEALTHY: OutageState = Object.freeze({ error: null });

let state: OutageState = HEALTHY;
let streak = 0;
const listeners = new Set<() => void>();

function set(next: OutageState): void {
  if (next === state) return;
  state = next;
  for (const l of listeners) l();
}

export const outage = {
  getSnapshot: (): OutageState => state,
  getServerSnapshot: (): OutageState => HEALTHY,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  failed(error: unknown): void {
    streak += 1;
    if (streak >= OUTAGE_STREAK) set({ error: toApiError(error) });
  },
  answered(): void {
    streak = 0;
    set(HEALTHY);
  },
  reset(): void {
    streak = 0;
    set(HEALTHY);
  },
};

type FetchLike = (input: Request) => Promise<Response>;

export function withOutageTracking(fetchImpl: FetchLike): FetchLike {
  return async (input) => {
    let response: Response;
    try {
      response = await fetchImpl(input);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) outage.failed(error);
      throw error;
    }
    if (OUTAGE_STATUSES.has(response.status)) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      outage.failed(
        new ApiError({
          status: response.status,
          code: response.status === 429 ? ApiErrorCode.rateLimited : "service_unavailable",
          message: `the API answered ${response.status}`,
          retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
        }),
      );
    } else {
      outage.answered();
    }
    return response;
  };
}
