import { describe, expect, it } from "vitest";

import {
  cellKey,
  cellLabel,
  csvOf,
  dayOf,
  disputeStanding,
  doneKey,
  isTyping,
  labelEdge,
  moveCursor,
  prefillOf,
  readDone,
  toldOnReception,
  valueNamer,
  zoneRows,
} from "../tools";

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

describe("Réputation › Litiges", () => {
  it("reads the server's turn, so a dispute settled with the buyer is not 'à répondre'", () => {
    const d = { to_answer: false, answered: false, status: "resolved_by_agreement" };
    expect(disputeStanding(d)).toBe("resolved");
    expect(disputeStanding({ ...d, to_answer: true, status: "awaiting_response" })).toBe(
      "toAnswer",
    );
    expect(disputeStanding({ ...d, answered: true, status: "disputed" })).toBe("answered");
    expect(disputeStanding({ ...d, status: "closed_by_moderation" })).toBe("closed");
    expect(disputeStanding({ ...d, status: "submitted" })).toBe("open");
  });
});

describe("Stock", () => {
  const axes = [
    {
      code: "colour",
      values: [{ code: "beige", name: { fr: "Beige", ar: "بيج", en: "Beige" } }],
    },
    { code: "size_clothes", values: [{ code: "xl", name: { fr: "XL", ar: "XL", en: "XL" } }] },
  ];
  it("names a cell as the product window does, never by its codes", () => {
    const name = valueNamer(axes, "fr");
    expect(cellLabel({ colour: "beige", size_clothes: "xl" }, name)).toBe("Beige · XL");
    expect(cellLabel({ colour: "beige" }, valueNamer(axes, "ar"))).toBe("بيج");
    // a code the reference does not know reads as itself
    expect(cellLabel({ colour: "mauve" }, name)).toBe("mauve");
  });
  it("counts the readers told by a reception: only cells that were at 0", () => {
    const cells = [
      { options: { colour: "beige", size_clothes: "xl" }, stock: 0, waiting: 4 },
      { options: { colour: "beige", size_clothes: "m" }, stock: 2, waiting: 1 },
      { options: { colour: "beige", size_clothes: "s" }, stock: 0, waiting: 3 },
    ];
    const told = toldOnReception(cells, { 0: 6, 1: 2 });
    expect(told.n).toBe(4);
    expect(told.keys).toEqual([cellKey({ size_clothes: "xl", colour: "beige" })]);
  });
});

describe("Marché › Les prix", () => {
  it("runs a label inward near an end of the line, centred in the middle", () => {
    expect(labelEdge(0)).toBe("start");
    expect(labelEdge(50)).toBe("center");
    expect(labelEdge(100)).toBe("end");
  });
});

describe("Livraison › Zones et frais", () => {
  const govs = [
    { code: "tunis", region: "north" },
    { code: "sfax", region: "centre" },
    { code: "gabes", region: "south" },
  ];
  it("lists every governorate with one fee everywhere", () => {
    const rows = zoneRows(govs, { fee_plan: "flat", flat_fee: "7.000", default_delay_days: 2 });
    expect(rows.map((r) => [r.code, r.fee, r.delay, r.served])).toEqual([
      ["tunis", "7.000", 2, true],
      ["sfax", "7.000", 2, true],
      ["gabes", "7.000", 2, true],
    ]);
  });
  it("asks the South's own fee, and zone by zone leaves the others unserved", () => {
    expect(
      zoneRows(govs, { fee_plan: "flat_south", flat_fee: "7.000", south_fee: "9.000" })[2]!.fee,
    ).toBe("9.000");
    const per = zoneRows(govs, {
      fee_plan: "per_governorate",
      default_delay_days: 3,
      zones: [{ governorate: "sfax", fee: "8.000", delay_days: 1 }],
    });
    expect(per.map((r) => [r.code, r.fee, r.delay, r.served])).toEqual([
      ["tunis", null, null, false],
      ["sfax", "8.000", 1, true],
      ["gabes", null, null, false],
    ]);
  });
});
