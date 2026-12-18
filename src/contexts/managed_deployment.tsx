"use client";

import { createContext } from "react";

// Info: (20261218 - Codex) 由伺服器判定部署模式，客戶端僅接收布林值。
export const ManagedDeploymentContext = createContext(false);

export function DeploymentProvider({
  value,
  children,
}: {
  value: boolean;
  children: React.ReactNode;
}) {
  return (
    <ManagedDeploymentContext.Provider value={value}>
      {children}
    </ManagedDeploymentContext.Provider>
  );
}
