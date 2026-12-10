import { HTTPException } from "hono/http-exception"
import { modelListUrl } from "./modelUrl.js"

export interface ModelOption {
  id: string
  label: string
}

interface ListArgs {
  baseUrl: string
  apiKey: string
  timeoutMs?: number
}

interface ListedModel extends ModelOption {
  created: number
  order: number
}

const DEFAULT_TIMEOUT_MS = 10_000
const MAX_MODELS = 300
const MAX_ID_LENGTH = 200
const ANTHROPIC_VERSION = "2023-06-01"
const NON_CHAT_MODEL = /embed|whisper|tts|dall-e|moderation|image|audio|realtime|transcribe|sora|babbage|davinci|instruct|computer-use|rerank/i
const DATED_SNAPSHOT = /-\d{4}-\d{2}-\d{2}$/

function hostname(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname.toLowerCase()
  } catch {
    return ""
  }
}

function isAnthropic(baseUrl: string): boolean {
  return hostname(baseUrl) === "api.anthropic.com"
}

function isOpenAI(baseUrl: string): boolean {
  return hostname(baseUrl) === "api.openai.com"
}

function parseCreated(entry: Record<string, unknown>): number {
  if (typeof entry.created === "number" && Number.isFinite(entry.created)) {
    return entry.created * 1000
  }

  if (typeof entry.created_at === "string") {
    const parsed = Date.parse(entry.created_at)
    return Number.isNaN(parsed) ? 0 : parsed
  }

  return 0
}

export function parseModelList(payload: unknown): ListedModel[] {
  if (typeof payload !== "object" || payload === null) {
    return []
  }

  const body = payload as { data?: unknown, models?: unknown }
  const entries = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : []
  const seen = new Set<string>()
  const models: ListedModel[] = []

  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) {
      continue
    }

    const record = entry as Record<string, unknown>
    const rawId = typeof record.id === "string" ? record.id : typeof record.name === "string" ? record.name : ""
    const id = rawId.trim()

    if (id === "" || id.length > MAX_ID_LENGTH || seen.has(id)) {
      continue
    }

    seen.add(id)

    const displayName = typeof record.display_name === "string" ? record.display_name.trim() : ""

    models.push({
      id,
      label: displayName !== "" && displayName.length <= MAX_ID_LENGTH ? displayName : id,
      created: parseCreated(record),
      order: models.length,
    })
  }

  return models
}

export function selectChatModels(baseUrl: string, models: ListedModel[]): ModelOption[] {
  let selected = models

  if (isOpenAI(baseUrl)) {
    const ids = new Set(models.map((model) => model.id))

    selected = models.filter((model) => {
      if (NON_CHAT_MODEL.test(model.id)) {
        return false
      }

      return !(DATED_SNAPSHOT.test(model.id) && ids.has(model.id.replace(DATED_SNAPSHOT, "")))
    })
  }

  return [...selected]
    .sort((a, b) => b.created - a.created || a.order - b.order)
    .slice(0, MAX_MODELS)
    .map(({ id, label }) => ({ id, label }))
}

function listHeaders(baseUrl: string, apiKey: string): Record<string, string> {
  if (isAnthropic(baseUrl)) {
    return {
      "anthropic-version": ANTHROPIC_VERSION,
      ...(apiKey ? { "x-api-key": apiKey } : {}),
    }
  }

  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
}

export async function listProviderModels(args: ListArgs): Promise<ModelOption[]> {
  const base = args.baseUrl
  const url = modelListUrl(base)

  if (url === null) {
    throw new HTTPException(502, { message: "The model list can only be loaded for URLs ending in /chat/completions" })
  }

  let response: Response

  try {
    response = await fetch(url, {
      method: "GET",
      headers: listHeaders(base, args.apiKey),
      redirect: "error",
      signal: AbortSignal.timeout(args.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    })
  } catch (error) {
    console.error("Model list request failed", error)
    throw new HTTPException(502, { message: "The provider could not be reached" })
  }

  if (response.status === 401 || response.status === 403) {
    throw new HTTPException(400, { message: "The provider rejected this API key" })
  }

  if (response.status === 404) {
    throw new HTTPException(502, { message: "This provider does not publish a model list" })
  }

  if (!response.ok) {
    console.error("Model list error", response.status, (await response.text().catch(() => "")).slice(0, 500))
    throw new HTTPException(502, { message: "The provider failed to return its model list" })
  }

  let payload: unknown

  try {
    payload = await response.json()
  } catch {
    throw new HTTPException(502, { message: "The provider returned an unreadable model list" })
  }

  return selectChatModels(base, parseModelList(payload))
}
