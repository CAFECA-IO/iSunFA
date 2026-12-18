export const adminDashboard = {
  account: "계정",
  managed_title: "애플리케이션 상태",
  managed_description:
    "데이터베이스와 파일 저장소의 상태입니다. 배포, 컨테이너 및 환경 변수는 Caloud에서 관리하세요.",
  database: "데이터베이스",
  storage: "파일 저장소",
  healthy: "정상",
  unhealthy: "오류",
  unconfigured: "미설정",
  unavailable: "서비스 상태를 가져올 수 없습니다",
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
