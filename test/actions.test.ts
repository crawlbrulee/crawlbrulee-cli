import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Command } from 'commander'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildAsyncScrapeRequest,
  buildScrapeRequest,
  registerScrapeCommand,
} from '../src/commands/scrape.js'
import { renderScrapeText } from '../src/output/render-scrape.js'
import { parseActionsFlag } from '../src/parsers/actions.js'
import type { CliScrapeResponse } from '../src/sdk-pending.js'

const JSON_HEADERS = { 'content-type': 'application/json' }
const AUTH = { apiKey: 'cwbl_test_key', apiUrl: 'https://staging-api.example.com' }
// The text of a type action: it must never show up in any message or output.
const SECRET = 'hunter2-passw0rd'

const LIST = [
  { type: 'wait_for', selector: '#login' },
  { type: 'type', selector: '#password', text: SECRET, clear: true },
  { type: 'click', selector: 'button[type=submit]' },
  { type: 'scroll', to: 'bottom', duration_ms: 2000 },
  { type: 'hover', x: 10, y: 20, optional: true },
  { type: 'select', selector: '#sort', value: 'price' },
  { type: 'wait', ms: 500 },
]

/** Run `fn`, expect it to throw, and return the message. */
function messageOf(fn: () => unknown): string {
  try {
    fn()
  } catch (err: unknown) {
    return err instanceof Error ? err.message : String(err)
  }
  throw new Error('expected a throw')
}

describe('parseActionsFlag', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'crawlbrulee-actions-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('returns undefined when the flag is not given', () => {
    expect(parseActionsFlag(undefined)).toBeUndefined()
    expect(parseActionsFlag([])).toBeUndefined()
  })

  it('takes all seven action types, inline, and passes them through as given', () => {
    expect(parseActionsFlag([JSON.stringify(LIST)])).toEqual(LIST)
  })

  it('reads the list from @file', async () => {
    const path = join(dir, 'actions.json')
    await writeFile(path, JSON.stringify(LIST))
    expect(parseActionsFlag([`@${path}`])).toEqual(LIST)
  })

  it('refuses a second --actions', () => {
    expect(messageOf(() => parseActionsFlag(['[]', '[]']))).toMatch(
      /--actions is given more than once/
    )
  })

  it('refuses a file it cannot read, naming the file', () => {
    expect(messageOf(() => parseActionsFlag([`@${join(dir, 'missing.json')}`]))).toMatch(
      /invalid --actions '@.*missing\.json' \(cannot read the file/
    )
  })

  it('refuses something that is not a non-empty array of objects', () => {
    expect(messageOf(() => parseActionsFlag(['{"type":"wait","ms":1}']))).toMatch(
      /must be a JSON array of actions/
    )
    expect(messageOf(() => parseActionsFlag(['[]']))).toMatch(/the JSON array is empty/)
    expect(messageOf(() => parseActionsFlag(['["click"]']))).toMatch(
      /--actions action #1 \(must be an object with a type\)/
    )
  })

  it('refuses an unknown type, naming the action by position', () => {
    expect(
      messageOf(() => parseActionsFlag(['[{"type":"wait","ms":1},{"type":"press"}]']))
    ).toMatch(/--actions action #2 \(type must be one of wait, scroll, wait_for/)
  })

  it('refuses names that only exist on an object prototype as types', () => {
    for (const type of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(messageOf(() => parseActionsFlag([JSON.stringify([{ type }])]))).toMatch(
        /--actions action #1 \(type must be one of/
      )
    }
  })

  it('refuses an action with no type, or a type that is not a string', () => {
    for (const list of ['[{"selector":"#a"}]', '[{"type":1}]']) {
      expect(messageOf(() => parseActionsFlag([list]))).toMatch(/type must be one of/)
    }
  })

  it('leaves the other fields to the api', () => {
    expect(parseActionsFlag(['[{"type":"scroll","pixels":10,"to":"top"}]'])).toEqual([
      { type: 'scroll', pixels: 10, to: 'top' },
    ])
  })
})

