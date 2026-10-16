/**
 * The communities' new parts with the app's words (the website's FeedCard / composer tests, on the
 * phone): a feed card's "…" sheet for a reader ("Pas intéressé" and its "Annuler") and for its author
 * ("Supprimer", asked first), a shared dispute with the poster's role, the "modifié" mark, a store
 * mention; the composer's store mode ("Publier en tant que …", what is left today) and a "Litige"
 * link that is not hers; her communities then "À découvrir" in one row, the feed's "Filtrer" sheet
 * and the chips of what is on.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as communitiesApi from "../api";
import type { Community, PostCard as Post } from "../api";
import { ComposerSheet } from "../components/ComposerSheet";
import { ActiveFilters, FilterSheet } from "../components/FeedFilters";
import { PostCard } from "../components/PostCard";
import { CommunitiesRow } from "../components/SideParts";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("../api", () => ({
  reactToPost: jest.fn(),
  report: jest.fn(),
  setPostNotInterested: jest.fn(),
  explainPost: jest.fn(),
  pinPost: jest.fn(),
  hidePostAsAnimateur: jest.fn(),
  deletePost: jest.fn(),
  undoHidePost: jest.fn(),
  getCommunityReference: jest.fn(),
  checkText: jest.fn(),
  getPostingLimits: jest.fn(),
  createPost: jest.fn(),
  draftCaption: jest.fn(),
  getComposerHints: jest.fn(),
  getMyDisputes: jest.fn(),
  getMyStore: jest.fn(),
  getPostTargets: jest.fn(),
  getSharedPreview: jest.fn(),
  maskPicture: jest.fn(),
  uploadPicture: jest.fn(),
  claimDraftFrom: jest.fn(),
  storeSlugOf: jest.fn(),
  getMyCommunities: jest.fn(),
  getSuggestedCommunities: jest.fn(),
  followCommunity: jest.fn(),
}));

type Fn = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const api = communitiesApi as unknown as Record<string, Fn>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode, user: Partial<AuthUser> = {}) {
  const store = createAuthStore({ channel: false });
  store.setSession({
    accessToken: "t",
    user: { id: "u1", nickname: "amira", verified_store: false, ...user } as AuthUser,
  });
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(
      ThemeProvider,
      null,
      createElement(
        I18nProvider,
        null,
        createElement(
          AuthContext.Provider,
          { value: store },
          createElement(ToastProvider, null, children),
        ),
      ),
    ),
  );
}

function post(extra: Partial<Post> = {}): Post {
  return {
    id: "p1",
    community: { id: "c1", slug: "mode", name: "Mode" },
    kind: "question",
    title: "Quelqu'un a déjà commandé chez Chic Store ?",
    body_preview: "Je voudrais savoir le délai.",
    author: { kind: "user", display_name: "lina", user_id: "u2" },
    media: [],
    media_count: 0,
    price: null,
    currency: "TND",
    language: null,
    mentions: [],
    counts: { comments: 0, upvotes: 0, saves: 0, shares: 0 },
    viewer: {
      upvoted: false,
      helpful: false,
      saved: false,
      shared: false,
      is_author: false,
      reported: false,
      following: false,
    },
    has_accepted_answer: false,
    shared_dispute: null,
    shared_product: null,
    pinned: false,
    created_at: new Date().toISOString(),
    edited_at: null,
    last_activity_at: new Date().toISOString(),
    status: "visible",
    ...extra,
  } as unknown as Post;
}

beforeEach(() => {
  for (const fn of Object.values(api)) if (typeof fn?.mockReset === "function") fn.mockReset();
  api.getCommunityReference.mockResolvedValue(null);
  api.getPostingLimits.mockResolvedValue({
    can_post: true,
    can_comment: true,
    can_react: true,
    reason: null,
    paused_until: null,
    new_account: false,
    new_account_until: null,
    actions: [
      { action: "post", per_day: 5, used_day: 2, allowed: true, retry_after_seconds: null },
    ],
  });
  api.setPostNotInterested.mockResolvedValue(undefined);
  api.deletePost.mockResolvedValue(undefined);
  api.checkText.mockResolvedValue({ allowed: true, spans: [], label_words: [] });
});

describe("a feed card's menu", () => {
  it("lets a reader say 'Pas intéressé', then take it back", async () => {
    await render(app(createElement(PostCard, { post: post(), now: new Date(), signedIn: true })));
    await fireEvent.press(screen.getByTestId("post-card-menu"));
    expect(screen.getByText("Signaler")).toBeTruthy();
    expect(screen.getByText("Pourquoi je vois ça")).toBeTruthy();
    expect(screen.queryByText("Supprimer")).toBeNull();
    await fireEvent.press(screen.getByTestId("post-not-interested"));
    expect(screen.getByText("Cette publication ne s'affichera plus dans votre fil.")).toBeTruthy();
    expect(api.setPostNotInterested).toHaveBeenCalledWith("p1", true);
    await fireEvent.press(screen.getByTestId("post-card-undo"));
    await waitFor(() => expect(api.setPostNotInterested).toHaveBeenCalledWith("p1", false));
    expect(screen.getByTestId("post-card")).toBeTruthy();
  });

  it("lets its author edit or delete it, asked first", async () => {
    const mine = post({
      viewer: { ...post().viewer, is_author: true },
      edited_at: new Date().toISOString(),
    });
    await render(app(createElement(PostCard, { post: mine, now: new Date(), signedIn: true })));
    expect(screen.getByTestId("edited-mark")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("post-card-menu"));
    expect(screen.getByText("Modifier")).toBeTruthy();
    expect(screen.queryByText("Signaler")).toBeNull();
    await fireEvent.press(screen.getByText("Supprimer"));
    expect(
      screen.getByText(
        "Supprimer cette publication ? Elle disparaît pour tout le monde, ses réponses avec elle.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("post-card-delete-confirm"));
    await waitFor(() => expect(screen.getByTestId("post-card-deleted")).toBeTruthy());
    expect(api.deletePost).toHaveBeenCalledWith("p1");
  });

  it("shows a shared dispute with the poster's role, and a cited store as a fact card", async () => {
    const shared = post({
      kind: "shared_dispute",
      title: "",
      shared_dispute: {
        available: true,
        poster_role: "reporter",
        card: {
          case_number: "TL-2026-0143",
          title: { text: "Colis jamais reçu", masks: [] },
          respondent: { kind: "store", name: "Chic Store" },
          public_state: "verified",
          claimant_side: { entries: 2, proofs: 3 },
          respondent_side: { entries: 1, proofs: 0 },
        },
      } as unknown as Post["shared_dispute"],
      mentions: [
        {
          profile_id: "s1",
          platform: "facebook",
          handle: "chicstore",
          url: "https://facebook.com/chicstore",
          verified: true,
          verification_kind: "social",
        },
      ],
    });
    await render(app(createElement(PostCard, { post: shared, now: new Date(), signedIn: false })));
    expect(screen.getByTestId("post-card-role")).toBeTruthy();
    expect(screen.getByText("partie au litige · acheteur")).toBeTruthy();
    expect(screen.getByTestId("shared-dispute")).toBeTruthy();
    expect(screen.getByText("TL-2026-0143")).toBeTruthy();
    expect(screen.getByText("@chicstore")).toBeTruthy();
    expect(screen.getByText("facebook · propriétaire vérifié")).toBeTruthy();
    // no menu for a guest
    expect(screen.queryByTestId("post-card-menu")).toBeNull();
  });
});

const communities = [
  { slug: "mode", name: "Mode", archived: false },
  { slug: "maison", name: "Maison", archived: false },
] as unknown as Community[];

function composer(link: { mode: "store" | "dispute"; caseNumber: string | null } | null) {
  return createElement(ComposerSheet, {
    open: true,
    onClose: () => undefined,
    communities,
    initial: null,
    shareId: null,
    onShareRemoved: () => undefined,
    link,
    onLinkUsed: () => undefined,
    onPosted: () => undefined,
  });
}

describe("the composer", () => {
  it("writes as the verified store, in its category communities, with what is left today", async () => {
    api.getMyStore.mockResolvedValue({ profileId: "s1", name: "Chic Store" });
    api.getPostTargets.mockResolvedValue([
      {
        community: { id: "c2", slug: "maison", name: "Maison" },
        product_category_code: "home",
        category: {},
        posted_today: 1,
        remaining_today: 2,
      },
    ]);
    await render(app(composer({ mode: "store", caseNumber: null }), { verified_store: true }));
    await waitFor(() => expect(screen.getByTestId("compose-as-store")).toBeTruthy());
    expect(
      screen.getByText("Partages de produits restants aujourd'hui dans #Maison : 2 sur 3."),
    ).toBeTruthy();
    expect(screen.queryByText("#Mode")).toBeNull();
    expect(screen.getByTestId("compose-price")).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByText("Il vous reste 3 publications aujourd'hui")).toBeTruthy(),
    );
  });

  it("falls back to a question for someone without a verified store", async () => {
    await render(app(composer({ mode: "store", caseNumber: null })));
    expect(screen.queryByTestId("compose-as-store")).toBeNull();
    expect(screen.queryByTestId("compose-store")).toBeNull();
    expect(screen.getByText("Vous publiez en tant que @amira")).toBeTruthy();
  });

  it("blocks sharing a dispute that is not hers and offers a question instead", async () => {
    api.getMyDisputes.mockResolvedValue({ mine: [], against: [] });
    await render(app(composer({ mode: "dispute", caseNumber: "TL-2026-0999" })));
    await waitFor(() => expect(screen.getByTestId("compose-dispute-not-hers")).toBeTruthy());
    await fireEvent.press(screen.getByText("Poser une question à la place"));
    expect(screen.queryByTestId("compose-dispute-not-hers")).toBeNull();
    expect(screen.getByTestId("composer-title")).toBeTruthy();
  });
});

describe("the communities row and the feed's filters", () => {
  const community = (slug: string, name: string, extra: object = {}) =>
    ({ id: slug, slug, name, member_count: 6, post_count: 14, ...extra }) as unknown as Community;

  it("shows her communities first, then the ones to join with « Rejoindre »", async () => {
    api.getMyCommunities.mockResolvedValue([
      community("mode", "Mode", {
        unanswered: 1,
        new_since_visit: 2,
        pulse: [
          { date: "2026-10-15", posts: 1 },
          { date: "2026-10-16", posts: 3 },
        ],
      }),
    ]);
    api.getSuggestedCommunities.mockResolvedValue([community("livraison", "Livraison")]);
    api.followCommunity.mockResolvedValue(undefined);
    const onJoined = jest.fn();
    await render(
      app(
        createElement(CommunitiesRow, {
          refreshKey: 0,
          active: null,
          onPick: () => undefined,
          onJoined,
        }),
      ),
    );
    await waitFor(() => expect(screen.getByText("#Livraison")).toBeTruthy());
    expect(screen.getByText("VOS COMMUNAUTÉS")).toBeTruthy();
    expect(screen.getByText("#Mode")).toBeTruthy();
    // after hers, a community to join says so on its card, in the same small label
    expect(screen.getByText("À découvrir")).toBeTruthy();
    expect(screen.getAllByTestId("pulse-card")).toHaveLength(1);
    await fireEvent.press(screen.getByText("Rejoindre"));
    await waitFor(() => expect(onJoined).toHaveBeenCalledWith("livraison"));
    expect(api.followCommunity).toHaveBeenCalledWith("livraison", true);
  });

  it("picks a community and a subject in « Filtrer », and takes a filter off again", async () => {
    const onCommunity = jest.fn();
    const onSubject = jest.fn();
    await render(
      app(
        createElement(FilterSheet, {
          open: true,
          onClose: () => undefined,
          communities: [community("mode", "Mode")],
          community: null,
          onCommunity,
          subjects: [{ key: "cod", label: "paiement à la livraison", posts: 8 }],
          subject: null,
          onSubject,
        }),
      ),
    );
    await fireEvent.press(screen.getByText("#Mode"));
    expect(onCommunity).toHaveBeenCalledWith("mode");
    await fireEvent.press(screen.getByText("paiement à la livraison"));
    expect(onSubject).toHaveBeenCalledWith("cod");
    expect(screen.getByText("SUJETS DE LA SEMAINE")).toBeTruthy();

    const onRemove = jest.fn();
    await render(
      app(
        createElement(ActiveFilters, { items: [{ key: "community", label: "#Mode" }], onRemove }),
      ),
    );
    await fireEvent.press(screen.getByLabelText("#Mode · Retirer ce filtre"));
    expect(onRemove).toHaveBeenCalledWith("community");
  });
});
