const BUILD_ORIGIN = "https://www.staticshiftracing.com";
const FALLBACK_AUTHOR = "www.staticshiftracing.com";
const FALLBACK_IMAGE = `${BUILD_ORIGIN}/img/ssr.png`;
const BUILD_PATH_RE = /^\/b\/([A-Za-z0-9_-]+)\/?$/;

export const CACHE_CONTROL_SUCCESS = "public, max-age=300";
export const CACHE_CONTROL_ERROR = "no-store";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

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

export function decodeHtmlEntities(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, entity) => {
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
  });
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

export function parseHeadMeta(html) {
  const text = String(html || "");
  const headClose = text.search(/<\/head\s*>/i);
  const bodyOpen = text.search(/<body\b/i);
  let end = text.length;
  if (headClose !== -1) end = headClose;
  else if (bodyOpen !== -1) end = bodyOpen;
  const head = text.slice(0, end);

  const meta = {};
  const tagRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = tagRe.exec(head))) {
    const attrs = parseAttributes(match[0]);
    const key = (attrs.name || attrs.property || "").toLowerCase();
    if (!key || key in meta) continue;
    meta[key] = decodeHtmlEntities(attrs.content || "");
  }
  return meta;
}

export function normalizeBuildUrl(rawUrl) {
  if (!rawUrl) return null;
  let candidate = String(rawUrl).trim();
  if (!candidate) return null;
  if (/^(?:www\.)?staticshiftracing\.com\/b\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  if (host !== "staticshiftracing.com") return null;
  const match = parsed.pathname.match(BUILD_PATH_RE);
  if (!match || !match[1]) return null;
  return `${BUILD_ORIGIN}/b/${match[1]}/`;
}

function metadataFromHtml(html, url, status) {
  const meta = parseHeadMeta(html);
  const ogTitle = (meta["og:title"] || meta["twitter:title"] || "").trim();
  const rawImage = (meta["og:image"] || meta["twitter:image:src"] || meta["image"] || "").trim();

  let image = FALLBACK_IMAGE;
  if (rawImage) {
    try {
      image = new URL(rawImage, BUILD_ORIGIN).toString();
    } catch {
      image = FALLBACK_IMAGE;
    }
  }

  if (status === 200) {
    const author = ogTitle.replace(/['\u2019]s\s+build$/i, "").trim() || FALLBACK_AUTHOR;
    return { url, title: author, author, image, status };
  }

  return {
    url,
    title: ogTitle || "Build data unavailable",
    author: FALLBACK_AUTHOR,
    image,
    status,
  };
}

function jsonResponse(payload, status, cacheControl) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      ...CORS_HEADERS,
    },
  });
}

export async function handleRequest(request) {
  const requestUrl = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...CORS_HEADERS, "Cache-Control": CACHE_CONTROL_ERROR },
    });
  }

  if (request.method !== "GET") {
    return jsonResponse({ error: "Method not allowed" }, 405, CACHE_CONTROL_ERROR);
  }

  if (requestUrl.pathname !== "/scrape") {
    return jsonResponse({ error: "Not found" }, 404, CACHE_CONTROL_ERROR);
  }

  const buildUrl = normalizeBuildUrl(requestUrl.searchParams.get("url"));
  if (!buildUrl) {
    return jsonResponse(
      { error: "Invalid build URL. Expected https://www.staticshiftracing.com/b/####/" },
      400,
      CACHE_CONTROL_ERROR
    );
  }

  let upstream;
  let html;
  try {
    upstream = await fetch(buildUrl, {
      headers: {
        Accept: "text/html",
        "User-Agent": "SSRBuildHub/1.0",
      },
      redirect: "follow",
    });
    html = await upstream.text();
  } catch {
    return jsonResponse(
      { url: buildUrl, error: "Could not fetch build page", status: 502 },
      502,
      CACHE_CONTROL_ERROR
    );
  }

  if (!upstream.ok) {
    const payload = metadataFromHtml(html, buildUrl, upstream.status);
    return jsonResponse(
      {
        ...payload,
        error: upstream.status === 404 ? "Build not found (404)" : "Build data unavailable",
      },
      upstream.status,
      CACHE_CONTROL_ERROR
    );
  }

  const payload = metadataFromHtml(html, buildUrl, 200);
  return jsonResponse(payload, 200, CACHE_CONTROL_SUCCESS);
}

export default {
  async fetch(request) {
    return handleRequest(request);
  },
};
