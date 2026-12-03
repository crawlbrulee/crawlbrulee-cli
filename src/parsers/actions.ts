import type { ScrapeAction, ScrapeActionType } from '@crawlbrulee/sdk'
import { readFileSync } from 'fs'

// The text of a `type` action is often a secret (a password, a search the user
// wants private). No message in this file may ever hold it, or a raw flag
// string that could hold it: errors name an action by its position
// (`action #3`). JSON parse errors are not passed on either, because the
// engine's message quotes a piece of the input.

// Typed against the sdk, so a type added there and missing here fails to compile.
const ACTION_TYPE_SET = {
  wait: true,
  scroll: true,
  wait_for: true,
  hover: true,
  click: true,
  type: true,
  select: true,
} satisfies Record<ScrapeActionType, true>
const ACTION_TYPES = Object.keys(ACTION_TYPE_SET) as ScrapeActionType[]

/** The longest `type` text the api takes. Checked here so a bad text never reaches it. */
const MAX_TYPE_TEXT = 200

/**
 * Parse `--actions <json|@file>` into the request's `actions` list. Returns
 * `undefined` when the flag was not given.
 *
 * `actions` is a list when it comes from the command line, so a second
 * `--actions` can be refused instead of silently replacing the first.
 */
export function parseActionsFlag(
  actions: string | string[] | undefined
): ScrapeAction[] | undefined {
  const list = actions === undefined ? [] : Array.isArray(actions) ? actions : [actions]
  if (list.length === 0) return undefined
  if (list.length > 1) {
    throw new Error('--actions is given more than once (put every action in one JSON array)')
  }
  const raw = list[0] as string

  // Name a file by its `@path`. Inline JSON can hold a `type` text, so it is
  // never shown: the label is just the flag.
  const fromFile = raw.startsWith('@')
  const label = fromFile ? `--actions '${raw}'` : '--actions'
  let text = raw
  if (fromFile) {
    try {
      text = readFileSync(raw.slice(1), 'utf8')
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err)
      throw new Error(`invalid ${label} (cannot read the file: ${reason})`)
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`invalid ${label} (must be valid JSON)`)
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`invalid ${label} (must be a JSON array of actions)`)
  }
  if (parsed.length === 0) {
    throw new Error(`invalid ${label} (no actions given: the JSON array is empty)`)
  }

  return parsed.map((item: unknown, i) => checkAction(item, `${label} action #${i + 1}`))
}

/**
 * The checks that keep a message free of secrets and catch the usual typos.
 * Everything else (limits, selectors, which fields go together) is left to
 * the api, which answers a bad list with a clear 400. So the result is only
 * as exact as the `ScrapeAction` type when the user wrote a valid list; the
 * api refuses the rest.
 */
function checkAction(item: unknown, where: string): ScrapeAction {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error(`invalid ${where} (must be an object with a type)`)
  }
  const action = item as Record<string, unknown>
  const type = action.type
  if (typeof type !== 'string' || !Object.hasOwn(ACTION_TYPE_SET, type)) {
    throw new Error(`invalid ${where} (type must be one of ${ACTION_TYPES.join(', ')})`)
  }
  if (type === 'type') {
    // The api would refuse these too, but its message could quote the text.
    const text = action.text
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error(`invalid ${where} (a type action needs text: a string that is not empty)`)
    }
    if (text.length > MAX_TYPE_TEXT) {
      throw new Error(`invalid ${where} (the text is longer than ${MAX_TYPE_TEXT} characters)`)
    }
    if (/[\r\n\t]/.test(text)) {
      throw new Error(`invalid ${where} (the text may not hold line breaks or tabs)`)
    }
  }
  return action as unknown as ScrapeAction
}
