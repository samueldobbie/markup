import { ActionIcon, Autocomplete, Button, Grid, Group, Loader, Modal, PasswordInput, Select, Text, TextInput, Tooltip, type SelectProps } from "@mantine/core"
import { useForm } from "@mantine/form"
import { useDebouncedValue } from "@mantine/hooks"
import { IconRefresh } from "@tabler/icons-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { ProviderLogo } from "components/icons/ProviderLogos"
import { Workspace } from "storage/database"
import {
  DEFAULT_PROVIDER_ID,
  type ModelOption,
  ProviderId,
  buildModelSelectData,
  getProvider,
  isCustomProvider,
  looksLikeProviderKey,
  matchPreset,
  normalizeBaseUrl,
  pickDefaultModel,
  providerModels,
  providerSelectData,
  resolvePreset,
} from "utils/ModelPresets"
import notify from "utils/Notifications"
import { getWorkspaceModel, listWorkspaceModelOptions, saveWorkspaceModel } from "utils/WorkspaceModel"

type ModelListStatus = "idle" | "loading" | "live" | "error"

const API_KEY_DEBOUNCE_MS = 500

interface ConfigureAiForm {
  providerId: string
  modelId: string
  baseUrl: string
  model: string
  apiKey: string
}

const renderProviderOption: SelectProps["renderOption"] = ({ option }) => (
  <Group gap={8} wrap="nowrap">
    <ProviderLogo providerId={option.value} />
    <span>{option.label}</span>
  </Group>
)

function defaultForm(): ConfigureAiForm {
  return {
    providerId: DEFAULT_PROVIDER_ID,
    modelId: getProvider(DEFAULT_PROVIDER_ID)?.defaultModelId ?? "",
    baseUrl: "",
    model: "",
    apiKey: "",
  }
}

