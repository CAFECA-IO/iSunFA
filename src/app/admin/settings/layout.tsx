import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isManagedDeployment } from "@/lib/config/deploy_mode";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  if (isManagedDeployment()) redirect("/admin/dashboard");
  return children;
}
