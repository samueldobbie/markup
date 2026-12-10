const PRESET_BASE_URLS = [
  "https://api.anthropic.com/v1",
  "https://api.openai.com/v1",
]

const ANTHROPIC_BASE_URL = PRESET_BASE_URLS[0]
const CHAT_COMPLETIONS_PATH = /\/chat\/completions\/?$/

function presetBaseUrl(url: string): string | null {
  const normalized = url.trim().replace(/\/$/, "")

  return PRESET_BASE_URLS.includes(normalized) ? normalized : null
}

export function chatCompletionsUrl(url: string): string {
  const preset = presetBaseUrl(url)

  return preset ? `${preset}/chat/completions` : url
}

export function modelListUrl(url: string): string | null {
  const preset = presetBaseUrl(url)

  if (preset) {
    return preset === ANTHROPIC_BASE_URL ? `${preset}/models?limit=1000` : `${preset}/models`
  }

  let parsed: URL

  try {
    parsed = new URL(url)
  } catch {
    return null
  }

  if (!CHAT_COMPLETIONS_PATH.test(parsed.pathname)) {
    return null
  }

  parsed.pathname = parsed.pathname.replace(CHAT_COMPLETIONS_PATH, "/models")
  parsed.search = ""
  parsed.hash = ""

  return parsed.toString()
}
