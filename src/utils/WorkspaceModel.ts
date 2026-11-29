import { apiFetch } from "utils/Api"
import type { ModelOption } from "utils/ModelPresets"

export interface WorkspaceModelPublic {
  baseUrl: string
  model: string
  apiKeyLast4: string | null
  configured: boolean
}

export function getWorkspaceModel(workspaceId: string): Promise<WorkspaceModelPublic> {
  return apiFetch(`/api/workspaces/${workspaceId}/model`)
}

export function saveWorkspaceModel(
  workspaceId: string,
  input: { baseUrl: string, model: string, apiKey?: string },
): Promise<WorkspaceModelPublic> {
  return apiFetch(`/api/workspaces/${workspaceId}/model`, {
    method: "PUT",
    body: JSON.stringify(input),
  })
}

export function listWorkspaceModelOptions(
  workspaceId: string,
  input: { baseUrl: string, apiKey?: string },
): Promise<{ models: ModelOption[] }> {
  return apiFetch(`/api/workspaces/${workspaceId}/model/options`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export function deleteWorkspaceModel(workspaceId: string): Promise<WorkspaceModelPublic> {
  return apiFetch(`/api/workspaces/${workspaceId}/model`, { method: "DELETE" })
}

export function clearWorkspaceModelKey(workspaceId: string): Promise<WorkspaceModelPublic> {
  return apiFetch(`/api/workspaces/${workspaceId}/model/key`, { method: "DELETE" })
}
