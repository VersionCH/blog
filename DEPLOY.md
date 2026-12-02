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

### 2.1 建桶并公开

1. **R2 → Create bucket**，名称 `xifyun-mc-map`，区域选 Auto。
2. 进入桶 **Settings → Custom Domains → Add**，填 `map.xifyun.me`，确认自动添加的 DNS 记录。
3. 状态从 `Initializing` 变成 `Active` 后，`https://map.xifyun.me/index.html` 就能访问。

> R2 公共桶不做目录索引：访问 `https://map.xifyun.me/` 会返回 404。
> 所以 `/mc` 直接跳到 `/index.html`；如果以后想要干净的根路径，
> 再在 `map.xifyun.me/*` 上挂一个读 R2 的 Worker 做 `index.html`  rewrite。

### 2.2 上传（18k 文件，用 rclone 的 S3 接口）

先在 **R2 → Manage R2 API Tokens** 建一个有 Object Read & Write 权限的 Token，记下
Access Key ID / Secret Access Key 和 Account ID。

```powershell
# 一次性配置远端（Windows）
rclone config create r2 s3 provider=Cloudflare `
  access_key_id=<ACCESS_KEY_ID> `
  secret_access_key=<SECRET_ACCESS_KEY> `
  endpoint=https://<ACCOUNT_ID>.r2.cloudflarestorage.com

# 同步（首次约 1 GB，之后只传变化的文件）
rclone sync X:\v\map-site r2:xifyun-mc-map --progress --transfers 32 --checkers 32
```

> 也可以用 `wrangler r2 object put`，但它一次只传一个对象，18k 文件不现实。

### 2.3 缓存

R2 自定义域默认只缓存部分文件类型。建议在 **Caching → Cache Rules** 对
`map.xifyun.me/tiles/*` 设置 Cache Everything、Edge TTL 30 天；`index.html`、`map.js`
用短 TTL 或 `no-cache`，方便改完地图立刻生效。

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
