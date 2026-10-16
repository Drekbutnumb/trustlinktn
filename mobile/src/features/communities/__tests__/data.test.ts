import { describe, expect, it } from "@jest/globals";

import type { Comment, ForYou, Media, MyCommunity, PostCard } from "../api";
import {
  absoluteUrl,
  addReply,
  blockedFromError,
  blockedOf,
  canPublish,
  cardBadge,
  countWith,
  effectiveTab,
  forYouRows,
  initials,
  markAccepted,
  mergePosts,
  nameOf,
  namesOf,
  postBadge,
  postWebUrl,
  prependPost,
  pulseOf,
  replaceComment,
  splitPinned,
  subjectLevel,
  tabsFor,
  titleMissing,
  toMask,
  type ComposerDraft,
} from "../data";

const post = (id: string, over: Partial<PostCard> = {}) =>
  ({
    id,
    kind: "question",
    has_accepted_answer: false,
    counts: { comments: 0 },
    ...over,
  }) as unknown as PostCard;

const comment = (id: string, over: Partial<Comment> = {}): Comment =>
  ({
    id,
    parent_id: null,
    pinned: false,
    is_accepted: false,
    replies: [],
    author: { kind: "user", display_name: id },
    ...over,
  }) as unknown as Comment;

const media = (id: string, check: Media["check"] = null): Media =>
  ({
    id,
    status: "ready",
    mime: "image/jpeg",
    url: null,
    thumb_url: null,
    width: null,
    height: null,
    check,
  }) as Media;

describe("the feed's tabs", () => {
  it("offers Pour vous and Suivis only with an account", () => {
    expect(tabsFor(false)).toEqual(["latest", "unanswered"]);
    expect(tabsFor(true)).toEqual(["for_you", "latest", "unanswered", "following"]);
  });

  it("starts on Pour vous signed in, Récents otherwise, and keeps an offered pick", () => {
    expect(effectiveTab(null, true)).toBe("for_you");
    expect(effectiveTab(null, false)).toBe("latest");
    expect(effectiveTab("unanswered", false)).toBe("unanswered");
    // signed out after picking "Suivis": back to what a guest gets
    expect(effectiveTab("following", false)).toBe("latest");
  });
});

