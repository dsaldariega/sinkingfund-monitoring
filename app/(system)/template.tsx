import type { ReactNode } from "react";

export default function SystemTemplate({ children }: { children: ReactNode }) {
  return <div className="sfm-route-shell">{children}</div>;
}
