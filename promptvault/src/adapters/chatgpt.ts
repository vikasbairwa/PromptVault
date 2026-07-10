import type { SiteAdapter } from './types.ts'

// ─── ChatGPT DOM Map (as of 2025-07) ──────────────────────────────────────────
//
// ChatGPT uses a React + ProseMirror editor. The relevant DOM subtree:
//
//   <form data-type="unified-composer" autocomplete="off" class="group/composer w-full">
//     <div class="hidden">
//       <input type="file" id="upload-files" />              ← hidden file input
//     </div>
//     <div class="relative">                                  ← ★ ANCHOR (position:relative, overflow:visible)
//       <div class="prosemirror-parent ... overflow-auto">
//         <textarea name="prompt-textarea"                    ← hidden fallback (display:none)
//                   placeholder="Ask anything"
//                   aria-label="Chat with ChatGPT"
//                   style="display: none;" />
//         <div contenteditable="true"                         ← ★ ACTUAL INPUT (ProseMirror)
//              id="prompt-textarea"
//              role="textbox"
//              aria-label="Chat with ChatGPT"
//              data-placeholder="Ask anything"
//              class="ProseMirror" />
//       </div>
//       <grammarly-extension ... />                           ← Grammarly mounts here as sibling
//       <!-- PV host goes here as another sibling -->
//     </div>
//     <!-- Send button, model selector, etc. below -->
//   </form>
//
// KEY INSIGHTS:
// - The `<textarea>` exists but has `display:none` → we must skip it.
// - The real input is `div#prompt-textarea[contenteditable="true"]`.
// - The correct anchor is the `div.relative` — it has `position:relative`
//   and `overflow:visible`, so our `position:absolute` overlay won't clip.
//   Grammarly uses this exact same ancestor.
// - The ProseMirror scroll container (`div.prosemirror-parent`) has
//   `overflow-auto`, so mounting inside it would clip our dropdown.
// - On SPA navigation, ChatGPT destroys and recreates the entire composer
//   DOM subtree. We must detect orphaned hosts and re-inject.

// ─── Constants ────────────────────────────────────────────────────────────────

/**
 * Primary selector: the ProseMirror contenteditable div.
 * This is the ONLY element we target — not the hidden <textarea>.
 */
const CHATGPT_INPUT_SELECTOR = 'div#prompt-textarea[contenteditable="true"]'

/**
 * Fallback selectors in case ChatGPT changes `id`.
 * Ordered from most-specific to least-specific.
 */
const CHATGPT_FALLBACK_SELECTORS = [
  // Direct ProseMirror match inside the composer form
  'form[data-type="unified-composer"] div[contenteditable="true"][role="textbox"]',
  // Any contenteditable with ChatGPT-specific aria-label
  'div[contenteditable="true"][aria-label*="Chat with ChatGPT" i]',
  // Generic ProseMirror inside a form
  'form div[contenteditable="true"].ProseMirror',
]

/**
 * The anchor is the `div.relative` wrapper around the ProseMirror parent.
 * We walk up from the input and look for this specific structure.
 */
const ANCHOR_SELECTOR = 'form[data-type="unified-composer"]'

// ─── Adapter Implementation ──────────────────────────────────────────────────

const findInputs = (): Element[] => {
  // Try primary selector first
  const primary = document.querySelectorAll(CHATGPT_INPUT_SELECTOR)
  const results: Element[] = []

  for (const el of primary) {
    if (isVisible(el)) results.push(el)
  }

  // If primary found results, return early — no need to try fallbacks
  if (results.length > 0) return results

  // Try fallback selectors in order
  for (const selector of CHATGPT_FALLBACK_SELECTORS) {
    const candidates = document.querySelectorAll(selector)
    for (const el of candidates) {
      if (isVisible(el)) results.push(el)
    }
    if (results.length > 0) return results
  }

  return results
}

