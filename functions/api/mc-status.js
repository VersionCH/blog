/**
 * Cloudflare Pages Function: /api/mc-status
 *
 * 代理 UAPI 的 Minecraft 服务器状态接口，避免把 apikey 暴露在前端。
 * 环境变量（Pages → Settings → Environment variables）：
 *   MC_API_KEY  可选。配了就用你的额度，不配则走匿名额度。
 *   MC_SERVER   可选。默认 mc.xifyun.me
 *
 * 上游接口通常要 4-6 秒，这里用 Cache API 缓存 20 秒，页面刷新时基本直接命中。
 */
const UPSTREAM = 'https://uapis.cn/api/v1/game/minecraft/serverstatus';
const DEFAULT_SERVER = 'mc.xifyun.me';
const CACHE_TTL = 20;
const TIMEOUT_MS = 12000;

function jsonResponse(body, status) {
  return new Response(body, {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 200 ? 'public, max-age=10' : 'no-store',
      'access-control-allow-origin': '*'
    }
  });
}

export async function onRequestGet(context) {
  const { request, env, waitUntil } = context;
  const url = new URL(request.url);
  const server = env.MC_SERVER || url.searchParams.get('server') || DEFAULT_SERVER;

  const cache = caches.default;
  const cacheUrl = new URL('https://xifyun.me/__mc-status-cache');
  cacheUrl.searchParams.set('server', server);
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });

  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const headers = { 'user-agent': 'xifyun.me-mc-status' };
  if (env.MC_API_KEY) headers.apikey = env.MC_API_KEY;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const upstream = await fetch(
      `${UPSTREAM}?server=${encodeURIComponent(server)}`,
      { headers, signal: controller.signal }
    );
    const body = await upstream.text();

    if (upstream.status === 200) {
      const cacheable = new Response(body, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': `s-maxage=${CACHE_TTL}`,
          'access-control-allow-origin': '*'
        }
      });
      waitUntil(cache.put(cacheKey, cacheable));
    }

    return jsonResponse(body, upstream.status);
  } catch (err) {
    return jsonResponse(
      JSON.stringify({
        error: 'upstream_unreachable',
        message: String((err && err.message) || err)
      }),
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
