# 部署说明：Cloudflare Pages + R2

站点 `https://xifyun.me`（Hexo 静态博客）由 Cloudflare Pages 托管；MC 地图体积 1 GB+，
单独放在 Cloudflare R2，通过子域 `map.xifyun.me` 提供，`/mc` 做 301 跳转。

---

## 1. 博客 → Cloudflare Pages

在 Cloudflare 控制台 **Workers & Pages → Create → Pages → Connect to Git**，选择仓库
`VersionCH/blog`，分支 `main`，构建设置：

| 项 | 值 |
|---|---|
| Framework preset | Hexo |
| Build command | `npm run build` |
| Build output directory | `public` |
| 环境变量 | `NODE_VERSION=22`（Hexo 8 要求 Node ≥ 20.19） |

然后在 **Custom domains** 里绑定 `xifyun.me`。绑定后 Cloudflare 会自动在 DNS 里写入
（被代理的）记录，证书几分钟内生效。

之后 `git push` 到 `main` 就会自动构建发布，无需再本地 `hexo deploy`。

### www 重定向

`www.xifyun.me` 目前没有解析记录。补一条被代理的 DNS 记录（如 CNAME 到 `xifyun.me`），
再用 **Rules → Redirect Rules** 加一条：

```
当主机名等于 www.xifyun.me 时，301 到 https://xifyun.me/ 并保留路径与查询串
```

---

## 2. MC 地图 → Cloudflare R2

地图源文件在仓库外的本地目录 `map-site/`（已被 `.gitignore` 忽略，不会进 Git）：

```
map-site/
├── index.html
├── map.js
├── preview.png
├── overview.png     # 398 MB，建议压缩或裁剪
└── tiles/           # 18k+ 张地图瓦片
```

### 2.1 建桶

1. 控制台 **R2 object storage → Create bucket**
2. 名称 `xifyun-mc-map`，Location 选 **Automatic**，Storage class **Standard**
3. Create

桶名、区域之后都能改，但自定义域名一旦绑定，改桶名会导致域名要重新绑。

### 2.2 绑定自定义域名（让 `map.xifyun.me` 指向桶）

1. 进入桶 → **Settings → Custom Domains → Add**
2. 填 `map.xifyun.me` → **Continue**
3. 页面会列出将要自动添加的 CNAME 记录，确认无误 → **Connect Domain**
4. 等状态从 `Initializing` 变成 `Active`（一般 1–5 分钟）。卡住就点域名右侧 `...` → **Retry connection**
5. 验证：浏览器打开 `https://map.xifyun.me/index.html`

前提是 `xifyun.me` 这个 zone 和 R2 桶在**同一个 Cloudflare 账号**下；证书由 Cloudflare 自动签发。
另外**不要**用 `r2.dev` 开发域名做生产：它被限速，也不支持缓存/WAF 规则。

> R2 公共桶不做目录索引：`https://map.xifyun.me/` 会 404，必须带具体对象名。
> 所以站点的 `/mc` 直接跳到 `/index.html`。想要干净的根路径，
> 可以后面在 `map.xifyun.me/*` 上挂一个读 R2 的 Worker 做 rewrite。

### 2.3 建上传用的 API Token

1. **R2 → Manage R2 API Tokens → Create API token**
2. Name 填 `map-upload`；Permissions 选 **Object Read & Write**
3. **Specify bucket** 选 `xifyun-mc-map`（不要给整个账号的 Admin 权限）
4. TTL 按需（长期上传就选永久），Create
5. 立刻复制 **Access Key ID** 和 **Secret Access Key**——Secret 只显示一次

再记下 **Account ID**（R2 概览页右侧，或控制台 URL 里的 32 位串）。
S3 端点形如 `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`。

### 2.4 配置 rclone（一次）

```powershell
winget install Rclone.Rclone     # 没装的话；装完重开终端

rclone config create r2 s3 provider=Cloudflare `
  access_key_id=<ACCESS_KEY_ID> `
  secret_access_key=<SECRET_ACCESS_KEY> `
  endpoint=https://<ACCOUNT_ID>.r2.cloudflarestorage.com `
  acl=private `
  region=auto

rclone lsd r2:                   # 能列桶就说明凭证/端点没问题
```

### 2.5 上传

```powershell
# 直接同步：map-site 的内容会落在桶根目录（index.html 对应 map.xifyun.me/index.html）
rclone sync X:\v\map-site r2:xifyun-mc-map `
  --progress --transfers 32 --checkers 32 `
  --s3-chunk-size 32M --s3-upload-cutoff 32M

# 或使用仓库里的封装脚本
pwsh -File X:\v\tools\upload-map.ps1
```

