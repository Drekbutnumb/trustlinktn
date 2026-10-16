import {
  absoluteUrl,
  channelBody,
  channelOn,
  filterTickets,
  isOpenTicket,
  isPhoneDevice,
  labelIn,
  masked,
  maskedEmail,
  missingChecks,
  mrzLine,
  nameMatches,
  noteChoiceOf,
  phoneMasked,
  protectionOf,
  resolveSection,
  ringArc,
  sectionNumber,
  stepHour,
  todoCount,
  tokenOfVar,
  type NotifGroup,
} from "../logic";
import { CHANNELS, sectionsFor } from "../web/data";
import {
  dialPoint,
  neighbours,
  protectionCount,
  quietLength,
  search,
  sectionOf,
} from "../web/rules";

describe("colours from the website's lists", () => {
  it("turns a CSS variable into the token of the same name", () => {
    expect(tokenOfVar("var(--step-blue)")).toBe("stepBlue");
    expect(tokenOfVar("var(--red)")).toBe("red");
    expect(tokenOfVar("#fff")).toBe("muted");
    expect(CHANNELS.map((c) => tokenOfVar(c.color))).toEqual(["stepBlue", "stepMint", "stepAmber"]);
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
