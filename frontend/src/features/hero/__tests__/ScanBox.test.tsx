import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderHero } from "./render";
import { ScanBox } from "../components/ScanBox";

const LABEL = "Lien de boutique ou numéro";

function input(): HTMLInputElement {
  return screen.getByLabelText(LABEL);
}

/** Types like a visitor: one character per change event. */
function type(text: string) {
  const field = input();
  for (const char of text) {
    fireEvent.change(field, { target: { value: field.value + char } });
  }
}

describe("ScanBox", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the labelled box, the Scanner button and the buyer helper", () => {
    renderHero(<ScanBox onScan={vi.fn()} />);
    expect(input()).toHaveAttribute("type", "text");
    expect(input().closest("[dir]")).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("button", { name: "Scanner" })).toHaveAttribute("type", "submit");
    expect(
      screen.getByText("Boutiques : sans inscription · Numéros : compte vérifié par code SMS"),
    ).toBeInTheDocument();
  });

  it("never submits natively (a lookup input must not reach a URL)", () => {
    renderHero(<ScanBox onScan={vi.fn()} />);
    const form = input().closest("form");
    expect(form).toHaveAttribute("method", "post");
  });

  it("shows the typewriter samples only while idle and empty", () => {
    const { container, rerender } = renderHero(<ScanBox onScan={vi.fn()} />);
    const samples = () => container.querySelector('[data-slot="scan-samples"]');
    expect(samples()).not.toBeNull();

    type("i");
    expect(samples()).toBeNull();

    fireEvent.change(input(), { target: { value: "" } });
    expect(samples()).not.toBeNull();

    rerender(<ScanBox onScan={vi.fn()} idle={false} />);
    expect(samples()).toBeNull();
  });

  it("names the platform of a pasted link and scans it on submit", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />);
    fireEvent.change(input(), { target: { value: "instagram.com/chic.store.demo" } });
    expect(screen.getByRole("status")).toHaveTextContent("Détecté : Instagram");

    fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith({
      kind: "link",
      platform: "instagram",
      value: "instagram.com/chic.store.demo",
      display: "instagram.com/chic.store.demo",
      mode: "buyer",
    });
  });

  it("scans on Enter (form submit)", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />);
    fireEvent.change(input(), { target: { value: "vm.tiktok.com/ZMabc123" } });
    fireEvent.submit(input().closest("form")!);
    expect(onScan).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "link", platform: "tiktokShare", mode: "buyer" }),
    );
  });

  it("formats a Tunisian number while typing and sends it as E.164", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />);
    type("22123456");
    expect(input().value).toBe("+216 22 123 456");
    expect(screen.getByRole("status")).toHaveTextContent("Détecté : numéro tunisien");

    fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
    expect(onScan).toHaveBeenCalledWith({
      kind: "phone",
      platform: "phone",
      value: "+21622123456",
      display: "+216 22 123 456",
      mode: "buyer",
    });
  });

  it("shows no chip and does not scan an empty box", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
    expect(onScan).not.toHaveBeenCalled();
    expect(input()).toHaveFocus();
  });

  it("scans unknown text as unknown, without a chip", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />);
    fireEvent.change(input(), { target: { value: "bestdeals" } });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
    expect(onScan).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "unknown", platform: null, value: "bestdeals" }),
    );
  });

  it("in store mode the button says Vérifier, the helper changes and links are refused", () => {
    const onScan = vi.fn();
    renderHero(<ScanBox onScan={onScan} />, { provider: { defaultMode: "store" } });
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeInTheDocument();
    // The store helper has no short phone variant: the same text sits in both spans.
    expect(
      screen.getAllByText(
        "Boutiques vérifiées · connexion requise · numéro complet exact · rapport privé et filigrané",
      ),
    ).toHaveLength(2);

    fireEvent.change(input(), { target: { value: "instagram.com/chic.store.demo" } });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Vérifier" }));
    expect(onScan).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "unknown", mode: "store" }),
    );

    fireEvent.change(input(), { target: { value: "+216 29 510 107" } });
    expect(screen.getByRole("status")).toHaveTextContent("Détecté : numéro tunisien");
    fireEvent.click(screen.getByRole("button", { name: "Vérifier" }));
    expect(onScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "phone", value: "+21629510107", mode: "store" }),
    );
  });

  it("reads the English catalog too", () => {
    renderHero(<ScanBox onScan={vi.fn()} />, { locale: "en" });
    expect(screen.getByLabelText("Store link or number")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Scan" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Store link or number"), {
      target: { value: "tayara.tn/item/1" },
    });
    expect(screen.getByRole("status")).toHaveTextContent("Detected: Tayara listing");
  });

  it("blocks the button while loading", () => {
    renderHero(<ScanBox onScan={vi.fn()} loading />);
    expect(screen.getByRole("button", { name: /Scanner/ })).toBeDisabled();
  });

  it("keeps the same button content while loading (no spinner, so no width change)", () => {
    const onScan = vi.fn();
    const { rerender } = renderHero(<ScanBox onScan={onScan} />);
    const button = screen.getByRole("button", { name: "Scanner" });
    const idleMarkup = button.innerHTML;
    expect(button).not.toHaveAttribute("aria-busy");

    rerender(<ScanBox onScan={onScan} loading />);
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelector('[data-slot="spinner"]')).toBeNull();
    expect(button.innerHTML).toBe(idleMarkup);
    // Blocked, but not dimmed: the drawing's button looks the same during a scan.
    expect(button.className).toContain("data-[disabled]:opacity-100");
    expect(button.className).not.toContain("data-[disabled]:opacity-60");
  });
});
