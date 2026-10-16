/**
 * "Mes litiges" calls: the website's (web/api.ts, synced) plus "Ne plus suivre" on a followed
 * dispute (the drawing's action; the same call as the dispute page's "Suivi" toggle).
 */
import { api, unwrap, type components } from "@/lib/api";

export * from "./web/api";

export type Todo = components["schemas"]["TodoOut"];

/** What waits for me (`GET /me/todo`): the website reads it for the deadlines of the rows. */
export async function getTodo(signal?: AbortSignal): Promise<Todo[]> {
  return (await unwrap(api.GET("/api/v1/me/todo", { signal }))).items ?? [];
}

/** Stop following a public dispute: it leaves "Suivis" (idempotent). */
export async function unfollowDispute(caseNumber: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/public/disputes/{case_number}/follow", {
      params: { path: { case_number: caseNumber } },
    }),
  );
}
