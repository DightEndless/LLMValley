// ============================================================
// LLM 接口 —— OpenAI 兼容格式
// 用户自己填 baseURL / apiKey / model
// ============================================================

import { setTimeout as delay } from "node:timers/promises";
import { streamText, parsePartialJson } from "ai";
import { APICallError, EmptyResponseBodyError, InvalidResponseDataError, NoOutputGeneratedError, generateText, jsonSchema, type AssistantModelMessage, type JSONSchema7, type ModelMessage } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

const RETRY_DELAYS = [600, 1500] as const;
export const LLM_PROTOCOLS = ["openai-compatible", "openai", "anthropic", "google"] as const;
export type LLMProtocol = (typeof LLM_PROTOCOLS)[number];
export type ReasoningEffort = "low" | "medium" | "high" | "auto";
export const DEFAULT_MAX_TOKENS = 16384;

import {Agent,ProxyAgent} from "undici";
import {parseNetwork,type ModelNetwork} from "../model-network.ts";
const direct=new Agent();
const proxies=new Map<string,ProxyAgent>();
export function modelRoute(network?:ModelNetwork){
  const proxy=parseNetwork(network)?.proxy;
  if(!proxy)return {dispatcher:direct};
  if(!proxies.has(proxy)){
    if(proxies.size>=32){
      const key=proxies.keys().next().value!;
      void proxies.get(key)!.close();
      proxies.delete(key);
    }
    proxies.set(proxy,new ProxyAgent(proxy));
  }
  return {dispatcher:proxies.get(proxy)!};
}
export interface LLMConfig {
  network?:ModelNetwork;
  protocol?: LLMProtocol;
  baseURL: string;
  apiKey: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: ReasoningEffort;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  /** 字符串为不含 data URL 前缀的 Base64。 */
  images?: Array<{ mimeType: "image/png" | "image/jpeg"; data: Uint8Array | string }>;
  toolCalls?: ToolCall[];
  toolCallId?: string;
}