describe('the text of a type action never reaches a message', () => {
  it('invalid JSON is not quoted', () => {
    const msg = messageOf(() =>
      parseActionsFlag([`[{"type":"type","selector":"#p","text":"${SECRET}"`])
    )
    expect(msg).toBe('invalid --actions (must be valid JSON)')
  })

  it('invalid JSON in a file names the file, not its contents', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crawlbrulee-actions-'))
    try {
      const path = join(dir, 'a.json')
      await writeFile(path, `[{"type":"type","text":"${SECRET}",}]`)
      const msg = messageOf(() => parseActionsFlag([`@${path}`]))
      expect(msg).toMatch(/must be valid JSON/)
      expect(msg).not.toContain(SECRET)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  /** The text of a one-action list, as `--actions` gets it. */
  const typing = (text: unknown): string[] => [
    JSON.stringify([{ type: 'type', selector: '#p', text }]),
  ]

  it('takes a text of exactly 200 characters, and refuses 201', () => {
    const at200 = SECRET + 'x'.repeat(200 - SECRET.length)
    expect(parseActionsFlag(typing(at200))).toEqual([{ type: 'type', selector: '#p', text: at200 }])
    const msg = messageOf(() => parseActionsFlag(typing(at200 + 'x')))
    expect(msg).toBe('invalid --actions action #1 (the text is longer than 200 characters)')
  })

  it('a text that holds a line break or a tab is refused here, unquoted', () => {
    for (const text of [`${SECRET}\n`, `${SECRET}\r`, `${SECRET}\tx`]) {
      const msg = messageOf(() => parseActionsFlag(typing(text)))
      expect(msg).toBe('invalid --actions action #1 (the text may not hold line breaks or tabs)')
    }
  })

  it('a type action with no text, an empty text or a text that is not a string is refused', () => {
    for (const list of [
      ['[{"type":"type","selector":"#q"}]'],
      typing(''),
      typing(42),
      typing(null),
    ]) {
      expect(messageOf(() => parseActionsFlag(list))).toBe(
        'invalid --actions action #1 (a type action needs text: a string that is not empty)'
      )
    }
  })

  it('a bad type next to a secret text does not quote the text', () => {
    const msg = messageOf(() =>
      parseActionsFlag([JSON.stringify([{ type: SECRET, text: SECRET }])])
    )
    expect(msg).not.toContain(SECRET)
  })
})

describe('buildScrapeRequest — actions', () => {
  it('puts the list at the top level of the sync request', () => {
    const body = buildScrapeRequest('https://example.com', { actions: [JSON.stringify(LIST)] })
    expect(body.actions).toEqual(LIST)
    expect(body.extract).not.toHaveProperty('actions')
  })

  it('puts the list at the top level of the async request', () => {
    const body = buildAsyncScrapeRequest('https://example.com', {
      actions: [JSON.stringify(LIST)],
      webhookUrl: 'https://hooks.example.com/x',
    })
    expect(body.actions).toEqual(LIST)
  })

  it('sends no actions field, and never actions_before, without the flag', () => {
    const body = buildScrapeRequest('https://example.com', {
      screenshot: 'full,1280,800,desktop,800',
    })
    expect('actions' in body).toBe(false)
    expect(JSON.stringify(body)).not.toContain('actions_before')
  })
})

describe('renderScrapeText — the actions report', () => {
  // Only the fields the renderer reads; the rest of a response doesn't matter here.
  const fields: Partial<CliScrapeResponse> = {
    url: 'https://example.com/',
    requested_url: 'https://example.com',
    markdown: '# hello',
    warnings: ['actions_incomplete'],
    actions: [
      { type: 'wait_for', status: 'ok' },
      { type: 'hover', status: 'skipped' },
      { type: 'click', status: 'failed' },
      { type: 'type', status: 'not_run' },
    ],
  }
  const res = fields as CliScrapeResponse

  it('prints one line per action with its status, and the warning', () => {
    const out = renderScrapeText(res)
    expect(out).toContain(
      [
        '# actions:',
        '#   1. wait_for  ok',
        '#   2. hover     skipped',
        '#   3. click     failed',
        '#   4. type      not_run',
      ].join('\n')
    )
    expect(out).toContain('# warning: actions_incomplete')
    expect(out.indexOf('# actions:')).toBeLessThan(out.indexOf('# warning: actions_incomplete'))
  })

  it('prints nothing about actions when the response has none, or an empty report', () => {
    for (const actions of [undefined, []]) {
      const none = { ...fields, actions, warnings: [] } as CliScrapeResponse
      expect(renderScrapeText(none)).toBe('# hello')
    }
  })
})

describe('actions end to end (via mocked fetch)', () => {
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

  function parse(args: string[]): Promise<Command> {
    const program = new Command().exitOverride()
    registerScrapeCommand(program)
    return program.parseAsync(
      ['scrape', 'url', '--api-key', AUTH.apiKey, '--api-url', AUTH.apiUrl, ...args],
      { from: 'user' }
    )
  }

  const RESPONSE = {
    url: 'https://app.example.com/',
    requested_url: 'https://app.example.com',
    markdown: '# dashboard',
    warnings: ['actions_incomplete'],
    actions: [
      { type: 'type', status: 'ok' },
      { type: 'click', status: 'failed' },
    ],
  }
  const SENT = [
    { type: 'type', selector: '#password', text: SECRET },
    { type: 'click', selector: '#go' },
  ]

  it('sends the list from @file and prints the report, never the text', async () => {
    const path = join(tempCfg, 'actions.json')
    await writeFile(path, JSON.stringify(SENT))
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(RESPONSE), { status: 200, headers: JSON_HEADERS })
    )
    vi.stubGlobal('fetch', fetchMock)
    const outSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const errSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true)

    await parse(['https://app.example.com', '--actions', `@${path}`, '--text'])

    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://staging-api.example.com/api/scrape')
    expect(JSON.parse(init.body as string).actions).toEqual(SENT)

    const out = outSpy.mock.calls.map(c => String(c[0])).join('')
    const err = errSpy.mock.calls.map(c => String(c[0])).join('')
    expect(out).toContain('#   2. click  failed')
    expect(out).toContain('# warning: actions_incomplete')
    expect(out + err).not.toContain(SECRET)
  })

  it('json mode passes the report through, on /api/scrape/async --wait too', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/scrape/async')) {
        return new Response(JSON.stringify({ job_id: 'job_a' }), {
          status: 200,
          headers: JSON_HEADERS,
        })
      }
      if (url.includes('/status/')) {
        return new Response(
          JSON.stringify({
            job_id: 'job_a',
            status: 'done',
            created_at: '2026-12-03T10:00:00Z',
          }),
          { status: 200, headers: JSON_HEADERS }
        )
      }
      return new Response(JSON.stringify(RESPONSE), { status: 200, headers: JSON_HEADERS })
    })
    vi.stubGlobal('fetch', fetchMock)
    const outSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

    await parse([
      'https://app.example.com',
      '--async',
      '--wait',
      '--interval',
      '1',
      '--actions',
      JSON.stringify(SENT),
      '--json',
    ])

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).actions).toEqual(SENT)
    const printed = JSON.parse(outSpy.mock.calls.map(c => String(c[0])).join('')) as {
      actions: unknown
      warnings: unknown
    }
    expect(printed.actions).toEqual(RESPONSE.actions)
    expect(printed.warnings).toEqual(['actions_incomplete'])
  })

  it('a bad list fails before any request, without echoing the text', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const errSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit')
    }) as never)

    await expect(
      parse(['https://app.example.com', '--actions', `[{"type":"type","text":"${SECRET}"`])
    ).rejects.toThrow('process.exit')

    const err = errSpy.mock.calls.map(c => String(c[0])).join('')
    expect(err).toContain('invalid --actions (must be valid JSON)')
    expect(err).not.toContain(SECRET)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
