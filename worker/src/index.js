/**
 * Cloudflare Worker：采集 GTNH 服务器状态并存入 KV
 *
 * - cron：每 12 分钟一次（见 wrangler.toml）
 * - 兜底：读写接口发现数据超过 12 分钟时，顺手补采一次（所以 cron 没跑也不会僵死）
 * - 存储：mc:latest 最新状态、mc:usage:YYYY-MM 当月已用次数、mc:last_error 最近失败
 *
 * 变量 / 密钥：
 *   MC_API_KEY       UAPI 的 apikey
 *   MC_SERVER        服务器地址，默认 mc.xifyun.me
 *   MONTHLY_BUDGET   每月最多查询次数，默认 3400（额度 3500，留余量）
 *   CACHE_SECONDS    响应缓存秒数，默认 300
 */
const UPSTREAM = 'https://uapis.cn/api/v1/game/minecraft/serverstatus';
const KEY_LATEST = 'mc:latest';
const KEY_ERROR = 'mc:last_error';
const QUERY_INTERVAL_MS = 12 * 60 * 1000;

// 只允许本站页面调用；直接访问、curl、其他站点都会被拒
const ALLOWED_ORIGINS = ['https://xifyun.me', 'https://www.xifyun.me'];

function isSameSite(request) {
  const origin = request.headers.get('Origin') || '';
  const referer = request.headers.get('Referer') || '';
  return ALLOWED_ORIGINS.some(
    (o) => origin === o || referer === o || referer.startsWith(o + '/')
  );
}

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
        'x-robots-tag': 'noindex',
        'cache-control': 'no-store'
      },
      extra || {}
    )
  });
}

async function fetchUpstream(env) {
  const server = env.MC_SERVER || 'mc.xifyun.me';
  const headers = { 'user-agent': 'xifyun.me-mc-status' };
  if (env.MC_API_KEY) headers.apikey = env.MC_API_KEY;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${UPSTREAM}?server=${encodeURIComponent(server)}`, {
      headers,
      signal: controller.signal,
      cf: { cacheTtl: 0 }
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`upstream ${res.status}: ${text.slice(0, 200)}`);

    const data = JSON.parse(text);
    data._fetched_at = new Date().toISOString();
    data._server = server;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** 采集 + 写库，带月度额度保护。返回 { data } 或 { skipped, used, budget } */
async function collectAndStore(env) {
  const budget = parseInt(env.MONTHLY_BUDGET || '3400', 10);
  const usageKey = monthKey();
  const used = parseInt((await env.MC_STATUS.get(usageKey)) || '0', 10);

  if (used >= budget) return { skipped: true, used, budget };

  const data = await fetchUpstream(env);
  await env.MC_STATUS.put(KEY_LATEST, JSON.stringify(data), { expirationTtl: 86400 });
  await env.MC_STATUS.put(usageKey, String(used + 1));
  return { data, used: used + 1 };
}

export default {
  async scheduled(event, env, ctx) {
    try {
      const result = await collectAndStore(env);
      if (result.skipped) {
        ctx.waitUntil(
          env.MC_STATUS.put(
            KEY_ERROR,
            JSON.stringify({
              error: 'budget_exhausted',
              used: result.used,
              budget: result.budget,
              at: new Date().toISOString()
            }),
            { expirationTtl: 86400 }
          )
        );
      }
    } catch (err) {
      ctx.waitUntil(
        env.MC_STATUS.put(
          KEY_ERROR,
          JSON.stringify({ error: String((err && err.message) || err), at: new Date().toISOString() }),
          { expirationTtl: 86400 }
        )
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

    if (!isSameSite(request)) {
      return json(
        { error: 'forbidden', message: 'This endpoint is only available from xifyun.me' },
        403,
        { 'x-robots-tag': 'noindex' }
      );
    }

    const latest = await env.MC_STATUS.get(KEY_LATEST);
    let data = null;
    if (latest) {
      try { data = JSON.parse(latest); } catch (e) { data = null; }
    }

    // 超过 12 分钟就补采一次；cron 正常时基本不会走到这里
    const fetchedAt = data && data._fetched_at ? Date.parse(data._fetched_at) : 0;
    const stale = !data || !fetchedAt || Date.now() - fetchedAt > QUERY_INTERVAL_MS;

    if (stale) {
      try {
        const result = await collectAndStore(env);
        if (result.data) data = result.data;
      } catch (err) {
        if (!data) {
          return json(
            {
              error: 'not_ready',
              message: '首次采集还没完成，请稍后再试',
              detail: String((err && err.message) || err)
            },
            503
          );
        }
        // 有旧数据就继续用，页面会显示采集时间
      }
    }

    const cacheSeconds = parseInt(env.CACHE_SECONDS || '300', 10);
    return json(data, 200, { 'cache-control': `public, max-age=${cacheSeconds}` });
  }
};