export interface LLMUsage {
  timing?: { headersMs?:number; totalMs:number; retries:number; fallbacks:number };
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

export interface LLMResponse {
  recordOutcome?: (index: number, detail: string, at:number, change?:string) => void;
  providerSummary?: string;
  transport?: string;
  content: string | null;
  toolCalls: ToolCall[];
  usage?: LLMUsage;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function nonNegInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.trunc(value)
    : undefined;
}

/**
 * 从 AI SDK usage 及原始响应体中提取输入/输出与提示词缓存命中统计。
 * 同时兼容 Vercel AI SDK details、OpenAI `prompt_tokens_details`、DeepSeek `prompt_cache_hit_tokens` 与 Anthropic 字段。
 */
export function extractLLMUsage(usage: unknown, rawBody?: unknown): LLMUsage | undefined {
  const u = asRecord(usage);
  const rawObj = asRecord(u?.raw) ?? asRecord(asRecord(rawBody)?.usage) ?? asRecord(rawBody);
  const promptObj = asRecord(u?.inputTokens);
  const outputObj = asRecord(u?.outputTokens);
  const inDetails = asRecord(u?.inputTokenDetails);
  const outDetails = asRecord(u?.outputTokenDetails);
  const rawPromptDetails = asRecord(rawObj?.prompt_tokens_details);
  const rawCompDetails = asRecord(rawObj?.completion_tokens_details);

  const promptTokens = nonNegInt(u?.inputTokens) ??
    nonNegInt(promptObj?.total) ??
    nonNegInt(rawObj?.prompt_tokens) ??
    nonNegInt(rawObj?.input_tokens);
  const completionTokens = nonNegInt(u?.outputTokens) ??
    nonNegInt(outputObj?.total) ??
    nonNegInt(rawObj?.completion_tokens) ??
    nonNegInt(rawObj?.output_tokens);

  if (promptTokens === undefined && completionTokens === undefined) return undefined;

  const cachedFromDetails = nonNegInt(inDetails?.cacheReadTokens) ?? nonNegInt(promptObj?.cacheRead);
  const cachedFromRaw = nonNegInt(rawPromptDetails?.cached_tokens) ??
    nonNegInt(rawObj?.prompt_cache_hit_tokens) ??
    nonNegInt(rawObj?.cache_read_input_tokens) ??
    nonNegInt(rawObj?.cached_tokens);
  const cachedPromptTokens = (cachedFromDetails !== undefined && cachedFromDetails > 0)
    ? cachedFromDetails
    : cachedFromRaw ?? cachedFromDetails;

  const cacheWriteTokens = nonNegInt(inDetails?.cacheWriteTokens) ??
    nonNegInt(promptObj?.cacheWrite) ??
    nonNegInt(rawObj?.cache_creation_input_tokens);
  const reasoningTokens = nonNegInt(outDetails?.reasoningTokens) ??
    nonNegInt(outputObj?.reasoning) ??
    nonNegInt(rawCompDetails?.reasoning_tokens);

  return {
    promptTokens: promptTokens ?? 0,
    completionTokens: completionTokens ?? 0,
    ...(cachedPromptTokens ? { cachedPromptTokens } : {}),
    ...(cacheWriteTokens ? { cacheWriteTokens } : {}),
    ...(reasoningTokens ? { reasoningTokens } : {}),
  };
}

/** 调用方注入的实现。假 LLM 也符合这个签名。 */
export type LLMCaller = (req: {
  diagnose?: (event:Record<string,unknown>)=>void;
  previewReply?: (text: string) => void;
  previewSummary?: (text:string)=>void;
  messages: ChatMessage[];
  tools: readonly unknown[];
}) => Promise<LLMResponse>;

type FunctionSchema = { function: { name: string; description?: string; parameters: JSONSchema7 } };

let activeRequests=0;
const knownParams=["store","temperature","max_tokens","max_completion_tokens","max_output_tokens","reasoning_effort","top_p","stream","stream_options","tool_choice","tools","parallel_tool_calls","thinking","reasoning","messages","input","response_format"];
function wireSummary(body:unknown){
  if(typeof body!=="string")return {};
  const bytes=Buffer.byteLength(body);
  try{
    const data=JSON.parse(body);
    const params=Object.fromEntries(knownParams.filter(k=>Object.hasOwn(data,k)).map(k=>{
      const v=data[k];
      return [k,typeof v==="boolean"||typeof v==="number"||
        (typeof v==="string"&&/^(low|medium|high|minimal|auto|required|none)$/.test(v))?v:"present"];
    }));
    return {bytes,params,toolCount:Array.isArray(data.tools)?data.tools.length:0};
  }catch{return {bytes};}
}

export function makeLLMCaller(config: LLMConfig, singleRequest?: AbortSignal): LLMCaller {
  const protocol = config.protocol ?? "openai-compatible";
  const effort = config.reasoningEffort ?? "low";
  const assistantHistory = new WeakMap<ToolCall[], AssistantModelMessage>();
  let providerOptionsRejected = false;
  return async ({ messages, tools, previewReply, previewSummary, diagnose }) => {
  const start = Date.now();
  let attempt=0;
  const seen=new Set<string>();
  const emit=(phase:string,fields:Record<string,unknown>={})=>{
    try{diagnose?.({type:"llm_wire",phase,protocol,attempt,elapsedMs:Date.now()-start,...fields});}catch{}
  };
  // Retries and protocol fallbacks share one deadline, including backoff.
  const net=parseNetwork(config.network);
  const total=net?.total??45;
  const deadline = singleRequest ? Infinity : start + total*1000;
  let headersMs:number|undefined;
  const attempts: string[] = [];
  let httpStatus: number | undefined;
  let fallbacks=0;
  const settings = { baseURL: config.baseURL || undefined, apiKey: config.apiKey,
    fetch: async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if(diagnose)emit("send",{...wireSummary(init?.body),concurrent:activeRequests,route:net?.proxy?"proxy":"direct",total});
      const response=await fetch(input,{...init,...modelRoute(net)});
      emit("headers",{status:response.status});
      httpStatus=response.status;
      if(response.ok) headersMs=Date.now()-start;
      return response;
    } };
  const model = protocol === "openai" ? createOpenAI(settings)(config.model)
    : protocol === "anthropic" ? createAnthropic(settings)(config.model)
    : protocol === "google" ? createGoogleGenerativeAI(settings)(config.model)
    : createOpenAICompatible({ ...settings, name: "custom", baseURL: config.baseURL, includeUsage: true }).chatModel(config.model);
  const providerOptions: Parameters<typeof generateText>[0]["providerOptions"] =
    effort === "auto" ? undefined
      : protocol === "anthropic" ? { anthropic: { effort } }
      : protocol === "google" ? { google: { thinkingConfig: { thinkingBudget: { low: 256, medium: 1024, high: 4096 }[effort] } } }
      : { openai: { reasoningEffort: effort, reasoningSummary: "auto" }, openaiCompatible: { reasoningEffort: effort } };

    const names = new Map<string, string>();
    const sdkMessages = messages.map((message): ModelMessage => {
      const content = message.content ?? "";
      switch (message.role) {
        case "system":
          return { role: "system", content, ...(protocol === "anthropic"
            ? { providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } }
            : {}) };
        case "user": return { role: "user", content: message.images?.length
          ? [{ type: "text", text: content }, ...message.images.map(({ data, mimeType }) => ({
            type: "image" as const, image: data, mediaType: mimeType,
          }))]
          : content };
        case "assistant": {
          const calls = message.toolCalls;
          if (!calls?.length) return { role: "assistant", content };
          for (const call of calls) names.set(call.id, call.name);
          return assistantHistory.get(calls) ?? {
            role: "assistant", content: [
              ...(content ? [{ type: "text" as const, text: content }] : []),
              ...calls.map((call) => ({ type: "tool-call" as const, toolCallId: call.id,
                toolName: call.name, input: call.arguments })),
            ],
          };
        }
        case "tool": {
          const id = message.toolCallId;
          const name = id && names.get(id);
          if (!id || !name) throw new Error("工具结果缺少对应的工具调用");
          return { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: name,
            output: { type: "text", value: content } }] };
        }
      }
    });
    const sdkTools = Object.fromEntries((tools as readonly FunctionSchema[]).map(({ function: fn }) => [
      fn.name, { description: fn.description, inputSchema: jsonSchema(fn.parameters) },
    ]));
    let options = providerOptionsRejected ? undefined : providerOptions;
    let retries = 0;
    const params = () => ({
      model, messages: sdkMessages, allowSystemInMessages: true,
      ...(tools.length ? { tools: sdkTools, toolChoice: "auto" as const } : {}),
      ...(options ? { providerOptions: options } : {}),
      temperature: config.temperature ?? 0.8,
      maxOutputTokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
      maxRetries: 0,
      abortSignal: singleRequest, timeout: singleRequest ? 90000 : Math.max(1, Math.min(30_000, deadline - Date.now())),
    });
    let streaming = !singleRequest && net?.stream!==false;
    let received = false;
    const generate = async () => {
      if (!streaming) return generateText(params());
      const stream = streamText({ ...params(), timeout: {
        totalMs: Math.max(1, deadline - Date.now()), firstChunkMs: (net?.first??20)*1000, chunkMs: (net?.idle??15)*1000,
      }, onError: () => {} });
      const replies = new Map<string, string>();
      let summary="";
      let finished = false;
      for await (const part of stream.fullStream) {
        if(["reasoning-delta","text-delta","tool-input-start","tool-call"].includes(part.type)&&!seen.has(part.type)){
          seen.add(part.type);
          emit(part.type);
        }
        if (part.type === "error") throw part.error;
        if(previewSummary&&protocol==="openai"&&part.type==="reasoning-delta"){
          summary=(summary+part.text).slice(-1200);
          previewSummary(summary);
        }
        if (part.type === "abort") throw new DOMException("流式请求超时","TimeoutError");
        if (part.type === "finish") finished = part.finishReason === "stop" || part.finishReason === "tool-calls";
        if (part.type === "reasoning-delta" || part.type === "text-delta" || part.type === "tool-call" || part.type === "tool-input-start") received = true;
        if (previewReply && part.type === "tool-input-start" && part.toolName === "reply_user") replies.set(part.id, "");
        if (part.type === "tool-input-delta" && replies.has(part.id)) {
          const raw = replies.get(part.id)! + part.delta;
          if (raw.length > 28000) throw new Error("回复过长");
          replies.set(part.id, raw);
          const text = asRecord((await parsePartialJson(raw)).value)?.text;
          if (typeof text === "string") previewReply?.(text.slice(0,4000));
        }
      }
      if (!finished) throw new Error("流式请求未完成");
      return {
        text: await stream.text, toolCalls: await stream.toolCalls, response: await stream.response,
        usage: await stream.usage, reasoningText: await stream.reasoningText,
      };
    };
    let result;
    for (;;) {
      if (Date.now() >= deadline || (attempts.length && deadline-Date.now()<5000)) {
        throw Object.assign(new Error("模型请求 "+total+" 秒预算不足以继续："+attempts.join("; ")), {
          timing: {totalMs: Date.now()-start, retries, fallbacks},
        });
      }
      const began = Date.now();
      attempt++;
      seen.clear();
      activeRequests++;
      httpStatus=undefined;
      headersMs=undefined;
      try {
        result = await generate();
        if (!result.text.trim() && !result.toolCalls.length) throw new RetryableCompletionError("模型返回空回复");
        break;
      } catch (error) {
        const status = APICallError.isInstance(error) ? error.statusCode : undefined;
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        const detail=APICallError.isInstance(error)?(error.responseBody??error.message).slice(0,4096):"";
        const category=timedOut?"timeout":status===429?"rate-limit":status&&status>=500?"server":
          /unsupported|not supported|unknown parameter|unrecognized|不支持/i.test(detail)?"unsupported":
          /could not process this request/i.test(detail)?"processing-rejected":
          status?"http":received?"interrupted":httpStatus?"invalid-response":"transport";
        emit("failure",{status:status??httpStatus,category,received,mentioned:knownParams.filter(k=>new RegExp("\\b"+k+"\\b","i").test(detail))});
        attempts.push([streaming?"流式":"普通",status??httpStatus??"无响应头",received?"已生成":"无有效输出",
          timedOut?"超时":status?"HTTP错误":"响应异常",(Date.now()-began)+"ms"].join(" "));
        if (streaming && received) throw new Error("回复中断，未发送："+attempts.join("; "));
        if (streaming && !timedOut && (status === 400 || status === 422 || status === 415 || status === 501 || status === undefined)) {
          streaming = false;
          emit("fallback",{reason:"non-stream"});
          fallbacks++;
          continue;
        }
        if (singleRequest) throw new Error("设计模型未完成请求，请检查预设、网络或输出长度");
        if (status === 400 && options) {
          providerOptionsRejected = true;
          emit("fallback",{reason:"remove-options"});
          fallbacks++;
          options = undefined;
          continue;
        }
        const backoff = RETRY_DELAYS[retries];
        if (backoff === undefined || !retryableSDKError(error)) {
          // Provider diagnostics may include credentials or echoed response bodies.
          throw Object.assign(new Error("LLM 请求失败："+attempts.join("; ")),
            {timing:{totalMs:Date.now()-start,retries,fallbacks}});
        }
        retries++;
        emit("retry",{backoff});
      } finally {
        activeRequests--;
      }
      await delay(Math.min(RETRY_DELAYS[retries-1]!, Math.max(0, deadline - Date.now())));
    }
    const toolCalls = result.toolCalls.map((call): ToolCall => ({
      id: call.toolCallId, name: call.toolName,
      arguments: call.input && typeof call.input === "object" && !Array.isArray(call.input)
        ? call.input as Record<string, unknown> : {},
    }));
    const assistant = result.response.messages.find((message) => message.role === "assistant");
    if (assistant && toolCalls.length) assistantHistory.set(toolCalls, assistant);
    const usage = extractLLMUsage(result.usage, result.response?.body);
    const timing={headersMs,totalMs:Date.now()-start,retries,fallbacks,attempts};
    if(usage) usage.timing=timing;
    const bodyObj = asRecord(result.response?.body);
    const firstChoice = Array.isArray(bodyObj?.choices) ? asRecord(bodyObj.choices[0]) : undefined;
    const rawMsg = asRecord(firstChoice?.message);
    const rawReasoning =
      (typeof rawMsg?.reasoning_content === "string" && rawMsg.reasoning_content.trim()) ||
      (typeof rawMsg?.reasoning === "string" && rawMsg.reasoning.trim()) ||
      undefined;
    const reasoningSummary = (result.reasoningText?.trim() || rawReasoning || undefined);
    return {
      content: result.text || null,
      transport: (net?.proxy?"代理 · ":"直连 · ")+(streaming ? "流式" : singleRequest||net?.stream===false ? "普通" : "普通（流式回退）") + (options ? " · 请求强度 " + effort : " · 模型默认") +
        " · 成功响应头 "+headersMs+"ms / 总计 "+timing.totalMs+"ms · 重试 "+retries+" / 回退 "+fallbacks,
      ...(reasoningSummary ? { providerSummary: reasoningSummary } : {}),
      toolCalls,
      ...(usage ? { usage } : {}),
    };
  };
}

