// ============================================================
// 前端统一 API 客户端 —— 后端地址管理、Bearer Token 鉴权、SSE 签名与连通性测试
// ============================================================

export const CLIENT_PROTOCOL_VERSION = 1;

export interface ConnectionConfig {
  /** 远端后端基址（如 http://192.168.1.10:3081），空字符串表示当前页面同源 */
  apiBase: string;
  /** 可选访问令牌（用于 Authorization: Bearer 与 SSE ?token=） */
  token: string;
}

export interface ApiUrlOptions {
  /** 为浏览器 EventSource 拼接 ?token=... 查询参数 */
  forEventSource?: boolean;
  /** 临时覆盖连接配置（例如测试连接时使用候选配置） */
  config?: ConnectionConfig;
}

export interface ConnectionTestResult {
  ok: boolean;
  status: number;
  authRequired?: boolean;
  protocolVersion?: number;
  live?: boolean;
  running?: boolean;
  speed?: number;
  latencyMs?: number;
  error?: string;
}

const STORAGE_KEY_API_BASE = "ai_town_api_base";
const STORAGE_KEY_TOKEN = "ai_town_api_token";

export function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function safeReadStorage(key: string): string {
  try {
    if (typeof window === "undefined" || !window.localStorage) return "";
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // 隐私模式或存储受限时静默降级为内存态
  }
}

function loadInitialConfig(): ConnectionConfig {
  let apiBase = normalizeApiBase(safeReadStorage(STORAGE_KEY_API_BASE));
  let token = safeReadStorage(STORAGE_KEY_TOKEN).trim();

  if (typeof window !== "undefined" && window.location?.search) {
    const params = new URLSearchParams(window.location.search);
    const hasApi = params.has("api");
    const hasToken = params.has("token");
    if (hasApi || hasToken) {
      if (hasApi) {
        apiBase = normalizeApiBase(params.get("api") ?? "");
      }
      if (hasToken) {
        token = (params.get("token") ?? "").trim();
      }
      safeWriteStorage(STORAGE_KEY_API_BASE, apiBase);
      safeWriteStorage(STORAGE_KEY_TOKEN, token);
    }
  }

  return { apiBase, token };
}

let currentConfig: ConnectionConfig = loadInitialConfig();

export function getConnectionConfig(): ConnectionConfig {
  return {
    apiBase: currentConfig.apiBase,
    token: currentConfig.token,
  };
}

export function setConnectionConfig(next: Partial<ConnectionConfig>): ConnectionConfig {
  const apiBase =
    next.apiBase !== undefined ? normalizeApiBase(next.apiBase) : currentConfig.apiBase;
  const token = next.token !== undefined ? next.token.trim() : currentConfig.token;
  currentConfig = { apiBase, token };
  safeWriteStorage(STORAGE_KEY_API_BASE, apiBase);
  safeWriteStorage(STORAGE_KEY_TOKEN, token);
  return getConnectionConfig();
}

export function resetConnectionConfig(): ConnectionConfig {
  currentConfig = { apiBase: "", token: "" };
  safeWriteStorage(STORAGE_KEY_API_BASE, "");
  safeWriteStorage(STORAGE_KEY_TOKEN, "");
  return getConnectionConfig();
}

export function isRemoteConnection(cfg?: ConnectionConfig): boolean {
  const target = cfg ?? currentConfig;
  return target.apiBase.length > 0;
}

export function apiUrl(path: string, opts?: ApiUrlOptions): string {
  const cfg = opts?.config ?? currentConfig;
  const isAbsolute = /^https?:\/\//i.test(path);
  const normalizedPath = isAbsolute || path.startsWith("/") ? path : `/${path}`;
  let url = isAbsolute ? normalizedPath : `${cfg.apiBase}${normalizedPath}`;

  if (opts?.forEventSource && cfg.token) {
    const sep = url.includes("?") ? "&" : "?";
    url = `${url}${sep}token=${encodeURIComponent(cfg.token)}`;
  }

  return url;
}

export async function apiFetch(
  path: string,
  init?: RequestInit,
  configOverride?: ConnectionConfig,
): Promise<Response> {
  const cfg = configOverride ?? currentConfig;
  const url = apiUrl(path, { config: cfg });
  const headers = new Headers(init?.headers ?? undefined);
  if (cfg.token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${cfg.token}`);
  }
  return fetch(url, {
    ...init,
    headers,
  });
}

interface HealthResponse {
  ok?: boolean;
  protocolVersion?: number;
  authRequired?: boolean;
  live?: boolean;
  running?: boolean;
  speed?: number;
  error?: string;
}

export async function testConnection(
  cfg?: Partial<ConnectionConfig>,
): Promise<ConnectionTestResult> {
  const candidate: ConnectionConfig = {
    apiBase: cfg?.apiBase !== undefined ? normalizeApiBase(cfg.apiBase) : currentConfig.apiBase,
    token: cfg?.token !== undefined ? cfg.token.trim() : currentConfig.token,
  };

  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () =>
    Math.max(
      1,
      Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt),
    );

  let healthRes: Response;
  try {
    healthRes = await apiFetch("/api/health", { cache: "no-store" }, candidate);
  } catch {
    return {
      ok: false,
      status: 0,
      error: "无法连接到后端服务器，请检查地址、端口或跨域设置",
    };
  }

  let healthData: HealthResponse = {};
  try {
    healthData = (await healthRes.json()) as HealthResponse;
  } catch {
    // 兼容非 JSON 错误页
  }

  if (!healthRes.ok || healthData.ok === false) {
    return {
      ok: false,
      status: healthRes.status,
      protocolVersion: healthData.protocolVersion,
      authRequired: healthData.authRequired,
      latencyMs: elapsed(),
      error: healthData.error || `健康检查失败（HTTP ${healthRes.status}）`,
    };
  }

  let stateRes: Response;
  try {
    stateRes = await apiFetch("/api/state", { cache: "no-store" }, candidate);
  } catch {
    return {
      ok: false,
      status: 0,
      authRequired: healthData.authRequired,
      protocolVersion: healthData.protocolVersion,
      latencyMs: elapsed(),
      error: "健康检查通过，但请求 /api/state 时网络中断",
    };
  }

  const latencyMs = elapsed();
  if (stateRes.status === 401) {
    return {
      ok: false,
      status: 401,
      authRequired: true,
      protocolVersion: healthData.protocolVersion,
      live: healthData.live,
      running: healthData.running,
      speed: healthData.speed,
      latencyMs,
      error: "访问令牌无效或未填写（HTTP 401）",
    };
  }

  if (!stateRes.ok) {
    return {
      ok: false,
      status: stateRes.status,
      authRequired: healthData.authRequired,
      protocolVersion: healthData.protocolVersion,
      live: healthData.live,
      running: healthData.running,
      speed: healthData.speed,
      latencyMs,
      error: `状态接口异常（HTTP ${stateRes.status}）`,
    };
  }

  return {
    ok: true,
    status: stateRes.status,
    authRequired: healthData.authRequired,
    protocolVersion: healthData.protocolVersion,
    live: healthData.live,
    running: healthData.running,
    speed: healthData.speed,
    latencyMs,
  };
}
