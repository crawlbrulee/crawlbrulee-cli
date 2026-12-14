import type { RequestPriority } from '../sdk-pending.js'

// Runtime guard for the raw --priority string; mirrors RequestPriority.
const PRIORITIES: readonly RequestPriority[] = ['normal', 'high']

export function parsePriority(raw: string): RequestPriority {
  if (!PRIORITIES.includes(raw as RequestPriority)) {
    throw new Error(`invalid --priority '${raw}' (expected one of: ${PRIORITIES.join(', ')})`)
  }
  return raw as RequestPriority
}
