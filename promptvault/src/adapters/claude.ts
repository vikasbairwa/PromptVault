import type { SiteAdapter } from './types.ts'

// ─── Claude DOM Map (as of 2025/2026) ─────────────────────────────────────────
//
// Claude uses a ProseMirror-based rich text editor:
//
//   <div class="ProseMirror-parent ...">
//     <div contenteditable="true"
//          class="ProseMirror ... "
//          role="textbox"
//          aria-multiline="true" ...>
//       <p><br></p>
//     </div>
//   </div>
//
// KEY INSIGHTS:
// - The active input is `div[contenteditable="true"].ProseMirror`.
// - The anchor wrapper can be `div.ProseMirror-parent`.
// - Injection into ProseMirror editor is best achieved via `execCommand('insertText')`.

const CLAUDE_INPUT_SELECTOR = 'div[contenteditable="true"].ProseMirror'

const CLAUDE_FALLBACK_SELECTORS = [
  'div[contenteditable="true"][aria-label*="Claude" i]',
  'div[contenteditable="true"][data-placeholder*="Claude" i]',
]

const findInputs = (): Element[] => {
  const primary = document.querySelectorAll(CLAUDE_INPUT_SELECTOR)
  const results: Element[] = []

  for (const el of primary) {
    if (isVisible(el)) {
      results.push(el)
    }
  }

  if (results.length > 0) {
    return results
  }

  for (const selector of CLAUDE_FALLBACK_SELECTORS) {
    const candidates = document.querySelectorAll(selector)
    for (const el of candidates) {
      if (isVisible(el)) {
        results.push(el)
      }
    }
    if (results.length > 0) {
      return results
    }
  }

  return results
}

const findAnchor = (input: Element): HTMLElement => {
  const parentWrapper = input.closest('.ProseMirror-parent')
  if (parentWrapper instanceof HTMLElement) {
    ensurePositioned(parentWrapper)
    return parentWrapper
  }

  const fallback = (input.parentElement ?? input) as HTMLElement
  ensurePositioned(fallback)
  return fallback
}

const injectText = (input: Element, text: string): void => {
  const el = input as HTMLElement

  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  el.focus()

  const selection = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(el)
  selection?.removeAllRanges()
  selection?.addRange(range)

  const inserted = document.execCommand('insertText', false, text)

  if (!inserted) {
    el.textContent = text
    const sel = window.getSelection()
    const r = document.createRange()
    r.selectNodeContents(el)
    r.collapse(false)
    sel?.removeAllRanges()
    sel?.addRange(r)
  }

  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    })
  )
  el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }))
}

const isVisible = (el: Element): boolean => {
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) {
    return false
  }
  const cs = window.getComputedStyle(el as HTMLElement)
  return cs.display !== 'none' && cs.visibility !== 'hidden'
}

const ensurePositioned = (el: HTMLElement): void => {
  if (window.getComputedStyle(el).position === 'static') {
    el.style.position = 'relative'
  }
}

export const claudeAdapter: SiteAdapter = {
  name: 'Claude',
  findInputs,
  findAnchor,
  injectText,
}
