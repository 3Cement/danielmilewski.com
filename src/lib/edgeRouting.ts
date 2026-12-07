import { routing } from "@/i18n/routing";

const LEGACY_EXACT_PATHS = ["/about", "/blog", "/contact", "/projects", "/privacy"] as const;

const ONE_YEAR = "public, max-age=31536000";
const ONE_HOUR = "public, max-age=3600";

const UNCACHEABLE_PATHS = new Set(["/", "/mcp", "/api/analytics"]);

export function legacyRedirectLocation(pathname: string, search: string): string | null {
  const { defaultLocale } = routing;

  if (
    (LEGACY_EXACT_PATHS as readonly string[]).includes(pathname) ||
    pathname === "/index.html" ||
    pathname === "/home.html"
  ) {
    const destination =
      pathname === "/index.html" || pathname === "/home.html"
        ? `/${defaultLocale}`
        : `/${defaultLocale}${pathname}`;
    return `${destination}${search}`;
  }

  if (
    (pathname.startsWith("/blog/") && pathname !== "/blog/") ||
    (pathname.startsWith("/projects/") && pathname !== "/projects/")
  ) {
    return `/${defaultLocale}${pathname}${search}`;
  }

  return null;
}

// First path segments served by the Next.js app. Static files in public/ are
// answered by the assets binding before the Worker runs, so any other
// root-level path can only be a 404. Answering it here keeps scanners probing
// random URLs from loading and rendering the whole Next.js server.
const KNOWN_ROOT_SEGMENTS = new Set([
  "en",
  "pl",
  ".well-known",
  "_next",
  "api",
  "docs",
  "mcp",
  "feed.xml",
  "llms.txt",
  "opengraph-image",
  "robots.txt",
  "sitemap.xml",
]);

export function isKnownRootPath(pathname: string): boolean {
  if (pathname === "/") {
    return true;
  }
  const segment = pathname.split("/")[1] ?? "";
  return KNOWN_ROOT_SEGMENTS.has(segment);
}

const STATIC_NOT_FOUND_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="robots" content="noindex,nofollow"><title>Page not found — Daniel Milewski</title></head>' +
  '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#303cb8;color:#fff;font-family:Helvetica Neue,Arial,system-ui,sans-serif">' +
  '<main style="padding:2rem;text-align:center"><p style="margin:0;font-size:6rem;font-weight:900;line-height:1">404</p>' +
  '<p>The page you are looking for does not exist.</p>' +
  '<p><a href="/" style="color:#fff;font-weight:700;border-bottom:2px solid #f47a42;text-decoration:none">Back to home</a></p></main></body></html>';

export function staticNotFoundResponse(method: string): Response {
  return new Response(method === "HEAD" ? null : STATIC_NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Cloudflare-CDN-Cache-Control": "public, max-age=86400",
      "X-Robots-Tag": "noindex",
    },
  });
}

export function isContactPath(pathname: string): boolean {
  return pathname === "/en/contact" || pathname === "/pl/contact";
}

export function isUncacheablePath(pathname: string): boolean {
  return UNCACHEABLE_PATHS.has(pathname) || pathname.startsWith("/mcp/");
}

export function edgeCacheDirective(input: {
  pathname: string;
  method: string;
  status: number;
  hasSetCookie: boolean;
}): string | null {
  if (input.method !== "GET" && input.method !== "HEAD") {
    return null;
  }

  if (input.hasSetCookie || isUncacheablePath(input.pathname)) {
    return null;
  }

  if (isContactPath(input.pathname)) {
    return input.status === 200 ? ONE_HOUR : null;
  }

  if (input.status === 200 || input.status === 301 || input.status === 308 || input.status === 404) {
    return ONE_YEAR;
  }

  return null;
}

export function withEdgeCache(request: Request, response: Response): Response {
  const url = new URL(request.url);
  const directive = edgeCacheDirective({
    pathname: url.pathname,
    method: request.method,
    status: response.status,
    hasSetCookie: response.headers.has("set-cookie"),
  });

  if (!directive) {
    if (!isUncacheablePath(url.pathname)) {
      return response;
    }

    const cacheControl = response.headers.get("cache-control") ?? "";
    if (/no-store/i.test(cacheControl)) {
      return response;
    }

    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const headers = new Headers(response.headers);
  headers.set("Cloudflare-CDN-Cache-Control", directive);

  if (isContactPath(url.pathname)) {
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