function retryableSDKError(error: unknown): boolean {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    return status === undefined ? error.isRetryable : status === 429 || (status >= 500 && status < 600);
  }
  return error instanceof RetryableCompletionError || EmptyResponseBodyError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    (InvalidResponseDataError.isInstance(error) && /^Response did not contain any (choices|candidates)\./.test(error.message)) ||
    (error instanceof Error && error.name === "TimeoutError");
}

/** 真实的 OpenAI 兼容调用 */
export function makeOpenAICaller(config: LLMConfig): LLMCaller {
  return async ({ messages, tools }) => {
    const body = {
      model: config.model,
      ...(tools.length ? { tools, tool_choice: "auto" } : {}),
      messages: messages.map(toOpenAIMessage),
      temperature: config.temperature ?? 0.8,
      max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
    };

    const url = `${config.baseURL.replace(/\/$/, "")}/chat/completions`;
    const request = {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    };
    const failures: string[] = [];
    for (let attempt = 0; ; attempt++) {
      try {
        return await requestCompletion(url, request);
      } catch (error) {
        if (!(error instanceof RetryableCompletionError)) throw error;
        failures.push(error.message);
        const backoff = RETRY_DELAYS[attempt];
        if (backoff === undefined) {
          throw new Error(`LLM 请求失败（模型 ${config.model}，尝试 ${failures.length} 次）：${failures.join("；")}`, { cause: error });
        }
        await delay(backoff);
      }
    }
  };
}

