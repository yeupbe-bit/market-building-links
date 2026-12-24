const MAX_HTML_BYTES    = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS  = 8000;
const CACHE_TTL_SECONDS = 300;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const CACHE_CONTROL_SUCCESS = `public, max-age=${CACHE_TTL_SECONDS}`;
export const CACHE_CONTROL_ERROR = "no-store";

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  times: "\u00d7",
  deg: "\u00b0",
  bull: "\u2022",
  middot: "\u00b7",
};

function jsonResponse(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extra },
  });
}

export function decodeHtmlEntities(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, entity) => {
      if (entity[0] === "#") {
        const isHex = entity[1] === "x" || entity[1] === "X";
        const digits = isHex ? entity.slice(2) : entity.slice(1);
        const codePoint = parseInt(digits, isHex ? 16 : 10);
        if (
          !Number.isFinite(codePoint) ||
          codePoint <= 0 ||
          codePoint > 0x10ffff ||
          (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ) {
          return match;
        }
        return String.fromCodePoint(codePoint);
      }
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, entity)
        ? NAMED_ENTITIES[entity]
        : match;
    })
    .trim();
}

function parseAttributes(tag) {
  const attrs = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRe.exec(tag))) {
    const key = match[1].toLowerCase();
    if (key in attrs) continue;
    attrs[key] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

// Read all <meta> tags in <head> in one pass. The SSR site uses
// `name="og:..."` (not `property="og:..."`), so keep both attributes and
// give `name` priority like the original `getMeta` did.
export function parseHeadMeta(html) {
  const text = String(html || "");
  const headClose = text.search(/<\/head\s*>/i);
  const bodyOpen = text.search(/<body\b/i);
  let end = text.length;
  if (headClose !== -1) end = headClose;
  else if (bodyOpen !== -1) end = bodyOpen;
  const head = text.slice(0, end);

  const byName = {};
  const byProperty = {};
  const tagRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = tagRe.exec(head))) {
    const attrs = parseAttributes(match[0]);
    const rawKey = (attrs.name || attrs.property || "").toLowerCase();
    if (!rawKey) continue;
    const target = attrs.name ? byName : byProperty;
    if (rawKey in target) continue;
    target[rawKey] = decodeHtmlEntities(attrs.content || "");
  }

  const meta = { ...byProperty };
  for (const key of Object.keys(byName)) {
    if (byName[key]) meta[key] = byName[key];
  }
  return meta;
}

export function parseBuildUrl(raw) {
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

function extractBuildData(html, cleanUrl) {
  const meta = parseHeadMeta(html);

  const ogTitle       = meta["og:title"] || "";
  const ogDescription = meta["og:description"] || "";
  const ogImage       = meta["og:image"] || meta["twitter:image:src"] || meta["twitter:image"] || "";
  const titleTag      = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const rawTitle      = ogTitle || (titleTag ? decodeHtmlEntities(titleTag[1]) : "");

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
        const cand = decodeHtmlEntities(m[1]).replace(/[._-]+$/, "").trim();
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

  return { title, author, image };
}

export async function handleRequest(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...CORS_HEADERS, "Cache-Control": CACHE_CONTROL_ERROR },
    });
  }

  const reqUrl = new URL(request.url);
  if (reqUrl.pathname !== "/scrape") {
    return jsonResponse({ error: "Not found" }, 404, { "Cache-Control": CACHE_CONTROL_ERROR });
  }

  const cleanUrl = parseBuildUrl(reqUrl.searchParams.get("url"));
  if (!cleanUrl) {
    return jsonResponse(
      { error: "Invalid build URL. Expected https://www.staticshiftracing.com/b/####/" },
      400,
      { "Cache-Control": CACHE_CONTROL_ERROR }
    );
  }

  let upstream;
  let html;
  try {
    upstream = await fetchWithTimeout(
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
    html = await readCapped(upstream, MAX_HTML_BYTES);
  } catch (err) {
    return jsonResponse(
      {
        url: cleanUrl,
        title: "staticshiftracing.com Build",
        author: "www.staticshiftracing.com",
        image: "",
        error: err.message || "Failed to fetch upstream page",
      },
      502,
      { "Cache-Control": CACHE_CONTROL_ERROR }
    );
  }

  const data = extractBuildData(html, cleanUrl);

  if (!upstream.ok) {
    return jsonResponse(
      {
        url: cleanUrl,
        ...data,
        status: upstream.status,
        error: upstream.status === 404 ? "Build not found (404)" : "Build data unavailable",
      },
      upstream.status,
      { "Cache-Control": CACHE_CONTROL_ERROR }
    );
  }

  // Workers Caching handles caching on workers.dev via this header and the
  // [cache] block in wrangler.toml. It does not use the legacy cache API.
  return jsonResponse(
    { url: cleanUrl, ...data, status: upstream.status },
    200,
    { "Cache-Control": CACHE_CONTROL_SUCCESS }
  );
}

export default {
  async fetch(request) {
    return handleRequest(request);
  },
};
