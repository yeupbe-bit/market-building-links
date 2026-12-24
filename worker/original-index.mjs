const MAX_HTML_BYTES    = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS  = 8000;
const CACHE_TTL_SECONDS = 300;
const CACHE_VERSION     = "v3"; // bump to invalidate cache

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extra },
  });
}

function decodeEntities(str = "") {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

// SSR uses `name="og:..."` (not `property="og:..."`), so check both.
function extractMeta(html, attrName, attrValue) {
  const esc = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(`<meta[^>]*\\b${attrName}=["']${esc}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`, "i");
  const re2 = new RegExp(`<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${esc}["'][^>]*>`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : "";
}

function getMeta(html, key) {
  return (
    extractMeta(html, "name", key) ||
    extractMeta(html, "property", key)
  );
}

function parseBuildUrl(raw) {
  if (!raw) return null;
  let trimmed = String(raw).trim().replace(/^<+|>+$/g, "");

  const md = trimmed.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/i);
  if (md) trimmed = md[1];

  if (/^(?:www\.)?staticshiftracing\.com\/b\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed;
  try { parsed = new URL(trimmed); } catch { return null; }

  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  if (host !== "staticshiftracing.com") return null;

  const match = parsed.pathname.match(/^\/b\/([A-Za-z0-9_-]+)\/?$/);
  if (!match || !match[1]) return null;

  return `https://www.staticshiftracing.com/b/${match[1]}/`;
}

async function fetchWithTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function readCapped(response, maxBytes) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch {}
      throw new Error("Upstream page too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return new TextDecoder("utf-8").decode(out);
}

async function scrapeBuild(cleanUrl) {
  const upstream = await fetchWithTimeout(
    cleanUrl,
    {
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    },
    FETCH_TIMEOUT_MS
  );

  const html = await readCapped(upstream, MAX_HTML_BYTES);

  const ogTitle       = getMeta(html, "og:title");
  const ogDescription = getMeta(html, "og:description");
  const ogImage       = getMeta(html, "og:image") || getMeta(html, "twitter:image:src") || getMeta(html, "twitter:image");
  const titleTag      = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const rawTitle      = ogTitle || (titleTag ? decodeEntities(titleTag[1]) : "");

  let image = ogImage || "";
  if (image && !/^https?:\/\//i.test(image)) {
    try { image = new URL(image, cleanUrl).href; } catch { image = ""; }
  }

  // Author patterns — ordered by confidence. These sources are static HTML
  // (no client-side JS needed), unlike the rendered "ssrtl shared a build" text.
  const sources = [rawTitle, ogDescription, html];
  const authorPatterns = [
    /^(.+?)['’]s\s+build\b/i,                                // "ssrtl's Build"
    /check\s+out\s+(.+?)['’]s\s+build\b/i,                   // "Check out ssrtl's build"
    /([A-Za-z0-9_.-]+)\s+shared\s+a\s+build/i,               // fallback: rendered text (rare)
  ];

  let author = "";
  outer: for (const src of sources) {
    if (!src) continue;
    for (const re of authorPatterns) {
      const m = src.match(re);
      if (m && m[1]) {
        const cand = decodeEntities(m[1]).replace(/[._-]+$/, "").trim();
        if (cand && !/^static\s+shift/i.test(cand) && cand.length < 40) {
          author = cand;
          break outer;
        }
      }
    }
  }
  if (!author) author = "www.staticshiftracing.com";

  // Title: keep og:title if it already looks build-specific, else synthesize
  let title = rawTitle;
  const isGeneric = /^(static\s+shift\s+racing|staticshiftracing\.com)$/i.test(title || "");
  if (isGeneric && author !== "www.staticshiftracing.com") {
    title = `${author}'s Build`;
  }
  if (!title) title = "staticshiftracing.com Build";

  return { url: cleanUrl, title, author, image, status: upstream.status };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    if (reqUrl.pathname !== "/scrape") {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const cleanUrl = parseBuildUrl(reqUrl.searchParams.get("url"));
    if (!cleanUrl) {
      return jsonResponse(
        { error: "Invalid build URL. Expected https://www.staticshiftracing.com/b/####/" },
        400
      );
    }

    try {
      const cache = caches.default;
      const cacheKey = new Request(
        `https://cache.internal/${CACHE_VERSION}/scrape?url=${encodeURIComponent(cleanUrl)}`,
        { method: "GET" }
      );

      const cached = await cache.match(cacheKey);
      if (cached) return cached;

      const data = await scrapeBuild(cleanUrl);
      const body = JSON.stringify(data);
      const headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
        ...CORS_HEADERS,
      };

      await cache.put(cacheKey, new Response(body, { status: 200, headers }));
      return new Response(body, { status: 200, headers });
    } catch (err) {
      return jsonResponse(
        {
          url: cleanUrl,
          title: "staticshiftracing.com Build",
          author: "www.staticshiftracing.com",
          image: "",
          error: err.message || "Failed to fetch upstream page",
        },
        502
      );
    }
  },
};