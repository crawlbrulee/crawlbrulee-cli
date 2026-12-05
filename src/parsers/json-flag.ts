import { readFileSync } from 'fs'

// Shared by the flags whose JSON can hold a secret (`--headers`, `--cookies`,
// `--actions`). No message here may ever hold the JSON or a piece of it:
// inline JSON is never shown, a file is named only by its `@path`, and the
// JSON parse error is not passed on, because its message quotes the input.

/** A flag collected from the command line as a list, or given once in code. */
export function toList(value: string | string[] | undefined): string[] {
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

/**
 * Read inline JSON, or `@path` to read the JSON from a file. `label` is what
 * error messages should call the flag: the flag name, plus the `@path` for a
 * file.
 */
export function readJsonFlag(
  flag: string,
  raw: string
): { parsed: unknown; text: string; label: string } {
  const fromFile = raw.startsWith('@')
  const label = fromFile ? `${flag} '${raw}'` : flag
  let text = raw
  if (fromFile) {
    try {
      text = readFileSync(raw.slice(1), 'utf8')
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err)
      throw new Error(`invalid ${label} (cannot read the file: ${reason})`)
    }
  }
  try {
    return { parsed: JSON.parse(text), text, label }
  } catch {
    throw new Error(`invalid ${label} (must be valid JSON)`)
  }
}
