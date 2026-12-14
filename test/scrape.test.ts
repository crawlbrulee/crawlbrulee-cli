import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildAsyncScrapeRequest,
  buildScrapeRequest,
  runScrapeUrl,
} from '../src/commands/scrape.js'

describe('buildScrapeRequest — default extract resolution', () => {
  it('defaults to markdown + metadata when no extract flag is given', () => {
    const body = buildScrapeRequest('https://example.com', {})
    expect(body.extract).toEqual({ metadata: true, markdown: true })
  })

  it('strips metadata when --no-metadata is set (commander sets metadata=false)', () => {
    const body = buildScrapeRequest('https://example.com', { metadata: false })
    expect(body.extract?.metadata).toBe(false)
    expect(body.extract?.markdown).toBe(true)
  })
})

describe('buildScrapeRequest — single-flag replaces defaults', () => {
  it('with -c only, sends cleaned_html + metadata and turns markdown off', () => {
    // The api's default body is markdown. Left out, it would come back, and
    // text mode would print it instead of the cleaned html.
    const body = buildScrapeRequest('https://example.com', { cleanedHtml: true })
    expect(body.extract).toEqual({ metadata: true, cleaned_html: true, markdown: false })
  })

  it('with -r only, sends raw_html + metadata and turns the other bodies off', () => {
    const body = buildScrapeRequest('https://example.com', { rawHtml: true })
    expect(body.extract).toEqual({
      metadata: true,
      raw_html: true,
      markdown: false,
      cleaned_html: false,
    })
  })

  it('with -m only, turns cleaned_html off', () => {
    const body = buildScrapeRequest('https://example.com', { markdown: true })
    expect(body.extract).toEqual({ metadata: true, markdown: true, cleaned_html: false })
  })

  it('with -c -r, sends both and turns markdown off', () => {
    const body = buildScrapeRequest('https://example.com', { cleanedHtml: true, rawHtml: true })
    expect(body.extract).toEqual({
      metadata: true,
      cleaned_html: true,
      raw_html: true,
      markdown: false,
    })
  })

  it('combining -m -l -i sends all three plus metadata', () => {
    const body = buildScrapeRequest('https://example.com', {
      markdown: true,
      links: true,
      images: true,
    })
    expect(body.extract).toEqual({
      metadata: true,
      markdown: true,
      cleaned_html: false,
      links: true,
      images: true,
    })
  })

  it('a bare --screenshot replaces the markdown default: screenshot + metadata only', () => {
    const body = buildScrapeRequest('https://example.com', { screenshot: true })
    expect(body.extract).toEqual({
      metadata: true,
      screenshot: { type: 'full_page' },
      markdown: false,
      cleaned_html: false,
    })
  })

  it('--screenshot --no-metadata asks for the screenshot alone', () => {
    const body = buildScrapeRequest('https://example.com', { screenshot: true, metadata: false })
    expect(body.extract).toEqual({
      metadata: false,
      screenshot: { type: 'full_page' },
      markdown: false,
      cleaned_html: false,
    })
  })

  it('-l alone sends links + metadata and turns both bodies off', () => {
    // With a body in the answer, text mode prints the body instead of the links.
    const body = buildScrapeRequest('https://example.com', { links: true })
    expect(body.extract).toEqual({
      metadata: true,
      links: true,
      markdown: false,
      cleaned_html: false,
    })
  })

  it('a --screenshot with mode value is parsed via the -ss parser', () => {
    const body = buildScrapeRequest('https://example.com', { screenshot: 'viewport' })
    expect(body.extract?.screenshot).toEqual({ type: 'viewport' })
  })
})

