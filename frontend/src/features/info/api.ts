import { api, unwrap } from "@/lib/api";

export function getTransparency(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/transparency", { signal }));
}
