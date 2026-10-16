import {
  absoluteUrl,
  addressChanges,
  addressStart,
  appealReady,
  appendPage,
  channelBack,
  channelBody,
  channelOn,
  filterTickets,
  helpLang,
  isOpenTicket,
  isPhoneDevice,
  labelIn,
  masked,
  maskedEmail,
  missingChecks,
  mrzLine,
  nameMatches,
  noteChoiceOf,
  pageHost,
  pageLinkOk,
  phoneMasked,
  protectionOf,
  resolveSection,
  ringArc,
  sanctionState,
  sectionNumber,
  stepHour,
  todoCount,
  tokenOfVar,
  type NotifGroup,
} from "../logic";
import { APPEAL_MIN_CHARS, CHANNELS, REVERIFY_DAYS, sectionsFor } from "../web/data";
import {
  activeKinds,
  appealTargetHref,
  dialPoint,
  neighbours,
  openAttempts,
  protectionCount,
  quietLength,
  search,
  sectionOf,
  verificationState,
} from "../web/rules";

describe("colours from the website's lists", () => {
  it("turns a CSS variable into the token of the same name", () => {
    expect(tokenOfVar("var(--step-blue)")).toBe("stepBlue");
    expect(tokenOfVar("var(--red)")).toBe("red");
    expect(tokenOfVar("#fff")).toBe("muted");
    expect(CHANNELS.map((c) => tokenOfVar(c.color))).toEqual([
      "stepBlue",
      "stepMint",
      "stepAmber",
      "stepReview",
    ]);
  });
});

describe("sections", () => {
  it("falls back to the neighbour of the other audience", () => {
    expect(resolveSection("delivery", "store")).toBe("selling");
    expect(resolveSection("selling", "buyer")).toBe("delivery");
    expect(resolveSection("shop", "buyer")).toBe("account");
    expect(resolveSection("tickets", "buyer")).toBe("tickets");
  });

  it("numbers sections in their audience's order", () => {
    expect(sectionNumber("account", "buyer")).toBe("01");
    expect(sectionNumber("shop", "store")).toBe("02");
    expect(sectionNumber("help", "store")).toBe(
      String(sectionsFor("store").length).padStart(2, "0"),
    );
  });

  it("reads a URL's section and its neighbours (website rules)", () => {
    expect(sectionOf("privacy")).toBe("privacy");
    expect(sectionOf("nope")).toBe("account");
    expect(neighbours("account", "buyer")).toEqual({ prev: null, next: "privacy" });
    expect(neighbours("help", "store").next).toBeNull();
  });

  it("searches every line, accents aside", () => {
    const lines = [
      { section: "security" as const, key: "devices", text: "Appareils connectés Sécurité" },
      { section: "account" as const, key: "email", text: "Adresse e-mail Compte" },
    ];
    expect(search("securite", lines).map((l) => l.key)).toEqual(["devices"]);
    expect(search("  ", lines)).toEqual([]);
  });
});

describe("the account card", () => {
  const settings = { protection: { phone: true, password: true, alert: false, email: false } };
  it("counts what protects the account and what is left", () => {
    const p = protectionOf(settings);
    expect(protectionCount(p)).toBe(2);
    expect(todoCount(p)).toBe(1);
    expect(missingChecks(p)).toEqual(["alert", "email"]);
    expect(protectionOf(null)).toBeNull();
    expect(todoCount(null)).toBe(0);
  });

  it("writes the passport strip at 110 characters", () => {
    const line = mrzLine({
      isStore: false,
      nickname: "amira",
      phone: "+21622123456",
      createdAt: "2026-03-01T10:00:00Z",
      emailOk: false,
    });
    expect(line).toHaveLength(110);
    expect(line.startsWith("TLTN<ACHETEUR<<AMIRA<<216XXXXX456<<2026<<EMAIL<A<CONFIRMER<<")).toBe(
      true,
    );
  });
});

describe("masks of her own values", () => {
  it("hides the middle, keeps the domain and the last digits", () => {
    expect(masked("Amira Ben Salah")).toBe("Amira B••••••••");
    expect(maskedEmail("amira@exemple.tn")).toBe("a••••@exemple.tn");
    expect(phoneMasked("+216 22 123 456")).toBe("+216 •• ••• 456");
    expect(phoneMasked("")).toBe("—");
  });
});

describe("names in three languages", () => {
  it("takes this locale's, else the French one", () => {
    expect(labelIn({ fr: "Ouvert", ar: "مفتوح" }, "ar")).toBe("مفتوح");
    expect(labelIn({ fr: "Ouvert" }, "en")).toBe("Ouvert");
    expect(labelIn("Tunis", "fr")).toBe("Tunis");
    expect(labelIn(null, "fr")).toBe("");
  });
});

