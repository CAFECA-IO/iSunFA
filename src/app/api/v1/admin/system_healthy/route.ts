import { isManagedDeployment } from "@/lib/config/deploy_mode";
import { jsonOk } from "@/lib/utils/response";
import { dbRepo } from "@/repositories/db.repo";
import { SYSTEM_STATUS } from "@/constants/status";
import { dockerService } from "@/services/docker.service";

export async function GET() {
  const managed = isManagedDeployment();
  const status = {
    database: SYSTEM_STATUS.CHECKING as string,
    storage: SYSTEM_STATUS.CHECKING as string,
    timestamp: new Date().toISOString(),
  };

  let allHealthy = true;

  // Info: (20260419 - Luphia) 1. Check Database
  try {
    await dbRepo.checkConnection();
    status.database = SYSTEM_STATUS.HEALTHY;
  } catch (error) {
    status.database = SYSTEM_STATUS.UNHEALTHY;
    console.error("[HealthCheck] Database error:", error);
    allHealthy = false;
  }

  // Info: (20261015 - Luphia) 原第 2 項區塊鏈檢查（getBlockNumber）隨區塊鏈退役移除

  // Info: (20260419 - Luphia) 3. Check Storage
  const storageDomain = process.env.STORAGE_DOMAIN;
  if (!storageDomain) {
    status.storage = SYSTEM_STATUS.UNCONFIGURED;
    allHealthy = false;
  } else {
    try {
      const response = await fetch(storageDomain, {
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Storage HTTP ${response.status}`);

      status.storage = SYSTEM_STATUS.HEALTHY;
    } catch (error) {
      status.storage = SYSTEM_STATUS.UNHEALTHY;
      console.error("[HealthCheck] Storage error:", error);
      allHealthy = false;
    }
  }

  // Caloud owns the container runtime. Only application dependencies affect readiness.
  if (managed) {
    return jsonOk(
      { ...status, docker: "MANAGED", containers: [], healthy: allHealthy },
      allHealthy ? "System is healthy" : "System is degraded",
    );
  }

  // Info: (20260419 - Luphia) 4. Check Docker Containers
  type IDockerContainerInfo = {
    id: string;
    image: string;
    name: string;
    status: string;
    uptime: string;
    rawStatus: string;
  };
  const dockerInfo: {
    status: string;
    uptime?: string;
    containers: IDockerContainerInfo[];
  } = { status: SYSTEM_STATUS.CHECKING, containers: [] };
  try {
    const isRunning = await dockerService.checkRunning();
    if (isRunning.success) {
      dockerInfo.status = SYSTEM_STATUS.HEALTHY;
      const containers = await dockerService.getRunningContainers();
      if (containers.success && containers.output) {
        const VALID_CONTAINERS = ["gateway", "database", "postgres", "storage"];
        const lines = containers.output.split("\n").filter(Boolean);
        if (lines.length > 0) {
          dockerInfo.containers = lines
            .map((line) => {
              const parts = line.split("|"); // ID|Image|Names|Status
              if (parts.length >= 4) {
                const name = parts[2];
                if (!VALID_CONTAINERS.some((c) => name.includes(c)))
                  return null;

                const statusStr = parts[3];
                let uptime = statusStr;
                const match = statusStr.match(/Up\s+(.+)$/i);
                if (match) {
                  uptime = match[1];
                }
                const isUp = statusStr.toLowerCase().startsWith("up");
                return {
                  id: parts[0],
                  image: parts[1],
                  name: name,
                  status: isUp
                    ? SYSTEM_STATUS.HEALTHY
                    : SYSTEM_STATUS.UNHEALTHY,
                  uptime: uptime,
                  rawStatus: statusStr,
                };
              }
              return null;
            })
            .filter((c) => c !== null) as IDockerContainerInfo[];

          const firstLine = lines[0];
          const parts = firstLine.split("|");
          if (parts.length >= 4) {
            const statusStr = parts[3];
            const match = statusStr.match(/Up\s+(.+)$/i);
            dockerInfo.uptime = match ? match[1] : statusStr;
          }
        }
      }
    } else {
      dockerInfo.status = SYSTEM_STATUS.UNHEALTHY;
      allHealthy = false;
      console.error("[HealthCheck] Docker is not running");
    }
  } catch (err) {
    dockerInfo.status = SYSTEM_STATUS.UNHEALTHY;
    allHealthy = false;
    console.error("[HealthCheck] Docker check error:", err);
  }

  const finalStatus = {
    ...status,
    docker: dockerInfo.status,
    dockerUptime: dockerInfo.uptime || "---",
    containers: dockerInfo.containers,
  };

  const message = allHealthy ? "System is healthy" : "System is degraded";
  return jsonOk(finalStatus, message);
}
