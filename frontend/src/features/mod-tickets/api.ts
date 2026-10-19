import { api, unwrap, type components } from "@/lib/api";

type S = components["schemas"];

export type TicketRow = S["StaffTicketRowOut"];
export type TicketPage = S["StaffTicketPage"];
export type TicketCounts = S["StaffTicketCounts"];
export type Ticket = S["StaffTicketOut"];
export type Person = S["StaffPersonOut"];
export type StaffMember = S["StaffMemberOut"];
export type Proof = S["StaffProofOut"];
export type HistoryStep = S["StaffHistoryOut"];
export type ThreadMessage = S["TicketMessageOut"];
export type ReportedConversation = S["StaffConversationOut"];
export type ConversationMessage = S["StaffConversationMessageOut"];
export type TicketReference = S["TicketReferenceOut"];
export type StatusRef = S["TicketStatusRef"];
export type SubjectRef = S["TicketSubjectRef"];
export type Names = S["NamesOut"];

export interface QueueQuery {
  status: string | null;
  subject: string | null;
  assigned: "me" | "none" | null;
  cursor: string | null;
  limit: number;
}

export function listTickets(q: QueueQuery, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/admin/tickets", {
      params: {
        query: {
          status: q.status,
          subject: q.subject,
          assigned: q.assigned,
          cursor: q.cursor,
          limit: q.limit,
        },
      },
      signal,
    }),
  );
}

export function getTicket(id: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/admin/tickets/{ticket_id}", {
      params: { path: { ticket_id: id } },
      signal,
    }),
  );
}

export function answerTicket(id: string, body: string) {
  return unwrap(
    api.POST("/api/v1/admin/tickets/{ticket_id}/messages", {
      params: { path: { ticket_id: id } },
      body: { body },
    }),
  );
}

export function setTicketStatus(id: string, status: string, note: string | null) {
  return unwrap(
    api.POST("/api/v1/admin/tickets/{ticket_id}/status", {
      params: { path: { ticket_id: id } },
      body: { status, note },
    }),
  );
}

export function assignTicket(id: string, how: { assignee_id?: string; release?: boolean } = {}) {
  return unwrap(
    api.POST("/api/v1/admin/tickets/{ticket_id}/assign", {
      params: { path: { ticket_id: id } },
      body: how.assignee_id
        ? { assignee_id: how.assignee_id, release: false }
        : { release: how.release ?? false },
    }),
  );
}

export function listStaffMembers(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/admin/staff", { signal }));
}

export function ticketReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/tickets", { signal }));
}

export function removeConversationMessage(messageId: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/admin/conversations/messages/{message_id}/remove", {
      params: { path: { message_id: messageId } },
      body: { reason },
    }),
  );
}
