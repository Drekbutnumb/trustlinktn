import { describe, expect, it } from "vitest";

import { hoursGroups } from "../rules";

describe("the shop's hours for a pick-up", () => {
  it("joins the days that keep the same hours", () => {
    const day = [["10:00", "18:00"]];
    expect(
      hoursGroups({ mon: day, tue: day, wed: day, thu: day, fri: day, sat: [["10:00", "13:00"]] }),
    ).toEqual([
      { from: "mon", to: "fri", ranges: ["10:00–18:00"] },
      { from: "sat", to: "sat", ranges: ["10:00–13:00"] },
    ]);
  });

  it("leaves a closed day out and never joins across it", () => {
    const day = [
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ];
    expect(hoursGroups({ mon: day, wed: day })).toEqual([
      { from: "mon", to: "mon", ranges: ["09:00–12:00", "14:00–18:00"] },
      { from: "wed", to: "wed", ranges: ["09:00–12:00", "14:00–18:00"] },
    ]);
  });

  it("says nothing without hours", () => {
    expect(hoursGroups(null)).toEqual([]);
    expect(hoursGroups({ sun: [] })).toEqual([]);
  });
});
