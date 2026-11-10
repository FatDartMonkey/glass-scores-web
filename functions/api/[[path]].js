/**
 * Cloudflare Pages proxy for the Scores and Streams API.
 *
 * Keep the Node.js application on Render. This function forwards same-origin
 * /api/* requests to Render so the browser, PWA, authentication cookies and
 * casting flows continue to use the Pages hostname.
 *
 * Configure RENDER_ORIGIN in Cloudflare Pages settings. The fallback is the
 * existing production Render service.
 */
const DEFAULT_RENDER_ORIGIN = 'https://scores-and-streams.onrender.com';

export async function onRequest(context) {
  const { request, env } = context;
  const renderOrigin = String(env.RENDER_ORIGIN || DEFAULT_RENDER_ORIGIN).replace(/\/+$/, '');

  let backend;
  try {
    backend = new URL(renderOrigin);
  } catch {
    return new Response(JSON.stringify({
      ok: false,
      error: 'The API proxy is not configured with a valid RENDER_ORIGIN.'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  if (backend.protocol !== 'https:' || backend.username || backend.password) {
    return new Response(JSON.stringify({
      ok: false,
      error: 'RENDER_ORIGIN must be a valid HTTPS origin.'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  const publicUrl = new URL(request.url);
  const upstreamUrl = new URL(publicUrl.pathname + publicUrl.search, backend.origin);
  const headers = new Headers(request.headers);

  // The Render service is the upstream host, but the app's browser-facing
  // origin remains Cloudflare Pages. Cast session creation validates Origin
  // against Host, so present the Render origin upstream and rewrite generated
  // relay URLs back to the public Pages origin in the response.
  if (publicUrl.pathname === '/api/cast/session') {
    headers.set('Origin', backend.origin);
  }
  headers.delete('host');
  headers.delete('content-length');

  let upstreamRequest;
  try {
    upstreamRequest = new Request(upstreamUrl.toString(), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual'
    });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Could not prepare the API request.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstreamRequest);
  } catch {
    return new Response(JSON.stringify({
      ok: false,
      error: 'The Scores and Streams backend is temporarily unavailable.'
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete('content-length');
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('transfer-encoding');
  responseHeaders.delete('connection');
  responseHeaders.set('Cache-Control', 'no-store');

  const contentType = responseHeaders.get('content-type') || '';
  const shouldRewrite = /(?:json|javascript|text|mpegurl|vnd\.apple\.mpegurl)/i.test(contentType);

  if (!shouldRewrite || !upstreamResponse.body) {
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
  }

  let body = await upstreamResponse.text();
  // Cast relay URLs and playlist resource URLs are created by the Render
  // process. Keep them same-origin so receivers and browsers call Pages.
  body = body.split(backend.origin).join(publicUrl.origin);

  return new Response(body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders
  });
}