describe('buildScrapeRequest — --all', () => {
  it('turns on every extract field plus a default full_page screenshot', () => {
    const body = buildScrapeRequest('https://example.com', { all: true })
    expect(body.extract).toEqual({
      metadata: true,
      markdown: true,
      cleaned_html: true,
      raw_html: true,
      links: true,
      images: true,
      screenshot: { type: 'full_page' },
    })
  })

  it('--all --no-metadata strips metadata but keeps the rest', () => {
    const body = buildScrapeRequest('https://example.com', { all: true, metadata: false })
    expect(body.extract?.metadata).toBe(false)
    expect(body.extract?.markdown).toBe(true)
    expect(body.extract?.screenshot).toBeDefined()
  })

  it('--all honors an explicit -ss value over the default full_page', () => {
    const body = buildScrapeRequest('https://example.com', {
      all: true,
      screenshot: 'viewport,1920,1080,mobile',
    })
    expect(body.extract?.screenshot).toEqual({
      type: 'viewport',
      viewport: { width: 1920, height: 1080 },
      device_mode: 'mobile',
    })
  })
})

describe('buildScrapeRequest — transport flags', () => {
  it('--proxy advanced sends proxy=advanced', () => {
    const body = buildScrapeRequest('https://example.com', { proxy: 'advanced' })
    expect(body.proxy).toBe('advanced')
  })

  it('--proxy with an unknown tier throws', () => {
    expect(() => buildScrapeRequest('https://example.com', { proxy: 'garbage' })).toThrow(
      /invalid --proxy 'garbage'/
    )
  })

  it('--require-js sends require_js=true', () => {
    const body = buildScrapeRequest('https://example.com', { requireJs: true })
    expect(body.require_js).toBe(true)
  })

  it('--exclude-selectors "nav,footer" sends an array', () => {
    const body = buildScrapeRequest('https://example.com', { excludeSelectors: 'nav, footer' })
    expect(body.cleanup?.exclude_selectors).toEqual(['nav', 'footer'])
  })

  it('--cache-max-age sets cache.max_age', () => {
    const body = buildScrapeRequest('https://example.com', { cacheMaxAge: '86400' })
    expect(body.cache).toEqual({ max_age: 86400 })
  })

  it('--cache-max-age with invalid value throws', () => {
    expect(() => buildScrapeRequest('https://example.com', { cacheMaxAge: 'abc' })).toThrow(
      /invalid --cache-max-age 'abc'/
    )
  })
})

describe('buildScrapeRequest — location', () => {
  it('--locale alone sets location.locale only', () => {
    const body = buildScrapeRequest('https://example.com', { locale: 'en-US' })
    expect(body.location).toEqual({ locale: 'en-US' })
  })

  it('--country alone sets location.country only', () => {
    const body = buildScrapeRequest('https://example.com', { country: 'DE' })
    expect(body.location).toEqual({ country: 'DE' })
  })

  it('both flags merge into one location block', () => {
    const body = buildScrapeRequest('https://example.com', { locale: 'pt-BR', country: 'BR' })
    expect(body.location).toEqual({ locale: 'pt-BR', country: 'BR' })
  })

  it('neither flag → no location key at all', () => {
    const body = buildScrapeRequest('https://example.com', {})
    expect(body.location).toBeUndefined()
  })
})

describe('buildAsyncScrapeRequest — webhook flags', () => {
  it('with no webhook flags, returns a plain scrape request (no webhook key)', () => {
    const body = buildAsyncScrapeRequest('https://example.com', { async: true })
    expect(body.webhook).toBeUndefined()
    expect(body.extract).toEqual({ metadata: true, markdown: true })
  })

  it('--webhook-url sets webhook.url', () => {
    const body = buildAsyncScrapeRequest('https://example.com', {
      async: true,
      webhookUrl: 'https://hooks.example.com/cb',
    })
    expect(body.webhook).toEqual({ url: 'https://hooks.example.com/cb' })
  })

  it('--webhook-metadata parses a JSON object into webhook.metadata', () => {
    const body = buildAsyncScrapeRequest('https://example.com', {
      async: true,
      webhookUrl: 'https://hooks.example.com/cb',
      webhookMetadata: '{"order":"abc","attempt":2}',
    })
    expect(body.webhook).toEqual({
      url: 'https://hooks.example.com/cb',
      metadata: { order: 'abc', attempt: 2 },
    })
  })

  it('--webhook-metadata without --webhook-url throws', () => {
    expect(() =>
      buildAsyncScrapeRequest('https://example.com', {
        async: true,
        webhookMetadata: '{"x":1}',
      })
    ).toThrow(/--webhook-metadata requires --webhook-url/)
  })

  it('--webhook-metadata with invalid JSON throws a clear error', () => {
    expect(() =>
      buildAsyncScrapeRequest('https://example.com', {
        async: true,
        webhookUrl: 'https://hooks.example.com/cb',
        webhookMetadata: '{not json}',
      })
    ).toThrow(/invalid --webhook-metadata[\s\S]*must be valid JSON/)
  })

  it('--webhook-metadata with a non-object JSON value throws', () => {
    expect(() =>
      buildAsyncScrapeRequest('https://example.com', {
        async: true,
        webhookUrl: 'https://hooks.example.com/cb',
        webhookMetadata: '[1,2,3]',
      })
    ).toThrow(/invalid --webhook-metadata[\s\S]*must be a JSON object/)
  })
})

