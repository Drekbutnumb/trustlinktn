// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Input, inputVariants } from "../input";
import { Kbd } from "../kbd";

afterEach(cleanup);

describe("Input", () => {
  it("renders a real text input inside a relative wrapper (44px sans by default)", () => {
    const { container } = render(<Input aria-label="Numéro" />);
    const input = screen.getByRole("textbox", { name: "Numéro" });
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("data-slot", "input");
    expect(input.className).toContain("h-11");
    expect(input.className).toContain("font-sans");
    expect(input).not.toHaveAttribute("aria-invalid");

    // The wrapper exists so an overlay (the typewriter) can be positioned over the field.
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveAttribute("data-slot", "input-wrapper");
    expect(wrapper.className).toContain("relative");
    expect(wrapper.contains(input)).toBe(true);
    expect(container.querySelector('[data-slot="input-leading"]')).toBeNull();
    expect(container.querySelector('[data-slot="input-trailing"]')).toBeNull();
  });

  it("is the 60px mono field with variant=scanner", () => {
    render(<Input variant="scanner" aria-label="Lien de boutique ou numéro" />);
    const input = screen.getByRole("textbox");
    expect(input.className).toContain("h-[60px]");
    expect(input.className).toContain("font-mono");
    expect(input.className).not.toContain("h-11");
  });

  it("keeps a red keyboard focus ring and a placeholder in the faint token", () => {
    const className = inputVariants();
    expect(className).toContain("focus-visible:outline-red");
    expect(className).toContain("placeholder:text-faint");
    expect(className).toContain("motion-reduce:transition-none");
  });

  it("marks the error state with aria-invalid", () => {
    const { rerender } = render(<Input aria-label="Code" invalid />);
    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toBeInvalid();
    expect(input.className).toContain("aria-invalid:border-red-line");

    rerender(<Input aria-label="Code" invalid={false} />);
    expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-invalid");

    // A caller that sets the ARIA attribute itself is respected.
    rerender(<Input aria-label="Code" aria-invalid="true" />);
    expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows decorative leading and trailing slots and makes room for them", () => {
    const { container } = render(
      <Input
        variant="scanner"
        aria-label="Lien"
        leading={<svg data-testid="lead" />}
        trailing={
          <>
            <Kbd>Ctrl</Kbd>
            <Kbd>V</Kbd>
          </>
        }
      />,
    );
    const input = screen.getByRole("textbox");
    const leading = container.querySelector('[data-slot="input-leading"]') as HTMLElement;
    const trailing = container.querySelector('[data-slot="input-trailing"]') as HTMLElement;
    expect(leading.contains(screen.getByTestId("lead"))).toBe(true);
    expect(trailing.querySelectorAll('[data-slot="kbd"]')).toHaveLength(2);
    // Slots never catch the pointer: a click on them reaches the field.
    expect(leading.className).toContain("pointer-events-none");
    expect(trailing.className).toContain("pointer-events-none");
    // Logical paddings, so the slots swap sides in Arabic.
    expect(input.className).toContain("ps-12");
    expect(input.className).toContain("pe-[92px]");
    expect(leading.className).toContain("start-3.5");
    expect(trailing.className).toContain("end-3");
  });

  it("pads the default variant for its slots", () => {
    expect(inputVariants({ variant: "default", hasLeading: true })).toContain("ps-10");
    expect(inputVariants({ variant: "default", hasTrailing: true })).toContain("pe-10");
    expect(inputVariants({ variant: "default" })).not.toContain("pe-10");
  });

  it("forwards input attributes, events and the ref", () => {
    const onChange = vi.fn();
    const ref = React.createRef<HTMLInputElement>();
    render(
      <Input
        ref={ref}
        type="tel"
        inputMode="tel"
        name="phone"
        placeholder="+216 22 123 456"
        autoComplete="tel"
        onChange={onChange}
        className="text-center"
        wrapperClassName="max-w-sm"
      />,
    );
    const input = screen.getByPlaceholderText("+216 22 123 456") as HTMLInputElement;
    expect(ref.current).toBe(input);
    expect(input).toHaveAttribute("type", "tel");
    expect(input).toHaveAttribute("name", "phone");
    expect(input).toHaveAttribute("autocomplete", "tel");
    expect(input.className).toContain("text-center");
    expect(input.parentElement?.className).toContain("max-w-sm");
    fireEvent.change(input, { target: { value: "+216 29 510 107" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("+216 29 510 107");
  });

  it("is named by a <label> and can be disabled", () => {
    render(
      <>
        <label htmlFor="otp">Code reçu</label>
        <Input id="otp" disabled />
      </>,
    );
    const input = screen.getByLabelText("Code reçu");
    expect(input).toBeDisabled();
    expect(input.className).toContain("disabled:cursor-not-allowed");
  });
});