上传完核对：`rclone size r2:xifyun-mc-map` 应该接近 **18,924 个对象 / 1.08 GiB**。

> 不要用 `wrangler r2 object put` 传这片地图：它一次只传一个对象，1.8 万个文件不现实。
> 398 MB 的 `overview.png` 超过 200 MiB 默认分片阈值，rclone 会自动走 multipart 上传。

### 2.6 缓存规则

R2 自定义域默认只缓存常见后缀（`.png`、`.js`、`.css` 等在内），瓦片本来就会命中缓存，
只是 TTL 偏短。建议在 **Caching → Cache Rules** 加两条：

| 匹配 | 策略 |
|---|---|
| `hostname eq map.xifyun.me` 且 `URI Path starts with /tiles/` | Cache eligibility: Eligible；Edge TTL 覆盖为 **1 个月**；Browser TTL **1 天** |
| `hostname eq map.xifyun.me` 且 `URI Path in {/index.html, /map.js}` | 绕过缓存或 Edge TTL **5 分钟**，方便更新地图后立刻生效 |

### 2.7 CORS

`/mc` 是 301 跳到 `map.xifyun.me`，页面和瓦片同源，**不需要配 CORS**。
只有当你把地图用 iframe/脚本嵌到别的域名下，才需要在桶 **Settings → CORS Policy** 放行来源。

### 2.8 验收

```powershell
curl.exe -I https://map.xifyun.me/index.html          # 期望 200，content-type: text/html
curl.exe -I https://map.xifyun.me/tiles/2/-22_-11.png # 期望 200，image/png
```

然后打开 `https://xifyun.me/mc`，确认 301 到地图且能拖动、缩放、加载瓦片。

### 2.9 常见报错

| 现象 | 原因 |
|---|---|
| `404 Object not found` | 域名还没 Active；或对象 key 不在桶根（比如误传成 `mc/index.html`）；或桶选错 |
| `403 Forbidden` | 用的是 `r2.dev` 但没开 Public access；生产场景应走自定义域 |
| 证书/连接错误 | 自定义域仍在 Initializing，或 zone 被 hold 住（Enterprise 才有） |
| 地图能开但没有瓦片 | 上传时目录层级不对（应是 `tiles/...` 直接位于桶根），或缓存规则写成了 404 |

---

## 3. `/mc` 跳转

`scripts/redirects.js` 在 `hexo generate` 之后写出 `public/_redirects`：

```
/mc      https://map.xifyun.me/index.html  301
/mc/*    https://map.xifyun.me/:splat      301
```

Cloudflare Pages 会自动识别输出目录里的 `_redirects`，所以菜单里的 `MC私服: /mc`
在小屏/桌面都能正确跳到地图。

注意：`hexo server` 本地预览时 `_redirects` 不生效，`/mc` 会 404，这是预期行为。

---

## 4. 检查清单

- [ ] Pages 项目已连仓库，`main` 推送能自动构建成功
- [ ] `xifyun.me`、`www.xifyun.me` 都能打开，后者 301 到主域
- [ ] `https://map.xifyun.me/index.html` 能加载地图与瓦片
- [ ] 站点导航「MC私服」跳到地图
- [ ] `overview.png` 压缩后再上传（398 MB 对访客不友好）

---

## 5. MC 服务器状态页（GTNH）

`/status/` 页面通过 Cloudflare Pages Function `functions/api/mc-status.js` 代理
UAPI 的 `game/minecraft/serverstatus` 接口，前端不接触 apikey。

Pages 项目 → **Settings → Environment variables** 可配置：

| 变量 | 必填 | 说明 |
|---|---|---|
| `MC_API_KEY` | 否 | UAPI 的 apikey。不配也能查（走匿名额度），配了用你的额度 |
| `MC_SERVER` | 否 | 服务器地址，默认 `mc.xifyun.me` |

改完环境变量需要重新部署一次才生效。接口返回缓存 15 秒，页面每 30 秒刷新一次。

---

## 6. 状态采集 Worker（每 12 分钟）

`/status/` 页面的数据不再实时查接口，而是由 `worker/` 下的 Cloudflare Worker
每 12 分钟采集一次、存进 KV，页面读 `https://api.xifyun.me/mc-status`。

- 部署步骤和额度说明见 [`worker/README.md`](worker/README.md)
- 12 分钟 ≈ 3600 次/月，额度 3500，Worker 里用 `MONTHLY_BUDGET=3400` 自动封顶
- Worker 未部署时，前端会自动退回 Pages Function `/api/mc-status` 实时查询（仅兜底）
