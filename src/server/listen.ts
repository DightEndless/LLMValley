import type { Server } from "node:net";

export const DEFAULT_PORT = 3180;

export class PortValidationError extends RangeError {}

export class PortInUseError extends Error {
  readonly code = "EADDRINUSE";

  constructor(port: number, cause: unknown) {
    super(`端口 ${port} 已被占用${port === 65535 ? "，已达到端口上限 65535" : ""}；请使用 --port 指定其他端口，或使用 --auto-port 自动顺延。`, { cause });
  }
}

export function validatePort(port: number): number {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new PortValidationError("--port 须为 0 到 65535 的整数（0 表示由系统分配端口）");
  }
  return port;
}

export function parsePort(value: string | undefined): number {
  if (value === undefined) return DEFAULT_PORT;
  if (!value.trim()) throw new PortValidationError("--port 缺少参数值；须为 0 到 65535 的整数");
  return validatePort(Number(value));
}

/** 直接在最终服务上监听，不预占探测端口；仅地址占用允许顺延。 */
export async function listenWithPort(server: Server, port: number, host: string, autoPort = false): Promise<void> {
  validatePort(port);
  for (let candidate = port; ; candidate++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          server.off("error", onError);
          server.off("listening", onListening);
        };
        const onError = (error: Error) => {
          cleanup();
          reject(error);
        };
        const onListening = () => {
          cleanup();
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        try {
          server.listen(candidate, host);
        } catch (error) {
          cleanup();
          reject(error);
        }
      });
      return;
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EADDRINUSE") throw error;
      // 端口 0 交给系统分配，不把失败改写成尝试特权端口 1。
      if (!autoPort || candidate === 0 || candidate === 65535) throw new PortInUseError(candidate, error);
    }
  }
}
