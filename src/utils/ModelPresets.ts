export const ProviderId = {
  Anthropic: "anthropic",
  OpenAI: "openai",
  Custom: "custom",
} as const

export type ProviderId = (typeof ProviderId)[keyof typeof ProviderId]

export const DEFAULT_PROVIDER_ID = ProviderId.Anthropic

export interface ModelOption {
  id: string
  label: string
}

export interface ProviderPreset {
  id: typeof ProviderId.Anthropic | typeof ProviderId.OpenAI
  label: string
  baseUrl: string
  defaultModelId: string
  defaultModelPattern: RegExp
  apiKeyPlaceholder: string
  apiKeyPattern: RegExp
  models: ModelOption[]
}

export const MODEL_PROVIDERS: ProviderPreset[] = [
  {
    id: ProviderId.Anthropic,
    label: "Claude",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModelId: "claude-sonnet-5-5",
    defaultModelPattern: /^claude-sonnet/,
    apiKeyPlaceholder: "sk-ant-...",
    apiKeyPattern: /^sk-ant-/,
    models: [
      { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
    ],
  },
  {
    id: ProviderId.OpenAI,
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModelId: "gpt-6.2-sol",
    defaultModelPattern: /^gpt-/,
    apiKeyPlaceholder: "sk-...",
    apiKeyPattern: /^sk-(?!ant-)/,
    models: [
      { id: "gpt-6.2-astra", label: "GPT-6.2 Astra" },
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
      { id: "gpt-6-luna", label: "GPT-6 Luna" },
    ],
  },
]

export interface MatchedPreset {
  providerId: ProviderId
  modelId: string
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/$/, "")
}

export function getProvider(providerId: string): ProviderPreset | undefined {
  return MODEL_PROVIDERS.find((provider) => provider.id === providerId)
}

export function isCustomProvider(providerId: string): boolean {
  return providerId === ProviderId.Custom
}

export function providerSelectData(): { value: string, label: string }[] {
  return [
    ...MODEL_PROVIDERS.map((provider) => ({
      value: provider.id,
      label: provider.label,
    })),
    { value: ProviderId.Custom, label: "Custom" },
  ]
}

export function looksLikeProviderKey(providerId: string, apiKey: string): boolean {
  const provider = getProvider(providerId)
  const key = apiKey.trim()

  return provider !== undefined && key.length >= 20 && provider.apiKeyPattern.test(key)
}

export function providerModels(providerId: string, liveModels: ModelOption[] | null): ModelOption[] {
  const provider = getProvider(providerId)

  if (!provider) {
    return liveModels ?? []
  }

  if (!liveModels || liveModels.length === 0) {
    return provider.models
  }

  const curated = new Map(provider.models.map((model) => [model.id, model.label]))

  return liveModels.map((model) => ({
    id: model.id,
    label: model.label !== model.id ? model.label : curated.get(model.id) ?? model.id,
  }))
}

export function buildModelSelectData(
  models: ModelOption[],
  selectedId: string,
  search: string,
): { value: string, label: string }[] {
  const data = models.map((model) => ({ value: model.id, label: model.label }))
  const selected = selectedId.trim()

  if (selected !== "" && !data.some((option) => option.value === selected)) {
    data.unshift({ value: selected, label: selected })
  }

  const typed = search.trim()
  const typedLower = typed.toLowerCase()
  const known = data.some((option) => (
    option.value.toLowerCase() === typedLower || option.label.toLowerCase() === typedLower
  ))

  if (typed !== "" && !/\s/.test(typed) && !known) {
    data.push({ value: typed, label: typed })
  }

  return data
}

export function pickDefaultModel(providerId: string, liveModels: ModelOption[] | null): string {
  const provider = getProvider(providerId)

  if (!provider) {
    return ""
  }

  if (!liveModels || liveModels.length === 0) {
    return provider.defaultModelId
  }

  if (liveModels.some((model) => model.id === provider.defaultModelId)) {
    return provider.defaultModelId
  }

  return liveModels.find((model) => provider.defaultModelPattern.test(model.id))?.id ?? liveModels[0].id
}

export function matchPreset(baseUrl: string, model: string): MatchedPreset {
  const url = normalizeBaseUrl(baseUrl)
  const modelId = model.trim()
  const provider = MODEL_PROVIDERS.find((preset) => normalizeBaseUrl(preset.baseUrl) === url)

  if (provider && modelId !== "") {
    return {
      providerId: provider.id,
      modelId,
    }
  }

  return {
    providerId: ProviderId.Custom,
    modelId: "",
  }
}

export function resolvePreset(providerId: string, modelId: string): { baseUrl: string, model: string } | null {
  const provider = getProvider(providerId)
  const model = modelId.trim()

  if (!provider || model === "") {
    return null
  }

  return {
    baseUrl: provider.baseUrl,
    model,
  }
}
