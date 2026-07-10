import type { SiteAdapter } from './types.ts'
import { chatgptAdapter } from './chatgpt.ts'
import { claudeAdapter } from './claude.ts'
import { geminiAdapter } from './gemini.ts'

// ─── Hostname → Adapter Registry ──────────────────────────────────────────────

/**
 * Map of hostname patterns to their dedicated adapter.
 * When adding a new site, create `src/adapters/<site>.ts` implementing
 * `SiteAdapter`, then register it here.
 */
const ADAPTER_MAP: ReadonlyArray<{ hostnames: string[]; adapter: SiteAdapter }> = [
  {
    hostnames: ['chatgpt.com', 'chat.openai.com'],
    adapter: chatgptAdapter,
  },
  {
    hostnames: ['claude.ai'],
    adapter: claudeAdapter,
  },
  {
    hostnames: ['gemini.google.com'],
    adapter: geminiAdapter,
  },
]

/**
 * Returns the site-specific adapter for the current hostname,
 * or `null` if no adapter matches (unsupported site).
 */
export const getAdapterForHost = (hostname: string): SiteAdapter | null => {
  for (const entry of ADAPTER_MAP) {
    if (entry.hostnames.some((h) => hostname === h || hostname.endsWith(`.${h}`))) {
      return entry.adapter
    }
  }
  return null
}
