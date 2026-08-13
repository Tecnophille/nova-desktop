import { Component, type ErrorInfo, type ReactNode } from "react";
import { StatusPage } from "../features/status/StatusPage";

type Props = {
  children: ReactNode;
  scope?: "app" | "view";
  onReset?: () => void;
};
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Nova Desktop crash", error, info);
  }

  private clear = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;

    const view = this.props.scope === "view";
    return (
      <StatusPage
        kind="crash"
        layout={view ? "panel" : "full"}
        title={view ? "This section tripped" : undefined}
        body={
          view
            ? "Go back to Now — your limits, desk, and focus are still on this PC."
            : undefined
        }
        detail={this.state.error.message}
        extra={
          view ? (
            <p className="status-hint">The rest of Nova is still running in the background.</p>
          ) : null
        }
        actions={[
          {
            label: view ? "Try this page again" : "Try again",
            onClick: this.clear,
          },
          view
            ? {
                label: "Back to Now",
                kind: "quiet" as const,
                onClick: () => {
                  this.clear();
                  this.props.onReset?.();
                },
              }
            : {
                label: "Reload app",
                kind: "quiet" as const,
                onClick: () => {
                  this.clear();
                  window.location.reload();
                },
              },
        ]}
      />
    );
  }
}
