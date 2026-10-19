import { api, unwrap, type components } from "@/lib/api";

export * from "./web/api";

export type Todo = components["schemas"]["TodoOut"];

export async function getTodo(signal?: AbortSignal): Promise<Todo[]> {
  return (await unwrap(api.GET("/api/v1/me/todo", { signal }))).items ?? [];
}
