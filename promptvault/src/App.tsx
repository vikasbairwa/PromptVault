/// <reference types="chrome" />

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Fuse from 'fuse.js'
import {
  ArrowLeft,
  Check,
  Copy,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { IFolder, IPrompt, SavePromptInput } from './types/storage.ts'

// ─── Types ────────────────────────────────────────────────────────────────────

interface AllDataResponse { prompts: IPrompt[]; folders: IFolder[] }
interface DeleteResponse { deleted: boolean }
interface SuccessResponse<T> { success: true; data: T }
interface ErrorResponse { success: false; error: string }
type BackgroundResponse<T> = SuccessResponse<T> | ErrorResponse
interface PromptFormState { title: string; content: string; tags: string }
type DragPosition = 'before' | 'after'

// ─── Constants ────────────────────────────────────────────────────────────────

const EMPTY_FORM: PromptFormState = { title: '', content: '', tags: '' }
const SNIPPET_LENGTH = 120
const MISC_SENTINEL = '__misc__'

// ─── Utilities ────────────────────────────────────────────────────────────────

const sendBg = <T,>(
  msg: { action: string; payload?: unknown },
): Promise<BackgroundResponse<T>> =>
  new Promise((r) =>
    chrome.runtime.sendMessage(msg, r as (v: BackgroundResponse<T>) => void),
  )

const parseTags = (s: string): string[] =>
  s.split(/\s+/).map((t) => t.trim()).filter(Boolean)

const truncate = (s: string): string =>
  s.length <= SNIPPET_LENGTH ? s : `${s.slice(0, SNIPPET_LENGTH).trimEnd()}…`

// ─── PromptDetail (L2) ───────────────────────────────────────────────────────

const PromptDetail = ({
  prompt,
  folders,
  isCopied,
  onBack,
  onCopy,
  onDelete,
  onSave,
}: {
  prompt: IPrompt
  folders: IFolder[]
  isCopied: boolean
  onBack: () => void
  onCopy: (p: IPrompt) => void
  onDelete: (id: string) => Promise<void>
  onSave: (input: SavePromptInput) => Promise<boolean>
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState<PromptFormState>({
    title: prompt.title,
    content: prompt.content,
    tags: prompt.tags.join(' '),
  })
  const [editFolderId, setEditFolderId] = useState<string | null>(prompt.folderId)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Sync when navigating to a different prompt while already in L2
  useEffect(() => {
    setForm({ title: prompt.title, content: prompt.content, tags: prompt.tags.join(' ') })
    setEditFolderId(prompt.folderId)
    setIsEditing(false)
    setError(null)
  }, [prompt.id])

  const startEdit = () => {
    setForm({ title: prompt.title, content: prompt.content, tags: prompt.tags.join(' ') })
    setEditFolderId(prompt.folderId)
    setError(null)
    setIsEditing(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const title = form.title.trim()
    const content = form.content.trim()
    if (!title || !content) { setError('Title and content are required'); return }
    setIsSaving(true)
    const ok = await onSave({
      id: prompt.id,
      title,
      content,
      variables: [],
      tags: parseTags(form.tags),
      folderId: editFolderId,
      createdAt: prompt.createdAt,
    })
    setIsSaving(false)
    if (ok) { setIsEditing(false); setError(null) }
    else setError('Failed to save changes')
  }

  const folderLabel = prompt.folderId
    ? (folders.find((f) => f.id === prompt.folderId)?.name ?? 'Unknown')
    : 'Misc'

  return (
    <div className="flex h-full flex-col">
      {/* ── Header bar ── */}
      <div className="flex shrink-0 items-center gap-1 border-b border-slate-700/80 px-2 py-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to list"
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-700 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>

        {isEditing ? (
          <span className="flex-1 text-[11px] italic text-slate-400">Editing…</span>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">
            {prompt.title}
          </h2>
        )}

        <div className="flex shrink-0 items-center gap-0.5">
          {!isEditing && (
            <button
              type="button"
              onClick={startEdit}
              aria-label="Edit prompt"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-slate-700 hover:text-emerald-400"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => onCopy(prompt)}
            aria-label="Copy prompt"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-700 hover:text-emerald-400"
          >
            {isCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void onDelete(prompt.id)}
            aria-label="Delete prompt"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ── Edit form ── */}
      {isEditing ? (
        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {error && (
              <p className="rounded bg-red-500/10 px-2 py-1 text-[11px] text-red-300">{error}</p>
            )}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Title</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Content</label>
              <textarea
                value={form.content}
                onChange={(e) => setForm((c) => ({ ...c, content: e.target.value }))}
                rows={8}
                className="w-full resize-none rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Tags</label>
              <input
                type="text"
                value={form.tags}
                onChange={(e) => setForm((c) => ({ ...c, tags: e.target.value }))}
                placeholder="space-separated"
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Folder</label>
              <select
                value={editFolderId ?? ''}
                onChange={(e) => setEditFolderId(e.target.value || null)}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              >
                <option value="">Misc (default)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex shrink-0 gap-2 border-t border-slate-700/50 p-3">
            <button
              type="button"
              onClick={() => { setIsEditing(false); setError(null) }}
              className="flex-1 rounded-lg border border-slate-700 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      ) : (
        /* ── Read view ── */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto p-3">
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">
              {prompt.content}
            </pre>
          </div>

          {/* Tags + meta footer */}
          <div className="shrink-0 border-t border-slate-700/50 px-3 py-2">
            {prompt.tags.length > 0 && (
              <div className="mb-1.5 flex flex-wrap gap-1">
                {prompt.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <p className="text-[10px] text-slate-500">
              Folder:{' '}
              <span className="font-medium text-slate-400">{folderLabel}</span>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── FolderItem ───────────────────────────────────────────────────────────────

const FolderItem = ({
  folder,
  isSelected,
  promptCount,
  isDragTarget,
  onSelect,
  onRename,
  onDelete,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  folder: IFolder
  isSelected: boolean
  promptCount: number
  isDragTarget: boolean
  onSelect: () => void
  onRename: (id: string, newName: string) => Promise<string | null>
  onDelete: (id: string) => void
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(folder.name)
  const [editError, setEditError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const startEdit = (e: React.MouseEvent) => {
    e.stopPropagation()
    setEditValue(folder.name)
    setEditError('')
    setIsEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  const cancelEdit = () => {
    setIsEditing(false)
    setEditError('')
  }

  const commitEdit = async () => {
    const trimmed = editValue.trim()
    if (trimmed === folder.name) { cancelEdit(); return }
    const err = await onRename(folder.id, trimmed)
    if (err) { setEditError(err); inputRef.current?.focus(); return }
    setIsEditing(false)
    setEditError('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') void commitEdit()
    else if (e.key === 'Escape') cancelEdit()
  }

  if (isEditing) {
    return (
      <div className="border-b border-slate-800/80 px-2 py-1.5">
        <input
          ref={inputRef}
          autoFocus
          value={editValue}
          onChange={(e) => { setEditValue(e.target.value); setEditError('') }}
          onKeyDown={handleKeyDown}
          onBlur={() => void commitEdit()}
          className="w-full rounded border border-emerald-500/60 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 outline-none focus:ring-1 focus:ring-emerald-500/40"
          aria-label="Rename folder"
        />
        {editError && (
          <p className="mt-0.5 text-[9px] leading-tight text-red-400">{editError}</p>
        )}
      </div>
    )
  }

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`group/fi flex items-center border-b border-slate-800/80 transition-colors ${
        isDragTarget
          ? 'bg-emerald-500/15 ring-1 ring-inset ring-emerald-400/40'
          : isSelected
          ? 'bg-emerald-500/10'
          : 'hover:bg-slate-800'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className={`min-w-0 flex-1 px-2 py-2 text-left text-[11px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-400 ${
          isSelected ? 'text-emerald-300' : 'text-slate-400 group-hover/fi:text-slate-200'
        }`}
      >
        <span className="line-clamp-2 break-all">{folder.name}</span>
        <span className="mt-0.5 block text-[10px] text-slate-500">{promptCount}</span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5 pr-1 opacity-0 transition-opacity group-hover/fi:opacity-100">
        <button
          type="button"
          onClick={startEdit}
          aria-label={`Rename ${folder.name}`}
          className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-700 hover:text-slate-300"
        >
          <Pencil className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDelete(folder.id) }}
          aria-label={`Delete ${folder.name}`}
          className="rounded p-1 text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  )
}

// ─── App ─────────────────────────────────────────────────────────────────────

const App = () => {
  // ── Data ──────────────────────────────────────────────────────────────────
  const [prompts, setPrompts] = useState<IPrompt[]>([])
  const [folders, setFolders] = useState<IFolder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // ── Navigation ─────────────────────────────────────────────────────────────
  /** null = All Prompts, MISC_SENTINEL = Misc folder, string id = custom folder */
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  /** null = list view, string = L2 detail for that prompt */
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null)

  // ── Prompt creation form ──────────────────────────────────────────────────
  const [showForm, setShowForm] = useState(false)
  const [formState, setFormState] = useState<PromptFormState>(EMPTY_FORM)
  const [isSaving, setIsSaving] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // ── Search ─────────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('')

  // ── Folder creation ────────────────────────────────────────────────────────
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderError, setNewFolderError] = useState('')
  const newFolderInputRef = useRef<HTMLInputElement>(null)

  // ── Drag-and-drop ──────────────────────────────────────────────────────────
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<{
    promptId: string
    position: DragPosition
  } | null>(null)
  /**
   * undefined = no folder hovered
   * '__misc__' = Misc folder hovered
   * string (UUID) = custom folder hovered
   */
  const [dragOverFolder, setDragOverFolder] = useState<string | undefined>(undefined)

  // ── Load data ──────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const res = await sendBg<AllDataResponse>({ action: 'GET_ALL_DATA' })
    if (!res || res.success === false) {
      setError(res?.error ?? 'Failed to load')
      setIsLoading(false)
      return
    }
    setPrompts(res.data.prompts)
    setFolders(res.data.folders)
    setIsLoading(false)
  }, [])

  useEffect(() => { void loadData() }, [loadData])

  // If the selected prompt gets deleted, return to list
  useEffect(() => {
    if (selectedPromptId && !prompts.find((p) => p.id === selectedPromptId)) {
      setSelectedPromptId(null)
    }
  }, [prompts, selectedPromptId])

  // ── Derived ────────────────────────────────────────────────────────────────

  const folderFilteredPrompts = useMemo(() => {
    if (selectedFolderId === null) return prompts
    if (selectedFolderId === MISC_SENTINEL) return prompts.filter((p) => p.folderId === null)
    return prompts.filter((p) => p.folderId === selectedFolderId)
  }, [prompts, selectedFolderId])

  const fuse = useMemo(
    () => new Fuse(folderFilteredPrompts, { keys: ['title', 'content', 'tags'], threshold: 0.3 }),
    [folderFilteredPrompts],
  )

  const displayedPrompts = useMemo(() => {
    const q = searchQuery.trim()
    return q ? fuse.search(q).map((r) => r.item) : folderFilteredPrompts
  }, [folderFilteredPrompts, fuse, searchQuery])

  const miscCount = useMemo(() => prompts.filter((p) => p.folderId === null).length, [prompts])

  const selectedPrompt = useMemo(
    () => prompts.find((p) => p.id === selectedPromptId) ?? null,
    [prompts, selectedPromptId],
  )

  /** folderId to assign when saving a new prompt in the current view */
  const activeSaveFolderId = useMemo<string | null>(() => {
    if (!selectedFolderId || selectedFolderId === MISC_SENTINEL) return null
    return selectedFolderId
  }, [selectedFolderId])

  // ── Prompt handlers ────────────────────────────────────────────────────────

  const handleSaveNewPrompt = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const title = formState.title.trim()
    const content = formState.content.trim()
    if (!title || !content) { setError('Title and content are required'); return }

    setIsSaving(true)
    setError(null)
    const res = await sendBg<IPrompt>({
      action: 'SAVE_PROMPT',
      payload: {
        id: '',
        title,
        content,
        variables: [],
        tags: parseTags(formState.tags),
        folderId: activeSaveFolderId,
      } satisfies SavePromptInput,
    })
    setIsSaving(false)

    if (!res || res.success === false) { setError(res?.error ?? 'Failed to save'); return }
    setPrompts((cur) => [...cur, res.data])
    setFormState(EMPTY_FORM)
    setShowForm(false)
  }

  const handleDeletePrompt = async (id: string): Promise<void> => {
    const res = await sendBg<DeleteResponse>({ action: 'DELETE_PROMPT', payload: { id } })
    if (!res || res.success === false) { setError(res?.error ?? 'Failed to delete'); return }
    if (res.data.deleted) setPrompts((cur) => cur.filter((p) => p.id !== id))
  }

  const handleDeleteFromDetail = async (id: string): Promise<void> => {
    if (!window.confirm('Delete this prompt?')) return
    await handleDeletePrompt(id)
    setSelectedPromptId(null)
  }

  const handleCopyPrompt = async (prompt: IPrompt) => {
    try {
      await navigator.clipboard.writeText(prompt.content)
      setCopiedId(prompt.id)
      window.setTimeout(() => setCopiedId((c) => (c === prompt.id ? null : c)), 1500)
    } catch { setError('Failed to copy') }
  }

  const handleSaveEdit = async (input: SavePromptInput): Promise<boolean> => {
    const res = await sendBg<IPrompt>({ action: 'SAVE_PROMPT', payload: input })
    if (!res || res.success === false) return false
    setPrompts((cur) => cur.map((p) => (p.id === input.id ? res.data : p)))
    return true
  }

  // ── Folder handlers ────────────────────────────────────────────────────────

  const handleShowNewFolder = () => {
    setShowNewFolder(true)
    setNewFolderName('')
    setNewFolderError('')
    setTimeout(() => newFolderInputRef.current?.focus(), 0)
  }

  const handleCancelNewFolder = () => {
    setShowNewFolder(false)
    setNewFolderName('')
    setNewFolderError('')
  }

  const handleCreateFolder = async () => {
    const name = newFolderName.trim()
    if (!name) { setNewFolderError('Name required'); return }
    const res = await sendBg<IFolder>({ action: 'CREATE_FOLDER', payload: { name } })
    if (!res || res.success === false) { setNewFolderError(res?.error ?? 'Failed'); return }
    setFolders((cur) => [...cur, res.data])
    setSelectedFolderId(res.data.id)
    handleCancelNewFolder()
  }

  const handleRenameFolder = async (id: string, newName: string): Promise<string | null> => {
    const res = await sendBg<IFolder>({ action: 'RENAME_FOLDER', payload: { id, newName } })
    if (!res || res.success === false) return res?.error ?? 'Failed'
    setFolders((cur) => cur.map((f) => (f.id === id ? res.data : f)))
    return null
  }

  const handleDeleteFolder = async (id: string) => {
    const folder = folders.find((f) => f.id === id)
    const count = prompts.filter((p) => p.folderId === id).length
    const label = folder?.name ?? 'this folder'
    const msg = count > 0
      ? `Delete "${label}"? Its ${count} prompt${count === 1 ? '' : 's'} will move to Misc.`
      : `Delete folder "${label}"?`
    if (!window.confirm(msg)) return

    const res = await sendBg<DeleteResponse>({ action: 'DELETE_FOLDER', payload: { id } })
    if (!res || res.success === false) { setError(res?.error ?? 'Failed'); return }
    if (res.data.deleted) {
      setPrompts((cur) => cur.map((p) => (p.folderId === id ? { ...p, folderId: null } : p)))
      setFolders((cur) => cur.filter((f) => f.id !== id))
      if (selectedFolderId === id) setSelectedFolderId(null)
    }
  }

  // ── Drag-and-drop handlers ─────────────────────────────────────────────────

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.effectAllowed = 'move'
    setDraggedId(id)
  }

  const handleDragEnd = () => {
    setDraggedId(null)
    setDragOver(null)
    setDragOverFolder(undefined)
  }

  const handlePromptDragOver = (e: React.DragEvent, promptId: string) => {
    if (!draggedId || draggedId === promptId) return
    // Reordering is disabled in "All Prompts" — allow sidebar folder drops only
    if (selectedFolderId === null) return
    e.preventDefault()
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const position: DragPosition = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    setDragOver({ promptId, position })
    setDragOverFolder(undefined)
  }

  const handlePromptDragLeave = (e: React.DragEvent) => {
    if (selectedFolderId === null) return
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOver(null)
    }
  }

  const handlePromptDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault()
    e.stopPropagation()
    // Reordering disabled in "All Prompts" view
    if (selectedFolderId === null) { handleDragEnd(); return }

    const id = draggedId
    if (!id || id === targetId) { handleDragEnd(); return }

    const target = displayedPrompts.find((p) => p.id === targetId)
    if (!target) { handleDragEnd(); return }

    const position = dragOver?.position ?? 'after'
    const newFolderId = target.folderId

    // Compute the beforeId for the storage operation
    let beforeId: string | null = null
    if (position === 'before') {
      beforeId = targetId
    } else {
      const targetIdx = displayedPrompts.findIndex((p) => p.id === targetId)
      // Skip the dragged item itself when finding the next prompt
      const next = displayedPrompts.slice(targetIdx + 1).find((p) => p.id !== id)
      beforeId = next?.id ?? null
    }

    // Optimistic update
    setPrompts((cur) => {
      const dragged = { ...cur.find((p) => p.id === id)!, folderId: newFolderId }
      const rest = cur.filter((p) => p.id !== id)
      const insertAt = beforeId != null
        ? rest.findIndex((p) => p.id === beforeId)
        : rest.length
      const arr = [...rest]
      arr.splice(insertAt < 0 ? rest.length : insertAt, 0, dragged)
      return arr
    })

    setDraggedId(null)
    setDragOver(null)

    // Persist
    await sendBg<IPrompt>({ action: 'MOVE_PROMPT', payload: { id, newFolderId, beforeId } })
  }

  const handleFolderDragOver = (e: React.DragEvent, sentinel: string) => {
    if (!draggedId) return
    e.preventDefault()
    setDragOverFolder(sentinel)
    setDragOver(null)
  }

  const handleFolderDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOverFolder(undefined)
    }
  }

  const handleFolderDrop = async (e: React.DragEvent, sentinel: string) => {
    e.preventDefault()
    const id = draggedId
    if (!id) { handleDragEnd(); return }

    // Convert sentinel to actual folderId
    const newFolderId = sentinel === MISC_SENTINEL ? null : sentinel
    const dragged = prompts.find((p) => p.id === id)

    if (!dragged || dragged.folderId === newFolderId) { handleDragEnd(); return }

    // Optimistic update — folder change only (keep array position for now)
    setPrompts((cur) => cur.map((p) => (p.id === id ? { ...p, folderId: newFolderId } : p)))
    setDraggedId(null)
    setDragOverFolder(undefined)

    // Persist (append at end of new folder)
    await sendBg<IPrompt>({ action: 'MOVE_PROMPT', payload: { id, newFolderId, beforeId: null } })
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-[580px] w-[480px] flex-col overflow-hidden bg-slate-900 text-slate-100">

      {/* ── Header ── */}
      <header className="shrink-0 border-b border-slate-700/80 px-3 py-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-50">PromptVault</h1>
            <p className="text-[11px] text-slate-400">
              {prompts.length} prompt{prompts.length === 1 ? '' : 's'} saved
            </p>
          </div>
          {/* Only show New Prompt button when NOT in L2 */}
          {!selectedPromptId && (
            <button
              type="button"
              onClick={() => { setShowForm((v) => !v); setFormState(EMPTY_FORM); setError(null) }}
              aria-label={showForm ? 'Close form' : 'New prompt'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showForm ? 'Cancel' : 'New Prompt'}
            </button>
          )}
        </div>
        {!selectedPromptId && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts…"
              aria-label="Search prompts"
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
            />
          </div>
        )}
      </header>

      {/* Error banner */}
      {error && (
        <div role="alert" className="shrink-0 border-b border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* New prompt form */}
      {showForm && !selectedPromptId && (
        <section
          aria-label="Create new prompt"
          className="shrink-0 border-b border-slate-700/80 bg-slate-800/40 px-3 py-3"
        >
          <form onSubmit={handleSaveNewPrompt} className="space-y-2">
            <div>
              <label htmlFor="p-title" className="mb-1 block text-[11px] font-medium text-slate-400">Title</label>
              <input
                id="p-title" type="text" value={formState.title}
                onChange={(e) => setFormState((c) => ({ ...c, title: e.target.value }))}
                placeholder="e.g. Code Review Assistant"
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="p-content" className="mb-1 block text-[11px] font-medium text-slate-400">Content</label>
              <textarea
                id="p-content" value={formState.content}
                onChange={(e) => setFormState((c) => ({ ...c, content: e.target.value }))}
                placeholder="Your prompt… use {{variable}} for templates."
                rows={4}
                className="w-full resize-none rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label htmlFor="p-tags" className="mb-1 block text-[11px] font-medium text-slate-400">Tags</label>
                <input
                  id="p-tags" type="text" value={formState.tags}
                  onChange={(e) => setFormState((c) => ({ ...c, tags: e.target.value }))}
                  placeholder="space-separated"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div className="w-[120px]">
                <label htmlFor="p-folder" className="mb-1 block text-[11px] font-medium text-slate-400">Folder</label>
                <select
                  id="p-folder"
                  value={activeSaveFolderId ?? ''}
                  onChange={(e) => setSelectedFolderId(e.target.value || MISC_SENTINEL)}
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
                >
                  <option value="">Misc</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
            </div>
            <button
              type="submit" disabled={isSaving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Prompt
            </button>
          </form>
        </section>
      )}

      {/* ── Body: sidebar + main ── */}
      <div className="flex min-h-0 flex-1">

        {/* Sidebar */}
        <aside
          aria-label="Folders"
          className="flex w-[136px] shrink-0 flex-col border-r border-slate-700/80 bg-slate-900/80"
        >
          {/* All Prompts */}
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            aria-pressed={selectedFolderId === null}
            className={`border-b border-slate-700/50 px-3 py-2.5 text-left text-[11px] font-medium transition-colors ${
              selectedFolderId === null
                ? 'bg-emerald-500/10 text-emerald-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            All Prompts
            <span className="mt-0.5 block text-[10px] text-slate-500">{prompts.length}</span>
          </button>

          {/* Misc folder (virtual) */}
          <button
            type="button"
            onClick={() => setSelectedFolderId(MISC_SENTINEL)}
            aria-pressed={selectedFolderId === MISC_SENTINEL}
            onDragOver={(e) => handleFolderDragOver(e, MISC_SENTINEL)}
            onDragLeave={handleFolderDragLeave}
            onDrop={(e) => void handleFolderDrop(e, MISC_SENTINEL)}
            className={`flex items-center gap-1.5 border-b border-slate-700/50 px-3 py-2.5 text-left text-[11px] font-medium transition-colors ${
              dragOverFolder === MISC_SENTINEL && draggedId
                ? 'bg-emerald-500/15 ring-1 ring-inset ring-emerald-400/40'
                : selectedFolderId === MISC_SENTINEL
                ? 'bg-emerald-500/10 text-emerald-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              Misc
              <span className="mt-0.5 block text-[10px] text-slate-500">{miscCount}</span>
            </span>
          </button>

          {/* Custom folders */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {folders.map((folder) => (
              <FolderItem
                key={folder.id}
                folder={folder}
                isSelected={selectedFolderId === folder.id}
                promptCount={prompts.filter((p) => p.folderId === folder.id).length}
                isDragTarget={dragOverFolder === folder.id && !!draggedId}
                onSelect={() => setSelectedFolderId(folder.id)}
                onRename={handleRenameFolder}
                onDelete={handleDeleteFolder}
                onDragOver={(e) => handleFolderDragOver(e, folder.id)}
                onDragLeave={handleFolderDragLeave}
                onDrop={(e) => void handleFolderDrop(e, folder.id)}
              />
            ))}

            {/* New folder input */}
            {showNewFolder && (
              <div className="border-b border-slate-800/80 px-2 py-1.5">
                <input
                  ref={newFolderInputRef}
                  value={newFolderName}
                  onChange={(e) => { setNewFolderName(e.target.value); setNewFolderError('') }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCreateFolder()
                    else if (e.key === 'Escape') handleCancelNewFolder()
                  }}
                  onBlur={() => {
                    setTimeout(() => {
                      if (newFolderName.trim()) void handleCreateFolder()
                      else handleCancelNewFolder()
                    }, 150)
                  }}
                  placeholder="Folder name…"
                  className="w-full rounded border border-emerald-500/60 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 outline-none focus:ring-1 focus:ring-emerald-500/40"
                  aria-label="New folder name"
                />
                {newFolderError && (
                  <p className="mt-0.5 text-[9px] leading-tight text-red-400">{newFolderError}</p>
                )}
              </div>
            )}
          </div>

          {/* New folder button */}
          <button
            type="button"
            onClick={handleShowNewFolder}
            aria-label="New folder"
            className="flex items-center gap-1.5 border-t border-slate-700/50 px-3 py-2 text-[11px] text-slate-500 transition-colors hover:bg-slate-800 hover:text-emerald-400"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Folder
          </button>
        </aside>

        {/* ── Main: list or L2 ── */}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          {selectedPrompt ? (
            /* L2 — full prompt detail */
            <PromptDetail
              prompt={selectedPrompt}
              folders={folders}
              isCopied={copiedId === selectedPrompt.id}
              onBack={() => setSelectedPromptId(null)}
              onCopy={handleCopyPrompt}
              onDelete={handleDeleteFromDetail}
              onSave={handleSaveEdit}
            />
          ) : isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </div>
          ) : displayedPrompts.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <p className="text-sm font-medium text-slate-300">
                {searchQuery.trim() ? 'No matching prompts' : 'No prompts yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {searchQuery.trim() ? 'Try a different search term' : 'Click New Prompt to create your first one'}
              </p>
            </div>
          ) : (
            /* Prompt list with drag-drop */
            <div
              className="h-full overflow-y-auto px-3 py-2"
              onDragOver={(e) => { if (draggedId) e.preventDefault() }}
              onDrop={(e) => { e.preventDefault(); handleDragEnd() }}
            >
              <div className="space-y-2">
                {displayedPrompts.map((prompt) => {
                  const isDragging = draggedId === prompt.id
                  const indicator =
                    dragOver?.promptId === prompt.id ? dragOver.position : null

                  return (
                    <div
                      key={prompt.id}
                      className={`relative transition-opacity ${isDragging ? 'opacity-40' : 'opacity-100'}`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, prompt.id)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => handlePromptDragOver(e, prompt.id)}
                      onDragLeave={handlePromptDragLeave}
                      onDrop={(e) => void handlePromptDrop(e, prompt.id)}
                    >
                      {/* Before-indicator */}
                      {indicator === 'before' && (
                        <div className="pointer-events-none absolute -top-px inset-x-0 z-10 h-0.5 rounded-full bg-emerald-400" />
                      )}

                      <article
                        onClick={() => !draggedId && setSelectedPromptId(prompt.id)}
                        className="group cursor-pointer rounded-lg border border-slate-700/80 bg-slate-800/60 p-3 transition-colors hover:border-emerald-500/40 hover:bg-slate-800"
                      >
                        <div className="mb-1.5 flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            {selectedFolderId !== null && (
                              <GripVertical
                                className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-600 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
                                aria-hidden="true"
                              />
                            )}
                            <h3 className="line-clamp-1 text-sm font-semibold text-slate-100">
                              {prompt.title}
                            </h3>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); void handleCopyPrompt(prompt) }}
                              aria-label={`Copy ${prompt.title}`}
                              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-700 hover:text-emerald-400"
                            >
                              {copiedId === prompt.id
                                ? <Check className="h-3.5 w-3.5" />
                                : <Copy className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); void handleDeletePrompt(prompt.id) }}
                              aria-label={`Delete ${prompt.title}`}
                              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="mb-2 line-clamp-2 text-xs leading-relaxed text-slate-400">
                          {truncate(prompt.content)}
                        </p>

                        {prompt.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {prompt.tags.map((tag) => (
                              <span
                                key={`${prompt.id}-${tag}`}
                                className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>

                      {/* After-indicator */}
                      {indicator === 'after' && (
                        <div className="pointer-events-none absolute -bottom-px inset-x-0 z-10 h-0.5 rounded-full bg-emerald-400" />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default App
