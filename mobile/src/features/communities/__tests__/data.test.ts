import { describe, expect, it } from "@jest/globals";

import type {
  Comment,
  Community,
  FeedReason,
  ForYou,
  Media,
  MyCommunity,
  Post,
  PostCard,
  PostTarget,
} from "../api";
import {
  absoluteUrl,
  addReply,
  cardBadge,
  chosenCommunity,
  citableOf,
  citeAt,
  clipboardFile,
  communityOptions,
  countWith,
  editChanges,
  effectiveMode,
  effectiveTab,
  emptyKey,
  forYouRows,
  initials,
  isFile,
  kindOf,
  linkMode,
  markAccepted,
  mentionLook,
  mergePosts,
  modesFor,
  nameOf,
  namesOf,
  newDraftId,
  pictureRoom,
  postBadge,
  postWebUrl,
  prependPost,
  pulseOf,
  reasonWords,
  replaceComment,
  RESTORE_GONE,
  sendOff,
  splitPinned,
  subjectLevel,
  tabsFor,
  toMask,
  type SendGate,
} from "../data";
import { limitState } from "../post/rules";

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

const media = (id: string, check: Media["check"] = null, mime = "image/jpeg"): Media =>
  ({
    id,
    status: "ready",
    mime,
    url: null,
    thumb_url: null,
    width: null,
    height: null,
    check,
  }) as Media;

