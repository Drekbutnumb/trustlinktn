import { act, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { CodeBoxes } from "../CodeBoxes";
import { renderIntl } from "./fixtures";

function Harness({
  onComplete,
  initial = "",
}: {
  onComplete: (v: string) => void;
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CodeBoxes value={value} onChange={setValue} onComplete={onComplete} />
      <output data-testid="value">{value}</output>
    </>
  );
}

const box = (n: number) => screen.getByRole("textbox", { name: `Chiffre ${n} sur 6` });
const value = () => screen.getByTestId("value").textContent;

describe("the six code boxes", () => {
  it("are six numeric inputs named 'Chiffre n sur 6' in a labelled group, left to right", () => {
    renderIntl(<Harness onComplete={() => {}} />);
    const group = screen.getByRole("group", { name: "Le code reçu par e-mail" });
    expect(group).toHaveAttribute("dir", "ltr");
    for (let n = 1; n <= 6; n += 1) {
      expect(box(n)).toHaveAttribute("inputmode", "numeric");
    }
    expect(box(1)).toHaveAttribute("autocomplete", "one-time-code");
    // one Tab stop: the box to type in next
    expect(box(1)).toHaveAttribute("tabindex", "0");
    expect(box(2)).toHaveAttribute("tabindex", "-1");
  });

  it("typing fills a box and moves to the next; letters are ignored", () => {
    renderIntl(<Harness onComplete={() => {}} />);
    act(() => box(1).focus());
    fireEvent.change(box(1), { target: { value: "4" } });
    expect(value()).toBe("4");
    expect(box(2)).toHaveFocus();
    fireEvent.change(box(2), { target: { value: "x" } });
    expect(value()).toBe("4");
    fireEvent.change(box(2), { target: { value: "7" } });
    expect(value()).toBe("47");
    expect(box(3)).toHaveFocus();
    expect(box(3)).toHaveAttribute("tabindex", "0");
  });

  it("Backspace on an empty box goes back and clears the digit before", () => {
    renderIntl(<Harness onComplete={() => {}} initial="123" />);
    act(() => box(4).focus());
    fireEvent.keyDown(box(4), { key: "Backspace" });
    expect(value()).toBe("12");
    expect(box(3)).toHaveFocus();
    fireEvent.keyDown(box(3), { key: "Backspace" });
    expect(value()).toBe("1");
    expect(box(2)).toHaveFocus();
  });

  it("Backspace on a filled box clears it and stays", () => {
    renderIntl(<Harness onComplete={() => {}} initial="123" />);
    act(() => box(3).focus());
    fireEvent.keyDown(box(3), { key: "Backspace" });
    expect(value()).toBe("12");
    expect(box(3)).toHaveFocus();
  });

  it("a phone keyboard's delete (the box emptied, no key) clears the digit", () => {
    renderIntl(<Harness onComplete={() => {}} initial="123" />);
    fireEvent.change(box(3), { target: { value: "" } });
    expect(value()).toBe("12");
  });

  it("the arrows move between the boxes", () => {
    renderIntl(<Harness onComplete={() => {}} initial="1234" />);
    act(() => box(3).focus());
    fireEvent.keyDown(box(3), { key: "ArrowLeft" });
    expect(box(2)).toHaveFocus();
    fireEvent.keyDown(box(2), { key: "ArrowRight" });
    expect(box(3)).toHaveFocus();
    fireEvent.keyDown(box(3), { key: "Home" });
    expect(box(1)).toHaveFocus();
    fireEvent.keyDown(box(1), { key: "End" });
    expect(box(5)).toHaveFocus();
  });

  it("a pasted code fills every box and is sent once, at the sixth digit", () => {
    const onComplete = vi.fn();
    renderIntl(<Harness onComplete={onComplete} />);
    fireEvent.paste(box(3), { clipboardData: { getData: () => "Votre code : 482 913" } });
    expect(value()).toBe("482913");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("482913");
    expect(box(6)).toHaveFocus();
  });

  it("an autofilled code (all six in one box) fills the boxes too", () => {
    const onComplete = vi.fn();
    renderIntl(<Harness onComplete={onComplete} />);
    fireEvent.change(box(1), { target: { value: "123456" } });
    expect(value()).toBe("123456");
    expect(onComplete).toHaveBeenCalledWith("123456");
  });

  it("typing the sixth digit sends the code", () => {
    const onComplete = vi.fn();
    renderIntl(<Harness onComplete={onComplete} initial="12345" />);
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.change(box(6), { target: { value: "6" } });
    expect(onComplete).toHaveBeenCalledWith("123456");
  });

  it("a click past the typed digits lands on the first empty box", () => {
    renderIntl(<Harness onComplete={() => {}} initial="12" />);
    act(() => box(5).focus());
    expect(box(3)).toHaveFocus();
  });
});
