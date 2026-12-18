"use client";

import { createContext } from "react";

// Only the server decides the deployment mode. No platform variables reach the client.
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
