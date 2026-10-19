import { api, unwrap } from "@/lib/api";
import { uploadEvidence } from "@/lib/api/uploads";

export const getSettings = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/settings", { signal }));
export type Settings = Awaited<ReturnType<typeof getSettings>>;

export const saveSettings = (body: {
  full_name?: string;
  language?: "fr" | "ar" | "en";
  nickname?: string;
}) => unwrap(api.PATCH("/api/v1/me/settings", { body }));

export const startEmailChange = (email: string) =>
  unwrap(api.POST("/api/v1/me/email/change", { body: { email } }));

export const confirmEmail = (body: { token: string } | { code: string }) =>
  unwrap(api.POST("/api/v1/me/email/confirm", { body: body as never }));

export const startPhoneChange = (phone: string) =>
  unwrap(api.POST("/api/v1/me/phone/change/start", { body: { phone } }));
export const verifyPhoneChange = (challenge_id: string, code: string) =>
  unwrap(api.POST("/api/v1/me/phone/change/verify", { body: { challenge_id, code } }));

export const changePassword = (current: string, next: string) =>
  unwrap(api.POST("/api/v1/me/password", { body: { current, new: next } }));

export const listSessions = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/sessions", { signal }));
export type SessionRow = Awaited<ReturnType<typeof listSessions>>["items"][number];
export const revokeSession = (id: string) =>
  unwrap(api.DELETE("/api/v1/me/sessions/{session_id}", { params: { path: { session_id: id } } }));
export const revokeOthers = () => unwrap(api.POST("/api/v1/me/sessions/revoke-others"));
export const saveSecurity = (alert_new_sign_in: boolean) =>
  unwrap(api.PUT("/api/v1/me/security", { body: { alert_new_sign_in } }));

export const getNotifications = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/notification-settings", { signal }));
export type NotificationSettings = Awaited<ReturnType<typeof getNotifications>>;
export const saveNotifications = (body: {
  groups?: Record<string, Partial<Record<"app" | "whatsapp" | "email" | "push", boolean>>>;
  quiet_hours?: { start: number; end: number } | null;
}) => unwrap(api.PUT("/api/v1/me/notification-settings", { body }));

export const listAddresses = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/addresses", { signal }));
export type Addresses = Awaited<ReturnType<typeof listAddresses>>;
export const addAddress = (body: {
  label?: string;
  governorate_code: string;
  city?: string;
  address: string;
  recipient: string;
  phone2?: string;
  note?: string;
}) => unwrap(api.POST("/api/v1/me/addresses", { body: { is_default: false, ...body } }));
export const updateAddress = (
  id: string,
  body: {
    label?: string | null;
    governorate_code?: string;
    city?: string | null;
    address?: string;
    recipient?: string;
    phone2?: string | null;
  },
) =>
  unwrap(
    api.PATCH("/api/v1/me/addresses/{address_id}", {
      params: { path: { address_id: id } },
      body,
    }),
  );
export const removeAddress = (id: string) =>
  unwrap(api.DELETE("/api/v1/me/addresses/{address_id}", { params: { path: { address_id: id } } }));
export const makeDefault = (id: string) =>
  unwrap(
    api.POST("/api/v1/me/addresses/{address_id}/default", { params: { path: { address_id: id } } }),
  );
export const saveDeliveryNote = (note: string | null) =>
  unwrap(api.PUT("/api/v1/me/delivery-note", { body: { note } }));

export const myTickets = (signal?: AbortSignal, cursor?: string | null) =>
  unwrap(
    api.GET("/api/v1/me/tickets", {
      params: { query: cursor ? { cursor } : {} },
      signal,
    }),
  );
export type TicketRow = Awaited<ReturnType<typeof myTickets>>["items"][number];
export const myTicket = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/tickets/{ticket_id}", { params: { path: { ticket_id: id } }, signal }),
  );
export const writeOnTicket = (id: string, body: string) =>
  unwrap(
    api.POST("/api/v1/me/tickets/{ticket_id}/messages", {
      params: { path: { ticket_id: id } },
      body: { body },
    }),
  );
export const readTicket = (id: string) =>
  unwrap(api.POST("/api/v1/me/tickets/{ticket_id}/read", { params: { path: { ticket_id: id } } }));