describe("the feed's tabs", () => {
  it("offers Pour vous and Suivis only with an account, Litiges partagés to everyone", () => {
    expect(tabsFor(false)).toEqual(["latest", "unanswered", "shared"]);
    expect(tabsFor(true)).toEqual(["for_you", "latest", "unanswered", "shared", "following"]);
  });

  it("starts on Pour vous signed in, Récents otherwise, and keeps an offered pick", () => {
    expect(effectiveTab(null, true)).toBe("for_you");
    expect(effectiveTab(null, false)).toBe("latest");
    expect(effectiveTab("unanswered", false)).toBe("unanswered");
    expect(effectiveTab("shared", false)).toBe("shared");
    // signed out after picking "Suivis": back to what a guest gets
    expect(effectiveTab("following", false)).toBe("latest");
  });

  it("says the shared disputes' own empty words", () => {
    expect(emptyKey("shared")).toBe("emptyShared");
    expect(emptyKey("latest")).toBe("empty");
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

  it("tells an accepted answer, a question nobody answered, a shared dispute", () => {
    expect(cardBadge(post("a", { has_accepted_answer: true }))).toBe("accepted");
    expect(cardBadge(post("a"))).toBe("unanswered");
    expect(cardBadge(post("a", { kind: "discussion" }))).toBeNull();
    expect(cardBadge(post("a", { counts: { comments: 2 } as PostCard["counts"] }))).toBeNull();
    expect(
      cardBadge(
        post("a", { kind: "shared_dispute", shared_dispute: { available: true } as never }),
      ),
    ).toBe("shared");
  });

  it("knows the codes that end an animateur's undo", () => {
    expect(RESTORE_GONE).toContain("not_hidden_by_you");
    expect(RESTORE_GONE).toContain("conflict");
  });
});

describe("pourquoi je vois ça", () => {
  const reason = (code: string, params: Record<string, unknown> = {}): FeedReason => ({
    code,
    message: `api says ${code}`,
    params,
  });

  it("words a known code with its community and store", () => {
    expect(reasonWords(reason("follow_store", { handle: "chicstore" }), "Mode")).toEqual({
      code: "follow_store",
      values: { community: "Mode", store: "@chicstore" },
    });
    expect(reasonWords(reason("follow_community", { community: "Beauté" }), "Mode")).toEqual({
      code: "follow_community",
      values: { community: "Beauté", store: null },
    });
  });

  it("shows the API's own sentence for a code the app does not know yet", () => {
    expect(reasonWords(reason("brand_new_reason"), "Mode")).toEqual({
      code: null,
      message: "api says brand_new_reason",
    });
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

  it("replaces one comment wherever it is (pinned, edited, removed)", () => {
    const tree = [comment("a", { replies: [comment("a1", { parent_id: "a" })] })];
    const out = replaceComment(tree, comment("a1", { parent_id: "a", pinned: true }));
    expect(out[0].replies?.[0].pinned).toBe(true);
    const removed = replaceComment(tree, comment("a1", { parent_id: "a", status: "removed" }));
    expect(removed[0].replies?.[0].status).toBe("removed");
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

  it("cites only the names on the page: the author, the animateurs, the dispute's verified store", () => {
    const shared = {
      available: true,
      card: { respondent: { kind: "store", owner_verified: true, handle: "chicstore" } },
    } as unknown as Post["shared_dispute"];
    const member = { kind: "user", display_name: "amira" } as Post["author"];
    expect(
      citableOf({ author: member, shared_dispute: shared }, ["sami", "amira"], "@lina"),
    ).toEqual(["amira", "sami", "chicstore"]);
    // the reader never cites herself; an unverified store is not offered
    const unverified = {
      kind: "store",
      display_name: "X",
      store: { verified: false, handle: "x" },
    };
    expect(citableOf({ author: unverified as Post["author"] }, ["lina"], "lina")).toEqual([]);
    const verified = {
      kind: "store",
      display_name: "X",
      store: { verified: true, handle: "xshop" },
    };
    expect(citableOf({ author: verified as Post["author"] }, [], "lina")).toEqual(["xshop"]);
  });

  it("sends only what the author changed, and clears a store post's price", () => {
    const base = { title: "Taille 38 ?", body: "Bonjour", kind: "question", price: null };
    expect(editChanges(base, { title: "Taille 38 ?", body: "Bonjour", price: "" })).toEqual({});
    expect(editChanges(base, { title: " Taille 40 ? ", body: "Bonjour", price: "" })).toEqual({
      title: "Taille 40 ?",
    });
    const store = { title: "Robe", body: "Lin", kind: "store_post", price: "45.000" };
    expect(editChanges(store, { title: "Robe", body: "Lin", price: "39,5" })).toEqual({
      price: "39.5",
    });
    expect(editChanges(store, { title: "Robe", body: "Lin", price: " " })).toEqual({ price: null });
    // a price is never sent for another kind of post
    expect(editChanges(base, { title: base.title, body: base.body, price: "12" })).toEqual({});
  });
});

describe("the composer", () => {
  it("offers Publication to a verified store only, and opens in a link's mode", () => {
    expect(modesFor(false).map((m) => m.key)).toEqual(["question", "discussion", "dispute"]);
    expect(modesFor(true).map((m) => m.key)).toEqual([
      "question",
      "discussion",
      "store",
      "dispute",
    ]);
    expect(linkMode({ compose: "store" })).toBe("store");
    expect(linkMode({ shareDispute: "TL-2026-0143" })).toBe("dispute");
    expect(linkMode({})).toBe("question");
    expect(effectiveMode("store", false)).toBe("question");
    expect(effectiveMode("store", true)).toBe("store");
    expect(kindOf("store")).toBe("store_post");
    expect(kindOf("dispute")).toBe("shared_dispute");
  });

  it("lets a store post in its category communities, everyone else in any open one", () => {
    const communities = [
      { slug: "mode", name: "Mode", archived: false },
      { slug: "old", name: "Old", archived: true },
      { slug: "maison", name: "Maison", archived: false },
    ] as Community[];
    const targets = [{ community: { slug: "maison", name: "Maison" } }] as PostTarget[];
    expect(communityOptions("question", targets, communities).map((o) => o.slug)).toEqual([
      "mode",
      "maison",
    ]);
    expect(communityOptions("store", targets, communities).map((o) => o.slug)).toEqual(["maison"]);
    // a store without a category community posts anywhere
    expect(communityOptions("store", [], communities).map((o) => o.slug)).toEqual([
      "mode",
      "maison",
    ]);
    const opts = communityOptions("store", targets, communities);
    expect(chosenCommunity("mode", "store", targets, opts)).toBe("maison");
    expect(chosenCommunity("maison", "store", targets, opts)).toBe("maison");
    const all = communityOptions("question", [], communities);
    expect(chosenCommunity("", "question", [], all)).toBe("mode");
    expect(chosenCommunity("old", "question", [], all)).toBe("mode");
    expect(chosenCommunity("maison", "question", [], all)).toBe("maison");
  });

  it("waits for what is missing, uploads, the live check, a dispute not hers, the limits, masking", () => {
    const ok: SendGate = {
      missing: null,
      busy: false,
      uploading: false,
      refused: false,
      notHers: false,
      limit: null,
      toMask: 0,
    };
    expect(sendOff(ok)).toBe(false);
    expect(sendOff({ ...ok, missing: "title" })).toBe(true);
    expect(sendOff({ ...ok, uploading: true })).toBe(true);
    expect(sendOff({ ...ok, refused: true })).toBe(true);
    expect(sendOff({ ...ok, notHers: true })).toBe(true);
    expect(sendOff({ ...ok, toMask: 1 })).toBe(true);
    const paused = limitState(
      {
        can_post: false,
        can_comment: false,
        reason: "posting_paused",
        paused_until: "2026-10-20T10:00:00Z",
        new_account: false,
        new_account_until: null,
        actions: [],
      },
      "post",
    );
    expect(sendOff({ ...ok, limit: paused })).toBe(true);
    expect(sendOff({ ...ok, limit: { kind: "ok", left: 3, newUntil: null } })).toBe(false);
  });

  it("asks to mask a picture where a number or a face shows", () => {
    const face = media("p1", { state: "flag", faces: [{ x: 0, y: 0, w: 1, h: 1 }] as never });
    expect(toMask([face, media("p2", { state: "ok" })]).map((p) => p.id)).toEqual(["p1"]);
    expect(toMask([media("p3", { state: "masked", faces: [{}] as never })])).toEqual([]);
  });

  it("counts the room for pictures, a reply's file aside", () => {
    const pdf = media("f", null, "application/pdf");
    expect(isFile(pdf)).toBe(true);
    expect(isFile(media("p"))).toBe(false);
    expect(pictureRoom(4, [media("a"), pdf])).toBe(3);
    expect(pictureRoom(1, [media("a"), media("b")])).toBe(0);
  });

  it("puts @name where the cursor is, with a space before it when needed", () => {
    expect(citeAt("Bonjour", 7, "sami")).toEqual({ text: "Bonjour @sami ", cursor: 14 });
    expect(citeAt("Bonjour ", 8, "sami")).toEqual({ text: "Bonjour @sami ", cursor: 14 });
    expect(citeAt("ab", 0, null)).toEqual({ text: "@ab", cursor: 1 });
    expect(citeAt("x", 1, "sami", 6)).toEqual({ text: "x @sam", cursor: 6 });
    // a cursor past the end stays at the end
    expect(citeAt("ok", 99, null)).toEqual({ text: "ok @", cursor: 4 });
  });

  it("takes a copied capture in the formats a post takes", () => {
    expect(clipboardFile("data:image/png;base64,AAAA", 5)).toEqual({
      uri: "data:image/png;base64,AAAA",
      fileName: "capture-5.png",
      mimeType: "image/png",
    });
    expect(clipboardFile("data:image/jpg;base64,AAAA", 5)?.mimeType).toBe("image/jpeg");
    expect(clipboardFile("data:image/gif;base64,AAAA", 5)).toBeNull();
    expect(clipboardFile("hello", 5)).toBeNull();
  });

  it("makes a draft id every phone runtime can make", () => {
    let i = 0;
    const id = newDraftId(() => ((i += 1) % 16) / 16);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("store mentions", () => {
  it("says what is verified, by its handle or its link", () => {
    expect(
      mentionLook({ handle: "chicstore", url: "https://fb.com/chic", verified: true }),
    ).toEqual({ name: "@chicstore", tag: "verified" });
    expect(
      mentionLook({
        handle: "@born",
        url: "https://x",
        verified: true,
        verification_kind: "native",
      }),
    ).toEqual({ name: "@born", tag: "verifiedHere" });
    expect(mentionLook({ handle: null, url: "https://ig.com/x", verified: false })).toEqual({
      name: "https://ig.com/x",
      tag: "unverified",
    });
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
