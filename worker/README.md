# MC 状态采集 Worker

每 12 分钟调用一次 UAPI 的 MC 状态接口，把结果存进 Workers KV，
前端只读 KV，不再直接打上游接口。

## 当前部署状态（2026-12-09）

| 项 | 值 |
|---|---|
| Worker | `xifyun-mc-status` |
| 读取地址 | `https://api.xifyun.me/mc-status` |
| KV 命名空间 | `MC_STATUS`（id `a475cef394dc439090ace11a4678f9ad`） |
| Cron | `*/12 * * * *` |
| Secret | `MC_API_KEY`（已写入） |

如果 cron 没有按时触发，读写接口发现 `mc:latest` 超过 12 分钟时也会补采一次，
所以页面不会停在旧数据上；补采同样受月度额度保护。

## 额度说明

12 分钟一次 = 5 次/小时 = 120 次/天 ≈ **3600 次/月**，比 3500 的额度多约 100 次。
Worker 里用 `MONTHLY_BUDGET=3400` 兜底：用到 3400 次后当月不再请求，
页面继续显示最后一次数据。

想全月都不缺数据，把 cron 改成 `*/13 * * * *`（约 3323 次/月）。

## 更新部署

KV 和自定义域已经建好了，以后改代码只要重新上传脚本即可（二选一）：

- 在 Cloudflare 控制台 Workers → `xifyun-mc-status` → 编辑代码 → Deploy
- 或者本地 `wrangler deploy --config worker/wrangler.toml`（需要先 `wrangler login`）

首次部署的完整步骤（留作参考）：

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
