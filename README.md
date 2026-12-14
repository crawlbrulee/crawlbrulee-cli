# 🍮 crawlbrulee cli

[![npm](https://img.shields.io/npm/v/crawlbrulee?style=flat-square&label=npm)](https://www.npmjs.com/package/crawlbrulee)
[![license](https://img.shields.io/npm/l/crawlbrulee?style=flat-square&label=license)](./LICENSE)

**EU-native web scraping for AI agents & developers.**

the official command-line interface for [crawlbrulee](https://crawlbrulee.com). scrape and map from your terminal or a cron job, with clean json when piped. one call turns any url into clean markdown, screenshots, metadata and links.

- **everything runs in the EU.** the fetch, the render, the cache and your result never leave EU servers. the proxy exit is the one hop you choose: pick an EU exit and nothing leaves at all. gdpr-aligned, with a data processing agreement.
- **output made for models.** markdown with ads, popups and cookie banners removed and the links kept, ready for the prompt. full-page screenshots can come back as tiles sized for an image model.
- **the hard parts, handled.** headless Chrome when a page needs it, rotating proxies with country selection, automatic retries, ad and cookie-banner removal, caching, background jobs and signed webhooks.
- **start free.** 750 credits, no credit card.

**get a free api key** → [dashboard.crawlbrulee.com](https://dashboard.crawlbrulee.com)

the cli:

- `npx`-runnable — zero install.
- wraps [`@crawlbrulee/sdk`](https://www.npmjs.com/package/@crawlbrulee/sdk) — the cli is an argument parser and output formatter over the sdk.
- TTY-aware output: text in a terminal, json when piped, either forceable.
- authenticate with `crawlbrulee login`, `CRAWLBRULEE_API_KEY`, or a per-call `--api-key`.

this readme covers the cli itself — its commands, flags, and output. for how the api behaves — endpoints, parameters, and error semantics — please see our
[api docs](https://crawlbrulee.com/docs).

---

## install

```bash
# one-off — recommended
npx crawlbrulee scrape url https://example.com

# or install globally
npm install -g crawlbrulee
# pnpm add -g crawlbrulee
# yarn global add crawlbrulee
```

once installed, `crawlbrulee` is on `$PATH`. run `crawlbrulee --help` for the top-level summary or `crawlbrulee <command> --help` for any command.

## first-run flow

```bash
# 1. Save your key (paste it interactively, or pass --api-key)
crawlbrulee login

# 2. Sanity-check the resolved config (API key is masked)
crawlbrulee view-config

# 3. Scrape something
crawlbrulee scrape url https://example.com
```

you can also skip `login` entirely and authenticate per-call:

```bash
export CRAWLBRULEE_API_KEY="cwbl_..."
crawlbrulee scrape url https://example.com
```

---

## commands

### `crawlbrulee scrape url <url>`

scrape a url. default extraction is `markdown + metadata` (only elements + metadata when you pass `--element` / `--elements` and no content flag).

```bash
crawlbrulee scrape url https://example.com                # markdown to stdout
crawlbrulee scrape url https://example.com | jq .markdown # JSON when piped
crawlbrulee scrape url https://example.com -c             # cleaned HTML
crawlbrulee scrape url https://example.com --all          # every extract field at once (not the pdf)
crawlbrulee scrape url https://example.com -ss full       # full-page screenshot
crawlbrulee scrape url https://example.com -ss full,dark  # full-page screenshot of the dark theme
crawlbrulee scrape url https://example.com --pdf          # the page as a pdf
crawlbrulee scrape url https://example.com --proxy advanced --require-js
crawlbrulee scrape url https://example.com -o out.json
```

every scrape response carries a `response_meta.usage` object that says what the call cost and why:

| field                             | what it means                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `total_credit_cost`               | what the call cost, in credits                                                |
| `engine_credit_cost`              | the engine base: `http` 1, `browser` 3, `screenshot` 5 (a pdf too), `cache` 0 |
| `proxy_multiplier`                | `1` for the `basic` proxy tier, `5` for `advanced`                            |
| `screenshot_slicing_credit_cost`  | `1` when the screenshot was cut into slices on this call, else `0`            |
| `zero_data_retention_credit_cost` | `1` when `--zero-data-retention` added its credit to this call, else `0`      |
| `engine`                          | `http`, `browser`, `screenshot`, or `cache` — what delivered the result       |
| `proxy`                           | the **resolved** tier actually used (`basic` \| `advanced`, never `auto`)     |

`total_credit_cost` is always `engine_credit_cost × proxy_multiplier + screenshot_slicing_credit_cost + zero_data_retention_credit_cost`.
a fully cached result costs `0` (only parts still computed fresh, e.g. a newly produced
screenshot-slice variant, are charged), and so does a page we don't bill — every `*_credit_cost`
field is `0` then, while `proxy_multiplier` still shows the tier the call ran on. see [credits & pricing](https://crawlbrulee.com/docs/credits-and-pricing) for what is billed.

- in text mode this is printed as a trailing comment, e.g. `# usage: 15 credits · engine browser · proxy advanced · slices 0`.
- in json it's the `response_meta.usage` object, passed through as the api sent it. page metadata (title, OG/Twitter tags, etc.) is returned under `metadata`. `url` is the url actually scraped (after redirects, in normalized form) and `requested_url` is the url you requested, echoed verbatim.

**a 404 page is still a successful scrape.** `page_status_code` is the http status the site
answered with for the final page, after redirects. a page the site really served comes back
with its content whatever its status — a 404, 410, 401, 503 and so on — so the command
succeeds and exits `0`. in text mode a status other than 2xx is added to the usage line:

```
# usage: 15 credits · engine browser · proxy advanced · slices 0 · page status 404
```

in json, read `page_status_code`. if your script should treat a missing page as a failure,
check it yourself:

```bash
crawlbrulee scrape url https://example.com/some-page --json | jq -e '.page_status_code < 400'
```

non-fatal notices ride along as `warnings` — in text mode they print as `# warning: <code>` lines, in json on the `warnings` array. an outsized page is truncated rather than refused, and the code says which part was cut:

| code                      | what it means for the payload                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `screenshot_truncated`    | the page was taller than the 15,000px scrolling-capture cap; you get the top of the page.                                                           |
| `links_truncated`         | more than 30,000 links on the page — the `links` array is cut at the cap and is incomplete.                                                         |
| `inline_images_truncated` | more than 10,000 inline images — the `images` array is cut at the cap and is incomplete.                                                            |
| `raw_html_truncated`      | the page body exceeded 10,000,000 characters — the html is cut at a tag boundary, never mid-tag.                                                    |
| `elements_truncated`      | an `elements` value hit a limit: a list is cut at 1,000 matches, a value that didn't fit is `null`, or the request reached 10,000 matches in total. |

a second family reports a section whose extraction failed outright — the field comes back omitted or empty while the rest of the scrape succeeds, so an empty array with one of these is not the same as a page that genuinely had none:

| code                        | what it means for the payload                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `links_unavailable`         | link extraction failed — `links` is omitted or empty.                                                            |
| `inline_images_unavailable` | image extraction failed — `images` is omitted or empty.                                                          |
| `metadata_unavailable`      | metadata extraction failed — `metadata` is omitted or empty.                                                     |
| `screenshot_unavailable`    | a screenshot was asked for, but the page came back from the `http` engine without one — `screenshot` is omitted. |
| `pdf_unavailable`           | a pdf was asked for, but it could not be made; `pdf` is omitted.                                                 |

`pdf_single_page_overflow` means a `--pdf single` page was taller than 15,000px, so the pdf goes on over more pages. `custom_user_agent` means the request set its own `User-Agent` header (with `--header` or `--headers`); this can lower the success rate. `actions_incomplete` means at least one action in `--actions` failed or never ran; the page is the one the actions left.

the page body has no such code: if it can't be extracted the scrape fails outright rather than returning a hollow result, and isn't billed. warnings are stored with the result, so cache hits and `result` fetches report them too, filtered to the outputs you asked for. `metadata_truncated` is retired and no longer sent, though a result stored before that change can still carry it.

and if you request an extract that doesn't apply to the content type (e.g. `elements` of a JSON, plain-text, XML or markdown page), the field name comes back in `unsupported_fields` with the rest of the payload still returned (text mode prints it as `# unsupported: elements`). a pdf or an image is refused with `unsupported_content` (HTTP 415).

**extract toggles** — pick one or more; if any are given they replace the default.

| flag             | short | effect                                  |
| ---------------- | ----- | --------------------------------------- |
| `--markdown`     | `-m`  | extract markdown                        |
| `--cleaned-html` | `-c`  | extract main-content html               |
| `--raw-html`     | `-r`  | extract raw html                        |
| `--links`        | `-l`  | extract links (up to 30,000 per page)   |
| `--images`       | `-i`  | extract inline images (up to 10,000)    |
| `--screenshot`   | `-ss` | capture a screenshot (see syntax below) |
| `--pdf`          | —     | save the page as a pdf (see below)      |
| `--all`          | —     | every extract field except the pdf      |
| `--no-metadata`  | —     | omit page metadata from the response    |

`--images` returns absolute image urls — relative `src`s are resolved against the page url
and any query string is preserved. `--links` and `--images` are capped per page at 30,000 and
10,000 respectively, and `--raw-html` at 10,000,000 characters of page body; past a cap the
output is truncated and the response carries the matching warning code (see the warnings table
above). every extract field is documented under
[extraction](https://crawlbrulee.com/docs/scrape/extraction).

**screenshot syntax (`-ss` / `--screenshot`)** — positional, comma-separated:

```
-ss
-ss <mode>
-ss <mode>,<width>,<height>
-ss <mode>,<width>,<height>,<device>
-ss <mode>,<width>,<height>,<device>,<slice-height>
-ss <any of the above>,dark
```

| position | values                              | default              |
| -------- | ----------------------------------- | -------------------- |
| 1        | `viewport` \| `full` \| `full_page` | `full_page`          |
| 2        | width (int, 16–10000)               | server default       |
| 3        | height (int, 16–10000)              | server default       |
| 4        | `desktop` \| `mobile`               | `desktop`            |
| 5        | slice-height (≥ 500)                | none (no tile slice) |

a full-page capture scrolls up to 15,000px. a taller page is captured to that height and the
response carries a `screenshot_truncated` warning (`# warning: screenshot_truncated` in text
mode), so you always know when you're looking at the top of a longer page. slicing returns at
most 20 slices — if your slice-height would produce more, the last slice carries the remainder
of the capture rather than the run being cut short.

in rare cases a screenshot can't be captured. if you requested other outputs too, you still get
them, the response leaves out the `screenshot` field and carries the `screenshot_unavailable`
warning; a screenshot-only call (`-ss --no-metadata`) errors with
`unsupported_screenshot_output` instead, and you're not charged for it. when no capture could
be made at all, such a call fails with `internal_server_error` (HTTP 500), also not billed. with
`--async`, such a job ends `failed` and isn't billed (see [async jobs that ask only for a capture](#async-jobs-that-ask-only-for-a-capture)).

the screenshot url, and every slice url, is a signed link that expires 24 hours after the scrape
(for `--async`, 24 hours after you submitted the job). download the image and keep the file, not
the link.

**dark theme.** end the value with `dark` to ask the site for its dark theme: `-ss dark`, `-ss viewport,dark` or `-ss full,390,844,mobile,dark`. `dark` never takes a position of its own, and it must come last. a site without a dark theme, or whose dark theme is only a switch on the page, looks the same as with `light`, the default. it costs no extra credits. with `--pdf` too, the pdf shows the dark theme; a pdf on its own is made with the light theme.

`full` is a typeable shortcut for `full_page`. positions are strictly left-to-right — to set position N you must also fill 1..N-1. a width or height outside `16–10000` is rejected up front with a clear message. full capture options: [screenshots](https://crawlbrulee.com/docs/scrape/screenshots).

```bash
crawlbrulee scrape url https://example.com -ss viewport
crawlbrulee scrape url https://example.com -ss full,1920,1080
crawlbrulee scrape url https://example.com -ss full,1920,1080,mobile
crawlbrulee scrape url https://example.com -ss full,1280,720,desktop,800   # sliced
crawlbrulee scrape url https://example.com -ss viewport,390,844,mobile,dark  # dark theme
```

**save the page as a pdf (`--pdf`)**

`--pdf` saves the page as a pdf: a real document, with text you can select and links that work.
on its own it returns the pdf plus metadata (add `--no-metadata` for the pdf alone). a bare
`--pdf` puts the page on a4 sheets, as it looks on screen. to change that, give words,
comma-separated, in any order:

| word                | what it does                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `pages` \| `single` | sheets of paper (the default), or one long page as tall as the web page, up to 15,000px              |
| `a4` \| `letter`    | the paper size (default `a4`). only with `pages`                                                     |
| `landscape`         | turn the paper sideways. only with `pages`                                                           |
| `screen` \| `print` | the page as it looks on screen (the default), or the site's own print style, which often hides menus |

```bash
crawlbrulee scrape url https://example.com/report --pdf
crawlbrulee scrape url https://example.com/report --pdf letter,landscape
crawlbrulee scrape url https://example.com/report --pdf single,print --no-metadata
crawlbrulee scrape url https://example.com/report --pdf -ss full,dark   # a dark screenshot, and the pdf is dark too
```

text mode prints the link as `pdf: <url>`, like the screenshot link; json has `pdf.url` and
`pdf.bytes`. the link is a signed link that expires 24 hours after the scrape (for `--async`, 24
hours after you submitted the job): download the file and keep it, not the link.

a pdf costs what a screenshot costs (`engine screenshot`), and a pdf and a screenshot in one
request are billed once. `--all` leaves the pdf out; add `--pdf` to get it too. a cached copy
answers only when it has a pdf made with the same settings; `--cache-max-age 0` always makes a
new one. in rare cases the pdf can't be made: you still get the rest, with the `pdf_unavailable`
warning, and the request costs what it costs without the pdf. a pdf-only call
(`--pdf --no-metadata`) on a page that can't be made into a pdf errors with
`unsupported_pdf_output` (HTTP 422) instead, and you're not charged for it. when no capture
could be made at all, such a call fails with `internal_server_error` (HTTP 500), also not
billed. with `--async`, such a job ends `failed` and isn't billed (see [async jobs that ask only for a capture](#async-jobs-that-ask-only-for-a-capture)).

**read values by css selector (elements)**

pull named values out of the page as clean json. it costs no extra credits. on their own,
`--element` / `--elements` return only the elements (plus metadata unless `--no-metadata`); add
`-m` or another content flag to get the page too. `--element name=selector` reads the text of
the first match. it splits on the first `=`, so a selector can hold one too. give it once per
value:

```bash
crawlbrulee scrape url https://shop.example.com/books/ --element heading=h1 --element 'price=.price'
```

`--elements <json>` takes the full form, the same object the api takes in `extract.elements`:
read an attribute or the html, return every match as a list, or read `fields` inside each match (`:scope` reads the match itself).
start the value with `@` to read the json from a file. both flags can be used together, as long as
no name is given twice.

```bash
crawlbrulee scrape url https://shop.example.com/books/ --json --elements '{
  "books": {
    "selector": "article.book",
    "all": true,
    "fields": {
      "title": { "selector": "h3 a", "output": "attribute", "attribute": "title" },
      "price": ".price"
    }
  }
}' | jq .elements
# { "books": [ { "title": "The Night Garden", "price": "€18.90" }, … ] }

crawlbrulee scrape url https://shop.example.com/books/ --elements @elements.json
```

the values come back under `elements`, with the same names; a name with no match is `null` (`[]`
for a list). in text mode they print as `elements: { … }`, after the page body if you asked for
one. they work with `--async` and `--wait` too, and `scrape result` / `scrape wait` show them. if
a limit was hit, the response carries the `elements_truncated` warning: a list is cut at 1,000
matches, a value that didn't fit comes back `null` (a value is never cut short), or the request
reached 10,000 matches in total. limits, selector rules and more examples:
[targeted extraction](https://crawlbrulee.com/docs/scrape/targeted-extraction).

**your own headers and cookies**

send your own http headers and cookies to the site, for example an `Authorization` header or a
fixed `User-Agent` that a site has on its allowlist.

```
--header "Name: value"               send a header (repeatable); splits on the first colon
--cookie name=value                  send a cookie (repeatable); splits on the first =
--headers <json|@file>               every header as one json object of name to value
--cookies <json|@file>               every cookie as a json array of {"name", "value"}
```

```bash
crawlbrulee scrape url https://app.example.com/orders \
  --header "Authorization: Bearer $APP_TOKEN" \
  --header "X-Tenant-Id: acme" \
  --cookie "session_id=$APP_SESSION"
```

**keep secrets out of your shell history.** a value typed on the command line is saved in
your shell history, and other users of the machine can see it in the process list (`ps`), even
when it comes from an environment variable. put it in a file and pass `@file` instead:

```bash
# headers.json: { "Authorization": "Bearer …", "X-Tenant-Id": "acme" }
# cookies.json: [ { "name": "session_id", "value": "…" } ]
crawlbrulee scrape url https://app.example.com/orders --headers @headers.json --cookies @cookies.json
```

- use one form per field: `--header` or `--headers`, `--cookie` or `--cookies`, not both.
  a malformed flag, or a header name given twice, fails with a clear error before any
  request is sent. the values themselves are checked by the api.
- headers are sent only to the origin of the url (same scheme, host and port), or to its
  `https://` version when the url is plain `http://`, and not on a redirect to another origin. cookies are sent only to the host of the url.
- **a request with headers or cookies is never cached.** it never reads from or writes to the
  cache, and costs the same as any fresh scrape. on a plain `http://` url they travel
  unencrypted.
- some headers can't be set, for example `Cookie` (use `--cookie`) or `Accept-Language` (use
  `--locale`). the api answers with `validation_error` (HTTP 400), and the message names the
  header.
- your own `User-Agent` can lower the success rate, and the response then carries the
  `custom_user_agent` warning. never put secrets in the `User-Agent`.
- the cli never prints a header or cookie value, in errors or anywhere else.
- they work with `--async` and `--wait` too, but not on `map`.

limits and the full rules: [headers and cookies](https://crawlbrulee.com/docs/scrape/custom-headers-and-cookies).

**actions: do things on the page before it is read**

click a "load more" button, fill a search box, pick an option, scroll to the bottom, or wait
for an element, then read the page as the actions left it. every output, the screenshot and
the pdf included, shows that page.

```
--actions <json|@file>               the list of actions, as a json array, in order
```

seven types: `wait` (`ms`), `scroll` (`pixels`, or `to`: `top`, `bottom`, `left`, `right` or
a css selector, with an optional `duration_ms`), `wait_for` (`selector`), `hover` (`selector`,
or `x` and `y`), `click` (`selector`), `type` (`selector` and `text`, with `clear`) and
`select` (`selector`, and `value` or `label`). every action takes `"optional": true`.

```bash
crawlbrulee scrape url https://shop.example.com/books \
  --actions '[{"type":"click","selector":"#load-more"},
              {"type":"wait_for","selector":".book:nth-child(40)"}]'

# search.json: [ { "type": "type", "selector": "#q", "text": "night garden" },
#                { "type": "click", "selector": "#search" },
#                { "type": "wait_for", "selector": ".results" } ]
crawlbrulee scrape url https://shop.example.com --actions @search.json -ss
```

- up to 12 actions and 60 s for the whole list. a list that does something runs in a browser,
  so the scrape is billed as a browser scrape, and it is never read from or written to the
  cache. the actions themselves cost no extra credits.
- if a try fails and is retried, the actions run again from the start. don't use them for
  something that must happen only once, like placing an order.
- when an action fails, the list stops there. the page still comes back as it is then, billed
  as usual, with the `actions_incomplete` warning. mark an action `"optional": true` to go on
  past it.
- text mode lists each action after the page, with what happened to it: `ok`, `failed`,
  `skipped` (it failed but was optional; a `hover` on a mobile device is always skipped) or
  `not_run` (the list stopped before it). json passes the `actions` array through.

  ```
  # actions:
  #   1. type      ok
  #   2. click     failed
  #   3. wait_for  not_run

  # warning: actions_incomplete
  ```

- **the cli never prints the text of a `type` action**, in errors or anywhere else. put the
  list in a file (`@file`) to keep the text out of your shell history and the process list.
- a `type` action fails on anything you can't type into, and on a password field.
- a list the cli can't read, an unknown action type, or a `type` text that is empty, longer
  than 200 characters or holds a line break or tab fails before any request is sent. the rest is
  checked by the api.
- they work with `--async` and `--wait` too.

the full rules: [actions](https://crawlbrulee.com/docs/scrape/actions).

**other scrape flags:**

```
--proxy <basic|advanced|auto>        default auto: steps up on its own (a stronger proxy, a real browser, or both)
--require-js                         go straight to a headless browser (without it, a page that needs one still gets one)
--exclude-selectors "nav,footer"     CSS selectors stripped from the result
--cache-max-age 86400                cache cutoff in seconds
--zero-data-retention                keep the result out of the shared cache (+1 credit; must be enabled for your organization)
--priority <normal|high>             when every concurrency slot is in use: high waits up to 30 s instead of failing
--locale en-US                       BCP-47 locale: the language to ask the site for
--country US                         ISO 3166-1 alpha-2 country code (eu / europe also accepted)
-o, --output <file>                  write to a file instead of stdout
```

what each proxy tier does, and how `--country`/`--locale` steer egress, is documented under
[proxies & location](https://crawlbrulee.com/docs/proxies). `--cache-max-age` semantics are
covered in [caching](https://crawlbrulee.com/docs/scrape/caching). for the complete request
contract behind these flags, see the [scrape endpoint](https://crawlbrulee.com/docs/scrape)
reference.

**priority**

scrapes, maps and async jobs share your plan's concurrency slots. when every slot is in use (say,
you run async jobs at your plan's maximum concurrency), a scrape or map fails at once with
`usage_allocation_error` (reason `concurrency_limit`). with `--priority high` it waits up to 30
seconds for a free slot instead, ahead of your waiting async jobs. if no slot frees up in that time,
it fails the same way. it costs the same, but the call can take up to 30 seconds longer. the default
is `normal`: fail at once, as before. `--priority` works on `scrape url` and on `map`, not with
`--async`: a background job waits its turn. an async job never fails this way: it waits as
`pending` until a slot frees up. see [priority](https://crawlbrulee.com/docs/rate-limits#priority).

```bash
crawlbrulee scrape url https://example.com --priority high
```

**zero data retention**

`--zero-data-retention` works on `scrape url` (also with `--async`) and on `map`. it keeps the result out of the shared cache; anything stored to deliver it is kept for 24 hours, then deleted. it adds 1 credit and must be enabled for your organization. see [zero data retention](https://crawlbrulee.com/docs/zero-data-retention).

```bash
crawlbrulee scrape url https://example.com --zero-data-retention
```

in text mode the usage line then ends with `· zero data retention +1`. if it is not enabled, the call fails with `zero_data_retention_not_enabled` (HTTP 403, not billed).

**async scrape**

submit the scrape as a background job and get a `job_id` back immediately instead of
holding the connection open until the page is ready. good for heavy js rendering or
long-page screenshots. by default `--async` prints the `job_id` and exits; add `--wait` to
poll to completion and print the result in one command.

```
--async                              submit a background job (prints the job_id)
--wait                               with --async, poll until done and print the result
--interval <seconds>                 seconds between status polls while waiting (default 2)
--timeout <seconds>                  max seconds to wait (default 300; 0 = wait forever)
--webhook-url <url>                  completion webhook endpoint (requires --async)
--webhook-metadata <json>            JSON object echoed back in the webhook (requires --webhook-url)
```

```bash
# submit and get a job id (text mode shows `job_id: <id>`)
crawlbrulee scrape url https://example.com --async
# job_id: job_abc123

# get the job id as JSON for scripting
crawlbrulee scrape url https://example.com --async --json | jq -r .job_id

# submit, wait for it to finish, and print the result in one go
crawlbrulee scrape url https://example.com --async --wait
crawlbrulee scrape url https://example.com --async --wait --interval 5 --timeout 600

# be notified when the job finishes, with correlation metadata echoed back
crawlbrulee scrape url https://example.com --async \
  --webhook-url https://hooks.example.com/crawlbrulee \
  --webhook-metadata '{"order":"abc","attempt":2}'
```

the webhook is delivered as a single signed `scrape.complete` POST when the job reaches a
terminal state; `--webhook-metadata` must be a json **object** and is returned verbatim in
the webhook payload's `data.metadata`. configure the signing secret in the dashboard
(account → webhooks). `--wait` requires `--async` (and `--interval`/`--timeout` require
`--wait`); `--webhook-url`/`--webhook-metadata` require `--async`, and `--webhook-metadata`
requires `--webhook-url`; `--priority` works only without `--async`; invalid json fails with a
clear error.

the job lifecycle is documented under [async scrape](https://crawlbrulee.com/docs/scrape/async);
the delivery contract and payload shape under [webhooks](https://crawlbrulee.com/docs/scrape/webhooks),
with the signature scheme in [webhook verification](https://crawlbrulee.com/docs/webhook-verification).

### `crawlbrulee scrape status <job-id>`

look up the current state of an async job — `pending`, `running`, `done`, or `failed`.

```bash
crawlbrulee scrape status job_abc123
# status: running
# job_id: job_abc123
# created: 2026-07-13T10:00:00.000Z
```

when the job is `done`, the status carries the `response_meta.usage` object. when it
`failed`, an `# error: …` line says what went wrong and what to do, and an `# error type: …`
line names the kind of failure:

- `queue_timeout`: the job waited too long to start, so it was not run. not billed.
- `insufficient_credits`: your account didn't have enough credits left when the job was about
  to start, so it was not run. not billed.
- `scrape_failed`: any other failure.

a type the cli doesn't know yet shows as `scrape_failed`. when the api gives no type, only the
`# error:` line shows. `--json` prints the api's answer as it is: the type is in `error`, the
text in `error_msg`. a failed job's `scrape.complete` webhook carries the same two fields in
`data`. a job whose page came back with a status like 404 is `done`, not `failed` — the page is
in the result, with its `page_status_code`.

#### async jobs that ask only for a capture

a job that asked only for a screenshot, only for a pdf, or for both and nothing else, and got
no capture, ends `failed` and isn't billed. `scrape status` shows `failed` with a general
message, and `scrape wait` (or `--async --wait`) stops with `job_failed`. `scrape result` names
the reason: `unsupported_screenshot_output` or `unsupported_pdf_output` (HTTP 422) when the
page's content type can't be captured, such as json or plain text, or `job_failed` (HTTP 400)
when the capture could not be made.

### `crawlbrulee scrape result <job-id>`

fetch the result of a completed async job. renders exactly like a synchronous `scrape url`,
page status included. on a failed job it fails with `job_failed` and the text, plus the type
when the api gives one: `error: job_failed — <text> (error type: queue_timeout)`.
if the job isn't finished yet, it errors — check `scrape status` first, or use `scrape wait`.

`scrape status` and `scrape result` answer for 24 hours after you submit the job. after that both
return `not_found`, the same as for an unknown job id, and the screenshot and pdf links in the result have
expired too.

```bash
crawlbrulee scrape result job_abc123
crawlbrulee scrape result job_abc123 --json | jq .markdown
```

### `crawlbrulee scrape wait <job-id>`

poll an existing job until it reaches a terminal state, then print the result — the
`wait_for_scrape` equivalent for a `job_id` you already have.

```bash
crawlbrulee scrape wait job_abc123
crawlbrulee scrape wait job_abc123 --interval 5 --timeout 600   # poll every 5s, give up after 10m
crawlbrulee scrape wait job_abc123 --timeout 0                  # wait indefinitely
```

`--interval`/`--timeout` are in **seconds** (defaults: poll every 2s, time out after 300s;
`--timeout 0` waits forever). while waiting in a terminal it prints a one-line `waiting for
job …` note to stderr so stdout stays clean for piping; press Ctrl-C to cancel.

### `crawlbrulee map <url>`

list urls discovered on a site, from its sitemaps plus the links on its home page. a plain
`crawlbrulee map <url>` lists pages: it reads the site's top sitemap files and two levels of
nested ones.

```bash
crawlbrulee map https://example.com
crawlbrulee map https://example.com --limit 500 --page 2
crawlbrulee map https://example.com --max-results 20000
crawlbrulee map https://example.com --sitemap-only
crawlbrulee map https://example.com --internal-only --no-subdomains
crawlbrulee map https://example.com --external-only
crawlbrulee map https://example.com --country DE
crawlbrulee map https://example.com -o links.txt
crawlbrulee map https://example.com --depth 0 --entries sitemaps   # the top sitemap files
crawlbrulee map https://example.com --depth 1 --entries sitemaps   # the top files and every file they list
crawlbrulee map https://example.com --sitemap-url https://example.com/sitemap-products-1.xml.gz
crawlbrulee map https://example.com --modified-since 2026-11-01    # pages changed since then
crawlbrulee map https://example.com --priority high                # wait up to 30 s for a free slot
```

| flag                      | effect                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--max-results <n>`       | the most entries to find (default 5000, api max 100000), counting only the kind in `--entries`         |
| `--limit <n>`             | urls per page (default 5000, api max 10000)                                                            |
| `--page <n>`              | page number (1-indexed)                                                                                |
| `--sitemap-url <url>`     | start from this sitemap file, on the same site or on a host the site's robots.txt names, such as a CDN |
| `--depth <n>`             | how many levels of nested sitemaps to follow: `0` to `3` (default `3`; see below)                      |
| `--entries <kind>`        | what to return: `pages` (default), `sitemaps` (of type `sitemap` or `sitemap_index`) or `all`          |
| `--modified-since <date>` | only entries whose `lastmod` is at or after it (see below)                                             |
| `--sitemap-only`          | use the sitemaps only: leave out the links found on the home page                                      |
| `--internal-only`         | same-domain links only                                                                                 |
| `--external-only`         | external-domain links only                                                                             |
| `--no-subdomains`         | exclude subdomains from internal results                                                               |
| `--proxy <tier>`          | `basic` \| `advanced` \| `auto`                                                                        |
| `--cache-max-age <sec>`   | cache cutoff in seconds                                                                                |
| `--zero-data-retention`   | keep the result out of the shared cache (+1 credit; must be enabled for your organization)             |
| `--priority <level>`      | `normal` (default) \| `high`: wait up to 30 s for a free slot instead of failing (see below)           |
| `--country <iso>`         | ISO 3166-1 alpha-2 country — proxy egress hint (`eu` / `europe` also accepted)                         |
| `-o, --output <file>`     | write to a file instead of stdout                                                                      |

**priority.** `--priority high` works on `map` the same way as on `scrape url`: when every
concurrency slot is in use, the map waits up to 30 seconds for a free slot instead of failing with
`usage_allocation_error` (reason `concurrency_limit`). same price; the call can take up to 30
seconds longer. see [priority](https://crawlbrulee.com/docs/rate-limits#priority).

**text output.** each line is a url, so the list pipes straight into the next command. with
`--entries all`, where pages and sitemap files mix, each line is `<type> <lastmod> <url>`
instead: the type is `page`, `sitemap` or `sitemap_index`, and the lastmod is the entry's date from the sitemap,
in UTC, or `-` when it has none. the url comes last, so `awk '{print $NF}'` still gives the
urls. sitemap files the call did not read print at the end, as `#   <url>` lines after
`# 2 sitemap files not read (read each with --sitemap-url <url>):`. json always has `type` and
`lastmod` on every link (`lastmod` is `null` when the sitemap gives none, and on every link
found on the home page).

the map response's `response_meta` carries a `usage` object alongside its
`pagination`/`truncation` blocks. it has the same cost fields as a scrape, minus slicing:
`total_credit_cost`, `engine_credit_cost`, `proxy_multiplier`, `engine` (`http` or `cache`),
`proxy`, `zero_data_retention_credit_cost` (`0` or `1`). text mode appends it as
`# usage: <total_credit_cost> credits · engine <engine> · proxy <proxy>` . a map has no
`page_status_code`: it reads many pages, not one.

**`--max-results` and `--limit` are different ceilings.** `--limit` is a page size: it trims
this response only, and `--page` gets you the rest. `--max-results` is a discovery budget —
collection _stops_ when it fills up, so urls past it were never found and no amount of
paging brings them back. both default to 5000; the maximums are 100000 and 10000.

raising `--max-results` doesn't change the per-map credit price, but it is not free either: it
does more discovery work, and a cached map built under a smaller budget can't answer a
bigger request, so the retry runs fresh and is billed instead of served free from cache.

the json response says when discovery stopped early: `response_meta.truncation.discovery_capped`
is `true` and `discovery_cap_reason` names the limit that stopped it:

- `max_results`: your own budget was reached. retry with a bigger `--max-results`.
- `depth`: there are sitemap files past the `--depth` you asked for. they are listed as
  unread. this is the answer to the depth you chose, not a fault: read them with
  `--sitemap-url`, or ask with a higher `--depth`.
- `unread_files`: a sitemap file could not be read whole this time. when its download broke
  off, the links received before the break are returned, and the file is listed as unread.
  asking again later can return more.
- `time`, `file_budget`, `file_size`: the site is too big or slow for one pass. with
  `file_size`, a file of pages that turns out too large while it is read gives the links in its
  first part. a file that says up front that it is over the size limit, or any other file that
  turns out too large (such as a sitemap index), gives nothing and is listed as unread.

`sitemaps_skipped` counts sitemap files that were skipped or read only in part, and
`unread_sitemaps` lists the sitemap files the call knew about but did not read whole. text mode lists
the unread files but none of the rest, so use `--json` when you need to know the list is
complete.

a link's `type` is `page`, `sitemap` or `sitemap_index`. a `sitemap_index` is a sitemap file
that this map found to be a sitemap index (a file that lists other sitemap files), whether it
read all of it, part of it, or only its start; it can also be listed as unread when the map did
not read all of it. any other sitemap file is a `sitemap`: one that lists pages, or one whose
kind the map did not learn (past `--depth`, or it could not be read). read either kind with
`--sitemap-url` in another call.

returned urls come back normalized, the same form `scrape` reports for its own `url`, so
mapping then scraping stays on one host. results are ordered so the most useful links land
on page 1. the site root is listed only when a sitemap lists it.

**a very large site, in several calls**

a very large or deep site is mapped in several calls: list its sitemap files with
`--depth 1 --entries sitemaps --json`. then read each link of type `sitemap` with
`--sitemap-url`, plus each `sitemap_index` link that is also in
`.response_meta.truncation.unread_sitemaps` (an index this map read only in part). the files
of an index read whole are already in your list. a listed
file shows as `sitemap` until a map opens it, even when it is a sitemap index itself; reading
it then follows its own files, and its own unread sitemap files (in text output, the lines at
the end) are the ones to read next. the full walk-through is in
[map a very large or deep site in several calls](https://crawlbrulee.com/docs/map/sitemaps#map-a-very-large-or-deep-site-in-several-calls).

```bash
crawlbrulee map https://example.com --depth 1 --entries sitemaps --json \
  | jq -r '.response_meta.truncation.unread_sitemaps as $unread | .links[]
      | select(.type == "sitemap" or (.type == "sitemap_index" and (.url | IN($unread[]))))
      | .url'
crawlbrulee map https://example.com --sitemap-url https://example.com/sitemap-products-1.xml.gz
```

- at `--depth 0`, the same files print twice: once as the links you asked for, and again as
  files not read.
- `--modified-since` takes a date (`2026-11-01`, the start of that day in UTC) or an ISO 8601
  date and time with a time zone (`2026-11-01T08:00:00+01:00`). an entry with no `lastmod` is
  left out. every sitemap file is read whatever its own `lastmod`, and each entry returned, a
  page or a sitemap file, is judged by its own `lastmod`: with `--entries sitemaps`, a file
  comes back when its own `lastmod` matches, not when a page in it does, so use
  `--entries pages` to find the pages that changed. a map with `--modified-since` is always
  fresh, so `--cache-max-age` does nothing. see
  [find what changed since a date](https://crawlbrulee.com/docs/map/sitemaps#find-what-changed-since-a-date).
- if the site answers `429` on the file in `--sitemap-url`, on its robots.txt or on one of its top
  sitemap files, the map ends with
  `too_many_requests` (not billed). wait, then try again.

**old names.** `--max-urls` is the old name of `--max-results`. it still works and sends the
same thing. in json, `total_before_max_urls` is the old name of `total_before_max_results`, with
the same value; the api stops sending it on 2027-02-01.

see the [map endpoint](https://crawlbrulee.com/docs/map) for discovery rules and pagination semantics.

### `crawlbrulee usage`

show the current billing-cycle usage and limits for the active api token.

```bash
crawlbrulee usage
# Total credits:      10000
# Used credits:       1243
# Available credits:  8757
# Used quota:         12.43%
# Max concurrency:    10
# Usage resets at:    2026-08-01T00:00:00.000Z

crawlbrulee usage --json | jq .available_credits
```

the json form carries `total_credits`, `used_credits`, `available_credits`, `used_quota_percent`, `max_concurrency`, and `usage_reset`. what a call costs, and how credits are counted, is documented under [credits & pricing](https://crawlbrulee.com/docs/credits-and-pricing).

### `crawlbrulee whoami`

print the organization name and token identity for the active api token — a quick way to confirm which key you're using.

```bash
crawlbrulee whoami
# Organization: Acme Inc
# Token name:   ci-bot
# Token:        cwbl_…AB12
```

json fields: `organization_name`, `token_name`, `token_preview`. the token is shown only as a masked preview — the full key is never echoed.

### `crawlbrulee login` / `logout` / `view-config`

```bash
crawlbrulee login                          # prompt for the key (input is hidden)
crawlbrulee login --api-key cwbl_…         # non-interactive
crawlbrulee login --api-url https://staging-api.example.com
crawlbrulee logout                         # remove stored credentials
crawlbrulee view-config                    # print the saved config (key masked)
```

`login` writes the key (and optional base url) to the config file and confirms with a masked line:

```
saved (api_key: cwbl_…AB12)
```

`view-config` prints the saved base url and masked key, and flags any environment variable that overrides the file:

```
api_url: https://api.crawlbrulee.com
api_key: cwbl_…AB12
# $CRAWLBRULEE_API_KEY is set in the environment — overrides config file
```

keys are masked as `<prefix>…<last-4>` — the full key is never echoed.

---

## auth and configuration

keys are minted in the dashboard; see [authentication](https://crawlbrulee.com/docs/authentication)
for how the api consumes them. the cli resolves credentials in this order for every request:

1. `--api-key` / `--api-url` flags
2. environment: `CRAWLBRULEE_API_KEY` / `CRAWLBRULEE_API_URL`
3. config file written by `crawlbrulee login`

config file location:

| platform | path                                                        |
| -------- | ----------------------------------------------------------- |
| macOS    | `~/Library/Application Support/crawlbrulee/config.json`     |
| Linux    | `$XDG_CONFIG_HOME/crawlbrulee/config.json` or `~/.config/…` |
| Windows  | `%APPDATA%\crawlbrulee\config.json`                         |

POSIX hosts chmod the file to `0600` for secret hygiene. `XDG_CONFIG_HOME` is honored on every platform when set.

the default base url is `https://api.crawlbrulee.com`. override with `--api-url` or `CRAWLBRULEE_API_URL` only if you have a staging endpoint or a self-hosted gateway.

---

## output convention

stdout is **TTY-aware**:

- terminal (TTY) → **text** by default.
- piped, redirected to a file, or `-o <file>` → **json** by default.
- override with `--json` (force json) or `--text` (force human-readable).
- `--compact` produces one-line json (only meaningful with `--json`).
- errors go to stderr, formatted as `error: <name> — <message>`.
- exit code is `0` on success, `1` on any failure. a page the site answered with an error
  status, like a 404, is a success: the scrape worked and you get the page.

examples:

```bash
crawlbrulee scrape url https://example.com               # markdown title + body
crawlbrulee scrape url https://example.com | jq .links   # JSON automatically
crawlbrulee scrape url https://example.com --json --compact  # single-line JSON to terminal
crawlbrulee map  https://example.com > links.txt         # JSON to a file
crawlbrulee map  https://example.com --text > links.txt  # newline-delimited URLs to a file
```

---

## errors

errors come from the sdk and from the cli's own validation. they go to stderr as
`error: <name> — <message>`, with a short actionable hint when one applies:

```
error: too_many_requests — please slow down (retry after 12000ms)
error: usage_allocation_error — out of credits (reason: credit_limit)
error: antibot_blocked — protected page
error: too_many_redirects — Target site redirected the request too many times.
error: page_too_large — The page is too large or too complex to convert.
error: target_unreachable — Could not reach the target site. (retrying later may help)
error: zero_data_retention_not_enabled — zero_data_retention is not enabled for your organization. (resend without --zero-data-retention, or ask us to turn it on for your organization)
error: queue_full — too many jobs waiting (wait for some of your jobs to start, then submit again)
error: service_unavailable — backend unavailable (temporary — safe to retry)
error: invalid_url — not a valid URL
error: not logged in — run `crawlbrulee login` or set CRAWLBRULEE_API_KEY
```

`service_unavailable` (HTTP 503) is a transient backend failure, not a problem with your api
key — retry it with backoff rather than rotating credentials.

`queue_full` (HTTP 429) comes from `scrape url --async` when too many of your jobs are already
waiting to start. it is not a rate limit: nothing was created or billed, and submitting again
right away won't help. wait for some of your jobs to start, then submit again. when the api says
how many jobs your account may have waiting, the hint names that number.

`target_unreachable` (HTTP 502) means we could not reach the site — for example it timed out,
or its certificate is not valid. the site may be down; try again later. it is not billed. a
site that answers with an error page is different: that page comes back as a successful
scrape, with its `page_status_code`.
an async job that could not reach the site ends as `failed`, so `scrape wait` reports
`job_failed` with the job's general failure message — submitting it again later may help too.
so does a job that asked only for a screenshot or a pdf and got none: `scrape result` then
names the reason.

the exit code is `1` on any failure and `0` on success, so you can branch on it in scripts. it
tells you _that_ the call failed, not whether retrying will help: for that, read the error name.
`too_many_requests`, `request_timeout`, `service_unavailable` and `target_unreachable` are worth
retrying with backoff; `invalid_credentials`, `invalid_url`, `validation_error` and `page_too_large` will fail the same
way every time.
the name is the word right after `error:` on the stderr line, in `--json` and text mode alike.
the api docs carry the canonical [error reference](https://crawlbrulee.com/docs/errors) — every
error name, what causes it, and how to recover.

---

## building from source

```bash
git clone https://github.com/crawlbrulee/crawlbrulee-cli.git
cd crawlbrulee-cli
pnpm install
pnpm test         # vitest
pnpm typecheck    # tsc --noEmit
pnpm lint         # eslint
pnpm build        # tsup → dist/
./dist/index.js --help
```

tested on Node.js 22+. the cli bundles to a single ESM entry with a `#!/usr/bin/env node` shebang.

## part of the crawlbrulee toolkit

one api, many ways to call it:

- **[js/ts sdk](https://github.com/crawlbrulee/crawlbrulee-js)** — `@crawlbrulee/sdk` (the sdk this cli wraps)
- **[python sdk](https://github.com/crawlbrulee/crawlbrulee-py)** — `crawlbrulee` on pypi
- **[cli](https://github.com/crawlbrulee/crawlbrulee-cli)** — `npx crawlbrulee` (this one)
- **[mcp server](https://github.com/crawlbrulee/crawlbrulee-mcp)** — `@crawlbrulee/mcp`, for ai agents
- **[agent skills](https://github.com/crawlbrulee/crawlbrulee-skills)** — for skills-aware coding agents

docs: [crawlbrulee.com/docs](https://crawlbrulee.com/docs) · dashboard: [dashboard.crawlbrulee.com](https://dashboard.crawlbrulee.com)

---

## license

[Apache-2.0](./LICENSE)