describe('runScrapeUrl — async dispatch + validation', () => {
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

  it('--async POSTs to /api/scrape/async and prints the job_id (text mode)', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ job_id: 'job_abc123' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    const writeSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      async: true,
      text: true,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://staging-api.example.com/api/scrape/async')
    expect(init.method).toBe('POST')
    const out = writeSpy.mock.calls.map(c => String(c[0])).join('')
    expect(out).toContain('job_id: job_abc123')
  })

  it('--async --json renders the job_id as JSON', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ job_id: 'job_xyz' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    const writeSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      async: true,
      json: true,
    })

    const out = writeSpy.mock.calls.map(c => String(c[0])).join('')
    expect(JSON.parse(out)).toEqual({ job_id: 'job_xyz' })
  })

  it('--async --webhook-url puts webhook.url in the async request body', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ job_id: 'job_hook' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      async: true,
      webhookUrl: 'https://hooks.example.com/cb',
      json: true,
    })

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const parsedBody = JSON.parse(init.body as string) as {
      webhook?: { url?: string; metadata?: unknown }
    }
    expect(parsedBody.webhook).toEqual({ url: 'https://hooks.example.com/cb' })
  })

  it('--async --webhook-metadata is parsed into webhook.metadata in the body', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ job_id: 'job_meta' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      async: true,
      webhookUrl: 'https://hooks.example.com/cb',
      webhookMetadata: '{"tenant":"acme"}',
      json: true,
    })

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const parsedBody = JSON.parse(init.body as string) as {
      webhook?: { url?: string; metadata?: unknown }
    }
    expect(parsedBody.webhook).toEqual({
      url: 'https://hooks.example.com/cb',
      metadata: { tenant: 'acme' },
    })
  })

  it('--webhook-url without --async errors and makes no request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('https://example.com', {
        apiKey: 'cwbl_test_key',
        apiUrl: 'https://staging-api.example.com',
        webhookUrl: 'https://hooks.example.com/cb',
      })
    ).rejects.toThrow(/--webhook-url requires --async/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('--webhook-metadata without --async errors', async () => {
    await expect(
      runScrapeUrl('https://example.com', {
        apiKey: 'cwbl_test_key',
        apiUrl: 'https://staging-api.example.com',
        webhookMetadata: '{"x":1}',
      })
    ).rejects.toThrow(/--webhook-metadata requires --async/)
  })

  it('--async --webhook-metadata with invalid JSON errors and makes no request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('https://example.com', {
        apiKey: 'cwbl_test_key',
        apiUrl: 'https://staging-api.example.com',
        async: true,
        webhookUrl: 'https://hooks.example.com/cb',
        webhookMetadata: 'not-json',
      })
    ).rejects.toThrow(/invalid --webhook-metadata/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('runScrapeUrl (end-to-end via mocked fetch)', () => {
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

  it('sends a Bearer token and the right body to /api/scrape', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ url: 'https://example.com', markdown: '# hi' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    const writeSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      json: true,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://staging-api.example.com/api/scrape')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer cwbl_test_key')
    const parsedBody: unknown = JSON.parse(init.body as string)
    expect(parsedBody).toEqual({
      url: 'https://example.com',
      extract: { metadata: true, markdown: true },
    })
    expect(writeSpy).toHaveBeenCalled()
  })

  it('surfaces a typed SDK error for 4xx responses', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ name: 'invalid_url', message: 'not a valid URL' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('file:///etc/passwd', {
        apiKey: 'cwbl_test_key',
        apiUrl: 'https://staging-api.example.com',
        json: true,
      })
    ).rejects.toMatchObject({ name: 'ValidationError', errorName: 'invalid_url', status: 400 })
  })

  it('writes to a file when -o is given (and emits JSON since file is not a TTY)', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ url: 'https://example.com', markdown: '# hi' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    const outPath = join(tempCfg, 'out.json')
    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      apiUrl: 'https://staging-api.example.com',
      output: outPath,
    })

    const { readFile } = await import('fs/promises')
    const written = await readFile(outPath, 'utf8')
    const parsed: unknown = JSON.parse(written)
    expect(parsed).toMatchObject({ url: 'https://example.com', markdown: '# hi' })
  })

  it('throws MissingAuthError when no key is reachable', async () => {
    await expect(
      runScrapeUrl('https://example.com', { apiUrl: 'https://staging.example.com' })
    ).rejects.toThrow(/not logged in/)
  })
})

