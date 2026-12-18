import { jsonOk } from "@/lib/utils/response";
import { checkSystemHealth } from "@/services/system_health.service";

export async function GET() {
  const status = await checkSystemHealth();
  return jsonOk(
    status,
    status.healthy ? "System is healthy" : "System is degraded",
  );
}