describe("pages of posts", () => {
  it("adds the next page without a post twice", () => {
    expect(mergePosts([post("a"), post("b")], [post("b"), post("c")]).map((p) => p.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("puts a new post on top, once", () => {
    expect(prependPost([post("a"), post("b")], post("b")).map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("counts the reader's own toggle", () => {
    expect(countWith(4, false, true)).toBe(5);
    expect(countWith(4, true, false)).toBe(3);
    expect(countWith(4, true, true)).toBe(4);
    expect(countWith(0, true, false)).toBe(0);
  });

  it("tells an accepted answer and a question nobody answered", () => {
    expect(cardBadge(post("a", { has_accepted_answer: true }))).toBe("accepted");
    expect(cardBadge(post("a"))).toBe("unanswered");
    expect(cardBadge(post("a", { kind: "discussion" }))).toBeNull();
    expect(cardBadge(post("a", { counts: { comments: 2 } as PostCard["counts"] }))).toBeNull();
  });
});

describe("the post page", () => {
  it("wears the badge of the website's post head", () => {
    const user = { kind: "user" as const, display_name: "amira" };
    const store = { kind: "store" as const, display_name: "Chic Store" };
    expect(
      postBadge({
        kind: "discussion",
        has_accepted_answer: false,
        author: user,
        shared_dispute: {},
      }),
    ).toBe("shared");
    expect(postBadge({ kind: "question", has_accepted_answer: true, author: user })).toBe(
      "accepted",
    );
    expect(postBadge({ kind: "question", has_accepted_answer: false, author: user })).toBe(
      "waiting",
    );
    expect(postBadge({ kind: "discussion", has_accepted_answer: false, author: store })).toBe(
      "store",
    );
    expect(postBadge({ kind: "discussion", has_accepted_answer: false, author: user })).toBeNull();
  });

  it("puts a reply under its parent, deep in the tree", () => {
    const tree = [comment("a", { replies: [comment("a1", { parent_id: "a" })] }), comment("b")];
    const out = addReply(tree, comment("r", { parent_id: "a1" }));
    expect(out[0].replies?.[0].replies?.map((c) => c.id)).toEqual(["r"]);
    expect(addReply(tree, comment("new")).map((c) => c.id)).toEqual(["new", "a", "b"]);
  });

  it("replaces one comment wherever it is", () => {
    const tree = [comment("a", { replies: [comment("a1", { parent_id: "a" })] })];
    const out = replaceComment(tree, comment("a1", { parent_id: "a", pinned: true }));
    expect(out[0].replies?.[0].pinned).toBe(true);
  });

  it("keeps only one accepted answer", () => {
    const out = markAccepted([comment("a", { is_accepted: true }), comment("b")], "b");
    expect(out.map((c) => c.is_accepted)).toEqual([false, true]);
  });

  it("shows pinned answers inside the post", () => {
    const { pinned, rest } = splitPinned([comment("a", { pinned: true }), comment("b")]);
    expect(pinned.map((c) => c.id)).toEqual(["a"]);
    expect(rest.map((c) => c.id)).toEqual(["b"]);
  });

  it("reads every writer's name in the tree", () => {
    const tree = [comment("a", { replies: [comment("a1")] }), comment("b")];
    expect(namesOf(tree)).toEqual(["a", "a1", "b"]);
  });

  it("names a member with @ and a store by its name", () => {
    expect(nameOf({ kind: "user", display_name: "amira" })).toBe("@amira");
    expect(nameOf({ kind: "user", display_name: "@amira" })).toBe("@amira");
    expect(nameOf({ kind: "store", display_name: "Chic Store" })).toBe("Chic Store");
    expect(initials("Chic Store")).toBe("CS");
    expect(initials("@amira")).toBe("A");
    expect(initials("  ")).toBe("?");
  });
});

describe("the composer", () => {
  const draft = (over: Partial<ComposerDraft> = {}): ComposerDraft => ({
    community: "mode",
    title: "Quelqu'un connaît cette boutique ?",
    sharing: false,
    busy: false,
    uploading: false,
    blocked: null,
    pictures: [],
    ...over,
  });

  it("needs a community and a title of 8 characters", () => {
    expect(titleMissing("Taille ?")).toBe(false);
    expect(titleMissing("  Taille ")).toBe(true);
    expect(canPublish(draft())).toBe(true);
    expect(canPublish(draft({ community: "" }))).toBe(false);
    expect(canPublish(draft({ title: "Une ?" }))).toBe(false);
  });

  it("waits for uploads, refuses a blocked text and a picture still to mask", () => {
    expect(canPublish(draft({ uploading: true }))).toBe(false);
    expect(
      canPublish(draft({ blocked: { code: "phone_number_not_allowed", fileClaim: false } })),
    ).toBe(false);
    const face = media("p1", { state: "flag", faces: [{ x: 0, y: 0, w: 1, h: 1 }] as never });
    expect(toMask([face, media("p2", { state: "ok" })]).map((p) => p.id)).toEqual(["p1"]);
    expect(canPublish(draft({ pictures: [face] }))).toBe(false);
    expect(toMask([media("p3", { state: "masked", faces: [{}] as never })])).toEqual([]);
  });

  it("reads the live check: a number, or a label that belongs in a claim", () => {
    expect(blockedOf({ allowed: true, blocked_code: null, suggest: null })).toBeNull();
    expect(
      blockedOf({
        allowed: false,
        blocked_code: "phone_number_not_allowed",
        suggest: "remove_phone",
      }),
    ).toEqual({
      code: "phone_number_not_allowed",
      fileClaim: false,
    });
    expect(
      blockedOf({ allowed: false, blocked_code: "accusation_not_allowed", suggest: "file_claim" }),
    ).toEqual({
      code: "accusation_not_allowed",
      fileClaim: true,
    });
  });

  it("reads the server's refusal the same way", () => {
    expect(blockedFromError("phone_number_not_allowed", {})).toEqual({
      code: "phone_number_not_allowed",
      fileClaim: false,
    });
    expect(blockedFromError("content_blocked", {})).toEqual({
      code: "accusation_not_allowed",
      fileClaim: true,
    });
    expect(blockedFromError("rate_limited", {})).toBeNull();
  });
});

describe("the side parts", () => {
  it("keeps only the 'pour vous ici' lines with a number", () => {
    const data = {
      answers_to_my_posts: { count: 2, posts: [{ post: { id: "p1", title: "Taille ?" } }] },
      replies_to_my_comments: { count: 0, posts: [] },
      accepted: { count: 1, items: [] },
      new_in_my_communities: {
        unanswered: 3,
        communities: [
          { community: { slug: "beaute" }, unanswered: 0 },
          { community: { slug: "mode" }, unanswered: 3 },
        ],
      },
    } as unknown as ForYou;
    const rows = forYouRows(data);
    expect(rows.map((r) => r.key)).toEqual(["answers", "accepted", "unanswered"]);
    expect(rows[0]).toMatchObject({ fresh: true, n: 2, post: { id: "p1" } });
    expect(rows[1]).toMatchObject({ post: null });
    expect(rows[2]).toMatchObject({ slug: "mode" });
  });

  it("draws the week's pulse between 3 and 24 px", () => {
    const pulse = [0, 2, 4].map((posts, i) => ({
      date: `2026-10-0${i + 1}`,
      posts,
    })) as MyCommunity["pulse"];
    expect(pulseOf(pulse)).toEqual({ bars: [3, 12, 24], week: 6 });
    expect(pulseOf([]).week).toBe(0);
  });

  it("sizes a subject by how much people talk about it", () => {
    expect(subjectLevel(8, 10)).toBe(0);
    expect(subjectLevel(5, 10)).toBe(1);
    expect(subjectLevel(2, 10)).toBe(2);
    expect(subjectLevel(0, 0)).toBe(2);
  });
});

describe("links and pictures", () => {
  it("prefixes the API's relative pictures only", () => {
    expect(absoluteUrl("/media/a.jpg", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/media/a.jpg",
    );
    expect(absoluteUrl("media/a.jpg", "http://x")).toBe("http://x/media/a.jpg");
    expect(absoluteUrl("https://s3/a.jpg?sig=1", "http://x")).toBe("https://s3/a.jpg?sig=1");
    expect(absoluteUrl(null, "http://x")).toBeNull();
  });

  it("shares the website's address of a post", () => {
    expect(postWebUrl("http://127.0.0.1:3000/", "p 1")).toBe("http://127.0.0.1:3000/posts/p%201");
  });
});
