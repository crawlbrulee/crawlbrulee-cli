import type { AsyncScrapeResponse } from '@crawlbrulee/sdk'

import type {
  AsyncJobErrorType,
  CliAsyncJobStatusResponse,
  CliScrapeResponse,
} from '../sdk-pending.js'
import { scrapeFooterLine, scrapeUsageLine } from './usage.js'

export function renderAsyncScrapeText(res: AsyncScrapeResponse): string {
  return `job_id: ${res.job_id}`
}

const ASYNC_JOB_ERROR_TYPES: readonly AsyncJobErrorType[] = [
  'queue_timeout',
  'insufficient_credits',
  'scrape_failed',
]

/** A failure type the cli doesn't know yet reads as `scrape_failed`. */
export function asyncJobErrorType(raw: string): AsyncJobErrorType {
  if (ASYNC_JOB_ERROR_TYPES.includes(raw as AsyncJobErrorType)) {
    return raw as AsyncJobErrorType
  }
  return 'scrape_failed'
}

export function renderJobStatusText(res: CliAsyncJobStatusResponse): string {
  const lines = [`status: ${res.status}`, `job_id: ${res.job_id}`, `created: ${res.created_at}`]

  if (res.status === 'failed') {
    if (res.error_msg) {
      // A newer api: `error_msg` is the text and `error` the type.
      lines.push(`# error: ${res.error_msg}`)
      if (res.error) {
        lines.push(`# error type: ${asyncJobErrorType(res.error)}`)
      }
    } else if (res.error) {
      // An older api sent only a sentence in `error`.
      lines.push(`# error: ${res.error}`)
    }
  }

  if (res.response_meta?.usage) {
    lines.push(scrapeUsageLine(res.response_meta.usage))
  }

  return lines.join('\n')
}

/** Start a new block: one blank line after earlier output, never two. */
function pushGap(lines: string[]): void {
  if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('')
}

export function renderScrapeText(res: CliScrapeResponse): string {
  const lines: string[] = []

  const title = res.metadata?.title
  if (title) {
    lines.push(`## ${title}`)
    lines.push('')
  }

  // Priority: markdown > cleaned_html > raw_html. Text mode shows one body;
  // callers wanting all of them should use --json.
  const body = res.markdown ?? res.cleaned_html ?? res.raw_html
  if (body) {
    lines.push(body.trimEnd())
  }

  if (res.screenshot) {
    pushGap(lines)
    if (res.screenshot.slices && res.screenshot.slices.length > 0) {
      lines.push(`screenshot: ${res.screenshot.url} (${res.screenshot.slices.length} slices)`)
      for (const s of res.screenshot.slices) {
        lines.push(`  - ${s.url}`)
      }
    } else {
      lines.push(`screenshot: ${res.screenshot.url}`)
    }
  }
  // In rare cases a screenshot can't be captured. When other outputs were also
  // requested, the response just leaves out the `screenshot` field, so an absent
  // screenshot renders nothing — same as any other output that wasn't returned.
  // A screenshot-only call that gets no screenshot never reaches this renderer:
  // it fails with an error instead, and an async job like it ends `failed`.

  // The pdf link prints like the screenshot link. When the pdf could not be
  // made, the field is left out and the `pdf_unavailable` warning says why.
  if (res.pdf) {
    if (!res.screenshot) pushGap(lines)
    lines.push(`pdf: ${res.pdf.url}`)
  }

  if (!body) {
    if (res.links && res.links.length > 0) {
      for (const link of res.links) {
        lines.push(link.href)
      }
    }
    if (res.images && res.images.length > 0) {
      for (const img of res.images) {
        lines.push(img.url)
      }
    }
  }

  if (res.elements) {
    pushGap(lines)
    lines.push(`elements: ${JSON.stringify(res.elements, null, 2)}`)
  }

  if (lines.length === 0) {
    lines.push(`(no body returned for ${res.url})`)
  }

  // What happened to each action, in the order sent. The report carries only
  // the type and the status, never a selector or a `type` text.
  if (res.actions && res.actions.length > 0) {
    pushGap(lines)
    lines.push('# actions:')
    const width = Math.max(...res.actions.map(a => a.type.length))
    res.actions.forEach((a, i) => {
      lines.push(`#   ${i + 1}. ${a.type.padEnd(width)}  ${a.status}`)
    })
  }

  const unsupported = res.unsupported_fields ?? []
  const warnings = res.warnings ?? []
  if (unsupported.length > 0 || warnings.length > 0) {
    pushGap(lines)
    // Outputs asked for that this kind of page doesn't have (e.g. `elements`
    // of an XML page): say so, or a missing output has no reason.
    if (unsupported.length > 0) {
      lines.push(`# unsupported: ${unsupported.join(', ')}`)
    }
    for (const w of warnings) {
      lines.push(`# warning: ${w}`)
    }
  }

  // A page the site answered with a non-2xx status (a 404, say) is still a
  // successful scrape: it prints like any page, and the footer names the status.
  const footer = scrapeFooterLine(res)
  if (footer) {
    pushGap(lines)
    lines.push(footer)
  }

  return lines.join('\n')
}
