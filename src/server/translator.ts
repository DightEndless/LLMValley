// Lightweight on-demand machine translation for reasoning chains (no API key required).
// Stay with the selected provider. Other services require an explicit opt-in.

const cache = new Map<string, string>();
const MAX_CACHE = 300;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface CnBingSession {
  ig: string;
  iid: string;
  key: string;
  token: string;
  cookies: string;
  count: number;
  expiresAt: number;
}
let cnBingSession: CnBingSession | null = null;
let bingEdgeToken: { value: string; expiresAt: number } | null = null;

function rememberTranslation(key: string, value: string): void {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function isMostlyChinese(text: string): boolean {
  const letters = text.match(/[A-Za-z]/g)?.length ?? 0;
  const han = text.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  if (letters < 16) return true;
  return han > 0 && han / (han + letters) >= 0.45;
}

function splitChunks(text: string, maxLen = 1000): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let buf = "";
  for (const para of text.split(/\n/)) {
    if (buf && buf.length + para.length + 1 > maxLen) {
      chunks.push(buf);
      buf = "";
    }
    if (para.length <= maxLen) {
      buf = buf ? `${buf}\n${para}` : para;
    } else {
      for (let i = 0; i < para.length; i += maxLen) {
        chunks.push(para.slice(i, i + maxLen));
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

async function getCnBingSession(): Promise<CnBingSession> {
  if (cnBingSession && Date.now() < cnBingSession.expiresAt) return cnBingSession;
  const res = await fetch("https://cn.bing.com/translator", {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`cn.bing page HTTP ${res.status}`);
  const cookies = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const html = await res.text();
  const ig = html.match(/IG:"([A-Z0-9]+)"/)?.[1];
  const iid = html.match(/data-iid="([^"]+)"/)?.[1] ?? "translator.5023";
  const params = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);
  if (!ig || !params?.[1] || !params[2]) throw new Error("cn.bing session parse failed");
  cnBingSession = {
    ig,
    iid,
    key: params[1],
    token: params[2],
    cookies,
    count: 0,
    expiresAt: Date.now() + 8 * 60_000,
  };
  return cnBingSession;
}

async function translateViaCnBing(chunk: string, target: string): Promise<string> {
  const to = target === "zh" ? "zh-Hans" : target;
  for (let attempt = 0; attempt < 2; attempt++) {
    const sess = await getCnBingSession();
    sess.count++;
    const body = new URLSearchParams({
      fromLang: "auto-detect",
      text: chunk,
      to,
      token: sess.token,
      key: sess.key,
    });
    const res = await fetch(
      `https://cn.bing.com/ttranslatev3?isVertical=1&IG=${encodeURIComponent(sess.ig)}&IID=${encodeURIComponent(sess.iid)}.${sess.count}`,
      {
        method: "POST",
        redirect: "error",
        body,
        headers: {
          "User-Agent": UA,
          Cookie: sess.cookies,
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://cn.bing.com/translator",
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (res.status === 401 || res.status === 403) {
      cnBingSession = null;
      continue;
    }
    if (!res.ok) throw new Error(`cn.bing translate HTTP ${res.status}`);
    const data = (await res.json()) as Array<{ translations?: Array<{ text?: string }> }>;
    const out = data?.[0]?.translations?.[0]?.text ?? "";
    if (!out.trim()) throw new Error("Empty cn.bing translation");
    return out;
  }
  throw new Error("cn.bing auth expired");
}

async function getBingEdgeToken(): Promise<string> {
  if (bingEdgeToken && Date.now() < bingEdgeToken.expiresAt) return bingEdgeToken.value;
  const res = await fetch("https://edge.microsoft.com/translate/auth", {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Bing Edge auth HTTP ${res.status}`);
  const token = (await res.text()).trim();
  if (!token) throw new Error("Empty Bing Edge token");
  bingEdgeToken = { value: token, expiresAt: Date.now() + 8 * 60_000 };
  return token;
}

async function translateViaBingEdge(chunk: string, target: string): Promise<string> {
  const to = target === "zh" ? "zh-Hans" : target;
  const token = await getBingEdgeToken();
  const res = await fetch(
    `https://api-edge.cognitive.microsofttranslator.com/translate?from=&to=${encodeURIComponent(to)}&api-version=3.0&includeSentenceLength=false`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([{ Text: chunk }]),
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!res.ok) {
    if (res.status === 401) bingEdgeToken = null;
    throw new Error(`Bing Edge HTTP ${res.status}`);
  }
  const data = (await res.json()) as Array<{ translations?: Array<{ text?: string }> }>;
  const out = data?.[0]?.translations?.[0]?.text ?? "";
  if (!out.trim()) throw new Error("Empty Bing Edge translation");
  return out;
}

async function translateViaGoogle(chunk: string, target: string): Promise<string> {
  const tl = target === "zh" ? "zh-CN" : target;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(chunk)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const data = (await res.json()) as unknown[];
  const segs = Array.isArray(data?.[0]) ? (data[0] as unknown[]) : [];
  const out = segs.map((s) => (Array.isArray(s) && typeof s[0] === "string" ? s[0] : "")).join("");
  if (!out.trim()) throw new Error("Empty Google translation");
  return out;
}

export async function translateReasoning(
  rawText: string,
  target = "zh",
  bingOnly = true,
): Promise<{ ok: true; text: string; provider: "cached" | "already" | "cn-bing" | "bing-edge" | "google" } | { ok: false; error: string }> {
  const text = rawText.trim().slice(0, 12000);
  if (!text) return { ok: true, text: "", provider: "already" };
  if (target === "zh" && isMostlyChinese(text)) {
    return { ok: true, text, provider: "already" };
  }
  const cacheKey = (bingOnly ? "bing:" : "") + `${target}::${text}`;
  const hit = cache.get(cacheKey);
  if (hit !== undefined) return { ok: true, text: hit, provider: "cached" };

  const chunks = splitChunks(text);
  for (const [provider, fn] of [
    ["cn-bing", translateViaCnBing] as const,
    ["bing-edge", translateViaBingEdge] as const,
    ["google", translateViaGoogle] as const,
  ]) {
    if (bingOnly && provider !== "cn-bing") break;
    try {
      const parts: string[] = [];
      for (const chunk of chunks) {
        parts.push(await fn(chunk, target));
      }
      const joined = parts.join("\n");
      rememberTranslation(cacheKey, joined);
      return { ok: true, text: joined, provider };
    } catch {
      // try next provider
    }
  }
  return { ok: false, error: "翻译服务暂不可用，已保留原文" };
}
