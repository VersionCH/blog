/**
 * Cloudflare Worker：定时采集 GTNH 服务器状态并存入 KV
 *
 * - cron：每 12 分钟一次（见 wrangler.toml）
 * - 写入：mc:latest（最新结果）、mc:usage:YYYY-MM（本月已用次数）
 * - 读取：GET https://api.xifyun.me/mc-status
 *
 * 变量 / 密钥：
 *   MC_API_KEY       UAPI 的 apikey（wrangler secret put MC_API_KEY）
 *   MC_SERVER        服务器地址，默认 mc.xifyun.me
 *   MONTHLY_BUDGET   每月最多查询次数，默认 3400（额度 3500，留余量）
 */
const UPSTREAM = 'https://uapis.cn/api/v1/game/minecraft/serverstatus';
const KEY_LATEST = 'mc:latest';

function monthKey(d) {
  const date = d || new Date();
  return `mc:usage:${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function json(body, status, extra) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign(
      {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'cache-control': 'no-store'
      },
      extra || {}
    )
  });
}

async function collect(env) {
  const server = env.MC_SERVER || 'mc.xifyun.me';
  const headers = { 'user-agent': 'xifyun.me-mc-status' };
  if (env.MC_API_KEY) headers.apikey = env.MC_API_KEY;

  const res = await fetch(`${UPSTREAM}?server=${encodeURIComponent(server)}`, {
    headers,
    cf: { cacheTtl: 0 }
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`upstream ${res.status}: ${text.slice(0, 200)}`);

  const data = JSON.parse(text);
  data._fetched_at = new Date().toISOString();
  data._server = server;
  return data;
}

export default {
  async scheduled(event, env, ctx) {
    const cacheSeconds = parseInt(env.CACHE_SECONDS || '300', 10);
    const budget = parseInt(env.MONTHLY_BUDGET || '3400', 10);
    const usageKey = monthKey();

    const used = parseInt((await env.MC_STATUS.get(usageKey)) || '0', 10);
    if (used >= budget) {
      ctx.waitUntil(
        env.MC_STATUS.put(
          'mc:last_error',
          JSON.stringify({ error: 'budget_exhausted', used, budget, at: new Date().toISOString() }),
          { expirationTtl: 86400 }
        )
      );
      return;
    }

    try {
      const data = await collect(env);
      await env.MC_STATUS.put(KEY_LATEST, JSON.stringify(data), {
        expirationTtl: Math.max(cacheSeconds * 4, 3600)
      });
      await env.MC_STATUS.put(usageKey, String(used + 1));
    } catch (err) {
      await env.MC_STATUS.put(
        'mc:last_error',
        JSON.stringify({
          error: String((err && err.message) || err),
          at: new Date().toISOString(),
          used
        }),
        { expirationTtl: 86400 }
      );
    }
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, OPTIONS',
          'access-control-max-age': '86400'
        }
      });
    }

    if (url.pathname !== '/mc-status' && url.pathname !== '/mc-status/') {
      return json({ error: 'not_found' }, 404);
    }

    const latest = await env.MC_STATUS.get(KEY_LATEST);
    if (!latest) {
      return json(
        { error: 'not_ready', message: '首次采集还没完成，请稍后再试' },
        503,
        { 'cache-control': 'no-store' }
      );
    }

    const cacheSeconds = parseInt(env.CACHE_SECONDS || '300', 10);
    return new Response(latest, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'cache-control': `public, max-age=${cacheSeconds}`
      }
    });
  }
};
