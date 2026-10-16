import type { DevMessage } from "@/lib/api";

import {
  codeFromText,
  continueTarget,
  editedPhone,
  firstField,
  firstFieldOn,
  latestSms,
  maskEmail,
  pageOfField,
  personaName,
  progressOf,
  PROFILE_PAGES,
  safeNextPath,
  screenOf,
  SCREENS,
  splitAtCode,
  stepNumberOf,
  storePageUrl,
} from "../data";
import { profileErrorKey } from "../errorCodes";
import {
  deriveSignup,
  endingKind,
  fieldOfError,
  initialSignupState,
  signupReducer,
  storeBody,
} from "../flow";
import {
  checkPassword,
  cleanNickname,
  cleanPhone,
  detectStoreLink,
  formatFileSize,
  formatPhone,
  isShotMime,
  isValidPhone,
  nicknameLocalError,
  storeNameStatus,
  suggestNickname,
} from "../rules";
import type { SignupState } from "../web/types";

const ready = (patch: Partial<SignupState> = {}): SignupState => ({
  ...initialSignupState(),
  phone: "22123456",
  fields: {
    fullName: "Amira Ben Salah",
    nickname: "amira.tn",
    email: "amira@exemple.tn",
    password: "Jasmin-Rouge-42",
    passwordConfirm: "Jasmin-Rouge-42",
    storeUrl: "",
    storeName: "",
  },
  nicknameCheck: { status: "available", reason: null, suggestion: null },
  ...patch,
});

describe("rules (the website's)", () => {
  it("cleans and formats a Tunisian number", () => {
    expect(cleanPhone("+216 22 123 456")).toBe("22123456");
    expect(cleanPhone("0021698765432")).toBe("98765432");
    expect(formatPhone("2212")).toBe("22 12");
    expect(formatPhone("22123456")).toBe("22 123 456");
    expect(isValidPhone("22123456")).toBe(true);
    expect(isValidPhone("12345678")).toBe(false);
  });

  it("checks a nickname locally", () => {
    expect(cleanNickname(" @Amira.TN ")).toBe("amira.tn");
    expect(nicknameLocalError("am")).toBe("nickname_invalid");
    expect(nicknameLocalError("admin.shop")).toBe("nickname_reserved");
    expect(nicknameLocalError("amira22123456")).toBe("nickname_not_allowed");
    expect(nicknameLocalError("amira.tn")).toBeNull();
    expect(suggestNickname("amira")).toBe("amira.tn");
  });

  it("checks a password like the backend", () => {
    expect(checkPassword("", { nickname: "", phone: "" }).level).toBe("empty");
    expect(checkPassword("abc", { nickname: "", phone: "" }).level).toBe("too_short");
    expect(checkPassword("azerty123", { nickname: "", phone: "" }).level).toBe("refused");
    expect(checkPassword("amira.tn2024", { nickname: "amira.tn", phone: "" }).allOk).toBe(false);
    const strong = checkPassword("Jasmin-Rouge-42", { nickname: "amira.tn", phone: "22123456" });
    expect(strong.allOk).toBe(true);
    expect(["strong", "very_strong"]).toContain(strong.level);
  });

  it("reads a store link like the scanner", () => {
    expect(detectStoreLink("instagram.com/chic.store.demo")).toEqual({
      platform: "instagram",
      handle: "chic.store.demo",
    });
    expect(detectStoreLink("https://www.tiktok.com/@dar.jasmin")).toEqual({
      platform: "tiktok",
      handle: "dar.jasmin",
    });
    expect(detectStoreLink("shop.example.tn/x")).toEqual({ platform: "link", handle: "x" });
    expect(detectStoreLink("22 123 456")).toBeNull();
    expect(detectStoreLink("wa.me/21622123456")).toBeNull();
    expect(detectStoreLink("hello")).toBeNull();
  });

  it("gives the store name hint and the screenshot rules", () => {
    expect(storeNameStatus("")).toBe("empty");
    expect(storeNameStatus("Da")).toBe("short");
    expect(storeNameStatus("Dar Jasmin")).toBe("ok");
    expect(isShotMime("image/PNG")).toBe(true);
    expect(isShotMime("image/heic")).toBe(false);
    expect(formatFileSize(340 * 1024, "fr")).toEqual({ value: "340", unit: "kb" });
    expect(formatFileSize(1.2 * 1024 * 1024, "en").unit).toBe("mb");
  });
});

