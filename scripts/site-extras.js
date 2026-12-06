/*!
 * 站点级定制：
 * 1) 自定义 404 页（替换主题自带的背景图版本，未找到地址时自动回首页）
 * 2) 把文章底部默认的版权声明换成 CC BY-NC-SA 4.0 许可说明
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_COPYRIGHT =
  '本博客所有文章除特别声明外，著作权归作者所有。转载请注明出处！';

const LICENSE_TEXT =
  '本站文章采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh" ' +
  'target="_blank" rel="noopener">CC BY-NC-SA 4.0</a> 许可：署名、非商业性使用、相同方式共享。' +
  '转载请注明作者与原文链接。';

const COPYRIGHT_BLOCK =
  /(<ul class="post-copyright">\s*<li>)([\s\S]*?)(<\/li>)/;

const COPYRIGHT_HTML =
  '<i class="ri-copyright-line"></i>\n' +
  '<strong>版权声明：</strong>\n' +
  LICENSE_TEXT;

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>404 - 页面未找到 | XIFYUN BLOG</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta http-equiv="refresh" content="1;url=/">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{min-height:100vh;display:flex;align-items:center;justify-content:center;
      background:#14161a;color:#e6e6e6;
      font:16px/1.7 "Helvetica Neue",Helvetica,"PingFang SC","Microsoft YaHei",Arial,sans-serif}
    .wrap{text-align:center;padding:2rem}
    .code{font-size:6rem;font-weight:700;line-height:1;color:#6cb6ff;letter-spacing:-.02em}
    .msg{margin:1.2rem 0 .6rem;font-size:1.6rem;font-weight:600}
    .desc{color:#9aa4b2;font-size:.95rem}
    a.btn{display:inline-block;margin-top:1.8rem;padding:.7rem 1.6rem;border-radius:.6rem;
      background:rgba(108,182,255,.12);border:1px solid rgba(108,182,255,.4);color:#6cb6ff;
      text-decoration:none;transition:.2s}
    a.btn:hover{background:rgba(108,182,255,.2)}
    footer{position:fixed;left:0;right:0;bottom:0;padding:1rem;text-align:center;
      font-size:.8rem;color:#5c6470}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="code">404</div>
    <p class="msg">页面未找到</p>
    <p class="desc">你访问的地址不存在或已被移动，正在返回首页…</p>
    <a class="btn" href="/">立即返回首页</a>
  </div>
  <footer>&copy; 2026 XIFYUN</footer>
  <script>setTimeout(function () { location.replace('/'); }, 1200);</script>
</body>
</html>
`;

hexo.extend.filter.register('after_render:html', (str) => {
  if (typeof str !== 'string') return str;
  if (str.includes('Copyrights &copy;')) {
    str = str.split('Copyrights &copy;').join('版权所有 &copy;');
  }
  if (str.includes(DEFAULT_COPYRIGHT)) {
    return str.split(DEFAULT_COPYRIGHT).join(LICENSE_TEXT);
  }
  if (COPYRIGHT_BLOCK.test(str)) {
    return str.replace(COPYRIGHT_BLOCK, (_m, open, _body, close) => open + COPYRIGHT_HTML + close);
  }
  return str;
});

function writeNotFoundPage() {
  fs.mkdirSync(hexo.public_dir, { recursive: true });
  fs.writeFileSync(path.join(hexo.public_dir, '404.html'), NOT_FOUND_HTML);
}

// 主题自带 source/404.html（带背景图、页脚署名 Kaleid Scoper），
// Hexo 8 会把它注册成同名的 route，落盘时间可能晚于 after_generate，
// 因此这里同时覆盖 route 和磁盘文件，确保最终产物是我们这份。
hexo.extend.filter.register('after_generate', () => {
  hexo.route.set('404.html', NOT_FOUND_HTML);
  writeNotFoundPage();
});

hexo.extend.filter.register('before_exit', writeNotFoundPage);
