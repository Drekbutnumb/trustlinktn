import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Ltr } from "../ltr";

describe("Ltr", () => {
  it("isolates a left-to-right piece inside right-to-left text", () => {
    render(
      <p dir="rtl">
        رقم <Ltr>+216 22 •• ••• 101</Ltr>
      </p>,
    );
    const piece = screen.getByText("+216 22 •• ••• 101");
    expect(piece.tagName).toBe("BDI");
    expect(piece).toHaveAttribute("dir", "ltr");
  });
});
