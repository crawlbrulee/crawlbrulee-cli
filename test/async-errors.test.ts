import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { QueueFullError, RateLimitError } from '@crawlbrulee/sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { runScrapeResult, runScrapeUrl } from '../src/commands/scrape.js'
import { formatError } from '../src/output/errors.js'
import { renderJobStatusText } from '../src/output/render-scrape.js'

describe('renderJobStatusText — a failed job', () => {
  const failedJob = {
    job_id: 'job_bad',
    status: 'failed' as const,
    created_at: '2026-07-13T10:00:00.000Z',
  }

  it('shows the text from error_msg and the type from error', () => {
    const out = renderJobStatusText({
      ...failedJob,
      error: 'queue_timeout',
      error_msg: 'The job waited too long to start, so it was not run. Submit it again.',
    })
    expect(out).toBe(
      [
        'status: failed',
        'job_id: job_bad',
        'created: 2026-07-13T10:00:00.000Z',
        '# error: The job waited too long to start, so it was not run. Submit it again.',
        '# error type: queue_timeout',
      ].join('\n')
    )
  })

  it('shows insufficient_credits as it is', () => {
    const out = renderJobStatusText({
      ...failedJob,
      error: 'insufficient_credits',
      error_msg: 'Not enough credits left to run the job.',
    })
    expect(out).toContain('# error: Not enough credits left to run the job.')
    expect(out).toContain('# error type: insufficient_credits')
  })

  it('reads a type it does not know as scrape_failed', () => {
    const out = renderJobStatusText({
      ...failedJob,
      error: 'some_new_type',
      error_msg: 'Something went wrong.',
    })
    expect(out).toContain('# error type: scrape_failed')
    expect(out).not.toContain('some_new_type')
  })

  it('an older api: only a sentence in error, shown as the text, with no type line', () => {
    const out = renderJobStatusText({ ...failedJob, error: 'upstream timeout' })
    expect(out).toContain('# error: upstream timeout')
    expect(out).not.toContain('# error type:')
  })

  it('a job that is not failed shows no error lines', () => {
    const out = renderJobStatusText({
      ...failedJob,
      status: 'running',
      error: 'scrape_failed',
      error_msg: 'ignored',
    })
    expect(out).not.toContain('# error')
  })
})

describe('formatError — async errors from the api', () => {
  let tempCfg: string
  const ORIG_KEY = process.env.CRAWLBRULEE_API_KEY

  beforeEach(async () => {
    tempCfg = await mkdtemp(join(tmpdir(), 'crawlbrulee-cli-'))
    process.env.XDG_CONFIG_HOME = tempCfg
    delete process.env.CRAWLBRULEE_API_KEY
  })

  afterEach(async () => {
    delete process.env.XDG_CONFIG_HOME
    if (ORIG_KEY === undefined) delete process.env.CRAWLBRULEE_API_KEY
    else process.env.CRAWLBRULEE_API_KEY = ORIG_KEY
    await rm(tempCfg, { recursive: true, force: true })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function stubErrorFetch(status: number, body: unknown) {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  async function caught(promise: Promise<unknown>): Promise<unknown> {
    try {
      await promise
    } catch (err) {
      return err
    }
    throw new Error('expected the call to fail')
  }

  it('queue_full on an async submit: the real name and a hint, no retry-after', async () => {
    stubErrorFetch(429, {
      name: 'queue_full',
      message: 'Too many jobs are waiting to start.',
      details: { error_name: 'queue_full' },
    })

    const err = await caught(
      runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key', async: true })
    )

    // The sdk keeps the real name: a queue_full 429 is a QueueFullError, not a rate limit.
    expect(err).toBeInstanceOf(QueueFullError)
    expect(formatError(err)).toBe(
      'error: queue_full — Too many jobs are waiting to start. (wait for some of your jobs to start, then submit again)'
    )
  })

  it('queue_full with max_waiting_jobs names the limit in the hint', async () => {
    stubErrorFetch(429, {
      name: 'queue_full',
      message: 'Too many jobs are waiting to start.',
      details: { error_name: 'queue_full', max_waiting_jobs: 7 },
    })

    const err = await caught(
      runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key', async: true })
    )

    expect(formatError(err)).toBe(
      'error: queue_full — Too many jobs are waiting to start. (your account may have 7 jobs waiting to start; wait for some of them to start, then submit again)'
    )
  })

  it('queue_full never shows a retry time, even when the body has one', async () => {
    stubErrorFetch(429, {
      name: 'queue_full',
      message: 'Too many jobs are waiting to start.',
      details: { error_name: 'queue_full', retry_after_ms: 5000 },
    })

    const err = await caught(
      runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key', async: true })
    )

    expect(formatError(err)).not.toContain('retry after')
    expect(formatError(err)).toContain('(wait for some of your jobs to start, then submit again)')
  })

  it('a 429 with a name the sdk does not know keeps its retry hint', async () => {
    stubErrorFetch(429, { name: 'slow_down', message: 'x', details: { retry_after_ms: 5000 } })

    const err = await caught(runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key' }))

    // The pinned sdk drops `details` for this name, so the cli reads the body.
    expect(err).toBeInstanceOf(RateLimitError)
    expect((err as RateLimitError).retryAfterMs).toBeUndefined()
    expect(formatError(err)).toBe('error: slow_down — x (retry after 5000ms)')
  })

  it('a plain too_many_requests keeps its name and retry hint', async () => {
    stubErrorFetch(429, {
      name: 'too_many_requests',
      message: 'please slow down',
      details: { error_name: 'too_many_requests', retry_after_ms: 12000 },
    })

    const err = await caught(runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key' }))

    expect(formatError(err)).toBe(
      'error: too_many_requests — please slow down (retry after 12000ms)'
    )
  })

  it('job_failed from scrape result shows the failure type', async () => {
    stubErrorFetch(400, {
      name: 'job_failed',
      message: 'The job waited too long to start, so it was not run.',
      details: { error_name: 'job_failed', error: 'queue_timeout' },
    })

    const err = await caught(runScrapeResult('job_bad', { apiKey: 'cwbl_test_key' }))

    expect(formatError(err)).toBe(
      'error: job_failed — The job waited too long to start, so it was not run. (error type: queue_timeout)'
    )
  })

  it('job_failed with an unknown type reads it as scrape_failed', async () => {
    stubErrorFetch(400, {
      name: 'job_failed',
      message: 'Something went wrong.',
      details: { error_name: 'job_failed', error: 'some_new_type' },
    })

    const err = await caught(runScrapeResult('job_bad', { apiKey: 'cwbl_test_key' }))

    expect(formatError(err)).toBe(
      'error: job_failed — Something went wrong. (error type: scrape_failed)'
    )
  })

  it('job_failed whose details.error is a sentence (an older api) gets no type', async () => {
    stubErrorFetch(400, {
      name: 'job_failed',
      message: 'The job failed.',
      details: { error_name: 'job_failed', error: 'Could not reach the site.' },
    })

    const err = await caught(runScrapeResult('job_bad', { apiKey: 'cwbl_test_key' }))

    expect(formatError(err)).toBe('error: job_failed — The job failed.')
  })

  it('job_failed without details (an older api) gets no hint', async () => {
    stubErrorFetch(400, { name: 'job_failed', message: 'The job failed.' })

    const err = await caught(runScrapeResult('job_bad', { apiKey: 'cwbl_test_key' }))

    expect(formatError(err)).toBe('error: job_failed — The job failed.')
  })
})
