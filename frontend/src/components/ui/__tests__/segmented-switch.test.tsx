// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { SegmentedSwitch } from "../segmented-switch";

afterEach(cleanup);

const options = [
  { value: "buyer", label: "Je suis acheteur" },
  { value: "store", label: "Je suis une boutique" },
] as const;

describe("SegmentedSwitch", () => {
  it("renders a radiogroup of real buttons with radio semantics", () => {
    render(<SegmentedSwitch aria-label="Mode" options={options} defaultValue="buyer" />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    expect(group).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(radios[0].tagName).toBe("BUTTON");
    expect(radios[0]).toHaveAttribute("type", "button");
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    expect(radios[1]).toHaveAttribute("aria-checked", "false");
  });

  it("uses a roving tabindex: only the selected option is tabbable", () => {
    render(<SegmentedSwitch aria-label="Mode" options={options} defaultValue="store" />);
    const [buyer, store] = screen.getAllByRole("radio");
    expect(buyer).toHaveAttribute("tabindex", "-1");
    expect(store).toHaveAttribute("tabindex", "0");
  });

  it("renders the sliding highlight only inside the selected option", () => {
    const { container } = render(
      <SegmentedSwitch aria-label="Mode" options={options} defaultValue="buyer" />,
    );
    const pills = container.querySelectorAll('[data-slot="segmented-pill"]');
    expect(pills).toHaveLength(1);
    expect(pills[0].closest('[role="radio"]')).toHaveAttribute("data-value", "buyer");
  });

  it("selects on click (uncontrolled) and reports the change", () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedSwitch
        aria-label="Mode"
        options={options}
        defaultValue="buyer"
        onValueChange={onValueChange}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Je suis une boutique" }));
    expect(onValueChange).toHaveBeenCalledWith("store");
    expect(screen.getByRole("radio", { name: "Je suis une boutique" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Je suis acheteur" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("does not re-fire when the selected option is clicked again", () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedSwitch
        aria-label="Mode"
        options={options}
        defaultValue="buyer"
        onValueChange={onValueChange}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Je suis acheteur" }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("respects a controlled value", () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedSwitch
        aria-label="Mode"
        options={options}
        value="buyer"
        onValueChange={onValueChange}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Je suis une boutique" }));
    expect(onValueChange).toHaveBeenCalledWith("store");
    // Parent did not update the prop: stays on buyer.
    expect(screen.getByRole("radio", { name: "Je suis acheteur" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("moves and selects with the arrow keys, wrapping around, and with Home/End", () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedSwitch
        aria-label="Mode"
        options={options}
        defaultValue="buyer"
        onValueChange={onValueChange}
      />,
    );
    const [buyer, store] = screen.getAllByRole("radio");
    buyer.focus();
    fireEvent.keyDown(buyer, { key: "ArrowRight" });
    expect(onValueChange).toHaveBeenLastCalledWith("store");
    expect(store).toHaveAttribute("aria-checked", "true");
    expect(store).toHaveFocus();

    fireEvent.keyDown(store, { key: "ArrowRight" });
    expect(onValueChange).toHaveBeenLastCalledWith("buyer");
    expect(buyer).toHaveFocus();

    fireEvent.keyDown(buyer, { key: "ArrowLeft" });
    expect(store).toHaveAttribute("aria-checked", "true");
    expect(store).toHaveFocus();

    fireEvent.keyDown(store, { key: "Home" });
    expect(buyer).toHaveAttribute("aria-checked", "true");
    expect(buyer).toHaveFocus();

    fireEvent.keyDown(buyer, { key: "End" });
    expect(store).toHaveAttribute("aria-checked", "true");
    expect(store).toHaveFocus();
  });

  it("styles the labels like the phone drawing under md and the desktop one from md", () => {
    render(<SegmentedSwitch aria-label="Mode" options={options} defaultValue="buyer" />);
    for (const radio of screen.getAllByRole("radio")) {
      // phone: 0 14px, 600 selected / 500 others; desktop: 0 16px, 700 for both
      expect(radio).toHaveClass("px-3.5", "md:px-4");
      expect(radio).toHaveClass(
        "font-medium",
        "max-md:data-[state=on]:font-semibold",
        "md:font-bold",
      );
    }
  });

  it("skips disabled options with the keyboard", () => {
    const three = [
      { value: "a", label: "A" },
      { value: "b", label: "B", disabled: true },
      { value: "c", label: "C" },
    ];
    render(<SegmentedSwitch aria-label="Trois" options={three} defaultValue="a" />);
    const a = screen.getByRole("radio", { name: "A" });
    a.focus();
    fireEvent.keyDown(a, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "C" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "B" })).toBeDisabled();
  });
});
