export const adminDashboard = {
  account: "Account",
  managed_title: "Application health",
  managed_description:
    "Live checks for the database and file storage. Manage deployments, containers and environment variables in Caloud.",
  database: "Database",
  storage: "File storage",
  healthy: "Healthy",
  unhealthy: "Unhealthy",
  unconfigured: "Not configured",
  unavailable: "Unable to retrieve service status",
  title: "System Architecture & Containers",
  subtitle: "Real-time infrastructure health and docker daemon statistics",
  refresh: "Refresh",
  start_all: "Start All",
  confirm_restart_title: "Confirm Restart",
  confirm_restart_desc:
    "Are you sure you want to restart the {{serviceLabel}} container? This may cause temporary service interruptions.",
  confirm_start_all_title: "Confirm Start All",
  confirm_start_all_desc:
    "Are you sure you want to start all system Docker containers?",
  restart_success: "Restarted successfully",
  start_success: "Started successfully",
  status: "Status",
  uptime: "Uptime",
  restart_btn: "Restart Container",
  restarting_btn: "Restarting...",
  no_containers: "No Containers Detected",
  no_containers_desc:
    "The Docker daemon is not running or no containers are active.",
  failed_restart: "Failed to restart Docker: {{error}}",
  failed_start: "Failed to start containers: {{error}}",
};