export const helpTopics = (lang: "fr" | "ar" | "en", signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/ai/help/topics", { params: { query: { lang } }, signal }));
export type HelpTopic = Awaited<ReturnType<typeof helpTopics>>[number];

export const myProfile = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/profile", { signal }));
export const saveProfileSwitches = (switches: {
  show_finished_orders?: boolean;
  show_governorate?: boolean;
}) => unwrap(api.PATCH("/api/v1/me/profile", { body: { switches } }));

export const storeReference = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/reference/stores", { signal }));

export const listHidden = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/hidden-accounts", { signal }));
export type HiddenAccounts = Awaited<ReturnType<typeof listHidden>>;
export const hideAccount = (nickname: string) =>
  unwrap(api.POST("/api/v1/me/hidden-accounts", { body: { nickname } }));
export const unhideAccount = (nickname: string) =>
  unwrap(api.DELETE("/api/v1/me/hidden-accounts/{nickname}", { params: { path: { nickname } } }));

export const getExport = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/data-export", { signal }));
export type DataExport = Awaited<ReturnType<typeof getExport>>;
export const askExport = () => unwrap(api.POST("/api/v1/me/data-export"));

export const askDeletion = (nickname: string, password: string) =>
  unwrap(api.POST("/api/v1/me/deletion", { body: { nickname, password } }));

export const getStoreSettings = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/settings", { signal }));
export type StoreSettings = Awaited<ReturnType<typeof getStoreSettings>>;
export const saveStoreSettings = (body: {
  show_phone_without_click?: boolean;
  public_questions?: boolean;
  daily_summary?: boolean;
  pickup?: boolean;
  own_delivery?: boolean;
}) => unwrap(api.PATCH("/api/v1/me/store/settings", { body }));
export const pauseStore = () => unwrap(api.POST("/api/v1/me/store/pause"));
export const resumeStore = () => unwrap(api.POST("/api/v1/me/store/resume"));
export const startStoreClose = () => unwrap(api.POST("/api/v1/me/store/close/start"));
export const closeStore = (challenge_id: string, code: string, name: string) =>
  unwrap(api.POST("/api/v1/me/store/close", { body: { challenge_id, code, name } }));
export const reopenStore = () => unwrap(api.POST("/api/v1/me/store/reopen"));

export const verifySignupEmail = (code: string) =>
  unwrap(api.POST("/api/v1/auth/email/verify-code", { body: { code } }));
export const resendSignupEmail = () => unwrap(api.POST("/api/v1/auth/email/resend"));

export const recordViews = (cursor?: string | null, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/record/views", {
      params: { query: cursor ? { cursor } : {} },
      signal,
    }),
  );
export type RecordViews = Awaited<ReturnType<typeof recordViews>>;

export const mySanctions = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/sanctions", { signal }));
export type MySanction = Awaited<ReturnType<typeof mySanctions>>[number];

export const myAppeals = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/appeals", { signal }));
export type MyAppeal = Awaited<ReturnType<typeof myAppeals>>[number];

export const fileAppeal = (
  target_type: "sanction" | "ownership_rejection",
  target_id: string,
  text: string,
) => unwrap(api.POST("/api/v1/appeals", { body: { target_type, target_id, text } }));

export const myStores = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/stores/mine", { signal }));
export type MyStore = Awaited<ReturnType<typeof myStores>>[number];

export const myVerifications = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/ownership-challenges", { signal }));
export type MyVerification = Awaited<ReturnType<typeof myVerifications>>[number];

export const startOwnership = (url: string) =>
  unwrap(api.POST("/api/v1/stores/ownership", { body: { url } }));
export type Ownership = Awaited<ReturnType<typeof startOwnership>>["challenge"];

export const checkOwnership = (id: string) =>
  unwrap(
    api.POST("/api/v1/stores/ownership/{challenge_id}/check", {
      params: { path: { challenge_id: id } },
    }),
  );
export const readOwnership = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/stores/ownership/{challenge_id}", {
      params: { path: { challenge_id: id } },
      signal,
    }),
  );

export async function sendOwnershipScreenshot(id: string, file: File) {
  const evidence = await uploadEvidence(file, { kind: "profile_screenshot" });
  return unwrap(
    api.POST("/api/v1/stores/ownership/{challenge_id}/screenshot", {
      params: { path: { challenge_id: id } },
      body: { evidence_id: evidence.id },
    }),
  );
}

export const removeBusinessPhone = (profileId: string) =>
  unwrap(
    api.DELETE("/api/v1/stores/{profile_id}/business-phone", {
      params: { path: { profile_id: profileId } },
    }),
  );