class RetryableCompletionError extends Error {}

function networkFailure(error: unknown): RetryableCompletionError {
  const detail = error instanceof Error && error.cause ? `${error}: ${error.cause}` : String(error);
  return new RetryableCompletionError(`网络错误：${detail}`, { cause: error });
}

async function requestCompletion(url: string, request: RequestInit): Promise<LLMResponse> {
  const res = await fetch(url, request).catch((error: unknown) => { throw networkFailure(error); });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const message = `LLM HTTP ${res.status}: ${text.slice(0, 300)}`;
    if (res.status === 429 || (res.status >= 500 && res.status < 600)) throw new RetryableCompletionError(message);
    throw new Error(message);
  }

  // 先读完响应流，区分网络断流和不合法的 JSON。
  const text = await res.text().catch((error: unknown) => { throw networkFailure(error); });
  const data = JSON.parse(text) as OpenAIResponse | null;
  const choice = data?.choices?.[0];
  if (!choice) {
    const detail = typeof data?.error?.message === "string" ? `：${data.error.message.slice(0, 300)}` : "";
    throw new RetryableCompletionError(`LLM HTTP ${res.status} 返回空 choices${detail}`);
  }

  const msg = choice.message;
  return {
    content: msg.content ?? null,
    toolCalls: (msg.tool_calls ?? []).map((tc) => ({
      id: tc.id,
      name: tc.function.name,
      arguments: safeParseJson(tc.function.arguments),
    })),
    usage: data?.usage
      ? {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
        }
      : undefined,
  };
}

function toOpenAIMessage(m: ChatMessage) {
  if (m.role === "user" && m.images?.length) {
    return { role: m.role, content: [
      { type: "text", text: m.content ?? "" },
      ...m.images.map(({ mimeType, data }) => ({
        type: "image_url",
        image_url: { url: `data:${mimeType};base64,${typeof data === "string" ? data : Buffer.from(data).toString("base64")}` },
      })),
    ] };
  }
  if (m.role === "tool") {
    return { role: "tool", tool_call_id: m.toolCallId, content: m.content ?? "" };
  }
  if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
    return {
      role: "assistant",
      content: m.content,
      tool_calls: m.toolCalls.map((tc) => ({
        id: tc.id,
        type: "function",
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
      })),
    };
  }
  return { role: m.role, content: m.content ?? "" };
}

function safeParseJson(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface OpenAIResponse {
  error?: { message?: string };
  choices?: Array<{
    message: {
      content: string | null;
      tool_calls?: Array<{
        id: string;
        function: { name: string; arguments: string };
      }>;
    };
  }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}