describe('buildScrapeRequest — zero data retention', () => {
  it('--zero-data-retention sets zero_data_retention at the top level', () => {
    const body = buildScrapeRequest('https://example.com', { zeroDataRetention: true })
    expect(body.zero_data_retention).toBe(true)
  })

  it('leaves the field out when the flag is not given', () => {
    const body = buildScrapeRequest('https://example.com', {})
    expect(body).not.toHaveProperty('zero_data_retention')
  })

  it('the async request carries it too', () => {
    const body = buildAsyncScrapeRequest('https://example.com', { zeroDataRetention: true })
    expect(body.zero_data_retention).toBe(true)
  })
})

describe('--priority', () => {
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

  function stubScrapeFetch() {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ url: 'https://example.com', markdown: '# hi' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    return fetchMock
  }

  function sentBody(fetchMock: ReturnType<typeof stubScrapeFetch>): Record<string, unknown> {
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    return JSON.parse(init.body as string) as Record<string, unknown>
  }

  it('--priority high sends priority: "high" on the sync scrape', async () => {
    const fetchMock = stubScrapeFetch()

    await runScrapeUrl('https://example.com', {
      apiKey: 'cwbl_test_key',
      priority: 'high',
      json: true,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toMatch(/\/api\/scrape$/)
    expect(sentBody(fetchMock).priority).toBe('high')
  })

  it('--priority normal is sent as given', () => {
    const body = buildScrapeRequest('https://example.com', { priority: 'normal' })
    expect(body.priority).toBe('normal')
  })

  // The api's default is normal, and an api without the field refuses it, so
  // the cli must not send a value of its own.
  it('leaves priority out of the body when the flag is not given', async () => {
    const fetchMock = stubScrapeFetch()

    await runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key', json: true })

    expect(sentBody(fetchMock)).not.toHaveProperty('priority')
  })

  it('--priority with --async is refused and makes no request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('https://example.com', {
        apiKey: 'cwbl_test_key',
        async: true,
        priority: 'high',
      })
    ).rejects.toThrow(/--priority works only without --async/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('--priority with --async --wait is refused too', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('https://example.com', {
        apiKey: 'cwbl_test_key',
        async: true,
        wait: true,
        priority: 'normal',
      })
    ).rejects.toThrow(/--priority works only without --async/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('the async request builder refuses it as well', () => {
    expect(() => buildAsyncScrapeRequest('https://example.com', { priority: 'high' })).toThrow(
      /--priority works only without --async/
    )
  })

  it('a bad value is refused and makes no request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      runScrapeUrl('https://example.com', { apiKey: 'cwbl_test_key', priority: 'urgent' })
    ).rejects.toThrow("invalid --priority 'urgent' (expected one of: normal, high)")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('values are exact: HIGH is refused', () => {
    expect(() => buildScrapeRequest('https://example.com', { priority: 'HIGH' })).toThrow(
      /invalid --priority 'HIGH'/
    )
  })
})
