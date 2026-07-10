/// <reference types="chrome" />

import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { IFolder, IPrompt } from './types/storage.ts'
import type { SiteAdapter } from './adapters/types.ts'
import { getAdapterForHost } from './adapters/index.ts'

// ─── Constants ────────────────────────────────────────────────────────────────

const SCAN_INTERVAL_MS = 2000
const DROPDOWN_MAX_ITEMS = 8

/** Regex for {{variable}} template tokens */
const VARIABLE_PATTERN = /\{\{(.+?)\}\}/g

// ─── Types ────────────────────────────────────────────────────────────────────

interface AllDataResponse {
  prompts: IPrompt[]
  folders: IFolder[]
}

interface SuccessResponse<T> {
  success: true
  data: T
}

interface ErrorResponse {
  success: false
  error: string
}

type BackgroundResponse<T> = SuccessResponse<T> | ErrorResponse

/** Which view the picker panel is in */
type PickerView = 'list' | 'variables'

/** Map of variable name → user-entered value */
type VariableValues = Record<string, string>

// ─── Scoped CSS injected into each Shadow DOM root ────────────────────────────

const SHADOW_STYLES = `
  *,
  *::before,
  *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif;
  }

  .pv-trigger {
    /*
     * The host element is position:absolute inside a positioned light-DOM ancestor,
     * so it IS the containing block for shadow-DOM children.
     * This absolute trigger is positioned relative to the host (= the input area).
     */
    position: absolute;
    bottom: 10px;
    right: 10px;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
  }

  /* ── Badge Button ── */

  .pv-btn {
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 1.5px solid rgba(52, 211, 153, 0.6);
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35), 0 0 0 0 rgba(52, 211, 153, 0);
    outline: none;
  }

  .pv-btn:hover {
    border-color: rgba(52, 211, 153, 0.9);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45), 0 0 12px rgba(52, 211, 153, 0.25);
    transform: scale(1.07);
  }

  .pv-btn:active {
    transform: scale(0.95);
  }

  .pv-btn:focus-visible {
    outline: 2px solid rgba(52, 211, 153, 0.7);
    outline-offset: 2px;
  }

  .pv-btn-inner {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: -0.5px;
    background: linear-gradient(135deg, #34d399, #6ee7b7);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    line-height: 1;
    user-select: none;
  }

  .pv-btn--open {
    border-color: rgba(52, 211, 153, 1);
    background: linear-gradient(135deg, #064e3b 0%, #065f46 100%);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5), 0 0 16px rgba(52, 211, 153, 0.3);
  }

  /* ── Shared panel shell ── */

  .pv-dropdown {
    position: absolute;
    bottom: calc(100% + 8px);
    right: 0;
    width: 280px;
    max-height: 380px;
    background: linear-gradient(160deg, #0f172a 0%, #1a2540 100%);
    border: 1px solid rgba(52, 211, 153, 0.25);
    border-radius: 12px;
    box-shadow:
      0 24px 48px rgba(0, 0, 0, 0.6),
      0 8px 20px rgba(0, 0, 0, 0.4),
      inset 0 1px 0 rgba(255, 255, 255, 0.06);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: pv-slide-up 0.18s cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  @keyframes pv-slide-up {
    from { opacity: 0; transform: translateY(6px) scale(0.97); }
    to   { opacity: 1; transform: translateY(0)   scale(1);    }
  }

  /* ── List view ── */

  .pv-dropdown-header {
    padding: 10px 12px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    flex-shrink: 0;
  }

  .pv-dropdown-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: rgba(52, 211, 153, 0.8);
  }

  .pv-search {
    margin-top: 6px;
    width: 100%;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 6px;
    padding: 5px 9px;
    font-size: 11px;
    color: #e2e8f0;
    outline: none;
    transition: border-color 0.15s;
  }

  .pv-search::placeholder { color: rgba(148, 163, 184, 0.6); }
  .pv-search:focus { border-color: rgba(52, 211, 153, 0.45); }

  .pv-list {
    flex: 1;
    overflow-y: auto;
    padding: 4px;
    scrollbar-width: thin;
    scrollbar-color: rgba(52, 211, 153, 0.2) transparent;
  }

  .pv-list::-webkit-scrollbar       { width: 4px; }
  .pv-list::-webkit-scrollbar-track { background: transparent; }
  .pv-list::-webkit-scrollbar-thumb { background: rgba(52, 211, 153, 0.25); border-radius: 4px; }

  .pv-item {
    width: 100%;
    text-align: left;
    background: transparent;
    border: none;
    border-radius: 7px;
    padding: 7px 9px;
    cursor: pointer;
    transition: background 0.12s;
    display: block;
    outline: none;
  }

  .pv-item:hover,
  .pv-item:focus-visible { background: rgba(52, 211, 153, 0.1); }
  .pv-item:active         { background: rgba(52, 211, 153, 0.18); }

  .pv-item-title {
    font-size: 12px;
    font-weight: 600;
    color: #f1f5f9;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.35;
    display: block;
  }

  .pv-item-snippet {
    font-size: 10px;
    color: rgba(148, 163, 184, 0.75);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.4;
    display: block;
    margin-top: 1px;
  }

  .pv-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    margin-top: 4px;
  }

  .pv-tag {
    font-size: 9px;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 999px;
    background: rgba(52, 211, 153, 0.12);
    color: rgba(52, 211, 153, 0.9);
    letter-spacing: 0.02em;
  }

  .pv-has-vars {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 9px;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.12);
    color: rgba(251, 191, 36, 0.9);
    margin-top: 4px;
  }

  .pv-empty {
    padding: 20px 12px;
    text-align: center;
    font-size: 11px;
    color: rgba(148, 163, 184, 0.55);
  }

  .pv-loading {
    padding: 20px 12px;
    text-align: center;
    font-size: 11px;
    color: rgba(52, 211, 153, 0.6);
    animation: pv-pulse 1.2s ease-in-out infinite;
  }

  @keyframes pv-pulse {
    0%, 100% { opacity: 0.6; }
    50%       { opacity: 1;   }
  }

  .pv-error {
    padding: 10px 12px;
    font-size: 10px;
    color: rgba(248, 113, 113, 0.85);
    border-top: 1px solid rgba(248, 113, 113, 0.15);
    flex-shrink: 0;
  }

  .pv-footer {
    padding: 7px 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    flex-shrink: 0;
  }

  .pv-footer-text {
    font-size: 9px;
    color: rgba(148, 163, 184, 0.4);
    text-align: center;
  }

  /* ── Variable Form View ── */

  .pv-form-panel {
    display: flex;
    flex-direction: column;
    flex: 1;
    overflow: hidden;
  }

  .pv-form-header {
    padding: 10px 12px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .pv-back-btn {
    background: transparent;
    border: none;
    cursor: pointer;
    padding: 2px 4px;
    border-radius: 4px;
    color: rgba(148, 163, 184, 0.7);
    font-size: 14px;
    line-height: 1;
    transition: color 0.12s, background 0.12s;
    outline: none;
    flex-shrink: 0;
  }

  .pv-back-btn:hover      { color: #e2e8f0; background: rgba(255, 255, 255, 0.07); }
  .pv-back-btn:focus-visible { outline: 2px solid rgba(52, 211, 153, 0.5); outline-offset: 1px; }

  .pv-form-header-text {
    flex: 1;
    min-width: 0;
  }

  .pv-form-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: rgba(251, 191, 36, 0.85);
  }

  .pv-form-subtitle {
    font-size: 10px;
    color: rgba(148, 163, 184, 0.65);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 1px;
  }

  .pv-form-body {
    flex: 1;
    overflow-y: auto;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(52, 211, 153, 0.2) transparent;
  }

  .pv-form-body::-webkit-scrollbar       { width: 4px; }
  .pv-form-body::-webkit-scrollbar-track { background: transparent; }
  .pv-form-body::-webkit-scrollbar-thumb { background: rgba(52, 211, 153, 0.25); border-radius: 4px; }

  .pv-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .pv-label {
    font-size: 10px;
    font-weight: 600;
    color: rgba(148, 163, 184, 0.85);
    letter-spacing: 0.03em;
  }

  .pv-label-token {
    font-family: 'SFMono-Regular', 'Consolas', 'Menlo', monospace;
    color: rgba(251, 191, 36, 0.9);
    font-size: 9px;
    background: rgba(251, 191, 36, 0.08);
    border: 1px solid rgba(251, 191, 36, 0.2);
    border-radius: 3px;
    padding: 0 3px;
    margin-left: 4px;
  }

  .pv-var-input {
    width: 100%;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 6px;
    padding: 6px 9px;
    font-size: 11px;
    color: #e2e8f0;
    outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }

  .pv-var-input::placeholder { color: rgba(148, 163, 184, 0.4); }

  .pv-var-input:focus {
    border-color: rgba(52, 211, 153, 0.5);
    box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.1);
  }

  .pv-form-footer {
    padding: 8px 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pv-inject-btn {
    width: 100%;
    padding: 7px 12px;
    border-radius: 7px;
    border: none;
    background: linear-gradient(135deg, #059669 0%, #10b981 100%);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    cursor: pointer;
    transition: opacity 0.15s, transform 0.12s, box-shadow 0.15s;
    box-shadow: 0 2px 8px rgba(16, 185, 129, 0.3);
    outline: none;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
  }

  .pv-inject-btn:hover:not(:disabled) {
    opacity: 0.9;
    box-shadow: 0 4px 14px rgba(16, 185, 129, 0.45);
    transform: translateY(-1px);
  }

  .pv-inject-btn:active:not(:disabled) {
    transform: translateY(0);
    opacity: 0.85;
  }

  .pv-inject-btn:focus-visible {
    outline: 2px solid rgba(52, 211, 153, 0.7);
    outline-offset: 2px;
  }

  .pv-inject-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .pv-inject-no-vars-btn {
    width: 100%;
    padding: 7px 12px;
    border-radius: 7px;
    border: none;
    background: linear-gradient(135deg, #059669 0%, #10b981 100%);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition: opacity 0.15s, transform 0.12s;
    outline: none;
  }

  .pv-inject-no-vars-btn:hover { opacity: 0.9; transform: translateY(-1px); }
  .pv-inject-no-vars-btn:focus-visible { outline: 2px solid rgba(52, 211, 153, 0.7); outline-offset: 2px; }

  .pv-success-flash {
    font-size: 10px;
    color: rgba(52, 211, 153, 0.9);
    text-align: center;
    animation: pv-pulse 0.8s ease-in-out 1;
  }
`

