import {
  startQrConnect,
  type QrConnectCallbacks,
  type QrConnectCredentials,
  type QrConnectOptions,
} from "@tencent-connect/qqbot-connector";
import { renderQrCodeSvgDataUrl } from "./qrcode-svg.ts";

export type QqQrBindPhase = "idle" | "starting" | "waiting" | "confirmed" | "failed";

export interface QqQrBindPublicState {
  ok: boolean;
  phase: QqQrBindPhase;
  url?: string;
  qrSvgDataUrl?: string;
  appId?: string;
  userOpenid?: string;
  error?: string;
  issuedAt?: number;
}

export type QqStartQrFn = (callbacks: QrConnectCallbacks, options?: QrConnectOptions) => () => void;

export class QqQrBindSession {
  private phase: QqQrBindPhase = "idle";
  private url = "";
  private qrSvgDataUrl = "";
  private appId = "";
  private userOpenid = "";
  private error = "";
  private issuedAt = 0;
  private ctrl: AbortController | null = null;
  private stopFn: (() => void) | null = null;
  private runId = 0;
  private readonly connectFn: QqStartQrFn;

  constructor(connectFn: QqStartQrFn = startQrConnect) {
    this.connectFn = connectFn;
  }

  getState(): QqQrBindPublicState {
    return {
      ok: this.phase !== "failed",
      phase: this.phase,
      ...(this.url ? { url: this.url } : {}),
      ...(this.qrSvgDataUrl ? { qrSvgDataUrl: this.qrSvgDataUrl } : {}),
      ...(this.appId ? { appId: this.appId } : {}),
      ...(this.userOpenid ? { userOpenid: this.userOpenid } : {}),
      ...(this.error ? { error: this.error } : {}),
      ...(this.issuedAt ? { issuedAt: this.issuedAt } : {}),
    };
  }

  cancel(): void {
    this.runId += 1;
    try { this.stopFn?.(); } catch { /* ignore */ }
    this.stopFn = null;
    try { this.ctrl?.abort(); } catch { /* ignore */ }
    this.ctrl = null;
    this.phase = "idle";
    this.url = "";
    this.qrSvgDataUrl = "";
    this.error = "";
    this.issuedAt = 0;
  }

  async start(onBound: (cred: QrConnectCredentials) => Promise<void> | void): Promise<QqQrBindPublicState> {
    this.cancel();
    const myRun = ++this.runId;
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.phase = "starting";
    this.appId = "";
    this.userOpenid = "";
    this.error = "";

    return new Promise<QqQrBindPublicState>((resolve) => {
      let settled = false;
      const finishStart = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(this.getState());
      };

      const timeout = setTimeout(() => {
        if (!settled && myRun === this.runId && this.phase === "starting") {
          this.phase = "failed";
          this.error = "等待 QQ 扫码二维码超时，请检查网络后重试";
          finishStart();
        }
      }, 15_000);
      timeout.unref?.();

      try {
        this.stopFn = this.connectFn(
          {
            onQrDisplayed: (url: string) => {
              if (myRun !== this.runId) return;
              this.url = url;
              this.issuedAt = Date.now();
              this.error = "";
              try {
                this.qrSvgDataUrl = renderQrCodeSvgDataUrl(url);
              } catch {
                this.qrSvgDataUrl = "";
              }
              this.phase = "waiting";
              finishStart();
            },
            onQrExpired: () => {
              if (myRun !== this.runId) return;
              this.error = "二维码已过期，正在自动刷新…";
            },
            onSuccess: (credentials: QrConnectCredentials[]) => {
              if (myRun !== this.runId) return;
              const cred = credentials[0];
              if (!cred || !cred.appId || !cred.appSecret) {
                this.phase = "failed";
                this.error = "QQ 扫码未返回有效的 AppID / AppSecret";
                finishStart();
                return;
              }
              this.appId = cred.appId;
              this.userOpenid = cred.userOpenid ?? "";
              this.error = "";
              Promise.resolve(onBound(cred))
                .then(() => {
                  if (myRun !== this.runId) return;
                  this.phase = "confirmed";
                  this.stopFn = null;
                  this.ctrl = null;
                  finishStart();
                })
                .catch((err) => {
                  if (myRun !== this.runId) return;
                  this.phase = "failed";
                  this.error = err instanceof Error ? err.message : String(err);
                  finishStart();
                });
            },
            onFailure: (err: Error) => {
              if (myRun !== this.runId || ctrl.signal.aborted) return;
              this.phase = "failed";
              this.error = err?.message || "QQ 扫码绑定失败";
              this.stopFn = null;
              this.ctrl = null;
              finishStart();
            },
          },
          {
            displayQrCodeToConsole: false,
            signal: ctrl.signal,
          },
        );
      } catch (err) {
        this.phase = "failed";
        this.error = err instanceof Error ? err.message : String(err);
        finishStart();
      }
    });
  }
}