const findAnchor = (input: Element): HTMLElement => {
  // Strategy 1: Walk up to the form[data-type="unified-composer"]
  // and use the first `div` child that has position:relative.
  // This is the `div.relative` wrapper that Grammarly also targets.
  const form = input.closest(ANCHOR_SELECTOR)

  if (form) {
    // Inside the form, find the div.relative that wraps the prosemirror-parent.
    // It's always the direct parent (or grandparent) of the prosemirror container.
    const relativeDiv = findRelativeDivInForm(form, input)
    if (relativeDiv) return relativeDiv

    // If the form itself is positioned, use it
    if (form instanceof HTMLElement) {
      ensurePositioned(form)
      return form
    }
  }

  // Strategy 2: Walk up from input looking for the nearest
  // `position:relative` ancestor that doesn't clip.
  let el: Element | null = input.parentElement
  for (let i = 0; i < 10; i++) {
    if (!el || el === document.body) break
    if (el instanceof HTMLElement) {
      const cs = window.getComputedStyle(el)
      if (cs.position === 'relative' && cs.overflow === 'visible') {
        return el
      }
    }
    el = el.parentElement
  }

  // Strategy 3: Fallback to the prosemirror-parent's parent (the div.relative)
  const prosemirrorParent = input.parentElement
  const wrapperDiv = prosemirrorParent?.parentElement
  if (wrapperDiv instanceof HTMLElement) {
    ensurePositioned(wrapperDiv)
    return wrapperDiv
  }

  // Final fallback: direct parent
  const fallback = (input.parentElement ?? input) as HTMLElement
  ensurePositioned(fallback)
  return fallback
}

const injectText = (input: Element, text: string): void => {
  // ChatGPT uses ProseMirror (contenteditable div).
  // The most reliable injection method:
  //   1. Focus the element
  //   2. Select all existing content
  //   3. Use execCommand('insertText') — this triggers ProseMirror's
  //      input rules and React's synthetic event system.

  const el = input as HTMLElement

  // Simulate a real user interaction sequence
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  el.focus()

  // Select all existing content so we replace rather than append
  const selection = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(el)
  selection?.removeAllRanges()
  selection?.addRange(range)

  // execCommand is deprecated but is the ONLY reliable way to inject text
  // into ProseMirror-controlled contenteditables. This is what Grammarly
  // and other extensions use.
  const inserted = document.execCommand('insertText', false, text)

  if (!inserted) {
    // execCommand failed — direct DOM fallback
    // Clear existing content
    while (el.firstChild) el.removeChild(el.firstChild)
    // Insert as a <p> to match ProseMirror's expected structure
    const p = document.createElement('p')
    p.textContent = text
    el.appendChild(p)
    // Move caret to end
    const sel = window.getSelection()
    const r = document.createRange()
    r.selectNodeContents(el)
    r.collapse(false)
    sel?.removeAllRanges()
    sel?.addRange(r)
  }

  // Dispatch the full event suite that React + ProseMirror listen for
  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    }),
  )
  el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }))
  el.dispatchEvent(
    new CompositionEvent('compositionend', { bubbles: true, data: text }),
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const isVisible = (el: Element): boolean => {
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return false
  const cs = window.getComputedStyle(el as HTMLElement)
  return cs.display !== 'none' && cs.visibility !== 'hidden'
}

const ensurePositioned = (el: HTMLElement): void => {
  if (window.getComputedStyle(el).position === 'static') {
    el.style.position = 'relative'
  }
}

/**
 * Inside the ChatGPT composer form, find the `div` with `position:relative`
 * that wraps the prosemirror scroll container. We walk up from the input
 * (which is inside prosemirror-parent → relative-div → form) and check
 * each parent.
 */
const findRelativeDivInForm = (
  form: Element,
  input: Element,
): HTMLElement | null => {
  let el: Element | null = input.parentElement
  while (el && el !== form) {
    if (el instanceof HTMLElement) {
      const cs = window.getComputedStyle(el)
      // The div.relative is always position:relative with overflow:visible
      // (unlike the prosemirror-parent which has overflow:auto)
      if (cs.position === 'relative' && cs.overflow === 'visible') {
        return el
      }
    }
    el = el.parentElement
  }

  // Didn't find a non-clipping relative — look for any relative child of form
  el = input.parentElement
  while (el && el !== form) {
    if (el instanceof HTMLElement) {
      const cs = window.getComputedStyle(el)
      if (cs.position === 'relative') return el
    }
    el = el.parentElement
  }

  return null
}

// ─── Export ────────────────────────────────────────────────────────────────────

export const chatgptAdapter: SiteAdapter = {
  name: 'ChatGPT',
  findInputs,
  findAnchor,
  injectText,
}
