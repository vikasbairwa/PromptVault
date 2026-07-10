/// <reference types="chrome" />

import type { SavePromptInput } from './types/storage.ts'
import {
  createFolder,
  deleteFolder,
  deletePrompt,
  getAllFolders,
  getAllPrompts,
  movePrompt,
  renameFolder,
  savePrompt,
} from './utils/storage.ts'

type BackgroundAction =
  | 'GET_ALL_DATA'
  | 'SAVE_PROMPT'
  | 'DELETE_PROMPT'
  | 'CREATE_FOLDER'
  | 'RENAME_FOLDER'
  | 'DELETE_FOLDER'
  | 'MOVE_PROMPT'

interface BackgroundMessage {
  action: BackgroundAction
  payload?: unknown
}

interface SuccessResponse<T> { success: true; data: T }
interface ErrorResponse { success: false; error: string }
type BackgroundResponse<T> = SuccessResponse<T> | ErrorResponse

interface DeletePromptPayload { id: string }
interface CreateFolderPayload { name: string }
interface RenameFolderPayload { id: string; newName: string }
interface DeleteFolderPayload { id: string }
interface MovePromptPayload { id: string; newFolderId: string | null; beforeId: string | null }

const isBackgroundMessage = (value: unknown): value is BackgroundMessage => {
  if (!value || typeof value !== 'object') return false
  const msg = value as BackgroundMessage
  const actions: BackgroundAction[] = [
    'GET_ALL_DATA', 'SAVE_PROMPT', 'DELETE_PROMPT',
    'CREATE_FOLDER', 'RENAME_FOLDER', 'DELETE_FOLDER', 'MOVE_PROMPT',
  ]
  return actions.includes(msg.action)
}

const isSavePromptInput = (value: unknown): value is SavePromptInput => {
  if (!value || typeof value !== 'object') return false
  const p = value as SavePromptInput
  return (
    typeof p.id === 'string' &&
    typeof p.title === 'string' &&
    typeof p.content === 'string' &&
    Array.isArray(p.tags) &&
    p.tags.every((tag) => typeof tag === 'string') &&
    (p.folderId === null || typeof p.folderId === 'string') &&
    (p.createdAt === undefined || typeof p.createdAt === 'number')
  )
}

const isDeletePromptPayload = (v: unknown): v is DeletePromptPayload => {
  if (!v || typeof v !== 'object') return false
  const p = v as DeletePromptPayload
  return typeof p.id === 'string' && p.id.length > 0
}

const isCreateFolderPayload = (v: unknown): v is CreateFolderPayload => {
  if (!v || typeof v !== 'object') return false
  return typeof (v as CreateFolderPayload).name === 'string'
}

const isRenameFolderPayload = (v: unknown): v is RenameFolderPayload => {
  if (!v || typeof v !== 'object') return false
  const p = v as RenameFolderPayload
  return typeof p.id === 'string' && typeof p.newName === 'string'
}

const isDeleteFolderPayload = (v: unknown): v is DeleteFolderPayload => {
  if (!v || typeof v !== 'object') return false
  const p = v as DeleteFolderPayload
  return typeof p.id === 'string' && p.id.length > 0
}

const isMovePromptPayload = (v: unknown): v is MovePromptPayload => {
  if (!v || typeof v !== 'object') return false
  const p = v as MovePromptPayload
  return (
    typeof p.id === 'string' &&
    p.id.length > 0 &&
    (p.newFolderId === null || typeof p.newFolderId === 'string') &&
    (p.beforeId === null || typeof p.beforeId === 'string')
  )
}

const routeMessage = async (
  message: BackgroundMessage,
): Promise<BackgroundResponse<unknown>> => {
  switch (message.action) {
    case 'GET_ALL_DATA': {
      const [prompts, folders] = await Promise.all([getAllPrompts(), getAllFolders()])
      return { success: true, data: { prompts, folders } }
    }
    case 'SAVE_PROMPT': {
      if (!isSavePromptInput(message.payload))
        return { success: false, error: 'Invalid SAVE_PROMPT payload' }
      const saved = await savePrompt(message.payload)
      return { success: true, data: saved }
    }
    case 'DELETE_PROMPT': {
      if (!isDeletePromptPayload(message.payload))
        return { success: false, error: 'Invalid DELETE_PROMPT payload' }
      const deleted = await deletePrompt(message.payload.id)
      return { success: true, data: { deleted } }
    }
    case 'CREATE_FOLDER': {
      if (!isCreateFolderPayload(message.payload))
        return { success: false, error: 'Invalid CREATE_FOLDER payload' }
      const folder = await createFolder(message.payload.name)
      return { success: true, data: folder }
    }
    case 'RENAME_FOLDER': {
      if (!isRenameFolderPayload(message.payload))
        return { success: false, error: 'Invalid RENAME_FOLDER payload' }
      const folder = await renameFolder(message.payload.id, message.payload.newName)
      return { success: true, data: folder }
    }
    case 'DELETE_FOLDER': {
      if (!isDeleteFolderPayload(message.payload))
        return { success: false, error: 'Invalid DELETE_FOLDER payload' }
      const deleted = await deleteFolder(message.payload.id)
      return { success: true, data: { deleted } }
    }
    case 'MOVE_PROMPT': {
      if (!isMovePromptPayload(message.payload))
        return { success: false, error: 'Invalid MOVE_PROMPT payload' }
      const result = await movePrompt(
        message.payload.id,
        message.payload.newFolderId,
        message.payload.beforeId,
      )
      if (!result) return { success: false, error: 'Prompt not found' }
      return { success: true, data: result }
    }
    default:
      return { success: false, error: 'Unknown action' }
  }
}

const handleIncomingMessage = async (
  rawMessage: unknown,
): Promise<BackgroundResponse<unknown>> => {
  if (!isBackgroundMessage(rawMessage))
    return { success: false, error: 'Invalid message format' }

  try {
    return await routeMessage(rawMessage)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: message }
  }
}

chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
  void (async () => {
    const response = await handleIncomingMessage(rawMessage)
    sendResponse(response)
  })()
  return true
})

console.log('[PromptVault] Background service worker initialized')
