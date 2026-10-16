// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Tab, TabList, TabPanel, Tabs } from "../tabs";

afterEach(cleanup);

function Console(props: { onValueChange?: (v: string) => void; value?: string }) {
  return (
    <Tabs defaultValue="facts" {...props}>
      <TabList aria-label="Rapport">
        <Tab value="facts">Faits</Tab>
        <Tab value="replies">Réponses</Tab>
        <Tab value="history">Historique</Tab>
      </TabList>
      <TabPanel value="facts">Panneau faits</TabPanel>
      <TabPanel value="replies">Panneau réponses</TabPanel>
      <TabPanel value="history">Panneau historique</TabPanel>
    </Tabs>
  );
}

describe("Tabs", () => {
  it("renders WAI-ARIA roles and wires tabs to panels", () => {
    render(<Console />);
    const list = screen.getByRole("tablist", { name: "Rapport" });
    expect(list).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0].tagName).toBe("BUTTON");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");

    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveTextContent("Panneau faits");
    expect(tabs[0]).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveAttribute("aria-labelledby", tabs[0].id);
    expect(screen.queryByText("Panneau réponses")).not.toBeInTheDocument();
  });

  it("styles the active tab with the red underline and uses a roving tabindex", () => {
    render(<Console />);
    const [facts, replies] = screen.getAllByRole("tab");
    expect(facts).toHaveAttribute("data-state", "active");
    // one red bar under the active tab, gliding from tab to tab (TabInk)
    const ink = screen.getByRole("tablist").querySelector('[data-slot="tab-ink"]');
    expect(ink).toHaveClass("bg-red");
    expect(facts).toHaveAttribute("tabindex", "0");
    expect(replies).toHaveAttribute("tabindex", "-1");
  });

  it("keeps the panel a visible focus stop (its content is not focusable)", () => {
    render(<Console />);
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("tabindex", "0");
    expect(panel.className).toContain("focus-visible:outline-2");
    expect(panel.className).toContain("focus-visible:outline-red");
    expect(panel.className).not.toContain("outline-none");
    panel.focus();
    expect(panel).toHaveFocus();
  });

  it("switches panel on click and reports the change", () => {
    const onValueChange = vi.fn();
    render(<Console onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(onValueChange).toHaveBeenCalledWith("replies");
    expect(screen.getByRole("tab", { name: "Réponses" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panneau réponses");
  });

  it("moves focus and activates with arrows (wrapping), Home and End", () => {
    render(<Console />);
    const [facts, replies, history] = screen.getAllByRole("tab");
    facts.focus();
    fireEvent.keyDown(facts, { key: "ArrowRight" });
    expect(replies).toHaveFocus();
    expect(replies).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panneau réponses");

    fireEvent.keyDown(replies, { key: "ArrowLeft" });
    expect(facts).toHaveFocus();
    fireEvent.keyDown(facts, { key: "ArrowLeft" });
    expect(history).toHaveFocus();
    expect(history).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(history, { key: "ArrowRight" });
    expect(facts).toHaveFocus();

    fireEvent.keyDown(facts, { key: "End" });
    expect(history).toHaveFocus();
    fireEvent.keyDown(history, { key: "Home" });
    expect(facts).toHaveFocus();
    expect(facts).toHaveAttribute("aria-selected", "true");
  });

  it("skips disabled tabs when navigating with the keyboard", () => {
    render(
      <Tabs defaultValue="a">
        <TabList>
          <Tab value="a">A</Tab>
          <Tab value="b" disabled>
            B
          </Tab>
          <Tab value="c">C</Tab>
        </TabList>
        <TabPanel value="a">PA</TabPanel>
        <TabPanel value="c">PC</TabPanel>
      </Tabs>,
    );
    const a = screen.getByRole("tab", { name: "A" });
    a.focus();
    fireEvent.keyDown(a, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "C" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("PC");
  });

  it("honours a controlled value", () => {
    const onValueChange = vi.fn();
    render(<Console value="history" onValueChange={onValueChange} />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panneau historique");
    fireEvent.click(screen.getByRole("tab", { name: "Faits" }));
    expect(onValueChange).toHaveBeenCalledWith("facts");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panneau historique");
  });

  it("keeps inactive panels mounted but hidden with keepMounted", () => {
    render(
      <Tabs defaultValue="a">
        <TabList>
          <Tab value="a">A</Tab>
          <Tab value="b">B</Tab>
        </TabList>
        <TabPanel value="a" keepMounted>
          PA
        </TabPanel>
        <TabPanel value="b" keepMounted>
          PB
        </TabPanel>
      </Tabs>,
    );
    expect(screen.getByText("PB")).not.toBeVisible();
    expect(screen.getByText("PA")).toBeVisible();
  });
});
