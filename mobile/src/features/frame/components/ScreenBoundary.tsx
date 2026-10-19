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

export function ScreenFrame({ account = 0, children }: { account?: number; children: ReactNode }) {
  return <ScreenBoundary key={account}>{children}</ScreenBoundary>;
}
