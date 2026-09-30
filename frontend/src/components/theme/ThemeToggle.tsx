"use client";

/**
 * The 44px sun / moon button of the header (docs/design/landing-desktop.dc.html):
 * 1px --line border, 10px radius, transparent background, 18px stroke icon.
 * Sun while dark (click to go light), moon while light.
 *
 * `label` is the accessible name and must come from the messages:
 * t("header.theme.toggle") = "Changer de mode clair / sombre" (messages/fr.json).
 */
import { useTheme } from "./ThemeProvider";

export interface ThemeToggleProps {
  label: string;
  className?: string;
}

export function ThemeToggle({ label, className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-theme-toggle={theme}
      className={[
        "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md border border-line bg-transparent text-text hover:bg-panel2",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

function SunIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="sun"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="moon"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}