describe("notifications", () => {
  const groups: NotifGroup[] = [
    { code: "orders", app: true, whatsapp: false },
    { code: "disputes", app: true, whatsapp: true, locked: ["app"] },
  ];
  it("turns a whole channel off, the locked switch aside", () => {
    expect(channelOn(groups, "app")).toBe(true);
    expect(channelBody(groups, "app")).toEqual({ orders: { app: false } });
    expect(channelBody(groups, "email")).toEqual({
      orders: { email: true },
      disputes: { email: true },
    });
  });

  it("has a column for the phone app's notifications", () => {
    expect(CHANNELS.map((c) => c.key)).toEqual(["app", "whatsapp", "email", "push"]);
    expect(channelBody(groups, "push")).toEqual({
      orders: { push: true },
      disputes: { push: true },
    });
  });

  it("'Annuler' after a whole channel puts back only the groups it changed", () => {
    expect(channelBack(groups, "app")).toEqual({ orders: { app: true } });
    expect(channelBack(groups, "email")).toEqual({
      orders: { email: false },
      disputes: { email: false },
    });
    const mixed: NotifGroup[] = [
      { code: "orders", whatsapp: true },
      { code: "msgs", whatsapp: false },
    ];
    // one is on, so the switch turns the channel off: only "orders" changes, and comes back on
    expect(channelBody(mixed, "whatsapp")).toEqual({ orders: { whatsapp: false } });
    expect(channelBack(mixed, "whatsapp")).toEqual({ orders: { whatsapp: true } });
  });

  it("moves quiet hours around the clock", () => {
    expect(stepHour(23, 1)).toBe(0);
    expect(stepHour(0, -1)).toBe(23);
    expect(quietLength(22, 7)).toBe(9);
    const top = dialPoint(0, 52, 64);
    expect(Math.round(top.x)).toBe(64);
    expect(Math.round(top.y)).toBe(12);
  });
});

describe("the word for the delivery person", () => {
  const values: Record<string, string | null> = {
    none: null,
    after_17: "Après 17 h",
    call_first: "Appelez-moi",
  };
  const choices = ["none", "after_17", "call_first"] as const;
  it("finds the ready word that is saved", () => {
    expect(noteChoiceOf(null, choices, (c) => values[c])).toBe("none");
    expect(noteChoiceOf("Appelez-moi", choices, (c) => values[c])).toBe("call_first");
    expect(noteChoiceOf("autre chose", choices, (c) => values[c])).toBeNull();
  });
});

describe("sessions and tickets", () => {
  it("tells a phone from a computer", () => {
    expect(isPhoneDevice({ platform: "android", system: "Android 15" })).toBe(true);
    expect(isPhoneDevice({ platform: "web", system: "Windows" })).toBe(false);
    expect(isPhoneDevice(null)).toBe(false);
  });

  it("filters tickets by state", () => {
    const rows = [{ status: "received" }, { status: "handled" }, { status: "in_progress" }];
    expect(isOpenTicket(rows[0])).toBe(true);
    expect(filterTickets(rows, "all")).toHaveLength(3);
    expect(filterTickets(rows, "open")).toHaveLength(2);
    expect(filterTickets(rows, "handled")).toEqual([{ status: "handled" }]);
  });
});

describe("the sensitive zone", () => {
  it("asks for the exact name, case, spaces and @ aside", () => {
    expect(nameMatches("@Amira", "amira")).toBe(true);
    expect(nameMatches("chic store", "Chic Store")).toBe(true);
    expect(nameMatches("chic", "Chic Store")).toBe(false);
    expect(nameMatches("", "")).toBe(false);
  });
});

describe("links", () => {
  it("puts a relative link on the API's origin", () => {
    expect(absoluteUrl("/exports/a.zip", "http://127.0.0.1:8001")).toBe(
      "http://127.0.0.1:8001/exports/a.zip",
    );
    expect(absoluteUrl("https://s3.local/a.zip", "http://x")).toBe("https://s3.local/a.zip");
  });
});

describe("the lock ring", () => {
  it("draws a quarter from 3 o'clock, clockwise", () => {
    expect(ringArc(0, 90)).toBe("M 76.00 42.00 A 34 34 0 0 1 42.00 76.00");
    expect(ringArc(-84, 74).startsWith("M ")).toBe(true);
  });
});

describe("'Modifier' an address", () => {
  const mine = {
    label: "Maison",
    governorate: { code: "tunis" },
    city: "La Marsa",
    address: "12 rue du Lac",
    recipient: "Amira B.",
    phone2: null,
  };
  it("starts from her address, or a new one in Sfax", () => {
    expect(addressStart(mine)).toEqual({
      label: "Maison",
      governorate_code: "tunis",
      city: "La Marsa",
      address: "12 rue du Lac",
      recipient: "Amira B.",
      phone2: "",
    });
    expect(addressStart().governorate_code).toBe("sfax");
  });

  it("sends only what changed, an emptied field as null", () => {
    const start = addressStart(mine);
    expect(addressChanges(start, { ...start })).toEqual({});
    expect(addressChanges(start, { ...start, address: " 14 rue du Lac " })).toEqual({
      address: "14 rue du Lac",
    });
    expect(
      addressChanges(start, { ...start, label: "", city: "  ", governorate_code: "ariana" }),
    ).toEqual({ label: null, city: null, governorate_code: "ariana" });
    expect(addressChanges(start, { ...start, phone2: "+216 22 000 111" })).toEqual({
      phone2: "+216 22 000 111",
    });
  });
});

