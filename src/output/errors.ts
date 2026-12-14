import { CrawlbruleeError, RateLimitError, UsageAllocationError } from '@crawlbrulee/sdk'

import { asyncJobErrorType } from './render-scrape.js'

export function formatError(err: unknown): string {
  if (err instanceof CrawlbruleeError) {
    const name = apiErrorName(err) ?? 'error'
    return `error: ${name} — ${err.message}${hintFor(err)}`
  }
  if (err instanceof Error) {
    return `error: ${err.message}`
  }
  return `error: ${String(err)}`
}

/**
 * The error's name, as a plain string. The sdk floor (1.7.0) names every 429
 * `too_many_requests`, even one whose body says `queue_full`, so for a 429 the
 * body's own name wins. sdk 1.8.0 keeps the real name; then this can go.
 */
function apiErrorName(err: CrawlbruleeError): string | null {
  if (err instanceof RateLimitError) {
    const bodyName: unknown = err.response?.name
    if (typeof bodyName === 'string' && bodyName !== '') {
      return bodyName
    }
  }
  return err.errorName
}

function hintFor(err: CrawlbruleeError): string {
  // Read the code as a plain string: some names, like `queue_full`, are not in
  // the `ApiErrorName` union of the current sdk floor, so comparing the typed
  // value would not compile. Drop the widening once the floor types them.
  const errorName = apiErrorName(err)

  if (errorName === 'queue_full') {
    return queueFullHint(err)
  }
  if (err instanceof RateLimitError) {
    const retryAfterMs = rateLimitRetryAfterMs(err)
    if (retryAfterMs !== undefined) {
      return ` (retry after ${retryAfterMs}ms)`
    }
  }
  if (err instanceof UsageAllocationError) {
    return ` (reason: ${err.reason})`
  }
  if (errorName === 'job_failed') {
    return jobFailedHint(err)
  }
  if (errorName === 'service_unavailable') {
    return ' (temporary — safe to retry)'
  }
  if (errorName === 'target_unreachable') {
    // HTTP 502: we could not reach the site (it timed out or its certificate
    // is not valid, for example). Not a problem with the request or the key.
    return ' (retrying later may help)'
  }
  if (errorName === 'zero_data_retention_not_enabled') {
    // HTTP 403: the organization does not have the option yet. Not billed.
    return ' (resend without --zero-data-retention, or ask us to turn it on for your organization)'
  }
  return ''
}

/** One field of the error body's `details`, read loosely: the sdk floor types few of them. */
function responseDetail(err: CrawlbruleeError, key: string): unknown {
  const details: unknown = err.response?.details
  if (details === null || typeof details !== 'object') {
    return undefined
  }
  return (details as Record<string, unknown>)[key]
}

/**
 * The retry time of a 429. The sdk floor (1.7.0) keeps `details` only for a
 * 429 named `too_many_requests`, so for any other name read it from the body.
 */
function rateLimitRetryAfterMs(err: RateLimitError): number | undefined {
  if (err.retryAfterMs !== undefined) {
    return err.retryAfterMs
  }
  const fromBody = responseDetail(err, 'retry_after_ms')
  if (typeof fromBody === 'number' && Number.isFinite(fromBody)) {
    return fromBody
  }
  return undefined
}

/**
 * HTTP 429 on an async submit: too many of your jobs are waiting to start.
 * Nothing was created or billed, and retrying at once won't help, so there is
 * no retry time. Name the limit when the api sends it.
 */
function queueFullHint(err: CrawlbruleeError): string {
  const maxWaitingJobs = responseDetail(err, 'max_waiting_jobs')
  if (typeof maxWaitingJobs === 'number' && Number.isFinite(maxWaitingJobs)) {
    return ` (your account may have ${maxWaitingJobs} jobs waiting to start; wait for some of them to start, then submit again)`
  }
  return ' (wait for some of your jobs to start, then submit again)'
}

// A failure type is a lower-case code, like `queue_timeout`. Anything else,
// like a sentence from an older api, is not a type.
const ERROR_TYPE_PATTERN = /^[a-z][a-z0-9_]*$/

/**
 * `scrape result` on a failed job: the api puts the failure type in
 * `details.error`. The sdk floor does not type that detail, so read it loosely.
 * A job_failed without a type there (from `scrape wait`, or an older api) gets no hint.
 */
function jobFailedHint(err: CrawlbruleeError): string {
  const details: unknown = err.details ?? err.response?.details
  if (details === null || typeof details !== 'object') {
    return ''
  }
  const type: unknown = (details as Record<string, unknown>).error
  if (typeof type !== 'string' || !ERROR_TYPE_PATTERN.test(type)) {
    return ''
  }
  return ` (error type: ${asyncJobErrorType(type)})`
}
