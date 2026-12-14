# changelog

all notable changes to the `crawlbrulee` cli are documented here.

this project follows [Semantic Versioning](https://semver.org). breaking changes — renamed or removed commands and flags — land in major releases.

## unreleased

## 5.8.0 (2026-12-14)

### added

- **`--priority high` waits for a free slot instead of failing.** scrapes, maps and async jobs share your plan's concurrency slots. when every slot is in use, a call fails at once with `usage_allocation_error` (reason `concurrency_limit`). the new `--priority` flag on `scrape url` and `map` takes `normal` (the default, the same as before) or `high`. with `high`, the call waits up to 30 seconds for a free slot, ahead of your waiting async jobs, and fails the same way only if none frees up. same price; the call can take up to 30 seconds longer. it doesn't work with `--async`: a background job waits its turn. the cli sends `priority` only when you give the flag. more in the readme, `--help` and the [priority docs](https://crawlbrulee.com/docs/rate-limits#priority).
- **a failed job says why, and what kind of failure it was.** `scrape status` on a failed job shows what went wrong and what to do in the `# error:` line, and the kind of failure in a new `# error type:` line: `queue_timeout` (the job waited too long to start, so it was not run; not billed), `insufficient_credits` (not enough credits left when the job was about to start; not run, not billed) or `scrape_failed` (any other failure). a type the cli doesn't know yet shows as `scrape_failed`. when the api gives no type, you get the `# error:` line alone, as before. `scrape result` on a failed job adds the type to `job_failed`: `(error type: queue_timeout)`. `--json` output is the api's answer, unchanged.
- **`queue_full` has its own name and a hint.** when too many of your jobs are already waiting to start, `scrape url --async` fails with `error: queue_full — … (wait for some of your jobs to start, then submit again)`. when the api says how many jobs your account may have waiting, the hint names that number. nothing was created or billed. it is not a rate limit, so submitting again right away won't help.

## 5.7.0 (2026-12-10)

### added

- **click, type, scroll and more before the page is read.** the new `--actions` flag lets you act on a page first: click a "load more" button, fill in a search box, pick an option from a dropdown, or wait for something to appear. you get the page as it looks after that, in every output you asked for, screenshots and pdfs too.

  ```bash
  crawlbrulee scrape url https://shop.example.com \
    --actions '[{"type":"click","selector":"#load-more"},
                {"type":"wait_for","selector":".results"}]'
  ```

  give the list as json, or as `@file` to read it from a file. there are seven kinds of action: `wait`, `scroll`, `wait_for`, `hover`, `click`, `type` and `select`. it works with `--async` and `--wait` too.

- **you see what happened to each action.** in text mode, a short list after the page shows each action as `ok`, `failed`, `skipped` or `not_run`. if one failed, you still get the page as it was at that point, plus a `# warning: actions_incomplete` line. in json, the same list is in the `actions` field.
- **what you type stays private.** the cli never shows the text of a `type` action. keep it in a file to keep it out of your shell history too. a `type` action fails on a password field.
- **mistakes are caught early.** a list that isn't valid json, an unknown action, or a `type` text that is empty, too long (over 200 characters) or has a line break or tab fails right away, before anything is sent or billed.
- good to know: up to 12 actions and 60 seconds per request. a list that does something runs in a browser, so the scrape is billed as a browser scrape, and it is never cached. the actions themselves cost no extra credits. if a try fails and is retried, the actions run again from the start, so don't use them for something that must happen only once, like placing an order. more in the readme, `--help` and the [actions docs](https://crawlbrulee.com/docs/scrape/actions).

### changed

- depends on `@crawlbrulee/sdk` 1.7.0.

## 5.6.0 (2026-11-20)

### changed

- depends on `@crawlbrulee/sdk` 1.6.0.
- **`map` knows the `sitemap_index` link type.** a sitemap file the map found to be a sitemap index now shows as `sitemap_index`. with `--entries all`, the type column in text output is wider to fit it, and the urls still start in one column. `--help` and the readme show the several-calls walk-through with `--depth 1 --entries sitemaps`.
- **`--proxy` and `--require-js` help.** `auto`, the default, steps up on its own when a site needs more: a stronger proxy, a real browser, or both. `--require-js` goes straight to a browser; without it, a page that needs one still gets one. text only, no change to the flags.

## 5.5.0 (2026-11-18)

### added

- **save a page as a pdf with `--pdf`.** a bare `--pdf` puts the page on a4 sheets, as it looks on screen. give words, comma-separated, in any order, to change that: `pages` or `single` (one long page), `a4` or `letter`, `landscape`, `screen` or `print` (the site's print style), for example `--pdf letter,landscape`. paper and landscape only go with `pages`; the cli refuses them with `single` before any request. a pdf costs what a screenshot costs, and a pdf and a screenshot in one request are billed once. it works on `scrape url`, also with `--async` and `--wait`.
- like the other output flags, `--pdf` replaces the default outputs: on its own it returns the pdf plus metadata, and `--pdf --no-metadata` asks for the pdf alone. `--all` leaves the pdf out; add `--pdf` to get it too.
- text mode prints the link as `pdf: <url>`, like the screenshot link. json passes `pdf.url` and `pdf.bytes` through. the link is signed and expires 24 hours after the scrape.
- the readme lists the new `pdf_unavailable` and `pdf_single_page_overflow` warnings, and the `unsupported_pdf_output` error (HTTP 422, not billed) for a pdf-only call on a page that can't be made into a pdf.
- **dark-theme screenshots.** end the `-ss` value with `dark` to ask the site for its dark theme: `-ss dark`, `-ss viewport,dark` or `-ss full,390,844,mobile,dark`. `dark` never takes a position of its own. no extra credits. with `--pdf` too, the pdf shows the dark theme.
- **new `map` flags, named like the api fields.** `--sitemap-url <url>` starts from one sitemap file on the same site, or on a host the site's robots.txt names. `--depth <n>` says how many levels of nested sitemaps to follow (`0` to `3`, default `3`). `--entries <pages|sitemaps|all>` picks what comes back (default `pages`). `--modified-since <date>` keeps only entries changed at or after a date (`2026-11-01`, or an ISO 8601 date and time with a time zone). so a very large site can be mapped in several calls: `--depth 0 --entries sitemaps` lists its top sitemap files, then `--sitemap-url` reads each one.
- **`--max-results <n>`** sets the most entries the map finds (default 5000, max 100000), counting only the kind in `--entries`.
- text mode lists the sitemap files a map did not read, as `#` lines after the links, so you can read them next with `--sitemap-url`. with `--entries all`, each line is `<type> <lastmod> <url>`, with the url last; otherwise each line is just the url. json passes `type`, `lastmod`, `total_before_max_results` and `unread_sitemaps` through.
- `map --help` and the readme say how to map a large site in several calls, why `--entries pages` on a sitemap index returns no pages, and how `--modified-since` works with the cache.
- the readme says that an async job that asked only for a screenshot, a pdf or both and got none ends `failed` and isn't billed: `scrape wait` stops with `job_failed`, and `scrape result` names the reason (`unsupported_screenshot_output`, `unsupported_pdf_output` or `job_failed`).

### changed

- **`--max-urls` is deprecated.** use `--max-results`, which means the same. `--max-urls` still works, now sends `max_results`, and is no longer listed in `--help`. giving both is refused.
- `--sitemap-only` says what it does now: leave out the links found on the home page, and use the sitemaps only.
- **docs only.** the readme's screenshot examples use `example.com`, not a real site.

### fixed

- **you get the outputs you pick, and only those.** `-c` alone prints cleaned html and `-r` alone prints raw html. `-l`, `-i` or `--screenshot` alone return that output plus metadata, with no page body, so text mode lists the links or images. `--screenshot --no-metadata` asks for the screenshot alone. `--all` and the default (markdown + metadata) are unchanged.

## 5.4.0 (2026-11-06)

### added

- **your own headers and cookies.** `--header "Name: value"` and `--cookie name=value` send your own http headers and cookies to the site, for example an `Authorization` header or a fixed `User-Agent` that a site has on its allowlist. both can be given more than once. `--header` splits on the first colon and `--cookie` on the first `=`, so a value can hold one too. they work on `scrape url`, also with `--async` and `--wait`.
- `--headers <json>` and `--cookies <json>` take the same as the api does (an object of header name to value; an array of `{"name", "value"}`), or `@file` to read it from a file, which keeps secrets out of your shell history.
- use one form per field: `--header` with `--headers`, or `--cookie` with `--cookies`, is refused. a malformed flag, a header name given twice, or a second `--headers` / `--cookies` is refused before any request is sent; the values themselves are checked by the api. the cli never prints a header or cookie value, in errors or anywhere else, not even for an unknown `--flag=value`.
- headers go only to the origin of the url (or its `https://` version, for a plain `http://` url), cookies only to its host. a request with either is never read from or written to the cache, and costs the same as any fresh scrape.
- the api refuses some headers with a `validation_error` (HTTP 400) that names the header; the cli prints it like any other error.
- the readme lists the new `custom_user_agent` warning: your own `User-Agent` can lower the success rate. text mode prints it as `# warning: custom_user_agent`.
- see [headers and cookies](https://crawlbrulee.com/docs/scrape/custom-headers-and-cookies) for the rules and limits.
- the readme says that the selector `:scope` in `fields` reads the match itself, for example the matched element's own `href`.

### changed

- **docs only.** the readme examples use a made-up shop (`shop.example.com`), instead of a scraping sandbox run by another company.
- depends on `@crawlbrulee/sdk` 1.4.0.

## 5.3.1 (2026-10-09)

### changed

- **docs only.** the readme and the `--cleaned-html` help text say what cleanup removes: scripts, styles, ads, popups and cookie banners. the menu and the footer stay unless you exclude them with css selectors. before, they said the menu and the footer were removed too. no other changes.

## 5.3.0 (2026-10-09)

### added

- **read values by css selector.** `--element name=selector` (repeatable) reads the text of the first match. `--elements <json>` takes the full `extract.elements` object, or `@file` to read it from a file. they work on `scrape url`, also with `--async` and `--wait`. no extra credits.
- on their own, `--element` / `--elements` return only the elements (plus metadata unless `--no-metadata`); add `-m` or another content flag to get the page too.
- json output passes the new `elements` field through. text mode prints it as `elements: { … }`, after the page body if you asked for one, and the `elements_truncated` warning as `# warning: elements_truncated`.
- `--elements` is refused when given twice, or when its object is empty. a bad json value names the parse error.
- see [elements](https://crawlbrulee.com/docs/scrape/elements) for the rules and more examples.
- text mode prints `unsupported_fields` as `# unsupported: <fields>`, so an output the page can't have (like `elements` of an XML feed) no longer goes missing without a reason.

### changed

- the readme lists the `screenshot_unavailable` warning: a screenshot was asked for, but the page came back from the `http` engine without one.
- the readme drops `metadata_truncated` and its size limit: the code is retired and no longer sent.
- the readme no longer says a pdf lands in `unsupported_fields`: a pdf or an image is refused with `unsupported_content` (HTTP 415).
- needs `@crawlbrulee/sdk` 1.3.0 or later, which types `extract.elements` and the `elements` field.

## 5.2.1 (2026-10-07)

### changed

- the readme says that screenshot links are signed and expire 24 hours after the scrape (for `--async`, 24 hours after submit), and that `scrape status` and `scrape result` answer for 24 hours after submit, then return `not_found`.
- needs `@crawlbrulee/sdk` 1.2.1 or later.

## 5.2.0 (2026-10-05)

### added

- **zero data retention.** `--zero-data-retention` on `scrape url` (also with `--async`) and `map`. it keeps the result out of the shared cache and must be enabled for your organization. see [zero data retention](https://crawlbrulee.com/docs/zero-data-retention).
- in text mode the usage line ends with `· zero data retention +1` when that credit was charged. `--json` passes the new usage field `zero_data_retention_credit_cost` through unchanged.
- a clear message for the api's `zero_data_retention_not_enabled` error (HTTP 403): the api's message plus a hint to resend without the flag. exit code `1`, not billed.

### changed

- needs `@crawlbrulee/sdk` 1.2.0 or later, which types the new field and error.
- `total_credit_cost` is now `engine_credit_cost × proxy_multiplier + screenshot_slicing_credit_cost + zero_data_retention_credit_cost`
  in the readme.
- removed the deprecated usage fields `credits` and `screenshot_slices` (now `total_credit_cost` and `screenshot_slicing_credit_cost`). the usage line leaves out a part whose field is missing. `--json` is unchanged.

## 5.1.0 (2026-09-30)

### added

- **a page the site answered with an error status is now shown as a page.** the api returns a
  page the site really served — a 404, 410, 401, 503 and so on — as a successful scrape, with
  the site's status in the new `page_status_code` field. the cli prints it like any page and
  exits `0`: the scrape worked. in text mode a status other than 2xx is added to the end of the
  usage line, e.g. `# usage: 15 credits · engine browser · proxy advanced · slices 0 · page status 404`.
  `scrape url`, `scrape result`, `scrape wait` and `scrape url --async --wait` all do this.
  `--json` passes `page_status_code` through unchanged. to fail a script on a missing page, check
  it yourself, e.g. `jq -e '.page_status_code < 400'`.
- a clear message for the api's new `target_unreachable` error (HTTP 502: we could not reach
  the site). it prints the api's message plus the hint `(retrying later may help)`, and exits
  `1`, like every other error.
- `--help` for `scrape url`, `scrape result` and `scrape wait` explains the page status and the
  exit code.

### changed

- needs `@crawlbrulee/sdk` 1.1.0 or later, which types the new fields.
- the usage footer reads the new `total_credit_cost` for its credits, and
  `screenshot_slicing_credit_cost` for its slices. when a response doesn't have them yet, it
  falls back to `credits` and `screenshot_slices`. the footer looks the same as before.
- `--json` passes the new usage fields (`total_credit_cost`, `engine_credit_cost`,
  `proxy_multiplier`, `screenshot_slicing_credit_cost`) through unchanged. `credits` and
  `screenshot_slices` are deprecated in the api: they hold the same values as
  `total_credit_cost` and `screenshot_slicing_credit_cost` and will be removed in a future
  version. read the new names.
- the readme documents the new fields, the cost formula
  (`total_credit_cost = engine_credit_cost × proxy_multiplier + screenshot_slicing_credit_cost`),
  the page status, and `target_unreachable`.

## 5.0.2 (2026-09-21)

### changed

- readme and package description rewritten. they now lead with what crawlbrulee is: EU-native web
  scraping for AI agents & developers. new npm keywords. no code or output changes.

## 5.0.1 (2026-09-21)

### changed

- license changed from AGPL-3.0-only to Apache-2.0. no code or api changes.
- now built on `@crawlbrulee/sdk` `^1.0.0`, the first Apache-2.0 sdk release, so the whole install is
  Apache-2.0.

## 5.0.0 (2026-09-17)

### breaking

- **the `http` engine replaces `text`.** the usage footer in text mode (the non-`--json`
  output) now prints `engine http` where it printed `engine text`, and `--json` output carries
  `"engine": "http"`. `http` means the plain fetch engine delivered the result — no JavaScript
  ran. the credit base is unchanged. scripts that match on `engine text` must be updated.
- moves to `@crawlbrulee/sdk` `^0.16.0`.

## 4.3.0 (2026-09-13)

### added

- `map --max-urls <n>` — the total number of urls to collect, default 5000, maximum 100000.
  it is a discovery budget rather than an end-slice: collection stops when it fills up, so
  urls past it are never found and paging can't recover them. non-integer and non-positive
  values are rejected up front (`invalid --max-urls '0'`); the maximum is enforced by the
  api. omitting the flag sends no `max_urls`, leaving the server default in charge.

### changed

- documents the api's new `too_many_redirects` error (HTTP 422: the target site redirected
  the request in a loop). it prints as `error: too_many_redirects — <message>` with no retry
  hint, like `antibot_blocked`, because retrying rarely helps. no command, flag, or JSON
  output shape changed.
- documents the api's new `page_too_large` error (HTTP 422: the page's html was too large to
  process). it prints as `error: page_too_large — <message>` with no retry hint, because the
  same url fails the same way. no command, flag, or JSON output shape changed.
- documents the api's new `/api/map` defaults and truncation reporting. a map now holds up
  to 5000 urls by default (was 100000) and returns up to 5000 per page (was 10000); the
  maximums are unchanged. `--limit`'s help text names the new default, and the readme covers
  the added `response_meta.truncation` fields (`discovery_capped`, `sitemaps_skipped`,
  `discovery_cap_reason`), the returned url form, and the result ordering. no command, flag,
  or JSON output shape changed in the cli itself.

## 4.1.0 (2026-09-02)

### changed

- map usage now reports only `credits`, `engine`, and `proxy`. its text footer no longer
  includes `slices`; scrape and terminal async-status footers still do.

## 4.0.0 (2026-08-30)

### breaking

- the text usage footer now reports `credits`, `engine`, `proxy`, and `slices`:
  `# usage: 15 credits · engine browser · proxy advanced · slices 0`.
- `--json` passes through the sdk's updated `response_meta.usage` shape, replacing
  `cache_hit` with `engine` and `screenshot_slices`.
- moves to `@crawlbrulee/sdk` `^0.12.0`.

## 3.2.3 (2026-08-17)

### changed

- improved the advanced proxy tier guidance across the readme and error output. general
  proxy and JavaScript-rendering guidance is documented separately from
  `antibot_blocked`, keeping that error focused on the reported condition.
- moved to `@crawlbrulee/sdk` `^0.11.1`, which carries the matching documentation
  improvement. no command, flag, or JSON output shape changed.

## 3.2.2 (2026-08-14)

### added

- **a hint for `service_unavailable`** — the error line now ends in
  `(temporary — safe to retry)`. the api answers a transient backend failure with a `503`
  under this name, where it used to answer `401 invalid_credentials`, which read as "your key
  is bad" and invited a pointless key rotation. the hint says plainly that the key is fine and
  the call is worth retrying.

### fixed

- **`crawlbrulee --version` reports the real version again.** `CLI_VERSION` is a literal kept
  in step with `package.json` by hand, and 3.2.1 shipped without moving it — so every 3.2.1
  install answered `3.2.0`, and bug reports carried a version that was never the one running.
  a test now compares the two, the same guard the js and python sdks already carry.

### changed

- **`@crawlbrulee/sdk` moved to `^0.11.0`** (from `^0.10.0`), picking up
  `ServiceUnavailableError` and the `ScrapeWarningCode` union. a `^` range on a `0.x`
  dependency pins the minor, so this had to move by hand.

### docs

- the warnings section names every code the api can return — `screenshot_truncated`,
  `links_truncated`, `inline_images_truncated`, `raw_html_truncated`, `metadata_truncated` —
  and what each one means for the payload, so a `# warning:` line is readable without a docs
  lookup. `links_truncated` / `inline_images_truncated` mean those arrays are incomplete;
  `raw_html_truncated` means the html is cut at a tag boundary, never mid-tag.
- the warnings section gains the `*_unavailable` family — `links_unavailable`,
  `inline_images_unavailable`, `metadata_unavailable` — which mean that section's extraction
  failed and the field came back omitted or empty while the rest of the scrape succeeded. an
  empty array carrying one of these is not a page that had none. it also records that warnings
  are stored with the result, so cache hits and `result` fetches print them too, filtered to the
  outputs you asked for — the readme previously said they appeared on fresh scrapes only.
- `--links`, `--images` and `--raw-html` carry their per-page caps (30,000 links, 10,000 inline
  images, 10,000,000 characters of page body) instead of promising "all".
- the `-ss` section documents the capture limits: a full-page capture scrolls up to 15,000px
  (past that you get the top of the page plus a `screenshot_truncated` warning), and slicing
  returns at most 20 slices, with the last slice carrying the remainder.
- the errors section gains a `service_unavailable` example and spells out what the exit code
  does and does not tell you: it is `1` on any failure, so a script that needs to tell a
  retryable failure from a permanent one has to read the error name.

## 3.2.1 (2026-08-03)

### changed

- moves to `@crawlbrulee/sdk` `^0.10.0`, which drops `overage_hard_cap` from
  `UsageAllocationReason`. the api now reports every credit-exhaustion refusal as
  `credit_limit`. no command, flag, or json output changes — the cli never printed the
  reason code on its own, so this only keeps the sdk floor current.

## 3.2.0 (2026-07-28)

### changed

- moves to `@crawlbrulee/sdk` `^0.9.0`, which types the `requested_url` response field (the
  url you requested, echoed verbatim, alongside `url` — the url actually scraped, after
  redirects, in normalized form) and names the `unsupported_screenshot_output` error.
  the cli passes both through in `--json` output; no flags changed.

### docs

- corrected the cache-billing wording: `credits` is `0` on a **fully cached** result — parts
  still computed fresh (e.g. a newly produced screenshot-slice variant) are charged.
- corrected the screenshot-failure claim: when a screenshot can't be captured you still get
  the other outputs you requested, with the `screenshot` field left out — but a
  screenshot-only call errors with `unsupported_screenshot_output` instead, and isn't
  charged.

## 3.1.3 (2026-07-19)

### changed

- internal: the cli is now built with tsdown (previously tsup) on TypeScript 6. no changes to
  commands, flags, or output.

## 3.1.2 (2026-07-15)

- moves to `@crawlbrulee/sdk` `^0.7.0`, whose proxy tier types now list exactly the supported
  tiers: `basic`, `advanced`, `auto` for `--proxy`, and `basic` | `advanced` for the resolved
  tier reported in `response_meta.usage.proxy`. no behaviour change — `--proxy` accepted the
  same values before.
- fixes `crawlbrulee --version`, which reported a stale version (it had drifted behind the
  released package).

## 3.1.1 (2026-07-14)

minor changes & adjustments to the README

## 3.1.0 (2026-07-14)

tracks a wave of server-side behavior changes. no flags were removed or renamed.

### changed

- **requires `@crawlbrulee/sdk` `^0.6.0`** (built against the updated response contract).
- **default proxy tier is now `auto`.** when you omit `--proxy`, the server starts on the
  `basic` tier and escalates to `advanced` on failure (was `basic`-only). pass
  `--proxy basic|advanced|auto` to pin a tier explicitly. nothing changes if you already
  pass `--proxy`.
- **custom screenshot viewport is bounded.** `-ss <mode>,<width>,<height>` now rejects a
  width/height outside `16–10000` up front with a clear message, instead of round-tripping
  to a server `400`.

### notes

- **screenshots.** in the rare case a screenshot can't be captured, you still get everything
  else you requested and the response leaves out the `screenshot` field. an absent screenshot
  renders nothing.
- **`--images`** now returns absolute urls: relative `src`s resolve against the full page
  url and query strings are preserved.

## 3.0.0 (2026-07-13)

### breaking

- **`scrape` is now a command group.** scraping a url moved from
  `crawlbrulee scrape <url>` to **`crawlbrulee scrape url <url>`**. update any scripts and
  aliases. this frees the `scrape` namespace for the new async-job subcommands below.

### added

- **`crawlbrulee scrape status <job-id>`** — look up an async job's state (`pending` /
  `running` / `done` / `failed`), with the `response_meta.usage` object once `done` and an
  `# error: …` line on failure.
- **`crawlbrulee scrape result <job-id>`** — fetch the result of a completed async job
  (rendered like a synchronous scrape); errors if the job isn't finished yet.
- **`crawlbrulee scrape wait <job-id>`** — poll a job to completion and print the result
  (the `wait_for_scrape` equivalent), with `--interval <seconds>` (default 2) and
  `--timeout <seconds>` (default 300; `0` = wait forever). prints a single `waiting for
job …` note to stderr in a terminal; Ctrl-C cancels.
- **`crawlbrulee scrape url <url> --async --wait`** — submit a background job and wait for
  its result in one command, reusing `--interval`/`--timeout`.

## 2.0.0 (2026-07-03)

### breaking

- **usage accounting in `response_meta`.** scrape and map responses now carry a
  `response_meta.usage` object — `{ credits, proxy, cache_hit }`. in text mode the cli
  prints it as a trailing `# usage: <credits> credits · proxy <tier> · cache_hit <bool>`
  comment; in json it is passed through verbatim. `credits` is `0` on a cache
  hit and `proxy` is the **resolved** tier actually used (`basic` | `advanced`,
  never `auto`). the map response's `response_meta` also carries the
  `pagination`/`truncation` blocks.

> scrape page metadata is read from `metadata` (the per-page title/description/
> OG/Twitter block) — unchanged from the original contract. the async webhook
> echo flag is likewise unchanged: `--webhook-metadata` populates the request's
> `webhook.metadata` field and is returned verbatim in the webhook payload's
> `data.metadata`.
>
> requires `@crawlbrulee/sdk` built against the new response contract
> (`response_meta.usage`) — shipped as `0.4.0`.
