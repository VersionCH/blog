# MC 状态采集 Worker

每 12 分钟调用一次 UAPI 的 MC 状态接口，把结果存进 Workers KV，
前端只读 KV，不再直接打上游接口。

- 读取地址：`https://api.xifyun.me/mc-status`
- Cron：`*/12 * * * *`（见 `wrangler.toml`）
- 存储：KV 命名空间 `MC_STATUS`
  - `mc:latest` 最新一次成功的状态（含 `_fetched_at`）
  - `mc:usage:YYYY-MM` 当月已用次数
  - `mc:last_error` 最近一次失败原因（24h 过期）

## 额度说明

12 分钟一次 = 5 次/小时 = 120 次/天 ≈ **3600 次/月**，比 3500 的额度多约 100 次。
所以 Worker 里用 `MONTHLY_BUDGET=3400` 兜底：用到 3400 次后当月不再请求，
页面显示最后一次采集的数据（约月末最后 1~2 天）。

想全月都不缺数据，把 `wrangler.toml` 里的 cron 改成 `*/13 * * * *`（约 3323 次/月），
并同步调整页面上的说明文字。

## 部署步骤

```powershell
# 1. 安装并登录
npm install -g wrangler
wrangler login

# 2. 建 KV 命名空间，把返回的 id 填进 wrangler.toml 的 id 字段
wrangler kv namespace create MC_STATUS --config worker/wrangler.toml

# 3. 写入 API Key（不会出现在代码和仓库里）
wrangler secret put MC_API_KEY --config worker/wrangler.toml

# 4. 部署（会顺带创建 api.xifyun.me 的 DNS 记录和证书）
wrangler deploy --config worker/wrangler.toml
```

部署完成后再触发一次采集，不用等 12 分钟：

```powershell
wrangler deploy --config worker/wrangler.toml
# 或者在 Cloudflare 控制台 Workers → xifyun-mc-status → Triggers 里点 Run
```

第一次 cron 执行前，`https://api.xifyun.me/mc-status` 会返回 `503 {"error":"not_ready"}`，
这是正常的。

## 数据格式

```json
{
  "online": true,
  "players": 0,
  "max_players": 20,
  "version": "1.7.10",
  "motd_clean": "GT:New Horizons 2.9.2",
  "online_players": [{ "name": "Steve", "uuid": "..." }],
  "_fetched_at": "2026-12-09T04:00:00.000Z",
  "_server": "mc.xifyun.me"
}
```

前端 `/status/` 页面读的就是这份数据，每分钟刷新一次展示。
