import { describe, expect, it } from "vitest";

import { csvOf, dayOf, doneKey, isTyping, moveCursor, prefillOf, readDone } from "../tools";

describe("Exporter la liste", () => {
  it("writes a CSV with a header line, quoting what needs it", () => {
    expect(
      csvOf(
        ["Commande", "Montant"],
        [
          ["ORD-1", "89.000"],
          ['La "robe"; beige', null],
        ],
      ),
    ).toBe('Commande;Montant\r\nORD-1;89.000\r\n"La ""robe""; beige";\r\n');
  });
});

describe("Fait aujourd'hui", () => {
  it("keeps one list per Tunis day", () => {
    // 23:30 UTC is already the next day in Tunis
    expect(doneKey(new Date("2026-10-16T23:30:00Z"))).toBe("tl.today.done.2026-10-17");
    expect(doneKey(new Date("2026-10-16T10:00:00Z"))).toBe("tl.today.done.2026-10-16");
  });
  it("reads a broken value as an empty list", () => {
    expect(readDone(null)).toEqual([]);
    expect(readDone("{oops")).toEqual([]);
    expect(readDone('{"key":"x"}')).toEqual([]);
    expect(readDone('[{"key":"question:1","title":"t","result":"r","at":"a"},3]')).toHaveLength(1);
  });
});

describe("the queue's keys", () => {
  it("J goes to the first task, then down; K goes up; both stop at the ends", () => {
    expect(moveCursor(null, 3, "next")).toBe(0);
    expect(moveCursor(0, 3, "next")).toBe(1);
    expect(moveCursor(2, 3, "next")).toBe(2);
    expect(moveCursor(0, 3, "prev")).toBe(0);
    expect(moveCursor(5, 3, "prev")).toBe(1);
    expect(moveCursor(null, 0, "next")).toBe(0);
  });
  it("leaves the keys typed in a field to the field", () => {
    expect(isTyping({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "DIV", isContentEditable: false } as unknown as EventTarget)).toBe(
      false,
    );
    expect(isTyping(null)).toBe(false);
  });
});

describe("Créer ce produit", () => {
  it("fills the name and the longer words as hashtags", () => {
    expect(prefillOf("robe lin taille XL")).toEqual({
      name: "Robe lin taille XL",
      hashtags: ["robe", "lin", "taille"],
    });
    expect(prefillOf("pc 128go")).toEqual({ name: "Pc 128go", hashtags: [] });
    expect(prefillOf("  ")).toEqual({ name: "", hashtags: [] });
  });
});

describe("Congés prévus", () => {
  it("names Tunis days", () => {
    expect(dayOf(new Date("2026-10-16T23:30:00Z"))).toBe("2026-10-17");
    expect(dayOf(new Date("2026-10-16T10:00:00Z"), 3)).toBe("2026-10-19");
  });
});
