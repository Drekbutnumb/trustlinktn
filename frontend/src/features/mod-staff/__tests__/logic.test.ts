import { describe, expect, it } from "vitest";

import { EMPTY_CREATE, type StaffAccount } from "../data";
import {
  activeAdmins,
  canCreate,
  createErrorKey,
  createFieldErrors,
  emailValid,
  filterAccounts,
  generatePassword,
  nicknameFrom,
  nicknameValid,
  passwordStrength,
  rowErrorKey,
  rowGuards,
  sortAccounts,
} from "../logic";

const account = (over: Partial<StaffAccount>): StaffAccount => ({
  id: "a",
  email: "a@t.tn",
  nickname: "a.team",
  display_name: "A",
  role: "moderator",
  status: "active",
  email_code_on: false,
  created_at: "2026-10-01T00:00:00Z",
  last_active_at: null,
  ...over,
});

const nour = account({ id: "nour", role: "admin", display_name: "Nour", email_code_on: true });
const sana = account({ id: "sana", display_name: "Sana" });
const hedi = account({ id: "hedi", display_name: "Hedi", status: "suspended" });

describe("the form's rules", () => {
  it("checks the nickname format of the contract", () => {
    expect(nicknameValid("sana.team")).toBe(true);
    expect(nicknameValid("ab")).toBe(false);
    expect(nicknameValid("Sana")).toBe(false);
    expect(nicknameValid("a".repeat(21))).toBe(false);
  });
  it("proposes a nickname from the e-mail", () => {
    expect(nicknameFrom("Sana.Team@demo.tn")).toBe("sana.team");
    expect(nicknameFrom("hédi-ben@x.tn")).toBe("h.di.ben");
    expect(nicknameFrom("..a@x.tn")).toBe("a");
  });
  it("needs every field to be right", () => {
    expect(emailValid("a@b.tn")).toBe(true);
    expect(emailValid("nope")).toBe(false);
    expect(createFieldErrors(EMPTY_CREATE)).toEqual({
      email: true,
      nickname: true,
      display_name: true,
      password: true,
    });
    expect(
      canCreate({
        email: "sana.team@demo.tn",
        nickname: "sana.team",
        display_name: "Sana",
        role: "moderator",
        password: "TrustDemo#2026",
      }),
    ).toBe(true);
  });
});

describe("the generated password", () => {
  const counter = (count: number) => Uint32Array.from({ length: count }, (_, i) => i * 7 + 3);
  it("has the asked length and one of each class", () => {
    const p = generatePassword(14, counter);
    expect(p).toHaveLength(14);
    expect(p).toMatch(/[A-Z]/);
    expect(p).toMatch(/[a-z]/);
    expect(p).toMatch(/\d/);
    expect(p).toMatch(/[^A-Za-z0-9]/);
    expect(generatePassword(14, counter)).toBe(p);
  });
  it("never goes under eight characters", () => {
    expect(generatePassword(3, counter)).toHaveLength(8);
  });
  it("uses the browser's random source by default", () => {
    const a = generatePassword();
    const b = generatePassword();
    expect(a).toHaveLength(14);
    expect(a).not.toBe(b);
  });
  it("rates a password by length and classes", () => {
    expect(passwordStrength("abc")).toBe("weak");
    expect(passwordStrength("abcdefgh1")).toBe("ok");
    expect(passwordStrength("Abcdefgh1234!")).toBe("strong");
  });
});

describe("the row guards", () => {
  const all = [nour, sana, hedi];
  it("protect the admin's own account", () => {
    const g = rowGuards(nour, "nour", all);
    expect(g.changeRole).toEqual({ ok: false, reason: "notYourself" });
    expect(g.suspend).toEqual({ ok: false, reason: "notYourself" });
    expect(g.codeOff).toEqual({ ok: true });
  });
  it("keep the last active admin", () => {
    const g = rowGuards(nour, "other", all);
    expect(g.changeRole).toEqual({ ok: false, reason: "lastAdmin" });
    expect(g.suspend).toEqual({ ok: false, reason: "lastAdmin" });
    const second = account({ id: "b", role: "admin" });
    expect(rowGuards(nour, "other", [...all, second]).suspend).toEqual({ ok: true });
    expect(activeAdmins([...all, second])).toBe(2);
  });
  it("let a suspended account be reactivated and a code be turned off once", () => {
    const g = rowGuards(hedi, "nour", all);
    expect(g.suspend).toEqual({ ok: true });
    expect(g.codeOff).toEqual({ ok: false, reason: "codeAlreadyOff" });
    expect(rowGuards(sana, "nour", all)).toEqual({
      changeRole: { ok: true },
      suspend: { ok: true },
      codeOff: { ok: false, reason: "codeAlreadyOff" },
    });
  });
});

describe("the list", () => {
  const all = [hedi, sana, nour];
  it("puts active accounts, then admins, then names first", () => {
    expect(sortAccounts(all).map((a) => a.id)).toEqual(["nour", "sana", "hedi"]);
  });
  it("filters by role, state and words", () => {
    expect(filterAccounts(all, { role: "admin", status: "all", q: "" }).map((a) => a.id)).toEqual(["nour"]);
    expect(filterAccounts(all, { role: "all", status: "suspended", q: "" }).map((a) => a.id)).toEqual(["hedi"]);
    expect(filterAccounts(all, { role: "all", status: "all", q: "SAN" }).map((a) => a.id)).toEqual(["sana"]);
  });
});

describe("the words of the errors", () => {
  it("map the guards' codes and fold the rest", () => {
    expect(createErrorKey("email_taken")).toBe("email_taken");
    expect(createErrorKey("nickname_taken")).toBe("nickname_taken");
    expect(createErrorKey("weak_password")).toBe("weak_password");
    expect(createErrorKey("x")).toBe("unknown");
    expect(rowErrorKey("last_admin")).toBe("last_admin");
    expect(rowErrorKey("not_yourself")).toBe("not_yourself");
    expect(rowErrorKey("x")).toBe("unknown");
  });
});
