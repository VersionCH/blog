/* 服务器状态卡片：调用 /api/mc-status（Cloudflare Pages Function 代理 UAPI） */
(function () {
  'use strict';

  var root = document.getElementById('mc-status');
  if (!root) return;

  var endpoint = root.getAttribute('data-endpoint') || '/api/mc-status';
  var fallbackEndpoint = '/api/mc-status';
  var REFRESH_MS = 60000;
  var TIMEOUT_MS = 20000;
  var firstLoad = true;

  root.innerHTML = [
    '<div class="mc-card">',
    '  <div class="mc-head">',
    '    <img id="mc-favicon" class="mc-favicon" alt="" hidden>',
    '    <div class="mc-title">',
    '      <h3>GT: New Horizons</h3>',
    '      <p class="mc-sub">mc.xifyun.me · GTNH 2.9.2</p>',
    '    </div>',
    '    <span id="mc-pill" class="mc-pill is-loading">查询中…</span>',
    '  </div>',
    '  <dl class="mc-meta">',
    '    <div><dt>地址</dt><dd><code id="mc-addr">mc.xifyun.me</code> <button id="mc-copy" class="mc-copy" type="button">复制</button></dd></div>',
    '    <div><dt>版本</dt><dd id="mc-version">—</dd></div>',
    '    <div><dt>玩家</dt><dd id="mc-players">—</dd></div>',
    '    <div><dt>最大人数</dt><dd id="mc-max">—</dd></div>',
    '  </dl>',
    '  <p id="mc-motd" class="mc-motd"></p>',
    '  <section class="mc-online">',
    '    <h4>在线玩家 <span id="mc-count" class="mc-count"></span></h4>',
    '    <div id="mc-players-list" class="mc-players"></div>',
    '  </section>',
    '  <div class="mc-foot">',
    '    <span id="mc-updated" class="mc-updated">—</span>',
    '    <button id="mc-refresh" class="mc-btn" type="button">刷新</button>',
    '  </div>',
    '</div>',
    '<p class="mc-note">服务器状态每 12 分钟采集一次（月额度 3500 次），页面每分钟自动刷新；服务器未公开玩家列表时只显示人数。</p>'
  ].join('');

  var pill = document.getElementById('mc-pill');
  var favicon = document.getElementById('mc-favicon');
  var addr = document.getElementById('mc-addr');
  var copyBtn = document.getElementById('mc-copy');
  var versionEl = document.getElementById('mc-version');
  var playersEl = document.getElementById('mc-players');
  var maxEl = document.getElementById('mc-max');
  var motdEl = document.getElementById('mc-motd');
  var countEl = document.getElementById('mc-count');
  var listEl = document.getElementById('mc-players-list');
  var updatedEl = document.getElementById('mc-updated');
  var refreshBtn = document.getElementById('mc-refresh');

  var timer = null;
  var loading = false;
  var lastFetched = '';

  function setPill(cls, text) {
    if (!pill) return;
    pill.className = 'mc-pill ' + cls;
    pill.textContent = text;
  }

  function nowText() {
    var d = new Date();
    return d.toLocaleTimeString('zh-CN', { hour12: false });
  }

  function lastFetchedText() {
    return lastFetched ? '数据时间 ' + lastFetched : '';
  }

  function clearPlayers(text) {
    if (countEl) countEl.textContent = '';
    if (listEl) listEl.innerHTML = '<span class="mc-empty">' + text + '</span>';
  }

  function initialChip(name) {
    var ini = document.createElement('span');
    ini.className = 'mc-initial';
    ini.textContent = (name.charAt(0) || '?').toUpperCase();
    return ini;
  }

  function playerChip(player) {
    var name = String(player && player.name || '?');
    var chip = document.createElement('span');
    chip.className = 'mc-player';

    var img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.width = 22;
    img.height = 22;
    img.src = 'https://mc-heads.net/avatar/' + encodeURIComponent(name) + '/32';
    img.addEventListener('error', function () {
      if (img.parentNode) img.parentNode.replaceChild(initialChip(name), img);
    });

    var label = document.createElement('span');
    label.textContent = name;

    chip.appendChild(img);
    chip.appendChild(label);
    return chip;
  }

  function renderOnline(data) {
    var online = data && data.online === true;

    setPill(online ? 'is-online' : 'is-offline', online ? '在线' : '离线');

    if (data && data._fetched_at) {
      var fetched = new Date(data._fetched_at);
      if (!isNaN(fetched.getTime())) {
        lastFetched = fetched.toLocaleTimeString('zh-CN', { hour12: false });
      }
    }

    if (data && data.version) versionEl.textContent = String(data.version);
    if (data && typeof data.players === 'number') playersEl.textContent = String(data.players);
    if (data && typeof data.max_players === 'number') maxEl.textContent = String(data.max_players);

    if (motdEl) motdEl.textContent = data && data.motd_clean ? String(data.motd_clean).trim() : '';

    if (data && data.favicon_url && favicon) {
      favicon.src = data.favicon_url;
      favicon.hidden = false;
    }

    if (!online) {
      clearPlayers('服务器当前离线');
      return;
    }

    var list = Array.isArray(data.online_players) ? data.online_players : null;
    if (list && list.length) {
      listEl.innerHTML = '';
      for (var i = 0; i < list.length; i++) listEl.appendChild(playerChip(list[i]));
      if (countEl) countEl.textContent = '（' + list.length + '）';
    } else if (data.players > 0) {
      clearPlayers('服务器未公开在线玩家列表');
    } else {
      clearPlayers('当前没有玩家在线');
    }
  }

  function renderOffline() {
    setPill('is-offline', '离线');
    if (motdEl) motdEl.textContent = '';
    clearPlayers('服务器离线，或者地址无法解析');
  }

  function renderError(message) {
    setPill('is-error', '查询失败');
    if (motdEl) motdEl.textContent = '';
    clearPlayers(message || '状态服务暂时不可用，稍后再试');
  }

  function requestOnce(url) {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    return fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(function (res) {
        clearTimeout(timeout);
        return res;
      }, function (err) {
        clearTimeout(timeout);
        throw err;
      });
  }

  function load() {
    if (loading) return;
    loading = true;
    // 只有首次加载才显示「查询中」，后续刷新保留旧数据，避免闪烁
    if (firstLoad) setPill('is-loading', '查询中…');

    var primary = endpoint + (endpoint.indexOf('?') === -1 ? '?' : '&') + 't=' + Date.now();

    function handle(res) {
      if (res.status === 404) {
        renderOffline();
        return null;
      }
      if (res.status === 503) {
        renderError('状态数据还在采集，稍后会自动刷新');
        return null;
      }
      if (!res.ok) {
        renderError(res.status >= 500
          ? '上游接口暂时不可用（HTTP ' + res.status + '），请稍后再试'
          : '接口返回 HTTP ' + res.status);
        return null;
      }
      return res.json();
    }

    requestOnce(primary)
      .then(function (res) {
        // Worker 不可用时（未部署 / 挂了）退回 Pages Function，仍能出数据
        if (res.status >= 500 && fallbackEndpoint && fallbackEndpoint !== endpoint) {
          return requestOnce(fallbackEndpoint + '?t=' + Date.now());
        }
        if (res.status >= 500) {
          return new Promise(function (resolve) {
            setTimeout(function () { resolve(requestOnce(primary)); }, 2500);
          });
        }
        return res;
      })
      .then(handle)
      .then(function (data) {
        if (data) renderOnline(data);
      })
      .catch(function () {
        if (fallbackEndpoint && fallbackEndpoint !== endpoint) {
          return requestOnce(fallbackEndpoint + '?t=' + Date.now())
            .then(handle)
            .then(function (data) { if (data) renderOnline(data); })
            .catch(function () { renderError('无法连接状态服务'); });
        }
        renderError('无法连接状态服务');
      })
      .then(function () {
        loading = false;
        firstLoad = false;
        if (updatedEl) {
          var fetched = lastFetchedText();
          updatedEl.textContent = (fetched || ('最后更新 ' + nowText())) + ' · 每分钟刷新';
        }
      });
  }

  function copyAddress() {
    var text = (addr && addr.textContent ? addr.textContent : '').trim();
    if (!text) return;

    function done(ok) {
      if (!copyBtn) return;
      var old = '复制';
      copyBtn.textContent = ok ? '已复制' : '复制失败';
      setTimeout(function () { copyBtn.textContent = old; }, 1500);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }

    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    done(ok);
  }

  if (copyBtn) copyBtn.addEventListener('click', copyAddress);
  if (refreshBtn) refreshBtn.addEventListener('click', load);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });

  load();
  timer = setInterval(function () {
    if (!document.hidden) load();
  }, REFRESH_MS);
})();
