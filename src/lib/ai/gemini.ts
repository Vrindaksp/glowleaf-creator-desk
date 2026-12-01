// Minimal Gemini REST client with structured (JSON-schema) output.
// Plain fetch: no SDK to go stale, and every call has a hard timeout so a slow model can never stall a request.

import { config } from "../config";

export class GeminiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiUnavailableError";
  }
}

export interface GeminiJsonRequest {
  system: string;
  user: string;
  /** OpenAPI-subset schema as accepted by Gemini's `responseSchema`. */
  schema: Record<string, unknown>;
  timeoutMs?: number;
  temperature?: number;
  maxOutputTokens?: number;
}

function modelCandidates(): string[] {
  // The configured model first, then rolling "latest" aliases in case a pinned id is retired.
  return [...new Set([config.geminiModel, "gemini-flash-lite-latest", "gemini-flash-latest"])];
}

async function callOnce(model: string, req: GeminiJsonRequest, signal: AbortSignal, noThinking: boolean): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: "user", parts: [{ text: req.user }] }],
      generationConfig: {
        temperature: req.temperature ?? 0,
        maxOutputTokens: req.maxOutputTokens ?? 4096,
        // Short extraction/drafting needs no deep reasoning; turning it off is faster and leaves the whole budget for the answer.
        ...(noThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        responseMimeType: "application/json",
        responseSchema: req.schema,
      },
    }),
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Gemini ${model} responded ${res.status}: ${text.slice(0, 200)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  if (data.promptFeedback?.blockReason) throw new Error(`Gemini blocked the prompt: ${data.promptFeedback.blockReason}`);
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("Gemini returned an empty response");
  return text;
}

function isTransient(e: unknown): boolean {
  const status = (e as { status?: number }).status;
  const name = (e as { name?: string }).name;
  return name === "TimeoutError" || name === "AbortError" || status === 429 || (status !== undefined && status >= 500);
}

async function attempt(model: string, req: GeminiJsonRequest, timeoutMs: number): Promise<string> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await callOnce(model, req, signal, true);
  } catch (e) {
    // Some models reject thinkingConfig: retry the same model without it.
    if ((e as { status?: number }).status !== 400) throw e;
    return callOnce(model, req, signal, false);
  }
}

/** Call Gemini and parse its JSON answer. Throws GeminiUnavailableError when no key is configured. */
export async function geminiJson<T = unknown>(req: GeminiJsonRequest): Promise<T> {
  if (!config.geminiApiKey) throw new GeminiUnavailableError("GEMINI_API_KEY is not set");
  const deadline = Date.now() + (req.timeoutMs ?? 20000);
  let lastErr: unknown;
  outer: for (const model of modelCandidates()) {
    // Two tries per model for transient trouble (a hung request, 429, 5xx); the first is capped so a retry still fits.
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      const remaining = deadline - Date.now();
      if (remaining < 1500) break outer;
      try {
        const text = await attempt(model, req, tryNo === 0 ? Math.min(remaining, 8000) : remaining);
        return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim()) as T;
      } catch (e) {
        lastErr = e;
        const status = (e as { status?: number }).status;
        if (status === 404 || status === 400) continue outer; // unknown/retired model: next candidate
        if (!isTransient(e)) break outer;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini call failed");
}
