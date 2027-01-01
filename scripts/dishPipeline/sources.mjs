// Source fetcher: direct HTTP first, headless Chromium fallback when blocked.
import { dumpDom, findChromiumExecutable, installChromium } from "./chromium.mjs";
import { stripTags } from "./textUtils.mjs";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const BLOCKED_HOSTS = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^0\.0\.0\.0$/];

export function isPublicHttpUrl(url) {
  try {
    const parsed = new URL(url);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return false;
    return !BLOCKED_HOSTS.some((pattern) => pattern.test(parsed.hostname));
  } catch {
    return false;
  }
}

export function stripHtml(html) {
  const withoutScripts = String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  return stripTags(withoutScripts, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const isSupportedContentType = (contentType) => {
  if (!contentType) return true;
  return /text\/|html|json/i.test(contentType);
};

const readDirectResponse = async (response) => {
  if (!response.ok) throw new Error(`http_${response.status}`);
  const contentType = String(response.headers?.get?.("content-type") ?? "");
  if (!isSupportedContentType(contentType)) {
    throw new Error(`unsupported_content_type:${contentType.split(";")[0]}`);
  }
  const body = String(await response.text());
  if (!body.trim()) throw new Error("empty_body");
  return { ok: true, body };
};

async function fetchDirect(url, { timeoutMs = 12_000, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": "NufiDishPipeline/2.2 (local nutrition catalog research)",
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
      },
    });
    return await readDirectResponse(response);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Create a source fetcher with shared resource counters.
 * usage: { direct_search_queries, chromium_install_invoked, chromium_pages_loaded }
 */
export function createSourceFetcher({
  allowChromium = true,
  chromiumPath = null,
  installIfMissing = false,
  timeoutMs = 12_000,
  fetchImpl = globalThis.fetch,
  dumpDomImpl = dumpDom,
} = {}) {
  const usage = {
    direct_search_queries: 0,
    chromium_install_invoked: false,
    chromium_pages_loaded: 0,
  };
  let executable = chromiumPath;

  async function resolveChromium() {
    if (!allowChromium) return null;
    if (executable) return executable;
    executable = findChromiumExecutable();
    if (!executable && installIfMissing) {
      usage.chromium_install_invoked = true;
      try {
        executable = installChromium();
      } catch {
        executable = null;
      }
    }
    return executable;
  }

  async function fetchWithFallback(url) {
    if (!isPublicHttpUrl(url)) return { ok: false, method: "direct_search", error: "blocked_url" };
    usage.direct_search_queries += 1;
    const direct = await fetchDirect(url, { timeoutMs, fetchImpl });
    if (direct.ok) {
      return { ok: true, method: "direct_search", body: direct.body, text: stripHtml(direct.body) };
    }
    const bin = await resolveChromium();
    if (!bin) {
      return { ok: false, method: "direct_search", error: direct.error, chromiumUnavailable: true };
    }
    usage.chromium_pages_loaded += 1;
    try {
      const html = dumpDomImpl(bin, url, { timeoutMs });
      return { ok: true, method: "chromium_browser", body: html, text: stripHtml(html) };
    } catch (error) {
      return {
        ok: false,
        method: "chromium_browser",
        error: `${direct.error}; ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  return { fetch: fetchWithFallback, usage };
}

export function mergeResourceUsage(target, delta) {
  target.direct_search_queries += delta.direct_search_queries ?? 0;
  target.chromium_pages_loaded += delta.chromium_pages_loaded ?? 0;
  target.chromium_install_invoked =
    Boolean(target.chromium_install_invoked) || Boolean(delta.chromium_install_invoked);
  return target;
}
