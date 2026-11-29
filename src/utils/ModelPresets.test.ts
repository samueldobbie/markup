import { describe, expect, it } from "vitest"
import {
  MODEL_PROVIDERS,
  ProviderId,
  buildModelSelectData,
  looksLikeProviderKey,
  matchPreset,
  pickDefaultModel,
  providerModels,
  resolvePreset,
} from "./ModelPresets"

const anthropic = MODEL_PROVIDERS.find((provider) => provider.id === ProviderId.Anthropic)!
const openai = MODEL_PROVIDERS.find((provider) => provider.id === ProviderId.OpenAI)!

describe("provider presets", () => {
  it("keeps each default model in its fallback list", () => {
    for (const provider of MODEL_PROVIDERS) {
      expect(provider.models.map((model) => model.id)).toContain(provider.defaultModelId)
      expect(provider.defaultModelPattern.test(provider.defaultModelId)).toBe(true)
    }
  })
})

describe("matchPreset", () => {
  it("keeps a saved model that is not in the fallback list on its provider", () => {
    expect(matchPreset("https://api.anthropic.com/v1/", "claude-next-9")).toEqual({
      providerId: ProviderId.Anthropic,
      modelId: "claude-next-9",
    })
  })

  it("treats unknown base URLs and blank models as custom", () => {
    expect(matchPreset("http://127.0.0.1:11434/v1", "llama3.2").providerId).toBe(ProviderId.Custom)
    expect(matchPreset(openai.baseUrl, "  ").providerId).toBe(ProviderId.Custom)
  })
})

describe("resolvePreset", () => {
  it("accepts any non-empty model ID for a known provider", () => {
    expect(resolvePreset(ProviderId.OpenAI, " gpt-next ")).toEqual({
      baseUrl: openai.baseUrl,
      model: "gpt-next",
    })
  })

  it("rejects blank models and unknown providers", () => {
    expect(resolvePreset(ProviderId.OpenAI, " ")).toBeNull()
    expect(resolvePreset(ProviderId.Custom, "anything")).toBeNull()
  })
})

describe("looksLikeProviderKey", () => {
  it("only accepts keys shaped for the selected provider", () => {
    const anthropicKey = `sk-ant-${"a".repeat(30)}`
    const openaiKey = `sk-proj-${"a".repeat(30)}`

    expect(looksLikeProviderKey(ProviderId.Anthropic, anthropicKey)).toBe(true)
    expect(looksLikeProviderKey(ProviderId.OpenAI, openaiKey)).toBe(true)
    expect(looksLikeProviderKey(ProviderId.OpenAI, anthropicKey)).toBe(false)
    expect(looksLikeProviderKey(ProviderId.Anthropic, openaiKey)).toBe(false)
    expect(looksLikeProviderKey(ProviderId.Anthropic, "sk-ant-short")).toBe(false)
    expect(looksLikeProviderKey(ProviderId.Custom, anthropicKey)).toBe(false)
  })
})

describe("providerModels", () => {
  it("falls back to the bundled list without live models", () => {
    expect(providerModels(ProviderId.Anthropic, null)).toEqual(anthropic.models)
    expect(providerModels(ProviderId.Anthropic, [])).toEqual(anthropic.models)
  })

  it("prefers live models and fills in known labels", () => {
    const known = openai.models[0]

    expect(providerModels(ProviderId.OpenAI, [
      { id: "gpt-next", label: "gpt-next" },
      { id: known.id, label: known.id },
      { id: "gpt-named", label: "GPT Named" },
    ])).toEqual([
      { id: "gpt-next", label: "gpt-next" },
      { id: known.id, label: known.label },
      { id: "gpt-named", label: "GPT Named" },
    ])
  })
})

describe("buildModelSelectData", () => {
  const models = [
    { id: "model-a", label: "Model A" },
    { id: "model-b", label: "Model B" },
  ]

  it("keeps a selected model that is not listed", () => {
    expect(buildModelSelectData(models, "model-old", "")[0]).toEqual({ value: "model-old", label: "model-old" })
  })

  it("offers a typed model ID that is not listed", () => {
    expect(buildModelSelectData(models, "model-a", "model-c").at(-1)).toEqual({ value: "model-c", label: "model-c" })
  })

  it("does not duplicate listed models or offer text with spaces", () => {
    expect(buildModelSelectData(models, "model-a", "MODEL-B")).toHaveLength(2)
    expect(buildModelSelectData(models, "model-a", "Model A")).toHaveLength(2)
    expect(buildModelSelectData(models, "model-a", "model c")).toHaveLength(2)
  })
})

describe("pickDefaultModel", () => {
  it("uses the bundled default when there is no live list or it is still offered", () => {
    expect(pickDefaultModel(ProviderId.Anthropic, null)).toBe(anthropic.defaultModelId)
    expect(pickDefaultModel(ProviderId.Anthropic, [
      { id: "claude-opus-9", label: "Claude Opus 9" },
      { id: anthropic.defaultModelId, label: "Default" },
    ])).toBe(anthropic.defaultModelId)
  })

  it("moves to the newest model of the same family when the default is retired", () => {
    expect(pickDefaultModel(ProviderId.Anthropic, [
      { id: "claude-opus-9", label: "Claude Opus 9" },
      { id: "claude-sonnet-9", label: "Claude Sonnet 9" },
      { id: "claude-sonnet-8", label: "Claude Sonnet 8" },
    ])).toBe("claude-sonnet-9")
  })

  it("falls back to the first live model when no family matches", () => {
    expect(pickDefaultModel(ProviderId.Anthropic, [{ id: "other-1", label: "Other" }])).toBe("other-1")
  })
})