// ─── Token Extraction Engine ───────────────────────────────────────────────────

/**
 * Parses a prompt template and returns an ordered, de-duplicated list
 * of all unique variable names found inside {{ }} tokens.
 */
const extractVariables = (content: string): string[] => {
  const seen = new Set<string>()
  const vars: string[] = []
  // Reset lastIndex so repeated calls work correctly
  VARIABLE_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = VARIABLE_PATTERN.exec(content)) !== null) {
    const name = match[1].trim()
    if (name && !seen.has(name)) {
      seen.add(name)
      vars.push(name)
    }
  }
  return vars
}

/**
 * Compiles a template string by substituting all {{ variable }} tokens
 * with the user-provided values from the form.
 */
const compileTemplate = (template: string, values: VariableValues): string => {
  return template.replace(VARIABLE_PATTERN, (_match, key: string) => {
    const trimmed = key.trim()
    return values[trimmed] ?? `{{${trimmed}}}`
  })
}

// ─── Utility ──────────────────────────────────────────────────────────────────

const sendMessage = <T,>(
  message: { action: string; payload?: unknown },
): Promise<BackgroundResponse<T>> => {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      message,
      (response: BackgroundResponse<T>) => {
        resolve(response)
      },
    )
  })
}

// ─── VariableForm Sub-Component ───────────────────────────────────────────────

