import { Component, type ReactNode } from "react";

import { goHome } from "../navigation";
import { ErrorScreen } from "./ErrorScreen";

interface ScreenBoundaryState {
  error: Error | null;
}

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === "string" ? value : "Unknown error", { cause: value });
}

/**
 * One screen's error boundary (the website's route `error.tsx`, drawn inside its frame): a render
 * error of the screen shows the error screen in its place, the navigator and the tab bar stay.
 * "Réessayer" draws the screen again; "Retour à l'accueil" shows Accueil (and clears the error, as
 * leaving a page does on the website).
 */
export class ScreenBoundary extends Component<{ children?: ReactNode }, ScreenBoundaryState> {
  state: ScreenBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ScreenBoundaryState {
    return { error: toError(error) };
  }

  reset = () => {
    this.setState({ error: null });
  };

  home = () => {
    goHome();
    this.reset();
  };

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return <ErrorScreen error={error} onRetry={this.reset} onHome={this.home} />;
  }
}

/**
 * What wraps every screen of a navigator (`screenLayout`): its error boundary, keyed by `account`
 * when given (the tabs: `useAccountKey()`), so the screen is drawn again for another account.
 */
export function ScreenFrame({ account = 0, children }: { account?: number; children: ReactNode }) {
  return <ScreenBoundary key={account}>{children}</ScreenBoundary>;
}