function ConfigureAiModal({
  workspace,
  openedModal,
  setOpenedModal,
}: {
  workspace: Workspace
  openedModal: boolean
  setOpenedModal: (opened: boolean) => void
}) {
  const [apiKeyLast4, setApiKeyLast4] = useState<string | null>(null)
  const [savedProviderId, setSavedProviderId] = useState<string | null>(null)
  const [savedBaseUrl, setSavedBaseUrl] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [liveModels, setLiveModels] = useState<ModelOption[] | null>(null)
  const [modelListStatus, setModelListStatus] = useState<ModelListStatus>("idle")
  const [modelListError, setModelListError] = useState<string | null>(null)
  const [modelSearch, setModelSearch] = useState("")
  const modelChosen = useRef(false)
  const customListRequest = useRef(0)

  const form = useForm<ConfigureAiForm>({
    initialValues: defaultForm(),
  })

  const custom = isCustomProvider(form.values.providerId)
  const provider = getProvider(form.values.providerId)
  const providerChanged = savedProviderId !== null && savedProviderId !== form.values.providerId
  const keepSavedKey = Boolean(apiKeyLast4) && !providerChanged
  const [debouncedApiKey] = useDebouncedValue(form.values.apiKey.trim(), API_KEY_DEBOUNCE_MS)
  const typedKeyUsable = looksLikeProviderKey(form.values.providerId, debouncedApiKey)
  const listingKey = typedKeyUsable ? debouncedApiKey : ""
  const shouldListModels = openedModal
    && loaded
    && provider !== undefined
    && (typedKeyUsable || (keepSavedKey && debouncedApiKey === ""))

  const resetModelList = () => {
    customListRequest.current += 1
    setLiveModels(null)
    setModelListStatus("idle")
    setModelListError(null)
    setModelSearch("")
  }

  useEffect(() => {
    if (!openedModal) {
      return
    }

    let cancelled = false

    form.setValues(defaultForm())
    form.clearErrors()
    setApiKeyLast4(null)
    setSavedProviderId(null)
    setSavedBaseUrl(null)
    setLoaded(false)
    resetModelList()
    modelChosen.current = false

    getWorkspaceModel(workspace.id)
      .then((model) => {
        if (cancelled) {
          return
        }

        setApiKeyLast4(model.apiKeyLast4)

        if (!model.configured) {
          setSavedProviderId(null)
          form.setValues(defaultForm())
          return
        }

        const matched = matchPreset(model.baseUrl, model.model)
        setSavedProviderId(matched.providerId)
        setSavedBaseUrl(model.baseUrl)

        if (isCustomProvider(matched.providerId)) {
          form.setValues({
            providerId: ProviderId.Custom,
            modelId: "",
            baseUrl: model.baseUrl,
            model: model.model,
            apiKey: "",
          })
          return
        }

        modelChosen.current = true
        form.setValues({
          providerId: matched.providerId,
          modelId: matched.modelId,
          baseUrl: model.baseUrl,
          model: model.model,
          apiKey: "",
        })
      })
      .catch((e) => {
        if (!cancelled) {
          notify.error("Failed to load workspace model.", e)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoaded(true)
        }
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedModal, workspace.id])

  useEffect(() => {
    if (!shouldListModels || !provider) {
      return
    }

    let cancelled = false
    const providerId = provider.id

    setModelListStatus("loading")
    setModelListError(null)

    listWorkspaceModelOptions(workspace.id, {
      baseUrl: provider.baseUrl,
      apiKey: listingKey || undefined,
    })
      .then(({ models }) => {
        if (cancelled) {
          return
        }

        setLiveModels(models)
        setModelListStatus("live")

        const current = form.getValues().modelId

        if (!modelChosen.current && models.length > 0 && !models.some((model) => model.id === current)) {
          form.setFieldValue("modelId", pickDefaultModel(providerId, models))
        }
      })
      .catch((e) => {
        if (cancelled) {
          return
        }

        setLiveModels(null)
        setModelListStatus("error")
        setModelListError(e instanceof Error ? e.message : null)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldListModels, provider?.id, listingKey, workspace.id])

  const handleLoadCustomModels = async () => {
    const baseUrl = form.values.baseUrl.trim()

    if (baseUrl === "") {
      form.setFieldError("baseUrl", "Enter a base URL")
      return
    }

    const request = customListRequest.current + 1
    customListRequest.current = request
    setModelListStatus("loading")
    setModelListError(null)

    try {
      const { models } = await listWorkspaceModelOptions(workspace.id, {
        baseUrl,
        apiKey: form.values.apiKey.trim() || undefined,
      })

      if (customListRequest.current !== request) {
        return
      }

      setLiveModels(models)
      setModelListStatus("live")
    } catch (e) {
      if (customListRequest.current !== request) {
        return
      }

      setLiveModels(null)
      setModelListStatus("error")
      setModelListError(e instanceof Error ? e.message : null)
    }
  }

  const handleProviderChange = (next: string | null) => {
    if (!next || next === form.values.providerId) {
      return
    }

    resetModelList()
    modelChosen.current = false
    form.clearErrors()

    if (isCustomProvider(next)) {
      const resolved = resolvePreset(form.values.providerId, form.values.modelId)

      form.setValues({
        ...form.values,
        providerId: next,
        modelId: "",
        baseUrl: resolved?.baseUrl ?? form.values.baseUrl,
        model: resolved?.model ?? form.values.model,
        apiKey: form.values.apiKey,
      })
      return
    }

    const nextProvider = getProvider(next)

    if (!nextProvider) {
      return
    }

    form.setValues({
      ...form.values,
      providerId: next,
      modelId: nextProvider.defaultModelId,
    })
  }

  const handleSaveModel = async (values: ConfigureAiForm) => {
    form.clearErrors()

    if (isCustomProvider(values.providerId)) {
      const baseUrl = values.baseUrl.trim()

      if (baseUrl === "") {
        form.setFieldError("baseUrl", "Enter a base URL")
        return
      }

      const baseUrlChanged = savedBaseUrl !== null && savedBaseUrl !== normalizeBaseUrl(baseUrl)

      if (values.apiKey.trim() === "" && apiKeyLast4 && baseUrlChanged) {
        form.setFieldError("apiKey", "Enter the API key again when changing the base URL")
        return
      }

      setSaving(true)

      try {
        await saveWorkspaceModel(workspace.id, {
          baseUrl,
          model: values.model.trim(),
          apiKey: values.apiKey || undefined,
        })

        notify.success("AI model saved.")
        setOpenedModal(false)
      } catch (e) {
        notify.error("Failed to save AI model.", e instanceof Error ? e : undefined)
      } finally {
        setSaving(false)
      }

      return
    }

    const resolved = resolvePreset(values.providerId, values.modelId)

    if (!resolved) {
      form.setFieldError("modelId", "Select a model")
      return
    }

    if (values.apiKey.trim() === "" && !keepSavedKey) {
      form.setFieldError("apiKey", "Enter an API key")
      return
    }

    setSaving(true)

    try {
      await saveWorkspaceModel(workspace.id, {
        baseUrl: resolved.baseUrl,
        model: resolved.model,
        apiKey: values.apiKey || undefined,
      })

      notify.success("AI model saved.")
      setOpenedModal(false)
    } catch (e) {
      notify.error("Failed to save AI model.", e instanceof Error ? e : undefined)
    } finally {
      setSaving(false)
    }
  }

  const presetModels = useMemo(
    () => providerModels(form.values.providerId, liveModels),
    [form.values.providerId, liveModels],
  )
  const modelData = useMemo(
    () => buildModelSelectData(presetModels, form.values.modelId, modelSearch),
    [presetModels, form.values.modelId, modelSearch],
  )
  const listedModelIds = useMemo(() => new Set(presetModels.map((model) => model.id)), [presetModels])
  const usingLiveModels = modelListStatus === "live" && liveModels !== null && liveModels.length > 0
  const listingModels = modelListStatus === "loading"

  const renderModelOption: SelectProps["renderOption"] = ({ option }) => {
    if (!listedModelIds.has(option.value) && option.value !== form.values.modelId) {
      return <span>Use &ldquo;{option.value}&rdquo;</span>
    }

    return (
      <Group gap={8} wrap="nowrap" justify="space-between" w="100%">
        <span>{option.label}</span>
        {option.label !== option.value && (
          <Text span size="xs" c="dimmed" truncate>
            {option.value}
          </Text>
        )}
      </Group>
    )
  }

  const presetModelDescription = listingModels
    ? `Loading the latest models from ${provider?.label ?? "the provider"}...`
    : usingLiveModels
      ? `Live list from ${provider?.label ?? "the provider"}, newest first. You can also type any model ID.`
      : modelListStatus === "error"
        ? `Couldn't load the live list${modelListError ? ` (${modelListError})` : ""}. Showing common models; you can also type any model ID.`
        : "Enter your API key to load the latest models, or type any model ID."

  const customModelDescription = listingModels
    ? "Loading models from this server..."
    : modelListStatus === "error"
      ? `Couldn't load models${modelListError ? ` (${modelListError})` : ""}. You can still type a model name.`
      : usingLiveModels
        ? "Suggestions loaded from this server."
        : modelListStatus === "live"
          ? "This server did not list any models. You can still type a model name."
          : undefined

  const apiKeyPlaceholder = keepSavedKey
    ? `Saved key ending in ${apiKeyLast4}`
    : custom
      ? "optional"
      : provider?.apiKeyPlaceholder ?? "sk-..."

  return (
    <Modal
      opened={openedModal}
      onClose={() => setOpenedModal(false)}
      title="Configure AI"
      centered
    >
      <form onSubmit={form.onSubmit((values) => handleSaveModel(values))}>
        <Grid>
          <Grid.Col span={12}>
            <Text size="xs" c="dimmed">
              {custom
                ? "Point this workspace at a local or OpenAI-compatible server. Model name and API key are optional if your server ignores them."
                : "Presets use the official Claude and OpenAI APIs for suggestions in this workspace. Choose Custom for a local or OpenAI-compatible server."}
            </Text>
          </Grid.Col>

          <Grid.Col span={12}>
            <Select
              label="Provider"
              data={providerSelectData()}
              allowDeselect={false}
              value={form.values.providerId}
              onChange={handleProviderChange}
              leftSection={<ProviderLogo providerId={form.values.providerId} />}
              leftSectionPointerEvents="none"
              renderOption={renderProviderOption}
            />
          </Grid.Col>

          {!custom && (
            <Grid.Col span={12}>
              <Select
                label="Model"
                description={presetModelDescription}
                data={modelData}
                value={form.values.modelId}
                onChange={(next) => {
                  if (!next) {
                    return
                  }

                  modelChosen.current = true
                  form.setFieldValue("modelId", next)
                  form.clearFieldError("modelId")
                }}
                error={form.errors.modelId}
                searchable
                selectFirstOptionOnChange
                searchValue={modelSearch}
                onSearchChange={setModelSearch}
                onFocus={(event) => event.currentTarget.select()}
                allowDeselect={false}
                nothingFoundMessage="No matching models"
                maxDropdownHeight={260}
                renderOption={renderModelOption}
                rightSection={listingModels ? <Loader size={14} /> : undefined}
              />
            </Grid.Col>
          )}

          {custom && (
            <>
              <Grid.Col span={12}>
                <TextInput
                  label="Base URL"
                  placeholder="http://127.0.0.1:11434/v1"
                  {...form.getInputProps("baseUrl")}
                />
              </Grid.Col>

              <Grid.Col span={12}>
                <Autocomplete
                  label="Model"
                  description={customModelDescription}
                  placeholder="optional if your server ignores it"
                  data={(liveModels ?? []).map((model) => model.id)}
                  maxDropdownHeight={260}
                  rightSection={listingModels ? <Loader size={14} /> : (
                    <Tooltip label="Load models from this server" withArrow>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label="Load models from this server"
                        onClick={handleLoadCustomModels}
                      >
                        <IconRefresh size={16} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                  rightSectionPointerEvents="all"
                  {...form.getInputProps("model")}
                />
              </Grid.Col>
            </>
          )}

          <Grid.Col span={12}>
            <PasswordInput
              label="API key"
              placeholder={apiKeyPlaceholder}
              description={
                keepSavedKey
                  ? "Leave blank to keep the saved key."
                  : custom
                    ? undefined
                    : "Stored encrypted for this workspace."
              }
              {...form.getInputProps("apiKey")}
            />
          </Grid.Col>

          <Grid.Col span={12}>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Grid.Col>
        </Grid>
      </form>
    </Modal>
  )
}

export default ConfigureAiModal
