/**
 * SiteAdapter — per-website injection strategy.
 *
 * Each AI platform has its own DOM structure. Instead of one fragile
 * selector soup that tries to work everywhere, we write a dedicated
 * adapter per site that is tightly coupled to its specific DOM tree.
 *
 * An adapter must provide three capabilities:
 *  1. Find the active input element(s) on the page.
 *  2. Find the correct anchor element to mount our overlay inside.
 *  3. Inject text into the native input in a way the site's framework detects.
 */
export interface SiteAdapter {
  /** Human-readable name for logging */
  readonly name: string

  /**
   * Return all visible input elements where PV should inject a trigger button.
   * Must filter out hidden/zero-size elements (e.g. ChatGPT's `display:none`
   * fallback textarea).
   */
  findInputs: () => Element[]

  /**
   * Given a discovered input element, return the HTMLElement that should serve
   * as the containing block for our `position:absolute` overlay host.
   * The adapter is allowed to mutate the DOM (e.g. set `position:relative`).
   */
  findAnchor: (input: Element) => HTMLElement

  /**
   * Inject text into the input element in a way the site's framework
   * (React, Angular, ProseMirror, etc.) recognises as user input.
   */
  injectText: (input: Element, text: string) => void
}
