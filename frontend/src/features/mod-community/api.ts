/**
 * Moderation › Communautés: every call of the section, through the typed client. The shapes are
 * the API's (`components["schemas"]`, re-exported from data.ts); nothing here is mocked.
 */
import { api, unwrap } from "@/lib/api";

import type {
  AnimateurRow,
  Community,
  ContentDecision,
  ContentSource,
  ContentStatus,
  ModItem,
  ModStats,
  Proposal,
  ProposalDecision,
  ProposalStatus,
  TargetFilter,
  TargetType,
  TextCheck,
} from "./data";

/* ---- reported posts and comments ---- */

export function listContent(
  filters: { status: ContentStatus; source: ContentSource; type: TargetFilter },
  cursor: string | null,
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/moderation/content", {
      params: {
        query: {
          status: filters.status,
          source: filters.source === "all" ? null : filters.source,
          target_type: filters.type === "all" ? null : filters.type,
          cursor,
          limit: 30,
        },
      },
      signal,
    }),
  );
}

export function contentStats(signal?: AbortSignal): Promise<ModStats> {
  return unwrap(api.GET("/api/v1/moderation/content/stats", { signal }));
}

export function getContent(type: TargetType, id: string, signal?: AbortSignal): Promise<ModItem> {
  return unwrap(
    api.GET("/api/v1/moderation/content/{target_type}/{target_id}", {
      params: { path: { target_type: type, target_id: id } },
      signal,
    }),
  );
}

export function decideContent(
  type: TargetType,
  id: string,
  body: { action: ContentDecision; reason: string | null; reason_code: string | null },
) {
  return unwrap(
    api.POST("/api/v1/moderation/content/{target_type}/{target_id}/decision", {
      params: { path: { target_type: type, target_id: id } },
      body,
    }),
  );
}

/** The publishing rules run on a text (phone numbers, label words, store mentions): the same
 * check as the composer's, read here as facts about the reported text. */
export function checkText(text: string, signal?: AbortSignal): Promise<TextCheck> {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

/* ---- community proposals (admin) ---- */

export function listProposals(status: ProposalStatus, cursor: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/admin/community-proposals", {
      params: { query: { status, cursor, limit: 30 } },
      signal,
    }),
  );
}

export function decideProposal(
  id: string,
  body: {
    decision: ProposalDecision;
    reason: string;
    slug?: string | null;
    category?: string | null;
  },
): Promise<Proposal> {
  return unwrap(
    api.POST("/api/v1/admin/community-proposals/{proposal_id}/decision", {
      params: { path: { proposal_id: id } },
      body,
    }),
  );
}

/* ---- communities and their animateurs (admin) ---- */

export function listCommunities(signal?: AbortSignal): Promise<Community[]> {
  return unwrap(
    api.GET("/api/v1/communities", { params: { query: { include_archived: true } }, signal }),
  );
}

export function listAnimateurs(communityId: string, signal?: AbortSignal): Promise<AnimateurRow[]> {
  return unwrap(
    api.GET("/api/v1/admin/communities/{community_id}/animateurs", {
      params: { path: { community_id: communityId } },
      signal,
    }),
  );
}

export function nameAnimateur(communityId: string, nickname: string): Promise<AnimateurRow> {
  return unwrap(
    api.POST("/api/v1/admin/communities/{community_id}/animateurs", {
      params: { path: { community_id: communityId } },
      body: { nickname },
    }),
  );
}

export function removeAnimateur(communityId: string, userId: string): Promise<void> {
  return unwrap(
    api.DELETE("/api/v1/admin/communities/{community_id}/animateurs/{user_id}", {
      params: { path: { community_id: communityId, user_id: userId } },
    }),
  ).then(() => undefined);
}

export function archiveCommunity(slug: string, reason: string | null): Promise<Community> {
  return unwrap(
    api.PUT("/api/v1/communities/{slug}/archived", {
      params: { path: { slug } },
      body: { reason },
    }),
  );
}

export function unarchiveCommunity(slug: string): Promise<Community> {
  return unwrap(api.DELETE("/api/v1/communities/{slug}/archived", { params: { path: { slug } } }));
}