interface VariableFormProps {
  prompt: IPrompt
  variables: string[]
  inputEl: Element
  injectFn: (el: Element, text: string) => void
  onBack: () => void
  onDone: () => void
}

const VariableForm = ({
  prompt,
  variables,
  inputEl,
  injectFn,
  onBack,
  onDone,
}: VariableFormProps) => {
  const [values, setValues] = useState<VariableValues>(() =>
    Object.fromEntries(variables.map((v) => [v, ''])),
  )
  const [injected, setInjected] = useState(false)
  const firstInputRef = useRef<HTMLInputElement>(null)

  // Auto-focus the first variable field
  useEffect(() => {
    const id = window.setTimeout(() => firstInputRef.current?.focus(), 60)
    return () => clearTimeout(id)
  }, [])

  const handleFieldChange = useCallback(
    (name: string, value: string) => {
      setValues((prev) => ({ ...prev, [name]: value }))
    },
    [],
  )

  const allFilled = variables.every((v) => values[v].trim() !== '')

  const handleInject = useCallback(
    () => {
      if (!allFilled) return

      const compiled = compileTemplate(prompt.content, values)
      injectFn(inputEl, compiled)
      console.log('[PromptVault] Injected compiled prompt:', compiled)

      setInjected(true)
      window.setTimeout(onDone, 600)
    },
    [allFilled, prompt.content, values, inputEl, injectFn, onDone],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        handleInject()
      }
    },
    [handleInject],
  )

  return (
    <div className="pv-form-panel">
      <div className="pv-form-header">
        <button
          type="button"
          className="pv-back-btn"
          aria-label="Back to prompt list"
          onClick={onBack}
        >
          ←
        </button>
        <div className="pv-form-header-text">
          <p className="pv-form-title">Fill Variables</p>
          <p className="pv-form-subtitle" title={prompt.title}>
            {prompt.title}
          </p>
        </div>
      </div>

      <div className="pv-form-panel" style={{ overflow: 'hidden' }}>
        <div className="pv-form-body">
          {variables.map((name, idx) => (
            <div key={name} className="pv-field">
              <label htmlFor={`pv-var-${name}`} className="pv-label">
                {name.replace(/_/g, ' ')}
                <span className="pv-label-token">{`{{${name}}}`}</span>
              </label>
              <input
                ref={idx === 0 ? firstInputRef : undefined}
                id={`pv-var-${name}`}
                type="text"
                className="pv-var-input"
                placeholder={`Enter ${name.replace(/_/g, ' ')}…`}
                value={values[name]}
                onChange={(e) => handleFieldChange(name, e.target.value)}
                onKeyDown={handleKeyDown}
                aria-required="true"
              />
            </div>
          ))}
        </div>

        <div className="pv-form-footer">
          {injected ? (
            <p className="pv-success-flash" role="status" aria-live="polite">
              ✓ Injected successfully!
            </p>
          ) : (
            <button
              type="button"
              className="pv-inject-btn"
              disabled={!allFilled}
              aria-disabled={!allFilled}
              onClick={handleInject}
            >
              ✦ Confirm &amp; Inject
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── PromptPicker React Component ─────────────────────────────────────────────

interface PromptPickerProps {
  /** The native input element discovered in the host page */
  inputEl: Element
  /** Site-specific text injection function from the adapter */
  injectFn: (el: Element, text: string) => void
}

const PromptPicker = ({ inputEl, injectFn }: PromptPickerProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const [view, setView] = useState<PickerView>('list')
  const [prompts, setPrompts] = useState<IPrompt[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [activePrompt, setActivePrompt] = useState<IPrompt | null>(null)
  const [activeVars, setActiveVars] = useState<string[]>([])

  const dropdownRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // ── Data loading ────────────────────────────────────────────────────────────

  const handleFetchPrompts = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await sendMessage<AllDataResponse>({ action: 'GET_ALL_DATA' })
      if (!response) {
        setError('Could not reach PromptVault extension')
        return
      }
      if (response.success === false) {
        setError(response.error)
        return
      }
      setPrompts(response.data.prompts)
    } catch {
      setError('Failed to load prompts')
    } finally {
      setIsLoading(false)
    }
  }, [])

  // ── Panel open / close ──────────────────────────────────────────────────────

  const handleClose = useCallback(() => {
    setIsOpen(false)
    setView('list')
    setSearch('')
    setError(null)
    setActivePrompt(null)
    setActiveVars([])
  }, [])

  const handleToggle = useCallback(() => {
    if (isOpen) {
      handleClose()
      return
    }
    setIsOpen(true)
    void handleFetchPrompts()
    window.setTimeout(() => searchRef.current?.focus(), 60)
  }, [isOpen, handleClose, handleFetchPrompts])

  // ── Prompt selection — branches on whether template has variables ───────────

  const handleSelectPrompt = useCallback(
    (prompt: IPrompt) => {
      const vars = extractVariables(prompt.content)

      if (vars.length === 0) {
        // No variables → inject immediately
        injectFn(inputEl, prompt.content)
        console.log('[PromptVault] Injected prompt directly:', prompt.title)
        handleClose()
        return
      }

      // Has variables → switch to variable form view
      setActivePrompt(prompt)
      setActiveVars(vars)
      setView('variables')
    },
    [inputEl, injectFn, handleClose],
  )

  const handleBackToList = useCallback(() => {
    setView('list')
    setActivePrompt(null)
    setActiveVars([])
    window.setTimeout(() => searchRef.current?.focus(), 60)
  }, [])

  // ── Outside click / Escape close ────────────────────────────────────────────

  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      const inDropdown = dropdownRef.current?.contains(target) ?? false
      const inBtn = btnRef.current?.contains(target) ?? false
      if (!inDropdown && !inBtn) handleClose()
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [isOpen, handleClose])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (view === 'variables') {
        handleBackToList()
      } else {
        handleClose()
        btnRef.current?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [isOpen, view, handleClose, handleBackToList])

  // ── Derived list ─────────────────────────────────────────────────────────────

  const filteredPrompts = search.trim()
    ? prompts.filter(
      (p) =>
        p.title.toLowerCase().includes(search.toLowerCase()) ||
        p.content.toLowerCase().includes(search.toLowerCase()) ||
        p.tags.some((t) => t.toLowerCase().includes(search.toLowerCase())),
    )
    : prompts

  const visiblePrompts = filteredPrompts.slice(0, DROPDOWN_MAX_ITEMS)

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="pv-trigger">
      <button
        ref={btnRef}
        type="button"
        aria-label="Open PromptVault prompt picker"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={handleToggle}
        className={`pv-btn${isOpen ? ' pv-btn--open' : ''}`}
      >
        <span className="pv-btn-inner" aria-hidden="true">PV</span>
      </button>

      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label="PromptVault prompt picker"
          aria-modal="true"
          className="pv-dropdown"
        >
          {/* ── Variable form view ── */}
          {view === 'variables' && activePrompt !== null && (
            <VariableForm
              prompt={activePrompt}
              variables={activeVars}
              inputEl={inputEl}
              injectFn={injectFn}
              onBack={handleBackToList}
              onDone={handleClose}
            />
          )}

          {/* ── Prompt list view ── */}
          {view === 'list' && (
            <>
              <div className="pv-dropdown-header">
                <p className="pv-dropdown-title">PromptVault</p>
                <input
                  ref={searchRef}
                  type="search"
                  className="pv-search"
                  placeholder="Search prompts…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search saved prompts"
                />
              </div>

              <div className="pv-list" role="listbox" aria-label="Saved prompts">
                {isLoading && (
                  <p className="pv-loading" aria-live="polite">Loading prompts…</p>
                )}

                {!isLoading && prompts.length === 0 && !error && (
                  <p className="pv-empty">
                    No prompts saved yet.
                    <br />
                    Open PromptVault to add some.
                  </p>
                )}

                {!isLoading && prompts.length > 0 && visiblePrompts.length === 0 && (
                  <p className="pv-empty">No prompts match &ldquo;{search}&rdquo;</p>
                )}

                {!isLoading &&
                  visiblePrompts.map((prompt) => {
                    const vars = extractVariables(prompt.content)
                    return (
                      <button
                        key={prompt.id}
                        type="button"
                        role="option"
                        aria-selected="false"
                        className="pv-item"
                        onClick={() => handleSelectPrompt(prompt)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handleSelectPrompt(prompt)
                          }
                        }}
                      >
                        <span className="pv-item-title">{prompt.title}</span>
                        <span className="pv-item-snippet">
                          {prompt.content.slice(0, 72).trimEnd()}
                          {prompt.content.length > 72 ? '…' : ''}
                        </span>
                        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '4px' }}>
                          {prompt.tags.slice(0, 3).map((tag) => (
                            <span key={tag} className="pv-tag">{tag}</span>
                          ))}
                          {vars.length > 0 && (
                            <span className="pv-has-vars">
                              ✦ {vars.length} var{vars.length !== 1 ? 's' : ''}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
              </div>

              {error && <p className="pv-error" role="alert">{error}</p>}

              <div className="pv-footer">
                <p className="pv-footer-text">
                  {prompts.length} prompt{prompts.length !== 1 ? 's' : ''} saved
                  {filteredPrompts.length < prompts.length
                    ? ` · ${filteredPrompts.length} match`
                    : ''}
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Shadow DOM Mount (adapter-powered) ──────────────────────────────────────

const mountIntoShadow = (inputEl: Element, adapter: SiteAdapter): void => {
  const anchor = adapter.findAnchor(inputEl)

  const host = document.createElement('div')
  host.setAttribute('data-pv-host', 'true')
  host.style.cssText = [
    'position: absolute',
    'top: 0',
    'left: 0',
    'width: 100%',
    'height: 100%',
    'pointer-events: none',
    'overflow: visible',
    'z-index: 2147483647',
    'display: block',
    'background: transparent',
    'border: none',
    'margin: 0',
    'padding: 0',
    'box-shadow: none',
  ].join('; ')

  anchor.appendChild(host)

  // ── Shadow DOM ──
  const shadowRoot = host.attachShadow({ mode: 'open' })

  const styleEl = document.createElement('style')
  styleEl.textContent = SHADOW_STYLES
  shadowRoot.appendChild(styleEl)

  const mountPoint = document.createElement('div')
  shadowRoot.appendChild(mountPoint)

  createRoot(mountPoint).render(
    <PromptPicker inputEl={inputEl} injectFn={adapter.injectText} />,
  )
}

// ─── Input Detection & Injection ──────────────────────────────────────────────

const injectedInputs = new WeakSet<Element>()

const discoverAndInject = (adapter: SiteAdapter): void => {
  // Clean up orphaned hosts (SPA re-render removed the anchor or input)
  const existingHosts = document.querySelectorAll('[data-pv-host="true"]')
  for (const host of existingHosts) {
    if (!host.parentElement || !document.body.contains(host.parentElement)) {
      host.remove()
    }
  }

  // Use the adapter's site-specific input discovery
  const candidates = adapter.findInputs()

  for (const candidate of candidates) {
    if (injectedInputs.has(candidate)) {
      // Verify the host is still in the DOM
      const anchor = adapter.findAnchor(candidate)
      const existingHost = anchor.querySelector('[data-pv-host="true"]')
      if (existingHost && document.body.contains(existingHost)) continue

      // Host was removed (SPA re-render) — re-inject
      injectedInputs.delete(candidate)
    }

    injectedInputs.add(candidate)
    mountIntoShadow(candidate, adapter)
    console.log(
      `[PromptVault] Injected PV button via ${adapter.name} adapter →`,
      candidate.tagName,
      (candidate.getAttribute('role') ?? candidate.getAttribute('id') ?? ''),
    )
  }
}

// ─── MutationObserver ─────────────────────────────────────────────────────────

let scanTimer: ReturnType<typeof setTimeout> | null = null

const scheduleScan = (adapter: SiteAdapter): void => {
  if (scanTimer !== null) return
  scanTimer = setTimeout(() => {
    scanTimer = null
    discoverAndInject(adapter)
  }, 350)
}

// ─── SPA URL-Change Detection ─────────────────────────────────────────────────

const patchHistoryMethod = (method: 'pushState' | 'replaceState'): void => {
  const original = history[method].bind(history)
  history[method] = function (...args: Parameters<typeof history.pushState>) {
    original(...args)
    window.dispatchEvent(new Event('pv:urlchange'))
  }
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────

const initContentScript = (): void => {
  const hostname = window.location.hostname
  const adapter = getAdapterForHost(hostname)

  if (!adapter) {
    console.log(`[PromptVault] No adapter for ${hostname} — content script idle.`)
    return
  }

  console.log(`[PromptVault] Content script v4 initializing on ${hostname} (${adapter.name} adapter)`)

  patchHistoryMethod('pushState')
  patchHistoryMethod('replaceState')

  const handleUrlChange = (): void => {
    document.querySelectorAll('[data-pv-host="true"]').forEach((el) => el.remove())
    scheduleScan(adapter)
  }

  window.addEventListener('popstate', handleUrlChange)
  window.addEventListener('pv:urlchange', handleUrlChange)

  const observer = new MutationObserver((mutations) => {
    const hasAddedNodes = mutations.some((m) => m.addedNodes.length > 0)
    if (hasAddedNodes) scheduleScan(adapter)
  })

  observer.observe(document.body, { childList: true, subtree: true })

  // Multiple discovery passes — inputs load lazily on SPAs
  const scan = () => discoverAndInject(adapter)
  scan()
  setTimeout(scan, 500)
  setTimeout(scan, 1500)
  setTimeout(scan, 3000)
  setTimeout(scan, 5000)
  setInterval(scan, SCAN_INTERVAL_MS)
}

initContentScript()

