import type { SiteAdapter } from './types.ts'

// ─── Gemini DOM Map (as of 2025/2026) ─────────────────────────────────────────
//
// Gemini uses an Angular + Quill-based rich text editor:
//
//   <div data-test-id="textarea-wrapper" class="textarea-wrapper">
//     <rich-textarea ...>
//       <div class="ql-editor textarea new-input-ui"
//            contenteditable="true"
//            role="textbox"
//            aria-label="Enter a prompt for Gemini"
//            data-placeholder="Ask Gemini" ...>
//         <p><br></p>
//       </div>
//       <grammarly-extension ... />                           ← Sibling to ql-editor
//     </rich-textarea>
//   </div>
//
// KEY INSIGHTS:
// - The active input is `div.ql-editor[contenteditable="true"]` inside `rich-textarea`.
// - The anchor wrapper can be `rich-textarea` itself, or `div.textarea-wrapper`.
// - Grammarly mounts directly inside `rich-textarea` as a sibling to the editor. We do the same.
// - Injection into Quill editor is best achieved via `execCommand('insertText')`.

const GEMINI_INPUT_SELECTOR = 'rich-textarea div[contenteditable="true"], div.ql-editor[contenteditable="true"]'

const GEMINI_FALLBACK_SELECTORS = [
  'div[contenteditable="true"][aria-label*="Gemini" i]',
  'div[contenteditable="true"][data-placeholder*="Gemini" i]',
]

const findInputs = (): Element[] => {
  const primary = document.querySelectorAll(GEMINI_INPUT_SELECTOR)
  const results: Element[] = []

  for (const el of primary) {
    if (isVisible(el)) {
      results.push(el)
    }
  }

  if (results.length > 0) {
    return results
  }

  for (const selector of GEMINI_FALLBACK_SELECTORS) {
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
  const richTextarea = input.closest('rich-textarea')
  if (richTextarea instanceof HTMLElement) {
    ensurePositioned(richTextarea)
    return richTextarea
  }

  const wrapper = input.closest('.textarea-wrapper')
  if (wrapper instanceof HTMLElement) {
    ensurePositioned(wrapper)
    return wrapper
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

export const geminiAdapter: SiteAdapter = {
  name: 'Gemini',
  findInputs,
  findAnchor,
  injectText,
}
