import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CACHE_CONTROL_ERROR,
  CACHE_CONTROL_SUCCESS,
  decodeHtmlEntities,
  handleRequest,
  parseBuildUrl,
  parseHeadMeta,
} from "../worker/index.mjs";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return calls;
}

function scrapeRequest(buildUrl) {
  return new Request(`https://builder-market.yeupbe.workers.dev/scrape?url=${encodeURIComponent(buildUrl)}`);
}

const VALID_HTML = `<!DOCTYPE html><html><head>
<title>Static Shift Racing</title>
<meta name="og:title" content="Rocket&#x1F680; &amp; Co&#39;s Build">
<meta name="og:description" content="Check out Rocket's build!">
<meta name="og:image" content="/img/ssr.png">
</head><body>
<meta name="og:title" content="From body, must be ignored">
<meta name="og:bodykey" content="From body, must be ignored">
<meta name="og:image" content="https://example.com/body.jpeg">
</body></html>`;

const NOT_FOUND_HTML = `<!DOCTYPE html><html><head>
<title>Static Shift Racing</title>
<meta name="og:title" content="Not Found">
<meta name="og:image" content="/img/ssr.png">
</head><body></body></html>`;

test("decodeHtmlEntities decodes hex, decimal, named entities and keeps emoji", () => {
  assert.equal(decodeHtmlEntities("&#x1F600;"), "\u{1F600}");
  assert.equal(decodeHtmlEntities("&#x1F680;"), "\u{1F680}");
  assert.equal(decodeHtmlEntities("&#128512;"), "\u{1F600}");
  assert.equal(decodeHtmlEntities("Rocket &#x1F680; &amp; &#9654;"), "Rocket \u{1F680} & \u25B6");
  assert.equal(decodeHtmlEntities("Caf\u00e9 \u{1F697}"), "Caf\u00e9 \u{1F697}");
  assert.equal(decodeHtmlEntities("&#x27; &quot; &lt; &gt; &apos;"), "' \" < > '");
  assert.equal(decodeHtmlEntities("&#x110000;"), "&#x110000;");
  assert.equal(decodeHtmlEntities("&unknown;"), "&unknown;");
  assert.equal(decodeHtmlEntities(null), "");
});

test("parseHeadMeta reads meta tags in the head only in one pass", () => {
  const meta = parseHeadMeta(VALID_HTML);
  assert.equal(meta["og:title"], "Rocket\u{1F680} & Co's Build");
  assert.equal(meta["og:image"], "/img/ssr.png");
  assert.equal(meta["og:description"], "Check out Rocket's build!");
  assert.equal(meta["og:bodykey"], undefined);
});

test("parseBuildUrl keeps original markdown, angle-bracket and host handling", () => {
  assert.equal(
    parseBuildUrl("<https://www.staticshiftracing.com/b/eHPXdnSi/>"),
    "https://www.staticshiftracing.com/b/eHPXdnSi/"
  );
  assert.equal(
    parseBuildUrl("[build](https://www.staticshiftracing.com/b/eHPXdnSi/)"),
    "https://www.staticshiftracing.com/b/eHPXdnSi/"
  );
  assert.equal(
    parseBuildUrl("staticshiftracing.com/b/eHPXdnSi"),
    "https://www.staticshiftracing.com/b/eHPXdnSi/"
  );
  assert.equal(parseBuildUrl("https://example.com/b/eHPXdnSi/"), null);
});

test("successful scrape returns 200 with cacheable response and original metadata rules", async () => {
  const calls = mockFetch(() => new Response(VALID_HTML, { status: 200 }));
  const response = await handleRequest(scrapeRequest("https://www.staticshiftracing.com/b/eHPXdnSi/"));
  const body = await response.json();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://www.staticshiftracing.com/b/eHPXdnSi/");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_SUCCESS);
  assert.equal(body.status, 200);
  assert.equal(body.title, "Rocket\u{1F680} & Co's Build");
  assert.equal(body.author, "Rocket\u{1F680} & Co");
  assert.equal(body.image, "https://www.staticshiftracing.com/img/ssr.png");
});

test("author falls back to og:description and title is synthesized for generic titles", async () => {
  const html = `<html><head>
<title>Static Shift Racing</title>
<meta name="og:title" content="Static Shift Racing">
<meta name="og:description" content="Nitro shared a build">
</head><body></body></html>`;
  mockFetch(() => new Response(html, { status: 200 }));
  const response = await handleRequest(scrapeRequest("https://www.staticshiftracing.com/b/eHPXdnSi/"));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.author, "Nitro");
  assert.equal(body.title, "Nitro's Build");
  assert.equal(body.image, "");
});

test("upstream 404 returns 404 and is not cached", async () => {
  mockFetch(() => new Response(NOT_FOUND_HTML, { status: 404 }));
  const response = await handleRequest(scrapeRequest("https://www.staticshiftracing.com/b/eHPXdnSi/"));
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_ERROR);
  assert.equal(body.status, 404);
  assert.equal(body.error, "Build not found (404)");
});

test("upstream 500 returns 500 and is not cached", async () => {
  mockFetch(() => new Response("<html><head></head><body>error</body></html>", { status: 500 }));
  const response = await handleRequest(scrapeRequest("https://www.staticshiftracing.com/b/eHPXdnSi/"));
  const body = await response.json();

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_ERROR);
  assert.equal(body.status, 500);
  assert.equal(body.error, "Build data unavailable");
});

test("network failure returns 502 and is not cached", async () => {
  mockFetch(() => {
    throw new Error("network down");
  });
  const response = await handleRequest(scrapeRequest("https://www.staticshiftracing.com/b/eHPXdnSi/"));

  assert.equal(response.status, 502);
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_ERROR);
});

test("invalid build URL returns 400 without fetching", async () => {
  const calls = mockFetch(() => new Response("", { status: 200 }));
  const response = await handleRequest(scrapeRequest("https://example.com/b/abc/"));

  assert.equal(calls.length, 0);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_ERROR);
});

test("OPTIONS returns 204 with CORS headers and is not cached", async () => {
  const response = await handleRequest(
    new Request("https://builder-market.yeupbe.workers.dev/scrape", { method: "OPTIONS" })
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Cache-Control"), CACHE_CONTROL_ERROR);
});

test("caching is configured for workers.dev and Cache API is not used", () => {
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const source = readFileSync(new URL("../worker/index.mjs", import.meta.url), "utf8");

  assert.match(wrangler, /^\s*name\s*=\s*"builder-market"/m);
  assert.match(wrangler, /^\s*main\s*=\s*"worker\/index\.mjs"/m);
  const cacheBlock = wrangler.match(/\[cache\]([\s\S]*?)(?=\n\[|$)/);
  assert.ok(cacheBlock, "wrangler.toml must contain a [cache] block");
  assert.match(cacheBlock[1], /^\s*enabled\s*=\s*true\s*$/m);

  const compatibilityDate = wrangler.match(/^\s*compatibility_date\s*=\s*"([^"]+)"/m);
  assert.ok(compatibilityDate);
  assert.ok(compatibilityDate[1] >= "2026-12-08", "Workers Caching needs compatibility_date >= 2026-12-08");

  assert.equal(CACHE_CONTROL_SUCCESS, "public, max-age=300");
  assert.equal(CACHE_CONTROL_ERROR, "no-store");
  assert.doesNotMatch(source, /caches\.default/);
  assert.match(source, /"Cache-Control":\s*CACHE_CONTROL_SUCCESS/);
  assert.match(source, /"Cache-Control":\s*CACHE_CONTROL_ERROR/);
});
