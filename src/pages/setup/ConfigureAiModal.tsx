import { ActionIcon, Anchor, Autocomplete, Button, Grid, Group, Input, Loader, Modal, Paper, PasswordInput, Select, Text, TextInput, ThemeIcon, Tooltip, type SelectProps } from "@mantine/core"
import { useForm } from "@mantine/form"
import { useDebouncedValue } from "@mantine/hooks"
import { IconCheck, IconRefresh } from "@tabler/icons-react"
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
  providerSelectData,
  resolvePreset,
} from "utils/ModelPresets"
import { ApiError } from "utils/Api"
import notify from "utils/Notifications"
import {
  clearWorkspaceModelKey,
  deleteWorkspaceModel,
  getWorkspaceModel,
  listWorkspaceModelOptions,
  saveWorkspaceModel,
} from "utils/WorkspaceModel"

type SavedKeyMode = "saved" | "replacing" | "removing"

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
    modelId: "",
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
  const [savedKeyMode, setSavedKeyMode] = useState<SavedKeyMode>("saved")
  const [removingKey, setRemovingKey] = useState(false)
  const [liveModels, setLiveModels] = useState<ModelOption[] | null>(null)
  const [modelListStatus, setModelListStatus] = useState<ModelListStatus>("idle")
  const [modelListError, setModelListError] = useState<string | null>(null)
  const [keyRejected, setKeyRejected] = useState(false)
  const [listAttempt, setListAttempt] = useState(0)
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
    setKeyRejected(false)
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
    setSavedKeyMode("saved")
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
    setKeyRejected(false)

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
        setKeyRejected(e instanceof ApiError && e.status === 400)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldListModels, provider?.id, listingKey, workspace.id, listAttempt])

  useEffect(() => {
    if (!shouldListModels && provider) {
      setLiveModels(null)
      setModelListStatus("idle")
      setModelListError(null)
      setKeyRejected(false)
    }
  }, [shouldListModels, provider])

  const handleLoadCustomModels = async () => {
    const baseUrl = form.values.baseUrl.trim()

    if (baseUrl === "") {
      form.setFieldError("baseUrl", "Enter the full chat completions URL")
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

  const presetModels = useMemo(() => liveModels ?? [], [liveModels])
  const modelData = useMemo(
    () => buildModelSelectData(presetModels, form.values.modelId, modelSearch),
    [presetModels, form.values.modelId, modelSearch],
  )
  const listedModelIds = useMemo(() => new Set(presetModels.map((model) => model.id)), [presetModels])
  const usingLiveModels = modelListStatus === "live" && liveModels !== null && liveModels.length > 0
  const listingModels = modelListStatus === "loading"
  const modelLocked = !custom && !usingLiveModels
  const typedKey = form.values.apiKey.trim()
  const keyPending = typedKey !== "" && typedKey !== debouncedApiKey

  const handleProviderChange = (next: string | null) => {
    if (!next || next === form.values.providerId) {
      return
    }

    resetModelList()
    modelChosen.current = false
    form.clearErrors()
    setSavedKeyMode("saved")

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
      modelId: "",
    })
  }

  const handleSaveModel = async (values: ConfigureAiForm) => {
    form.clearErrors()

    if (isCustomProvider(values.providerId)) {
      const baseUrl = values.baseUrl.trim()

      if (baseUrl === "") {
        form.setFieldError("baseUrl", "Enter the full chat completions URL")
        return
      }

      const baseUrlChanged = savedBaseUrl !== null && savedBaseUrl !== normalizeBaseUrl(baseUrl)

      if (values.apiKey.trim() === "" && apiKeyLast4 && baseUrlChanged) {
        setSavedKeyMode("replacing")
        form.setFieldError("apiKey", "Enter the API key again when changing the URL")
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

    if (values.apiKey.trim() === "" && !keepSavedKey) {
      form.setFieldError("apiKey", "Enter an API key")
      return
    }

    if (!usingLiveModels) {
      if (listingModels || values.apiKey.trim() !== debouncedApiKey) {
        form.setFieldError("modelId", "Wait for the models to finish loading")
      } else if (modelListStatus === "error" && !keyRejected) {
        form.setFieldError("modelId", "Models could not be loaded, so the key could not be checked")
      } else {
        form.setFieldError("apiKey", `Enter a valid ${provider?.label ?? "provider"} API key`)
      }

      return
    }

    const resolved = resolvePreset(values.providerId, values.modelId)

    if (!resolved) {
      form.setFieldError("modelId", "Select a model")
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

  const providerLabel = provider?.label ?? "the provider"
  const retryModels = (
    <Anchor component="button" type="button" size="xs" onClick={() => setListAttempt((attempt) => attempt + 1)}>
      Try again
    </Anchor>
  )
  const presetModelDescription = usingLiveModels
    ? `Live list from ${providerLabel}, newest first. You can also type any model ID.`
    : listingModels || keyPending
      ? `Checking the key and loading models from ${providerLabel}...`
      : keyRejected
        ? `${providerLabel} rejected this API key. Enter a valid key to choose a model.`
        : modelListStatus === "error"
          ? <>Couldn&apos;t load models from {providerLabel}{modelListError ? ` (${modelListError})` : ""}. {retryModels}</>
          : modelListStatus === "live"
            ? <>{providerLabel} returned no models for this key. {retryModels}</>
            : typedKey !== ""
              ? `Enter a valid ${providerLabel} API key to choose a model.`
              : "Enter your API key above to choose a model."

  const customModelDescription = listingModels
    ? "Loading models from this server..."
    : modelListStatus === "error"
      ? `Couldn't load models${modelListError ? ` (${modelListError})` : ""}. You can still type a model name.`
      : usingLiveModels
        ? "Suggestions loaded from this server."
        : modelListStatus === "live"
          ? "This server did not list any models. You can still type a model name."
          : undefined

  const handleKeepSavedKey = () => {
    form.setFieldValue("apiKey", "")
    form.clearFieldError("apiKey")
    setSavedKeyMode("saved")
  }

  const handleRemoveKey = async () => {
    setRemovingKey(true)

    try {
      if (custom) {
        await clearWorkspaceModelKey(workspace.id)
        notify.success("API key removed.")
      } else {
        await deleteWorkspaceModel(workspace.id)
        setSavedProviderId(null)
        setSavedBaseUrl(null)
        notify.success("API key removed. AI is off for this workspace until you save a new key.")
      }

      setApiKeyLast4(null)
      setSavedKeyMode("saved")
      form.setFieldValue("apiKey", "")
      resetModelList()
    } catch (e) {
      notify.error("Failed to remove the API key.", e instanceof Error ? e : undefined)
    } finally {
      setRemovingKey(false)
    }
  }

  const showSavedKey = keepSavedKey && savedKeyMode !== "replacing"

  const apiKeyPlaceholder = keepSavedKey
    ? "Enter a new key"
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

          {custom && (
            <Grid.Col span={12}>
              <TextInput
                label="Chat completions URL"
                description="The full URL of the endpoint. Requests are sent to exactly this address."
                placeholder="http://127.0.0.1:11434/v1/chat/completions"
                {...form.getInputProps("baseUrl")}
              />
            </Grid.Col>
          )}

          <Grid.Col span={12}>
            {showSavedKey ? (
              <Input.Wrapper label="API key">
                <Paper withBorder radius="sm" px="sm" py={8} mt={4}>
                  {savedKeyMode === "removing" ? (
                    <Group justify="space-between" wrap="nowrap" gap="sm">
                      <Text size="sm">
                        {custom
                          ? "Remove the saved key? Requests will be sent without one."
                          : "Remove the saved key? AI will be turned off for this workspace."}
                      </Text>
                      <Group gap={6} wrap="nowrap">
                        <Button size="compact-sm" color="red" loading={removingKey} onClick={handleRemoveKey}>
                          Remove
                        </Button>
                        <Button
                          size="compact-sm"
                          variant="default"
                          disabled={removingKey}
                          onClick={() => setSavedKeyMode("saved")}
                        >
                          Cancel
                        </Button>
                      </Group>
                    </Group>
                  ) : (
                    <Group justify="space-between" wrap="nowrap" gap="sm">
                      <Group gap={8} wrap="nowrap">
                        <ThemeIcon size="sm" radius="xl" color="teal" variant="light">
                          <IconCheck size={12} />
                        </ThemeIcon>
                        <Text size="sm">
                          Key saved
                          <Text span c="dimmed" ff="monospace"> ••••{apiKeyLast4}</Text>
                        </Text>
                      </Group>
                      <Group gap={6} wrap="nowrap">
                        <Button size="compact-sm" variant="default" onClick={() => setSavedKeyMode("replacing")}>
                          Replace
                        </Button>
                        <Button
                          size="compact-sm"
                          variant="subtle"
                          color="red"
                          onClick={() => setSavedKeyMode("removing")}
                        >
                          Remove
                        </Button>
                      </Group>
                    </Group>
                  )}
                </Paper>
              </Input.Wrapper>
            ) : (
              <PasswordInput
                label="API key"
                placeholder={apiKeyPlaceholder}
                description={
                  keepSavedKey
                    ? (
                      <>
                        Replaces the saved key ending in {apiKeyLast4} when you save.{" "}
                        <Anchor component="button" type="button" size="xs" onClick={handleKeepSavedKey}>
                          Keep saved key
                        </Anchor>
                      </>
                    )
                    : providerChanged && apiKeyLast4
                      ? `The saved key belongs to another provider. Enter a key for ${provider?.label ?? "this server"}.`
                      : custom
                        ? undefined
                        : "No key saved yet. Stored encrypted for this workspace."
                }
                {...form.getInputProps("apiKey")}
                error={form.errors.apiKey ?? (keyRejected && !custom ? `${providerLabel} rejected this API key` : undefined)}
              />
            )}
          </Grid.Col>

          {!custom && (
            <Grid.Col span={12}>
              <Select
                label="Model"
                description={presetModelDescription}
                data={modelData}
                disabled={modelLocked}
                placeholder={modelLocked ? "Enter a valid API key first" : "Select a model"}
                value={form.values.modelId || null}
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
          )}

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
