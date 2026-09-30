/**
 * Public surface of the API layer. Features import from here (or from the area
 * files directly), never from openapi-fetch.
 */
export {
  api,
  createApiClient,
  serverApi,
  unwrap,
  unwrapOptional,
  defaultBaseUrl,
  serverApiOrigin,
  DEFAULT_API_ORIGIN,
  type ApiClient,
  type ApiClientOptions,
  type RawResult,
} from "./client";
export {
  ApiError,
  ApiErrorCode,
  REFRESHABLE_401_CODES,
  errorFromResponse,
  fallbackCode,
  isApiError,
  parseErrorEnvelope,
  toApiError,
  type ApiErrorInit,
  type ErrorEnvelope,
  type ErrorField,
  type KnownApiErrorCode,
} from "./errors";
export { refreshSession, type RefreshOptions, type TokenOut } from "./refresh";
export {
  TIERS,
  asTier,
  isTier,
  lookupPhone,
  lookupStore,
  type BuyerReport,
  type CarrierStats,
  type CommerceFacts,
  type DeliveryAgentReport,
  type LookupKind,
  type LookupOptions,
  type LookupResult,
  type PhoneLookup,
  type PhoneLookupOptions,
  type PhoneLookupPurpose,
  type PhotoExample,
  type PhotoFacts,
  type PhotoMatch,
  type SideFacts,
  type StoreFacts,
  type StoreLookup,
  type Tier,
} from "./lookup";
export {
  getCommunityReference,
  getReference,
  type CarrierRef,
  type ClaimTypeRef,
  type CommunityReference,
  type OutcomeRef,
  type PaymentMethodRef,
  type Reference,
  type ReferenceOptions,
} from "./reference";
export {
  getMe,
  loginWithPassword,
  logout,
  nicknameAvailable,
  passwordReset,
  passwordResetStart,
  passwordResetVerify,
  refresh,
  requestOtp,
  restoreSession,
  signInWithOtp,
  signup,
  signupStart,
  signupVerifyPhone,
  updateMe,
  verifyOtp,
  type AuthCallOptions,
  type Language,
  type Me,
  type MeUpdate,
  type NicknameAvailability,
  type OtpRequestResult,
  type ResetToken,
  type SignInResult,
  type SignupChallenge,
  type SignupForm,
  type SignupResult,
} from "./auth";
export {
  assistantAsk,
  assistantConversation,
  assistantFeedback,
  assistantHelpTopics,
  assistantLanguage,
  pageRoute,
  type AssistantAction,
  type AssistantAnswer,
  type AssistantAskOptions,
  type AssistantConversation,
  type AssistantFeedback,
  type AssistantLanguage,
  type AssistantMessage,
  type AssistantSource,
  type HelpTopic,
} from "./assistant";
export { checkHealth, checkLiveness, type Health, type HealthReport } from "./health";
export {
  devInbox,
  devLoginAs,
  devPersonas,
  type DevInboxOptions,
  type DevMessage,
  type DevPersona,
} from "./dev";
// Client only: `hooks.ts` is the `"use client"` boundary of this barrel. A server component
// may import the barrel (`serverApi`, `unwrap`, the helpers) but never calls these.
export {
  communityReferenceResource,
  moduleState,
  referenceResource,
  useCommunityReference,
  useMe,
  useReference,
  useResource,
  type ModuleState,
  type UseMeResult,
  type UseResourceResult,
} from "./hooks";
// Plain module (no React): keep it that way, see `__tests__/server-safe.test.ts`.
export { createResource, type Resource, type ResourceState, type ResourceStatus } from "./resource";
export type { components, operations, paths } from "./schema";
