import {
  caretAfterEdit,
  identifierForApi,
  identifierKind,
  isIdentifierReady,
  latestSms,
  leaveTarget,
  loginErrorKey,
  methodOf,
  nextPath,
  personaName,
  splitAtCode,
  tunisianNational,
} from "../data";
import { staffChallengeOf, staffCodeState } from "../web/components/card/staff";
import { checkNewPassword } from "../web/components/forgot/password";
import { signinErrorKey } from "../web/components/sms/errors";
import { cleanCode, editedPhone, formatPhone, isValidPhone } from "../web/components/sms/phone";
import { formatClock } from "../web/components/sms/time";

describe("identifier", () => {
  it("tells a phone from an e-mail", () => {
    expect(identifierKind("")).toBe("none");
    expect(identifierKind("22 123 456")).toBe("phone");
    expect(identifierKind("+216 22123456")).toBe("phone");
    expect(identifierKind("amira@exemple.tn")).toBe("email");
    expect(identifierKind("amira")).toBe("none");
  });

  it("is ready with 8 digits or a complete e-mail", () => {
    expect(isIdentifierReady("22 123 45")).toBe(false);
    expect(isIdentifierReady("22 123 456")).toBe(true);
    expect(isIdentifierReady("amira@exemple")).toBe(false);
    expect(isIdentifierReady("amira@exemple.tn")).toBe(true);
  });

  it("sends a Tunisian number as E.164 and anything else trimmed", () => {
    expect(identifierForApi("22 123 456")).toBe("+21622123456");
    expect(identifierForApi("+216 22 123 456")).toBe("+21622123456");
    expect(identifierForApi("0021622123456")).toBe("+21622123456");
    expect(identifierForApi("  amira@exemple.tn ")).toBe("amira@exemple.tn");
    expect(identifierForApi("+33 6 12 34 56 78")).toBe("+33 6 12 34 56 78");
  });

  it("reads the national digits like the website's parseTunisianPhone", () => {
    expect(tunisianNational("22123456")).toBe("22123456");
    expect(tunisianNational("21622123456")).toBe("22123456");
    expect(tunisianNational("+21622123456")).toBe("22123456");
    expect(tunisianNational("0612345678")).toBeNull();
    expect(tunisianNational("2212345")).toBeNull();
  });
});

describe("number field", () => {
  it("finds where a space was deleted, so the digit before it goes", () => {
    const raw = "22123 456";
    const caret = caretAfterEdit("22123456", raw);
    expect(caret).toBe(2);
    expect(editedPhone("22123456", raw, caret)).toBe("2123456");
  });

  it("leaves normal typing alone", () => {
    expect(caretAfterEdit("2212", "22 123")).toBeNull();
    expect(editedPhone("2212", "22 123", null)).toBe("22123");
    expect(formatPhone("22123456")).toBe("22 123 456");
    expect(isValidPhone("22123456")).toBe(true);
    expect(isValidPhone("12345678")).toBe(false);
  });

  it("keeps only six digits of a pasted or autofilled code", () => {
    expect(cleanCode("Code: 482 913")).toBe("482913");
    expect(cleanCode("1234567")).toBe("123456");
  });
});

describe("where to go after", () => {
  it("keeps only app paths, never the sign-in or sign-up page", () => {
    expect(nextPath("/orders/12")).toBe("/orders/12");
    expect(nextPath(["/disputes?tab=open"])).toBe("/disputes?tab=open");
    expect(nextPath("/")).toBeNull();
    expect(nextPath("//evil.example")).toBeNull();
    expect(nextPath("https://evil.example")).toBeNull();
    expect(nextPath("/sign-in?next=/x")).toBeNull();
    expect(nextPath("/sign-up/")).toBeNull();
    expect(nextPath(undefined)).toBeNull();
  });

  it("goes to next, else back, else Accueil", () => {
    expect(leaveTarget("/orders", true)).toEqual({ kind: "replace", href: "/orders" });
    expect(leaveTarget(null, true)).toEqual({ kind: "back" });
    expect(leaveTarget(null, false)).toEqual({ kind: "replace", href: "/(tabs)/home" });
  });

  it("counts a reset as a password sign-in", () => {
    expect(methodOf("reset")).toBe("password");
    expect(methodOf("sms")).toBe("sms");
  });
});

describe("errors and clocks", () => {
  it("falls back to unknown for a new code", () => {
    expect(signinErrorKey("otp_invalid")).toBe("otp_invalid");
    expect(signinErrorKey("something_new")).toBe("unknown");
    expect(loginErrorKey("no_account")).toBe("no_account");
    expect(loginErrorKey("teapot")).toBe("unknown");
  });

  it("writes m:ss", () => {
    expect(formatClock(272)).toBe("4:32");
    expect(formatClock(5)).toBe("0:05");
  });

  it("checks a new password with the website's rules", () => {
    expect(checkNewPassword("12345678", "22123456").allOk).toBe(false);
    expect(
      checkNewPassword("x22123456y", "22123456").rules.find((r) => r.id === "personal")?.ok,
    ).toBe(false);
    expect(checkNewPassword("Olive-Sfax-2026", "22123456").allOk).toBe(true);
  });
});

describe("demo help", () => {
  const inbox = [
    {
      at: "2026-10-16T10:02:00Z",
      channel: "whatsapp",
      to: "+21622123456",
      text: "Commande 123456",
    },
    {
      at: "2026-10-16T10:01:00Z",
      channel: "sms",
      to: "+21622123456",
      text: "TrustLinkTN : 482913 est votre code.",
    },
    {
      at: "2026-10-16T10:00:00Z",
      channel: "sms",
      to: "+21622123456",
      text: "TrustLinkTN : 111111",
    },
    {
      at: "2026-10-16T09:00:00Z",
      channel: "sms",
      to: "+21650000000",
      text: "TrustLinkTN : 999999",
    },
  ];

  it("reads the newest SMS code of the number", () => {
    const sms = latestSms(inbox, "+216 22 123 456");
    expect(sms?.code).toBe("482913");
    expect(splitAtCode(sms!)).toEqual(["TrustLinkTN : ", " est votre code."]);
    expect(latestSms(inbox, "+21698765432")).toBeNull();
    expect(latestSms(inbox, "")).toBeNull();
  });

  it("does not take a longer number for a code", () => {
    const sms = latestSms(
      [{ at: "x", channel: "sms", to: "+21622123456", text: "1234567 puis 654321" }],
      "+21622123456",
    );
    expect(sms?.code).toBe("654321");
  });

  it("names a persona by the part before its parenthesis", () => {
    expect(personaName("Chic store (honest, Instagram)")).toBe("Chic store");
    expect(personaName("Amira")).toBe("Amira");
  });
});

describe("a staff account's second step", () => {
  it("asks for the SMS code only after staff_code_required", () => {
    const challenge = staffChallengeOf(
      "staff_code_required",
      { staff_token: "tok", expires_in: 60 },
      0,
    );
    expect(challenge).toEqual({ token: "tok", wait: { until: 60_000, at: 0 } });
    expect(staffChallengeOf("invalid_credentials", { staff_token: "tok" })).toBeNull();
    expect(staffCodeState("otp_invalid", false)).toBe("wrong");
    expect(signinErrorKey("staff_password_required")).toBe("staff_password_required");
  });
});
