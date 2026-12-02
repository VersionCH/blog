/*!
 * 构建后生成 Cloudflare Pages 的 _redirects 文件。
 *
 * /mc 指向独立托管的 MC 地图（Cloudflare R2 + 自定义域）。
 * R2 公共桶不做目录索引，根路径会 404，所以直接跳到 /index.html。
 *
 * 注意：CI 上是干净克隆，public 目录此时可能还没创建，必须先建目录。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const MAP_ORIGIN = 'https://map.xifyun.me';

hexo.extend.filter.register('after_generate', () => {
  const rules = [
    `/mc/     ${MAP_ORIGIN}/index.html  301`,
    `/mc      ${MAP_ORIGIN}/index.html  301`,
    `/mc/*    ${MAP_ORIGIN}/:splat      301`
  ];

  fs.mkdirSync(hexo.public_dir, { recursive: true });
  fs.writeFileSync(path.join(hexo.public_dir, '_redirects'), rules.join('\n') + '\n');
});
