import { Component, type ReactNode } from "react";

/** Shows what went wrong instead of a blank page, with a way out. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("CampusLens crashed:", error); }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="glass squircle max-w-lg p-6">
          <h1 className="font-display text-xl font-semibold">Something went wrong</h1>
          <p className="mt-1 text-sm text-muted">This page hit an error. Reload, or sign out and back in. If it keeps happening, send a screenshot of this box.</p>
          <pre className="mt-4 max-h-48 overflow-auto rounded-xl bg-line p-3 text-xs whitespace-pre-wrap">{e.message}{"\n"}{(e.stack || "").split("\n").slice(1, 4).join("\n")}</pre>
          <div className="mt-4 flex gap-2">
            <button className="rounded-xl bg-coral px-4 py-2 text-sm font-medium text-white" onClick={() => location.reload()}>Reload</button>
            <button className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-line" onClick={() => { localStorage.removeItem("token"); location.href = "/"; }}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }
}
