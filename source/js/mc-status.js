/* 服务器状态卡片：调用 /api/mc-status（Cloudflare Pages Function 代理 UAPI） */
(function () {
  'use strict';

  var root = document.getElementById('mc-status');
  if (!root) return;

  var endpoint = root.getAttribute('data-endpoint') || '/api/mc-status';
  var REFRESH_MS = 30000;
  var TIMEOUT_MS = 10000;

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

  function setPill(cls, text) {
    if (!pill) return;
    pill.className = 'mc-pill ' + cls;
    pill.textContent = text;
  }

  function nowText() {
    var d = new Date();
    return d.toLocaleTimeString('zh-CN', { hour12: false });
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

  function load() {
    if (loading) return;
    loading = true;
    setPill('is-loading', '查询中…');

    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

    fetch(endpoint + '?t=' + Date.now(), { signal: controller.signal, cache: 'no-store' })
      .then(function (res) {
        clearTimeout(timeout);
        if (res.status === 404) {
          renderOffline();
          return null;
        }
        if (!res.ok) {
          renderError('接口返回 HTTP ' + res.status);
          return null;
        }
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        renderOnline(data);
      })
      .catch(function () {
        clearTimeout(timeout);
        renderError('无法连接状态服务');
      })
      .then(function () {
        loading = false;
        if (updatedEl) updatedEl.textContent = '最后更新 ' + nowText() + ' · 每 30 秒自动刷新';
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
