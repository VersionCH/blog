---
title: 服务器状态
date: 2026-12-09 11:45:00
---

<div id="mc-status" class="mc" data-endpoint="/api/mc-status" data-server="mc.xifyun.me">
  <div class="mc-card">
    <div class="mc-head">
      <img id="mc-favicon" class="mc-favicon" alt="" hidden>
      <div class="mc-title">
        <h3>GT: New Horizons</h3>
        <p class="mc-sub">mc.xifyun.me · GTNH 2.9.2</p>
      </div>
      <span id="mc-pill" class="mc-pill is-loading">查询中…</span>
    </div>

    <dl class="mc-meta">
      <div><dt>地址</dt><dd><code id="mc-addr">mc.xifyun.me</code> <button id="mc-copy" class="mc-copy" type="button">复制</button></dd></div>
      <div><dt>版本</dt><dd id="mc-version">—</dd></div>
      <div><dt>玩家</dt><dd id="mc-players">—</dd></div>
      <div><dt>最大人数</dt><dd id="mc-max">—</dd></div>
    </dl>

    <p id="mc-motd" class="mc-motd"></p>

    <section class="mc-online">
      <h4>在线玩家 <span id="mc-count" class="mc-count"></span></h4>
      <div id="mc-players-list" class="mc-players"></div>
    </section>

    <div class="mc-foot">
      <span id="mc-updated" class="mc-updated">—</span>
      <button id="mc-refresh" class="mc-btn" type="button">刷新</button>
    </div>
  </div>
  <p class="mc-note">数据来自第三方查询接口，每 30 秒自动刷新一次；服务器未公开玩家列表时只显示人数。</p>
</div>

<link rel="stylesheet" href="/css/mc-status.css">
<script src="/js/mc-status.js" defer></script>
