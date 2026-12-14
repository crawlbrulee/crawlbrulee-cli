import type {
  AsyncJobStatusResponse,
  AsyncScrapeRequest,
  MapEntries,
  MapLinkItem,
  MapLinkType,
  MapRequest,
  MapResponse,
  MapTruncation,
  PdfLayout,
  PdfMedia,
  PdfPaper,
  PdfRequest,
  PdfResult,
  ScrapeRequest,
  ScrapeResponse,
  ScreenshotColorScheme,
  ScreenshotRequest,
} from '@crawlbrulee/sdk'

/*
 * The cli's names for the pdf, the screenshot color scheme and the map's new
 * fields. The leaf types now come from the sdk (1.6.0); the Cli* shapes below
 * are kept so the commands keep their names. Later: use the sdk types directly
 * and remove this file.
 */

export type { MapEntries, MapLinkType, PdfLayout, PdfMedia, PdfPaper, PdfRequest, PdfResult }

export type ColorScheme = ScreenshotColorScheme

export type CliScreenshotRequest = ScreenshotRequest & { color_scheme?: ColorScheme }

export type CliScrapeExtract = Omit<NonNullable<ScrapeRequest['extract']>, 'screenshot'> & {
  screenshot?: CliScreenshotRequest
  pdf?: PdfRequest
}

// `actions` on the request and the `actions` report on the response come
// straight from the sdk (1.7.0) through ScrapeRequest and ScrapeResponse.

/**
 * `priority` on a sync scrape and on a map. The sdk floor (1.7.0) does not type
 * it yet; the sdk sends the request as JSON as it is, so the field still goes
 * out. An async scrape does not take it, so CliAsyncScrapeRequest has no
 * `priority`. Later: use the sdk type and remove this.
 */
export type RequestPriority = 'normal' | 'high'

export type CliScrapeRequest = Omit<ScrapeRequest, 'extract'> & {
  extract?: CliScrapeExtract
  /** When every concurrency slot is in use: `high` waits up to 30 s for one. */
  priority?: RequestPriority
}
export type CliAsyncScrapeRequest = Omit<AsyncScrapeRequest, 'extract'> & {
  extract?: CliScrapeExtract
}

export type CliScrapeResponse = ScrapeResponse & { pdf?: PdfResult }

/**
 * The type of failure of a failed async job. A newer api may add more:
 * read a type you don't know as `scrape_failed`.
 */
export type AsyncJobErrorType = 'queue_timeout' | 'insufficient_credits' | 'scrape_failed'

/**
 * A job's status with `error_msg`, which the sdk floor (1.7.0) does not type
 * yet. On a failed job, `error` is the type and `error_msg` the text. An older
 * api sent only a sentence in `error`, with no `error_msg`. Later: use the sdk
 * type and remove this.
 */
export type CliAsyncJobStatusResponse = AsyncJobStatusResponse & {
  /** What went wrong and what to do, when the job failed. */
  error_msg?: string
}

/** The map request fields the sdk floor does not type yet. */
export type CliMapRequest = MapRequest & {
  /** The most entries the map finds. The new name of `max_urls`. */
  max_results?: number
  /** Start from this sitemap file, on the same site or on a host its robots.txt names. */
  sitemap_url?: string
  /** How many levels of nested sitemaps to follow. The api checks the maximum. */
  depth?: number
  entries?: MapEntries
  /** An ISO 8601 date and time with a time zone. */
  modified_since?: string
  /** When every concurrency slot is in use: `high` waits up to 30 s for one. */
  priority?: RequestPriority
}

/** A map link: every link carries `type` and `lastmod`. */
export type CliMapLinkItem = MapLinkItem & {
  type: MapLinkType
  /** The sitemap's date for the entry, in UTC, or null when it gives none. */
  lastmod: string | null
}

export type CliMapDiscoveryCapReason =
  'max_results' | 'time' | 'file_budget' | 'depth' | 'file_size' | 'unread_files'

export type CliMapTruncation = Omit<MapTruncation, 'discovery_cap_reason'> & {
  total_before_max_results: number
  /** The sitemap files this call knew about but did not read whole. */
  unread_sitemaps: string[]
  discovery_cap_reason: CliMapDiscoveryCapReason | null
}

export type CliMapResponse = Omit<MapResponse, 'links' | 'response_meta'> & {
  links: CliMapLinkItem[]
  response_meta: Omit<MapResponse['response_meta'], 'truncation'> & {
    truncation: CliMapTruncation
  }
}
