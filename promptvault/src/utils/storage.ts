/// <reference types="chrome" />

import type { IFolder, IPrompt, SavePromptInput } from '../types/storage.ts'

const STORAGE_KEYS = {
  PROMPTS: 'prompts',
  FOLDERS: 'folders',
} as const

const VARIABLE_PATTERN = /\{\{(.+?)\}\}/g

/** The Misc folder is a UI-only concept: any prompt with folderId === null belongs to it. */
export const MISC_FOLDER_NAME = 'Misc'

/** Returns true when a name is reserved for the virtual Misc folder. */
export const isMiscName = (name: string): boolean =>
  name.trim().toLowerCase() === MISC_FOLDER_NAME.toLowerCase()

const getStorageValue = async <T>(key: string): Promise<T | undefined> => {
  const result = await chrome.storage.local.get(key)
  return result[key] as T | undefined
}

const setStorageValue = async (key: string, value: unknown): Promise<void> => {
  await chrome.storage.local.set({ [key]: value })
}

export const parseVariablesFromContent = (content: string): string[] => {
  const variables: string[] = []
  const seen = new Set<string>()

  for (const match of content.matchAll(VARIABLE_PATTERN)) {
    const variable = match[1]?.trim()
    if (!variable || seen.has(variable)) {
      continue
    }
    seen.add(variable)
    variables.push(variable)
  }

  return variables
}

export const getAllPrompts = async (): Promise<IPrompt[]> => {
  const prompts = await getStorageValue<IPrompt[]>(STORAGE_KEYS.PROMPTS)
  return prompts ?? []
}

export const getAllFolders = async (): Promise<IFolder[]> => {
  const folders = await getStorageValue<IFolder[]>(STORAGE_KEYS.FOLDERS)
  return folders ?? []
}

export const savePrompt = async (input: SavePromptInput): Promise<IPrompt> => {
  const prompts = await getAllPrompts()
  const now = Date.now()
  const variables = parseVariablesFromContent(input.content)
  const existingIndex = prompts.findIndex((prompt) => prompt.id === input.id)

  if (existingIndex >= 0) {
    const existing = prompts[existingIndex]
    const savedPrompt: IPrompt = {
      id: existing.id,
      title: input.title,
      content: input.content,
      variables,
      tags: input.tags,
      folderId: input.folderId,
      createdAt: input.createdAt ?? existing.createdAt,
      updatedAt: now,
    }
    prompts[existingIndex] = savedPrompt
    await setStorageValue(STORAGE_KEYS.PROMPTS, prompts)
    return savedPrompt
  }

  const savedPrompt: IPrompt = {
    id: crypto.randomUUID(),
    title: input.title,
    content: input.content,
    variables,
    tags: input.tags,
    folderId: input.folderId,
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  }
  prompts.push(savedPrompt)
  await setStorageValue(STORAGE_KEYS.PROMPTS, prompts)
  return savedPrompt
}

export const deletePrompt = async (id: string): Promise<boolean> => {
  const prompts = await getAllPrompts()
  const nextPrompts = prompts.filter((prompt) => prompt.id !== id)
  if (nextPrompts.length === prompts.length) return false
  await setStorageValue(STORAGE_KEYS.PROMPTS, nextPrompts)
  return true
}

export const createFolder = async (name: string): Promise<IFolder> => {
  const trimmed = name.trim()

  if (!trimmed) throw new Error('Folder name cannot be empty')
  if (isMiscName(trimmed)) throw new Error('"Misc" is a reserved folder name')

  const folders = await getAllFolders()
  const isDuplicate = folders.some(
    (f) => f.name.toLowerCase() === trimmed.toLowerCase(),
  )
  if (isDuplicate) throw new Error(`A folder named "${trimmed}" already exists`)

  const folder: IFolder = { id: crypto.randomUUID(), name: trimmed, parentId: null }
  folders.push(folder)
  await setStorageValue(STORAGE_KEYS.FOLDERS, folders)
  return folder
}

export const renameFolder = async (id: string, newName: string): Promise<IFolder> => {
  const trimmed = newName.trim()

  if (!trimmed) throw new Error('Folder name cannot be empty')
  if (isMiscName(trimmed)) throw new Error('"Misc" is a reserved folder name')

  const folders = await getAllFolders()
  const isDuplicate = folders.some(
    (f) => f.id !== id && f.name.toLowerCase() === trimmed.toLowerCase(),
  )
  if (isDuplicate) throw new Error(`A folder named "${trimmed}" already exists`)

  const index = folders.findIndex((f) => f.id === id)
  if (index < 0) throw new Error('Folder not found')

  const updated: IFolder = { ...folders[index], name: trimmed }
  folders[index] = updated
  await setStorageValue(STORAGE_KEYS.FOLDERS, folders)
  return updated
}

export const deleteFolder = async (id: string): Promise<boolean> => {
  const [folders, prompts] = await Promise.all([getAllFolders(), getAllPrompts()])

  const exists = folders.some((f) => f.id === id)
  if (!exists) return false

  const updatedPrompts = prompts.map((p) =>
    p.folderId === id ? { ...p, folderId: null } : p,
  )
  const updatedFolders = folders.filter((f) => f.id !== id)

  await Promise.all([
    setStorageValue(STORAGE_KEYS.FOLDERS, updatedFolders),
    setStorageValue(STORAGE_KEYS.PROMPTS, updatedPrompts),
  ])
  return true
}

/**
 * Move a prompt to a new folder and reposition it within the global storage
 * array so it appears immediately before `beforeId`.
 *
 * Pass `beforeId = null` to append the prompt at the end of the array
 * (effectively making it the last item in the target folder's display order).
 */
export const movePrompt = async (
  id: string,
  newFolderId: string | null,
  beforeId: string | null,
): Promise<IPrompt | null> => {
  const prompts = await getAllPrompts()
  const sourceIndex = prompts.findIndex((p) => p.id === id)
  if (sourceIndex < 0) return null

  const now = Date.now()
  const updated: IPrompt = {
    ...prompts[sourceIndex],
    folderId: newFolderId,
    updatedAt: now,
  }

  const rest = prompts.filter((p) => p.id !== id)

  let insertAt: number
  if (beforeId != null) {
    insertAt = rest.findIndex((p) => p.id === beforeId)
    if (insertAt < 0) insertAt = rest.length
  } else {
    insertAt = rest.length
  }

  rest.splice(insertAt, 0, updated)
  await setStorageValue(STORAGE_KEYS.PROMPTS, rest)
  return updated
}