describe("flow", () => {
  it("lists what is missing, store parts included", () => {
    expect(deriveSignup(ready()).formValid).toBe(true);
    expect(deriveSignup(ready({ accountType: "store" })).missing).toEqual(["storeUrl"]);
    const native = ready({ accountType: "store", storeKind: "here" });
    expect(deriveSignup(native).missing).toEqual(["storeName"]);
    expect(deriveSignup(native).native).toBe(true);
    const busy = ready({ nicknameCheck: { status: "checking", reason: null, suggestion: null } });
    expect(deriveSignup(busy).missing).toEqual(["nickname"]);
  });

  it("sends the store part of the body by kind", () => {
    expect(storeBody(ready())).toEqual({ store_url: null });
    const page = ready({ accountType: "store" });
    page.fields.storeUrl = " instagram.com/x ";
    expect(storeBody(page)).toEqual({ store_kind: "page", store_url: "instagram.com/x" });
    const here = ready({ accountType: "store", storeKind: "here" });
    here.fields.storeName = " Dar Jasmin ";
    expect(storeBody(here)).toEqual({ store_kind: "here", store_name: "Dar Jasmin" });
  });

  it("puts a server refusal under its field", () => {
    expect(fieldOfError("nickname_taken", undefined, "page")).toBe("nickname");
    expect(fieldOfError("email_taken", undefined, "page")).toBe("email");
    expect(fieldOfError("password_too_common", undefined, "page")).toBe("password");
    expect(fieldOfError("not_a_store", undefined, "page")).toBe("storeUrl");
    expect(fieldOfError("store_name_taken", undefined, "here")).toBe("storeName");
    expect(fieldOfError("accusation_not_allowed", undefined, "here")).toBe("storeName");
    expect(fieldOfError("accusation_not_allowed", undefined, "page")).toBeNull();
    expect(fieldOfError("signup_token_invalid", undefined, "page")).toBeNull();
  });

  it("clears a field's refusal when it is typed again", () => {
    const refused = { ...ready(), fieldErrors: { email: "email_taken" } };
    const next = signupReducer(refused, { type: "field", field: "email", value: "b@exemple.tn" });
    expect(next.fieldErrors.email).toBeUndefined();
    expect(next.fields.email).toBe("b@exemple.tn");
    const gone = signupReducer(
      { ...refused, formError: "network_error" },
      { type: "go", step: "code", transition: "code" },
    );
    expect(gone.formError).toBeNull();
    expect(gone.transition?.key).toBe("code");
  });

  it("picks the ending", () => {
    expect(endingKind("buyer", null)).toBe("buyer");
    expect(endingKind("store", "page")).toBe("store");
    expect(endingKind("store", "here")).toBe("native");
  });
});

describe("phone screens", () => {
  it("gives every profile field a page, in the website's form order", () => {
    expect(PROFILE_PAGES.map((p) => p.id)).toEqual(["type", "identity", "email", "password"]);
    expect(pageOfField("storeName")).toBe(0);
    expect(pageOfField("nickname")).toBe(1);
    expect(pageOfField("email")).toBe(2);
    expect(pageOfField("passwordConfirm")).toBe(3);
    expect(firstField(["password", "nickname"])).toBe("nickname");
    expect(firstFieldOn(1, ["password", "nickname"])).toBe("nickname");
    expect(firstFieldOn(0, ["password", "nickname"])).toBeNull();
  });

  it("maps the flow to screens and fills the bar", () => {
    expect(screenOf("phone", 3)).toBe("phone");
    expect(screenOf("profile", 2)).toBe("email");
    expect(screenOf("profile", 9)).toBe("password");
    expect(SCREENS[SCREENS.length - 1]).toBe("done");
    expect(progressOf("done")).toBe(1);
    expect(progressOf("phone")).toBeGreaterThan(0);
    expect(progressOf("code")).toBeLessThan(progressOf("type"));
    expect(stepNumberOf("profile")).toBe(3);
    expect(stepNumberOf("done")).toBeNull();
  });

  it("edits the formatted number like the website (a deleted space drops a digit)", () => {
    expect(editedPhone("22123", "22 12", null, cleanPhone, formatPhone)).toBe("2212");
    // "22 1" with its space deleted ("221", caret after "22"): the digit before the caret goes.
    expect(editedPhone("221", "221", 2, cleanPhone, formatPhone)).toBe("21");
    expect(editedPhone("", "22", null, cleanPhone, formatPhone)).toBe("22");
  });

  it("masks the e-mail and keeps `next` inside the app", () => {
    expect(maskEmail("amira@exemple.tn")).toBe("a•••@exemple.tn");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil")).toBe("/");
    expect(continueTarget(null)).toEqual({ href: "/check", key: "home" });
    expect(continueTarget("/check?q=x")).toEqual({ href: "/check?q=x", key: "checkNumber" });
    expect(continueTarget("/orders")).toEqual({ href: "/orders", key: "next" });
    expect(storePageUrl("instagram.com/x")).toBe("https://instagram.com/x");
    expect(storePageUrl("https://tayara.tn/a")).toBe("https://tayara.tn/a");
    expect(storePageUrl(" ")).toBeNull();
  });

  it("names unknown error codes `unknown`", () => {
    expect(profileErrorKey("email_taken")).toBe("email_taken");
    expect(profileErrorKey("brand_new_code")).toBe("unknown");
  });
});

describe("demo help", () => {
  const sms = (to: string, text: string, at: string, channel = "sms"): DevMessage =>
    ({ to, text, at, channel, persona: null }) as unknown as DevMessage;

  it("finds the newest code sent to the number", () => {
    const inbox = [
      sms("amira@exemple.tn", "Lien 123456", "3", "email"),
      sms("+21622123456", "TrustLinkTN: 482913", "2"),
      sms("+21622123456", "TrustLinkTN: 111111", "1"),
    ];
    const found = latestSms(inbox, "+21622123456");
    expect(found?.code).toBe("482913");
    expect(splitAtCode(found!)).toEqual(["TrustLinkTN: ", ""]);
    expect(latestSms(inbox, "+21698765432")).toBeNull();
  });

  it("reads a pasted code and names a persona", () => {
    expect(codeFromText("Votre code TrustLinkTN : 482913", 6)).toBe("482913");
    expect(codeFromText("48 29 13", 6)).toBe("482913");
    expect(codeFromText("1234", 6)).toBeNull();
    expect(personaName("Chic store (honest, Instagram)")).toBe("Chic store");
  });
});