describe("help", () => {
  it("asks the topics in the app's language, French otherwise", () => {
    expect(helpLang("ar")).toBe("ar");
    expect(helpLang("en")).toBe("en");
    expect(helpLang("fr")).toBe("fr");
    expect(helpLang("de")).toBe("fr");
  });
});

describe("Restrictions et recours", () => {
  it("is a section of both audiences, between Sécurité and Mes tickets", () => {
    expect(sectionOf("restrictions")).toBe("restrictions");
    expect(neighbours("restrictions", "buyer")).toEqual({ prev: "security", next: "tickets" });
    expect(neighbours("restrictions", "store")).toEqual({ prev: "security", next: "tickets" });
    expect(resolveSection("restrictions", "store")).toBe("restrictions");
    expect(sectionNumber("restrictions", "buyer")).toBe("06");
    expect(sectionNumber("restrictions", "store")).toBe("07");
  });

  it("stamps a restriction in force, lifted, or ended by its date", () => {
    expect(sanctionState({ active: true, lifted_at: null })).toBe("active");
    expect(sanctionState({ active: false, lifted_at: "2026-10-01T00:00:00Z" })).toBe("lifted");
    expect(sanctionState({ active: false, lifted_at: null })).toBe("ended");
  });

  it("names each kind in force once, past ones never", () => {
    expect(
      activeKinds([
        { kind: "filing_suspended", active: true },
        { kind: "filing_suspended", active: true },
        { kind: "lookups_suspended", active: false },
      ]),
    ).toEqual(["filing_suspended"]);
  });

  it("takes an appeal from 20 characters, spaces aside", () => {
    expect(appealReady("trop court", APPEAL_MIN_CHARS)).toBe(false);
    expect(appealReady(`   ${"a".repeat(19)}   `, APPEAL_MIN_CHARS)).toBe(false);
    expect(appealReady("a".repeat(20), APPEAL_MIN_CHARS)).toBe(true);
  });

  it("links an appeal to where its decision lives", () => {
    const hrefs = { dispute: (id: string) => `/disputes/${id}`, setup: "/setup" };
    expect(appealTargetHref({ target_type: "claim_outcome", target_id: "c1" }, hrefs)).toBe(
      "/disputes/c1",
    );
    expect(appealTargetHref({ target_type: "ownership_rejection", target_id: "o1" }, hrefs)).toBe(
      "/setup",
    );
    expect(appealTargetHref({ target_type: "sanction", target_id: "s1" }, hrefs)).toBeNull();
  });
});

describe("Paramètres › Boutique: the verified accounts", () => {
  const DAY = 86_400_000;
  const now = Date.UTC(2026, 9, 16);
  const at = (days: number) => new Date(now + days * DAY).toISOString();

  it("a store born here never ends; a page elsewhere is re-verified near its end", () => {
    const social = (valid_until: string | null, active = true) => ({
      verification_kind: "social",
      valid_until,
      active,
    });
    expect(
      verificationState({ verification_kind: "native", valid_until: null, active: true }, now, 14),
    ).toBe("native");
    expect(verificationState(social(at(60)), now, REVERIFY_DAYS)).toBe("valid");
    expect(verificationState(social(at(10)), now, REVERIFY_DAYS)).toBe("soon");
    expect(verificationState(social(at(-1), false), now, REVERIFY_DAYS)).toBe("lapsed");
  });

  it("lists the newest attempt per page, only while going or refused", () => {
    const a = (id: string, status: string, url: string, created_at: string) => ({
      id,
      status,
      store: { url },
      created_at,
    });
    const rows = [
      a("1", "expired", "https://instagram.com/chic", "2026-10-01T00:00:00Z"),
      a("2", "pending", "https://instagram.com/chic", "2026-10-10T00:00:00Z"),
      a("3", "rejected", "https://tiktok.com/@chic", "2026-10-05T00:00:00Z"),
      a("4", "pending", "https://facebook.com/chic", "2026-10-12T00:00:00Z"),
    ];
    expect(openAttempts(rows, ["https://facebook.com/chic"]).map((r) => r.id)).toEqual(["2", "3"]);
  });

  it("checks a page's link before asking for a code, and names it by its host", () => {
    expect(pageLinkOk("insta")).toBe(false);
    expect(pageLinkOk("instagram")).toBe(false);
    expect(pageLinkOk(" instagram.com/chic ")).toBe(true);
    expect(pageHost("https://www.instagram.com/chic")).toBe("www.instagram.com");
    expect(pageHost("tayara.tn/shop/chic")).toBe("tayara.tn");
  });
});

describe("'Voir plus'", () => {
  it("adds the next page under the rows shown, never a row twice", () => {
    expect(appendPage([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }])).toEqual([
      { id: "a" },
      { id: "b" },
      { id: "c" },
    ]);
    expect(appendPage([], [{ id: "a" }])).toEqual([{ id: "a" }]);
  });
});
