/**
 * Cloudflare Pages Function: /api/mc-status
 *
 * 代理 UAPI 的 Minecraft 服务器状态接口，避免把 apikey 暴露在前端。
 * 环境变量（Pages → Settings → Environment variables）：
 *   MC_API_KEY  可选。配了就用你的额度，不配则走匿名额度。
 *   MC_SERVER   可选。默认 mc.xifyun.me
 */
const UPSTREAM = 'https://uapis.cn/api/v1/game/minecraft/serverstatus';
const DEFAULT_SERVER = 'mc.xifyun.me';

function json(body, status, extraHeaders) {
  const ok = status === 200;
  return new Response(body, {
    status: status || 200,
    headers: Object.assign(
      {
        'content-type': 'application/json; charset=utf-8',
        // 成功结果缓存 15 秒，失败结果不缓存，避免把上游抖动固化下来
        'cache-control': ok ? 'public, max-age=15' : 'no-store',
        'access-control-allow-origin': '*'
      },
      extraHeaders || {}
    )
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const server = env.MC_SERVER || url.searchParams.get('server') || DEFAULT_SERVER;

  const headers = { 'user-agent': 'xifyun.me-mc-status' };
  if (env.MC_API_KEY) headers.apikey = env.MC_API_KEY;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(
      `${UPSTREAM}?server=${encodeURIComponent(server)}`,
      { headers, signal: controller.signal }
    );
    const body = await upstream.text();
    return json(body, upstream.status);
  } catch (err) {
    return json(
      JSON.stringify({ error: 'upstream_unreachable', message: String(err && err.message || err) }),
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
