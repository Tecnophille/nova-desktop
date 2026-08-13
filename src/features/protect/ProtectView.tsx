import type { ReactNode } from "react";

export type ProtectTab = "focus" | "limits";

export function ProtectView({
  tab,
  onTab,
  children,
}: {
  tab: ProtectTab;
  onTab: (tab: ProtectTab) => void;
  children: ReactNode;
}) {
  return (
    <div className="protect-shell page-enter">
      <div className="protect-tabs" role="tablist" aria-label="Protect">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "focus"}
          className={tab === "focus" ? "active" : ""}
          onClick={() => onTab("focus")}
        >
          Focus
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "limits"}
          className={tab === "limits" ? "active" : ""}
          onClick={() => onTab("limits")}
        >
          Limits
        </button>
      </div>
      {children}
    </div>
  );
}
