/* =====================================================================
   systems/infinitySite.client.js — سكربت صفحة زعيم ∞ (يعمل بالمتصفح)
   يُحقن من infinitySite.js ويستبدل متغيرات القالب (الكود / CSRF / البيانات)
   • المسرح بتصميم المرحلة 3 + 9 زعماء بأنميشن ضربات (slash/beam/rain/shock/vortex/bolt/pillars/orbs/blackout)
   • تحوّلات (tf_*) لكل زعيم + tf_final (انهيار اللانهاية) للتحول الثاني
   ===================================================================== */
(function () {
'use strict';
var CODE = __CODE__, CSRF = __CSRF__, D = __DATA__;
var S = D.state, SHOP = D.shop, EV = D.evolve, TEAM = D.team, TOK = D.tokens || { revive: 0, rush: 0 };

function $(s) { return document.querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fm(n) { return Number(n || 0).toLocaleString('en-US'); }
function sl(t) { return new Promise(function (r) { setTimeout(r, t); }); }
function R(a, b) { return a + Math.random() * (b - a); }
function cssUrl(u) { return u ? 'url("' + String(u).replace(/["\\\n]/g, function (c) { return encodeURIComponent(c); }) + '")' : 'none'; }

var tt = 0;
function toast(m, k) { var t = $('#toast'); t.textContent = m; t.className = 'toast on ' + (k || ''); clearTimeout(tt); tt = setTimeout(function () { t.className = 'toast'; }, 2600); }

function api(method, url, body) {
    var o = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (method === 'POST') o.body = JSON.stringify(Object.assign({ csrf: CSRF }, body || {}));
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return { ok: false, message: 'خطأ بالخادم' }; }); })
        .catch(function () { return { ok: false, message: 'تعذر الاتصال' }; });
}

/* ───────── تبويبات ───────── */
var TABS = { tb: 'pb', tt: 'pt', te: 'pe', ts: 'ps' };
function tab(id) {
    Object.keys(TABS).forEach(function (k) { $('#' + k).classList.toggle('on', k === id); $('#' + TABS[k]).hidden = k !== id; });
    if (id === 'ts') loadShop();
    if (id === 'te') loadEvolve();
}
Object.keys(TABS).forEach(function (k) { $('#' + k).onclick = function () { tab(k); }; });

/* ═══════════════════════ المسرح ═══════════════════════ */
var G, W, boss, fxc, ctx, bgc, bctx, w = 0, h = 0, FX = [], P = [], stars = [], mountedId = null, raf = 0;
var busy = false, playedStage = 0, lastEv = 0, cdUntil = 0, serverSkew = 0;

function mountStage(b) {
    mountedId = b.id; teamKey = ''; introDone = false;
    var host = $('#stagehost');
    host.innerHTML =
        '<div id="stage" style="--c:' + esc(b.color) + ';--flt:' + esc(b.filter) + ';--img:' + cssUrl(b.image).replace(/"/g, '&quot;') + '">' +
        '<canvas id="bgc"></canvas><div class="floor"></div>' +
        '<div id="world"><div id="boss"><div class="fl"><div class="ghost"></div><div class="ring b"></div>' +
        '<div class="bcard">' + (b.image ? '<i></i>' : '<b>∞</b>') + '</div><div class="ring"></div><div class="inf">∞</div></div></div></div>' +
        '<canvas id="fxc"></canvas><div id="flash"></div><div id="title"></div>' +
        '<div class="hpb"><div class="row"><span>♾️ ' + esc(b.name) + '</span><span id="hpt"></span></div><div class="bar"><i id="hpi"></i></div></div>' +
        '<div id="phs"></div><div id="team"></div>' +
        '<div id="bt"><button id="btn-join" hidden>🚪 انضم للقتال</button><button id="btn-atk" hidden><span class="cd" id="cd"></span>⚔️ هجوم</button><button id="btn-rush" class="sm" hidden>⚡ <span id="rn"></span></button></div>' +
        '</div>';
    G = $('#stage'); W = $('#world'); boss = $('#boss'); fxc = $('#fxc'); bgc = $('#bgc');
    ctx = fxc.getContext('2d'); bctx = bgc.getContext('2d');
    FX = []; P = []; stars = [];
    for (var i = 0; i < 60; i++) stars.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + .3, s: Math.random() * .0006 + .0002 });
    resize(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    $('#btn-join').onclick = doJoin;
    $('#btn-atk').onclick = function () { doAttack(false); };
    $('#btn-rush').onclick = function () { doAttack(true); };
    setStage(S.boss ? S.boss.stage : 0, true);
}
function resize() { if (!G) return; w = fxc.width = bgc.width = G.clientWidth; h = fxc.height = bgc.height = G.clientHeight; }
addEventListener('resize', resize);

function setStage(n, silent) {
    boss.className = 's' + n;
    var fl = boss.querySelector('.fl');
    if (n >= 2 && !fl.querySelector('.aura')) {
        var a = document.createElement('div'); a.className = 'aura';
        for (var i = 0; i < 12; i++) { var u = document.createElement('u'); u.style.setProperty('--i', i); a.appendChild(u); }
        fl.appendChild(a);
    }
    playedStage = Math.max(playedStage, n);
}

/* ───────── محرك التأثيرات ───────── */
function fx(d, f) { return new Promise(function (r) { FX.push({ t: performance.now(), d: d, f: f, r: r }); }); }
function burst(p, c, n, s) { for (var i = 0; i < n; i++) { var a = R(0, 7), v = R(1, s || 9); P.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c: c }); } }
function loop(now) {
    if (!G || !document.body.contains(G)) return;
    bctx.fillStyle = '#05010c'; bctx.fillRect(0, 0, w, h);
    for (var i = 0; i < stars.length; i++) { var s = stars[i]; s.y -= s.s; if (s.y < 0) s.y = 1; bctx.globalAlpha = .35 + .35 * Math.sin(now / 400 + i); bctx.fillStyle = '#fff'; bctx.beginPath(); bctx.arc(s.x * w, s.y * h, s.r, 0, 6.3); bctx.fill(); }
    bctx.globalAlpha = 1;
    if (boss) { var bm = mid(boss), bc = bossColor(), tt = now / 1000; bctx.save(); bctx.translate(bm.x, bm.y); bctx.strokeStyle = bc + '66'; bctx.lineWidth = 1.5;
        for (var kk = 0; kk < 3; kk++) { bctx.save(); bctx.rotate(tt * (kk % 2 ? -.3 : .25)); var rr = 135 + kk * 26; bctx.beginPath(); bctx.arc(0, 0, rr, 0, 7);
            for (var ii = 0; ii <= 6 + kk; ii++) { var aa = ii * 4 * Math.PI / (6 + kk + 1); bctx[ii ? 'lineTo' : 'moveTo'](Math.cos(aa) * rr, Math.sin(aa) * rr); } bctx.stroke(); bctx.restore(); }
        bctx.restore(); }
    ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
    for (var k = FX.length - 1; k >= 0; k--) {
        var f = FX[k], q = (now - f.t) / f.d;
        if (q >= 1) { FX.splice(k, 1); f.r(); continue; }
        ctx.save(); f.f(q); ctx.restore();
    }
    for (var m = P.length - 1; m >= 0; m--) {
        var p = P[m]; p.x += p.vx; p.y += p.vy; p.vy += .12; p.l -= .022;
        if (p.l <= 0) { P.splice(m, 1); continue; }
        ctx.globalAlpha = p.l; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 4, 4);
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(loop);
}
function line(a, b, col, wd, j) {
    ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.shadowColor = col; ctx.shadowBlur = 22; ctx.beginPath(); ctx.moveTo(a.x, a.y);
    for (var i = 1; i < 8; i++) ctx.lineTo(a.x + (b.x - a.x) * i / 8 + R(-(j || 0), j || 0), a.y + (b.y - a.y) * i / 8 + R(-(j || 0), j || 0));
    ctx.lineTo(b.x, b.y); ctx.stroke();
}
function mid(el) { var r = el.getBoundingClientRect(), g = G.getBoundingClientRect(); return { x: r.left - g.left + r.width / 2, y: r.top - g.top + r.height / 2 }; }
function flash(c, d) { var e = $('#flash'); e.style.background = c; e.animate([{ opacity: .85 }, { opacity: 0 }], d || 400); }
function shake(p) { p = p || 14; G.animate([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return { transform: i < 9 ? 'translate(' + R(-p, p) + 'px,' + R(-p, p) + 'px)' : 'none' }; }), 450); }
function cam(t) { W.style.transform = t || 'none'; }
function title(t, c) { var e = $('#title'); e.textContent = t; e.style.setProperty('--t', c || '#ffe27a'); e.className = ''; void e.offsetWidth; e.className = 'on'; }
function num(p, t, c, big) {
    var d = document.createElement('div'); d.className = 'dmg' + (big ? ' big' : ''); d.textContent = t;
    d.style.cssText = 'left:' + (p.x + R(-30, 30)) + 'px;top:' + p.y + 'px;color:' + c; G.appendChild(d); setTimeout(function () { d.remove(); }, 1000);
}
function bossColor() { return (S.boss && S.boss.color) || '#ffe27a'; }

/* ───────── ضربات الزعيم (9 أنميشن) ───────── */
var ATK = {
    slash: function (c, T) { return fx(650, function (k) { T.forEach(function (t) { for (var s = 0; s < 2; s++) { var d = s ? 1 : -1, a = { x: t.x - 55 * d, y: t.y - 55 }, b = { x: t.x + 55 * d, y: t.y + 55 }, e = Math.min(1, k * 2.2); ctx.globalAlpha = 1 - Math.max(0, k - .5) * 2; line(a, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }, c, 7, 3); } }); }); },
    beam: function (c, T, B) { return fx(750, function (k) { T.forEach(function (t) { ctx.globalAlpha = Math.sin(k * 3.14); line(B, t, c, 10 + 16 * Math.sin(k * 3.14), 2); line(B, t, '#fff', 4, 1); }); }); },
    rain: function (c, T) { return fx(900, function (k) { for (var i = 0; i < 26; i++) { var t = T[i % T.length], x = t.x + ((i * 53) % 90) - 45, y = (k * 1.7 - i * .035) * (t.y + 20); if (y < 0 || y > t.y + 20) continue; line({ x: x, y: y - 40 }, { x: x, y: y }, c, 4, 1); } }); },
    shock: function (c, T, B) { return fx(800, function (k) { ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 24; ctx.lineWidth = 12 * (1 - k) + 2; ctx.globalAlpha = 1 - k * .6; ctx.beginPath(); ctx.ellipse(B.x, B.y, k * w * .9, k * w * .3, 0, 0, 6.3); ctx.stroke(); if (k > .55) T.forEach(function (t) { ctx.beginPath(); ctx.arc(t.x, t.y, (k - .55) * 190, 0, 6.3); ctx.stroke(); }); }); },
    vortex: function (c, T) { return fx(850, function (k) { T.forEach(function (t) { for (var i = 0; i < 34; i++) { var a = i * .4 + k * 9, r = (1 - k) * 130 * ((i % 5 + 1) / 5); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, 4, 0, 6.3); ctx.fill(); } }); }); },
    bolt: function (c, T) { return fx(700, function (k) { if (Math.floor(k * 14) % 2) return; T.forEach(function (t) { line({ x: t.x + R(-40, 40), y: 0 }, t, c, 6, 20); line({ x: t.x, y: 0 }, t, '#fff', 2, 10); }); }); },
    pillars: function (c, T) { return fx(850, function (k) { T.forEach(function (t, i) { var q = Math.max(0, Math.min(1, k * 1.6 - i * .08)); if (!q) return; var hh = (q < .5 ? q * 2 : 1) * (h * .8); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 30; ctx.globalAlpha = 1 - Math.max(0, q - .6) * 2.5; ctx.fillRect(t.x - 18 * (1 - q * .5), t.y + 40 - hh, 36 * (1 - q * .5), hh); }); }); },
    orbs: function (c, T, B) { return fx(800, function (k) { T.forEach(function (t, i) { var q = Math.max(0, Math.min(1, k * 1.5 - i * .1)), x = B.x + (t.x - B.x) * q, y = B.y + (t.y - B.y) * q - Math.sin(q * 3.14) * 70; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 28; ctx.beginPath(); ctx.arc(x, y, 14, 0, 6.3); ctx.fill(); ctx.globalAlpha = .4; ctx.beginPath(); ctx.arc(x - (t.x - B.x) * .05, y + 10, 9, 0, 6.3); ctx.fill(); }); }); },
    blackout: function (c, T) { return fx(950, function (k) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,' + Math.min(.88, k * 3) * (k > .8 ? (1 - k) * 5 : 1) + ')'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter'; if (k > .45 && k < .8) T.forEach(function (t) { ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 20; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(t.x, t.y, 34, 14, 0, 0, 6.3); ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(t.x, t.y, 6, 0, 6.3); ctx.fill(); }); }); }
};

/* ───────── أنميشن خاص بكل زعيم (القدرة الثالثة) ───────── */
function sigGlow(c) { ctx.strokeStyle = c; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 26; }
ATK.sig_sukuna = function (c, T, B) { // Malevolent Shrine — ساحة تقطيع حمراء
    return fx(1200, function (k) {
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(40,0,6,' + Math.min(.7, k * 2) * (k > .85 ? (1 - k) * 6 : 1) + ')'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < 22; i++) { var q = (k * 1.6 - i * .03); if (q < 0 || q > 1) continue; var y = (i * 83) % h, x = (i * 131) % w, d = i % 2 ? 1 : -1; ctx.globalAlpha = 1 - q; line({ x: x - 160 * d, y: y - 90 }, { x: x - 160 * d + 320 * d * q, y: y - 90 + 180 * q }, i % 3 ? c : '#fff', 4, 2); }
        if (k > .55) T.forEach(function (t) { ctx.globalAlpha = 1 - k; line({ x: t.x - 60, y: t.y - 60 }, { x: t.x + 60, y: t.y + 60 }, '#fff', 8, 3); line({ x: t.x + 60, y: t.y - 60 }, { x: t.x - 60, y: t.y + 60 }, c, 8, 3); });
    });
};
ATK.sig_whitebeard = function (c, T, B) { // Tremor Break — تشقّق الفضاء
    return fx(1100, function (k) {
        for (var i = 0; i < 14; i++) { var a = i / 14 * 6.28 + .2, len = Math.min(1, k * 1.7) * (w * .9), px = B.x, py = B.y; ctx.globalAlpha = 1 - Math.max(0, k - .6) * 2.5; ctx.strokeStyle = i % 2 ? '#fff' : c; ctx.shadowColor = c; ctx.shadowBlur = 20; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(px, py); for (var j = 1; j <= 9; j++) { var r = len * j / 9; ctx.lineTo(B.x + Math.cos(a + (j % 2 ? .07 : -.07)) * r, B.y + Math.sin(a + (j % 2 ? .07 : -.07)) * r); } ctx.stroke(); }
        if (k > .5) { ctx.globalAlpha = (k - .5) * 1.4; ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(0, 0, w, h); }
        if (k > .45 && k < .6) shake(14);
    });
};
ATK.sig_antares = function (c, T, B) { // Sovereign's Roar — موجة صوتية
    return fx(1100, function (k) {
        for (var i = 0; i < 6; i++) { var q = k * 1.4 - i * .12; if (q < 0 || q > 1) continue; ctx.globalAlpha = (1 - q) * .9; sigGlow(i % 2 ? '#fff' : c); ctx.lineWidth = 10 * (1 - q) + 2; ctx.beginPath(); ctx.arc(B.x, B.y, q * h * 1.1, .25, 2.9); ctx.stroke(); ctx.beginPath(); ctx.arc(B.x, B.y, q * h * 1.1, 3.4, 6.0); ctx.stroke(); }
        if (k > .5) T.forEach(function (t) { ctx.globalAlpha = 1 - k; line(B, t, c, 14 * (1 - k) + 3, 6); });
    });
};
ATK.sig_zahard = function (c, T, B) { // Zahard's Authority — ختم العرش وأعمدة النور
    return fx(1200, function (k) {
        var r = 60 + k * 70; ctx.globalAlpha = Math.min(1, k * 3) * (k > .85 ? (1 - k) * 6 : 1); sigGlow(c); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(B.x, B.y - 30, r, 0, 6.3); ctx.stroke();
        for (var i = 0; i < 6; i++) { var a = i * 1.047 + k * 3; ctx.beginPath(); ctx.moveTo(B.x + Math.cos(a) * r, B.y - 30 + Math.sin(a) * r); ctx.lineTo(B.x + Math.cos(a + 2.1) * r, B.y - 30 + Math.sin(a + 2.1) * r); ctx.stroke(); }
        if (k > .4) T.forEach(function (t, i) { var q = Math.min(1, (k - .4) * 2.2 - i * .05); if (q <= 0) return; ctx.globalAlpha = 1 - Math.max(0, q - .7) * 3; ctx.fillStyle = '#fff'; ctx.shadowColor = c; ctx.shadowBlur = 40; ctx.fillRect(t.x - 14, 0, 28, t.y + 30); ctx.fillStyle = c; ctx.fillRect(t.x - 30, 0, 60, t.y + 30); });
    });
};
ATK.sig_netero = function (c, T, B) { // Zero Hand — مئات الأيدي المضيئة
    return fx(1150, function (k) {
        ctx.globalAlpha = Math.min(1, k * 4) * (k > .85 ? (1 - k) * 6 : 1); sigGlow(c); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(B.x, B.y, 90 + Math.sin(k * 12) * 6, 0, 6.3); ctx.stroke();
        for (var i = 0; i < 30; i++) { var t = T[i % T.length], q = Math.max(0, Math.min(1, k * 1.8 - i * .025)); if (!q || q >= 1) continue; var a = i * .7, sx = B.x + Math.cos(a) * 90, sy = B.y + Math.sin(a) * 90, x = sx + (t.x - sx) * q, y = sy + (t.y - sy) * q; ctx.globalAlpha = 1 - q * .4; ctx.fillStyle = i % 3 ? c : '#fff'; ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.3); ctx.fill(); for (var f = -2; f <= 2; f++) { ctx.beginPath(); ctx.arc(x + f * 5, y - 12, 4, 0, 6.3); ctx.fill(); } }
    });
};
ATK.sig_yamamoto = function (c, T, B) { // Zanka no Tachi: East — جدار نار
    return fx(1200, function (k) {
        var up = Math.min(1, k * 1.8); ctx.globalAlpha = 1 - Math.max(0, k - .75) * 4;
        for (var i = 0; i < 18; i++) { var x = (i + .5) * w / 18, hh = h * up * (.45 + .45 * Math.abs(Math.sin(i * 1.7 + k * 9))); var g = ctx.createLinearGradient(0, h, 0, h - hh); g.addColorStop(0, '#ffd000'); g.addColorStop(.5, c); g.addColorStop(1, 'rgba(255,40,0,0)'); ctx.fillStyle = g; ctx.shadowColor = c; ctx.shadowBlur = 30; ctx.beginPath(); ctx.moveTo(x - w / 36, h); ctx.quadraticCurveTo(x + R(-12, 12), h - hh * .6, x, h - hh); ctx.quadraticCurveTo(x + R(-12, 12), h - hh * .6, x + w / 36, h); ctx.fill(); }
        if (k > .5) T.forEach(function (t) { ctx.globalAlpha = 1 - k; line({ x: t.x - 70, y: t.y }, { x: t.x + 70, y: t.y }, '#fff', 10, 2); });
    });
};
ATK.sig_kaguya = function (c, T, B) { // Infinite Tsukuyomi — القمر الأحمر
    return fx(1300, function (k) {
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(60,0,40,' + Math.min(.75, k * 2.2) * (k > .85 ? (1 - k) * 6 : 1) + ')'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
        var r = 38 + Math.min(1, k * 2) * 46, mx = w / 2, my = h * .2; ctx.globalAlpha = 1; sigGlow('#ff2a5a'); ctx.beginPath(); ctx.arc(mx, my, r, 0, 6.3); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; for (var i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(mx, my, r * i / 4.5, 0, 6.3); ctx.stroke(); }
        if (k > .35) T.forEach(function (t) { ctx.globalAlpha = Math.min(1, (k - .35) * 3) * (1 - Math.max(0, k - .8) * 5); for (var j = 0; j < 14; j++) { var a = j * .4 + k * 6, rr = 10 + j * 4; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(t.x + Math.cos(a) * rr, t.y + Math.sin(a) * rr, 3, 0, 6.3); ctx.fill(); } line({ x: mx, y: my }, t, c, 3, 8); });
    });
};
ATK.sig_gilgamesh = function (c, T, B) { // Enuma Elish — بوابات ذهبية وأسلحة
    return fx(1250, function (k) {
        for (var i = 0; i < 9; i++) { var gx = (i + .5) * w / 9, gy = 70 + (i % 3) * 38, q = Math.max(0, Math.min(1, k * 1.5 - i * .05)); if (!q) continue; ctx.globalAlpha = Math.min(1, q * 3) * (1 - Math.max(0, k - .85) * 6); sigGlow(c); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(gx, gy, 26, 12, 0, 0, 6.3); ctx.stroke();
            if (q > .25) { var t = T[i % T.length], f = (q - .25) / .75, x = gx + (t.x - gx) * f, y = gy + (t.y - gy) * f; ctx.globalAlpha = 1 - Math.max(0, f - .8) * 5; line({ x: x - (t.x - gx) * .12, y: y - (t.y - gy) * .12 }, { x: x, y: y }, '#fff', 6, 0); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y - 16); ctx.lineTo(x + 7, y - 16); ctx.closePath(); ctx.fill(); } }
        if (k > .6) { ctx.globalAlpha = (k - .6) * .9; ctx.fillStyle = 'rgba(255,226,122,.4)'; ctx.fillRect(0, 0, w, h); }
    });
};
ATK.sig_escanor = function (c, T, B) { // Cruel Sun — شمس تهبط
    return fx(1300, function (k) {
        var q = Math.min(1, k * 1.3), cx = w / 2, cy = -40 + q * (h * .55), r = 40 + q * 120;
        ctx.globalAlpha = 1; var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffe27a'); g.addColorStop(.7, c); g.addColorStop(1, 'rgba(255,80,0,0)'); ctx.fillStyle = g; ctx.shadowColor = c; ctx.shadowBlur = 50; ctx.beginPath(); ctx.arc(cx, cy, r * 1.6, 0, 6.3); ctx.fill();
        for (var i = 0; i < 16; i++) { var a = i / 16 * 6.28 + k * 2; ctx.globalAlpha = .6; line({ x: cx + Math.cos(a) * r * 1.2, y: cy + Math.sin(a) * r * 1.2 }, { x: cx + Math.cos(a) * r * 2.2, y: cy + Math.sin(a) * r * 2.2 }, c, 4, 0); }
        if (k > .75) { ctx.globalAlpha = (k - .75) * 3.5; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    });
};

/* ───────── التحولات (tf_*) — واحد لكل زعيم + tf_final ───────── */
function bp() { return mid(boss); }
var TF = {
    tf_shatter: async function (c) { var p = bp(); title('درع الأبدية', c); cam('translateZ(60px)'); await fx(1100, function (k) { ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 26; ctx.lineWidth = 8 * (1 - k) + 1; ctx.beginPath(); ctx.arc(p.x, p.y, 40 + k * 260, 0, 6.3); ctx.stroke(); }); flash(c, 600); shake(22); burst(p, c, 170, 18); },
    tf_rage: async function (c) { var p = bp(); title('الغضب!!', '#ff2a00'); cam('translateZ(110px) rotateX(-6deg)'); flash('#ff2a00', 800); await fx(1200, function (k) { for (var i = 0; i < 36; i++) { var a = i * .1745, r1 = 60 + k * 300, r2 = r1 + 90; line({ x: p.x + Math.cos(a) * r1, y: p.y + Math.sin(a) * r1 }, { x: p.x + Math.cos(a) * r2, y: p.y + Math.sin(a) * r2 }, i % 2 ? '#ff2a00' : c, 4, 2); } }); shake(30); burst(p, '#ff2a00', 160, 20); },
    tf_ascend: async function (c) { var p = bp(); title('الصعود', c); cam('translateZ(90px) rotateX(10deg)'); await fx(1300, function (k) { for (var i = 0; i < 16; i++) { var x = (i + .5) * w / 16, y = h - k * (h * 1.2) + (i % 4) * 30; line({ x: x, y: y }, { x: x, y: y + 160 }, c, 6, 2); } }); flash('#fff', 700); burst(p, c, 140, 15); },
    tf_fold: async function (c) { title('غمد الفناء', c); cam('rotateY(18deg) translateZ(60px)'); await fx(1300, function (k) { var q = k < .5 ? k * 2 : (1 - k) * 2; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h / 2 * q); ctx.fillRect(0, h - h / 2 * q, w, h / 2 * q); ctx.globalCompositeOperation = 'lighter'; if (k > .45 && k < .6) line({ x: 0, y: h / 2 }, { x: w, y: h / 2 }, '#fff', 8, 0); }); flash(c, 500); shake(24); burst(bp(), c, 120, 16); },
    tf_bloom: async function (c) { var p = bp(); title('تفتّح الكوكبات', c); cam('rotateY(-14deg) translateZ(30px)'); await fx(1400, function (k) { for (var i = 0; i < 24; i++) { var a = i * .2618 + k * 4, r = 30 + k * 250; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 18; ctx.globalAlpha = 1 - k * .7; ctx.save(); ctx.translate(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, 22, 8, 0, 0, 6.3); ctx.fill(); ctx.restore(); } }); flash(c, 600); burst(p, c, 150, 14); },
    tf_eclipse: async function (c) { var p = bp(); title('التهام النجوم', c); cam('translateZ(80px)'); await fx(1500, function (k) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(p.x, p.y, 20 + k * 220, 0, 6.3); ctx.fill(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 40; ctx.lineWidth = 6 + Math.sin(k * 20) * 3; ctx.beginPath(); ctx.arc(p.x, p.y, 20 + k * 220, 0, 6.3); ctx.stroke(); }); flash(c, 700); shake(28); burst(p, c, 150, 18); },
    tf_quake: async function (c) { var p = bp(); title('انفجار الغضب', c); cam('translateZ(50px) rotateZ(5deg)'); shake(40); await fx(1300, function (k) { for (var i = 0; i < 9; i++) { var x = (i + .5) * w / 9; line({ x: x, y: h }, { x: p.x + (x - p.x) * (1 - k), y: h - k * h * .8 }, c, 5, 24); } }); flash(c, 600); shake(34); burst({ x: p.x, y: h * .9 }, c, 150, 16); },
    tf_time: async function (c) { var p = bp(); title('انكسار الثواني', c); cam('rotateX(8deg) translateZ(40px)'); await fx(1500, function (k) { ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 24; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, 130, 0, 6.3); ctx.stroke(); for (var i = 0; i < 12; i++) { var a = i * .5236; line({ x: p.x + Math.cos(a) * 118, y: p.y + Math.sin(a) * 118 }, { x: p.x + Math.cos(a) * 130, y: p.y + Math.sin(a) * 130 }, c, 3, 0); } line(p, { x: p.x + Math.cos(k * 40) * 110, y: p.y + Math.sin(k * 40) * 110 }, '#fff', 5, 0); line(p, { x: p.x + Math.cos(k * 8) * 75, y: p.y + Math.sin(k * 8) * 75 }, c, 8, 0); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.arc(p.x, p.y, 130 + k * 200, 0, 6.3); ctx.stroke(); }); flash(c, 600); burst(p, c, 140, 15); },
    tf_nova: async function (c) { var p = bp(); title('صحوة الحجر', c); cam('translateZ(110px) rotateX(-6deg)'); await fx(1400, function (k) { for (var i = 0; i < 5; i++) { var q = Math.max(0, k * 1.4 - i * .12); if (!q || q > 1) continue; ctx.strokeStyle = i % 2 ? '#fff' : c; ctx.shadowColor = c; ctx.shadowBlur = 24; ctx.lineWidth = 10 * (1 - q); ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(p.x, p.y, q * Math.max(w, h) * .8, 0, 6.3); ctx.stroke(); } }); flash('#fff', 900); shake(34); burst(p, c, 200, 22); },
    tf_final: async function (c) {
        var p = bp(); title('انهيار اللانهاية', c); cam('translateZ(90px) rotateZ(-8deg)');
        boss.querySelector('.bcard').animate([{ transform: 'none' }, { transform: 'scale(.05) rotate(1440deg)', offset: .8 }, { transform: 'none' }], 2600);
        await fx(2100, function (k) {
            ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,' + Math.min(.92, k * 2) + ')'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
            for (var i = 0; i < 40; i++) { var a = i * .157 + k * 3, r = (1 - (k * 2 + i * .07) % 1) * 380; line({ x: p.x + Math.cos(a) * (r + 40), y: p.y + Math.sin(a) * (r + 40) }, { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }, i % 2 ? c : '#b45cff', 3, 0); }
            ctx.strokeStyle = '#fff'; ctx.shadowColor = c; ctx.lineWidth = 9; ctx.beginPath();
            for (var t = 0; t <= 6.3 * k * 1.2; t += .08) { var q = 1 + Math.sin(t) * Math.sin(t), X = p.x + 170 * Math.cos(t) / q, Y = p.y + 170 * Math.sin(t) * Math.cos(t) / q; ctx[t ? 'lineTo' : 'moveTo'](X, Y); }
            ctx.stroke();
        });
        flash('#fff', 1100); shake(35); burst(p, c, 220, 24);
    }
};

async function playTransform(stage, name, fxId) {
    var c = bossColor(), f = TF[fxId] || TF.tf_final;
    await f(c); setStage(stage); cam(); await sl(500);
}


/* ───────── هجمات شخصيتي (من ملف العرض: شق الأبعاد · عاصفة الصفحات · تحطيم الواقع) ───────── */
var atkN = 0;
function splitDmg(t, n) { var a = [], per = Math.floor(t / n); for (var i = 0; i < n; i++) a.push(i === n - 1 ? t - per * (n - 1) : per); return a; }
function bossHit(v, crit) {
    var p = bp(); num(p, '-' + fm(v), crit ? '#ff9a2e' : '#ffd24a', crit); burst(p, bossColor(), 14, 9);
    boss.animate([{ filter: 'brightness(4)', transform: 'translateZ(-120px) rotateX(25deg)' }, { filter: 'none', transform: 'none' }], 450);
}
function myEl() { return document.querySelector('#team .fg'); }
var MYATK = [
    async function (tot, crit) { // ⚡ شق الأبعاد
        title('شق الأبعاد', '#26e0ff'); cam('translateZ(70px) rotateX(6deg)'); await sl(500);
        var me = myEl(), p = mid(boss), q = mid(me), parts = splitDmg(tot, 5);
        await me.animate([{ transform: 'none' }, { transform: 'translate3d(0,' + (p.y - q.y + 60) + 'px,100px) rotateY(720deg) scale(.8)' }], { duration: 380, easing: 'ease-in', fill: 'forwards' }).finished;
        for (var i = 0; i < 5; i++) {
            var a = R(0, 3.14), d = { x: Math.cos(a) * 190, y: Math.sin(a) * 190 }, s0 = { x: p.x - d.x, y: p.y - d.y }, e0 = { x: p.x + d.x, y: p.y + d.y };
            fx(300, function (k) { ctx.globalAlpha = 1 - k; line(s0, e0, '#26e0ff', 16 * (1 - k), 0); line(s0, e0, '#fff', 4, 0); });
            bossHit(parts[i], crit && i === 4); shake(9); await sl(170);
        }
        me.getAnimations().forEach(function (x) { x.cancel(); });
        me.animate([{ transform: 'translateY(' + (p.y - q.y) + 'px) scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], 350);
    },
    async function (tot, crit) { // 📜 عاصفة الصفحات
        title('عاصفة الصفحات', '#ffc86b'); cam('rotateY(-14deg) translateZ(30px)'); await sl(500);
        var q = mid(myEl()), p = mid(boss), all = [], parts = splitDmg(tot, 7), hi = 0;
        for (var i = 0; i < 26; i++) (function (i) {
            var e = document.createElement('div'); e.className = 'pc'; e.textContent = '✡';
            e.style.cssText = 'left:' + (q.x - 16) + 'px;top:' + (q.y - 22) + 'px;width:32px;height:44px;background:linear-gradient(135deg,#f1d9a4,#9d7640);color:#4a1d08;text-align:center;font:24px/44px serif;box-shadow:0 0 16px #ffc86b;z-index:7;position:absolute';
            G.appendChild(e);
            var dx = p.x - q.x, dy = p.y - q.y, side = i % 2 ? 1 : -1;
            all.push(e.animate([{ transform: 'scale(0)' }, { transform: 'translate3d(' + side * R(90, 200) + 'px,' + R(-120, 40) + 'px,' + R(-100, 200) + 'px) rotateX(' + R(0, 360) + 'deg) rotateY(360deg)', offset: .5 }, { transform: 'translate3d(' + (dx + R(-50, 50)) + 'px,' + (dy + R(-50, 50)) + 'px,0) rotateX(900deg) rotateZ(500deg) scale(.7)' }], { duration: 1000, delay: i * 55, easing: 'ease-in-out', fill: 'both' }).finished.then(function () {
                e.remove(); burst(p, '#ffc86b', 8, 6); if (i % 4 === 0) { bossHit(parts[hi++] || 0, crit && hi === 7); shake(7); }
            }));
        })(i);
        await Promise.all(all);
    },
    async function (tot, crit) { // 💥 تحطيم الواقع
        title('تحطيم الواقع', '#ffd24a'); cam('translateZ(140px) rotateX(10deg) rotateZ(-4deg)');
        var q = mid(myEl()), p = mid(boss);
        await fx(1100, function (k) { for (var i = 0; i < 24; i++) { var a = i / 24 * 7 + k * 5, r = 190 * (1 - k) + 20; line({ x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r }, q, '#ffd24a', 2, 0); } });
        await fx(650, function (k) { line(q, p, '#ffd24a', 60 * Math.sin(k * 3.14) + 4, 14); line(q, p, '#fff', 20 * Math.sin(k * 3.14), 8); });
        flash('#fff', 600);
        var c = boss.querySelector('.bcard'), bits = [], N = 5, sz = boss.offsetWidth / N; c.style.opacity = 0;
        for (var i = 0; i < N * N; i++) (function (i) {
            var e = document.createElement('div'), cx = i % N, cy = i / N | 0;
            e.style.cssText = 'position:absolute;left:' + cx * sz + 'px;top:' + cy * sz + 'px;width:' + sz + 'px;height:' + sz + 'px;background:var(--img) -' + cx * sz + 'px -' + cy * sz + 'px/' + sz * N + 'px ' + sz * N + 'px;border:1px solid #fff;filter:var(--flt,none)';
            boss.appendChild(e);
            bits.push(e.animate([{ transform: 'none' }, { transform: 'translate3d(' + (cx - 2) * R(50, 95) + 'px,' + (cy - 2) * R(50, 95) + 'px,' + R(-150, 260) + 'px) rotateX(' + R(-400, 400) + 'deg) rotateY(' + R(-400, 400) + 'deg)', offset: .45 }, { transform: 'translate3d(' + (cx - 2) * R(60, 100) + 'px,' + (cy - 2) * R(60, 100) + 'px,60px) rotateY(200deg)', offset: .65 }, { transform: 'none' }], { duration: 1900, easing: 'ease-in-out' }).finished.then(function () { e.remove(); }));
        })(i);
        shake(28); bossHit(tot, crit); burst(p, '#fff', 150, 17); await Promise.all(bits); c.style.opacity = 1; flash('#ffd24a', 400);
    }
];

/* ═══════════════════════ عرض الحالة ═══════════════════════ */
var ROLE = { fighter: '⚔️', defender: '🛡️', sport: '✨' };
var teamKey = '', introDone = false;
function buffText(m) {
    var o = m.own || {};
    return m.role === 'defender' ? '🛡️ درع · دفاع' : '✨ ضرر · مراوغة · عكس';
}
function buildTeam(el, me) {
    var html = '';
    me.members.forEach(function (m, i) {
        var img = cssUrl(m.image).replace(/"/g, '&quot;'), bars = '<div class="hb"><i></i></div><div class="sh"><i></i></div>', rv = '<button data-rv="' + i + '" hidden>💖</button>';
        if (m.role === 'fighter') html += '<div class="fg" data-i="' + i + '" style="--img:' + img + '"><div class="fl"><div class="card"></div><div class="ring"></div></div><div class="nm">⚔️ ' + esc(m.name) + '</div>' + bars + rv + '</div>';
        else html += '<div class="sp ' + m.role + '" data-i="' + i + '" style="--img:' + img + '"><div class="im"></div><span class="rl">' + ROLE[m.role] + '</span><div class="nm">' + esc(m.name) + '</div><div class="bf">' + buffText(m) + '</div>' + bars + rv + '</div>';
    });
    el.innerHTML = html;
    el.querySelectorAll('[data-rv]').forEach(function (b) { b.onclick = function () { doRevive(Number(b.getAttribute('data-rv'))); }; });
    if (!introDone) { introDone = true; playIntro(el); }
}
function playIntro() { }   // الداعمان لا يظهران إلا عند إعطاء بف
var SUPTXT = { defender: '🛡️ درع', sport: '✨ مراوغة' };
function supGive(role, text) {
    var e = document.querySelector('#team .sp.' + role), f = myEl();
    if (!e || !f || !G || e.classList.contains('show')) return;
    e.classList.add('show');
    setTimeout(function () {
        if (!G) return; var a = mid(e), b = mid(f), c = role === 'defender' ? '#7ff6ff' : '#ffd24a';
        fx(420, function (k) { ctx.globalAlpha = 1 - k * .6; line(a, { x: a.x + (b.x - a.x) * Math.min(1, k * 1.6), y: a.y + (b.y - a.y) * Math.min(1, k * 1.6) }, c, 10 * (1 - k) + 3, 4); });
        burst(b, c, 34, 10); flash(c + '44', 300); num(b, text || SUPTXT[role], c, true);
    }, 520);
    setTimeout(function () { e.classList.remove('show'); }, 1900);
}
function popSup(role, text) { supGive(role, text); }
function buffLabel(b) {
    return { shield: '🛡️ درع +' + fm(b.amount || 0), defense: '🛡️ دفاع +' + b.value + '%', damage: '⚔️ ضرر +' + b.value + '%', dodge: '✨ مراوغة ' + Math.min(100, b.value * 2) + '%', reflect: '✨ عكس +' + b.value + '%' }[b.type] || '✨';
}
async function giveBuffs(list) { for (var i = 0; i < list.length; i++) { supGive(list[i].role, buffLabel(list[i])); await sl(1300); } }
function renderTeam() {
    var el = $('#team'); if (!el) return;
    var me = S.me;
    if (!me) { el.innerHTML = ''; teamKey = ''; return; }
    var key = me.members.map(function (m) { return m.name + m.role; }).join('|');
    if (key !== teamKey) { buildTeam(el, me); teamKey = key; }
    me.members.forEach(function (m, i) {
        var e = el.querySelector('[data-i="' + i + '"]'); if (!e) return;
        e.classList.toggle('dead', !m.alive);
        e.querySelector('.hb i').style.width = Math.max(0, Math.min(100, m.hp / m.maxHp * 100)) + '%';
        e.querySelector('.sh i').style.width = Math.min(100, (m.shield || 0) / m.maxHp * 100) + '%';
        var rv = e.querySelector('[data-rv]'); if (rv) rv.hidden = m.alive || TOK.revive <= 0;
    });
}
function renderLB() {
    var el = $('#lb'); if (!el) return;
    el.innerHTML = (S.top || []).map(function (r) { return '<div class="r' + (r.mine ? ' me' : '') + '"><b>' + r.rank + '</b><span>' + esc(r.name) + '</span><em>' + fm(r.damage) + '</em></div>'; }).join('');
}
function fmtTime(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

function renderBattle() {
    var host = $('#stagehost'), info = $('#binfo');
    if (S.phase === 'idle') { cancelAnimationFrame(raf); mountedId = null; G = null; host.innerHTML = idleHTML(); info.innerHTML = ''; return; }
    if (!G || mountedId !== S.boss.id || !document.body.contains(G)) { playedStage = 0; mountStage(S.boss); }
    var b = S.boss;
    $('#hpi').style.width = Math.max(0, b.hp / b.maxHp * 100) + '%';
    $('#hpt').textContent = fm(b.hp) + ' / ' + fm(b.maxHp) + ' · ⏱ ' + (S.unlimited ? 'حتى يسقط الزعيم' : fmtTime(S.endsIn - (Date.now() - recvAt)));
    $('#phs').textContent = '👥 ' + S.players + ' مشارك' + (b.stage ? ' · التحول ' + b.stage + ' (ضرر أعلى)' : '');
    renderTeam();
    var me = S.me, ended = S.phase === 'ended';
    $('#btn-join').hidden = !(S.phase === 'lobby');
    $('#btn-atk').hidden = !(me && !ended);
    $('#btn-rush').hidden = !(me && !ended && TOK.rush > 0);
    $('#rn').textContent = TOK.rush;
    cdUntil = me ? Date.now() + me.cdLeft : 0;
    updBtns();
    info.innerHTML =
        '<div class="card2"><h3>' + esc(b.name) + ' <small class="muted">— ' + esc(b.title) + '</small></h3>' +
        '<div class="ab">' + b.abilities.map(function (a) { return '<span>' + (a.kind === 'aoe' ? '🌊' : a.kind === 'pierce' ? '🗡️' : '💥') + ' ' + esc(a.name) + '</span>'; }).join('') + '</div>' +
        '<div class="muted" style="margin-top:8px">' + (me ? ('ضررك: <b style="color:#ffe27a">' + fm(me.damage) + '</b> · ترتيبك #' + me.rank + (me.out ? ' · ☠ سقط فريقك' : '')) : 'انضم للمشاركة — الجوائز لكل من يضرب مرة على الأقل') + '</div></div>' +
        '<div class="lb" id="lb"></div>';
    renderLB();
}
function idleHTML() {
    var r = S.result, rows = r ? r.rows.slice(0, 10).map(function (x) { return '<div class="r' + (x.userId === D.me ? ' me' : '') + '"><b>' + x.rank + '</b><span>' + esc(x.name) + '</span><em>' + fm(x.damage) + '</em></div>'; }).join('') : '';
    return '<div class="card2 idle"><div class="big">∞</div><h3>زعيم انفينتي</h3><div class="muted">يظهر كل يوم الساعة ' + (S.hour > 12 ? S.hour - 12 : S.hour) + ' عصراً بتوقيت السعودية — الإعلان بالواتس بمنشن للجميع</div></div>' +
        (r ? '<div class="card2"><h3>آخر نتيجة: ' + esc(r.boss.name) + ' ' + (r.victory ? '🏆' : '⌛') + '</h3><div class="lb">' + rows + '</div></div>' : '') +
        '<div class="card2"><h3>الزعماء التسعة</h3>' + (S.bosses || []).map(function (b) { return '<div class="rq" style="border-color:' + esc(b.color) + '"><span>' + esc(b.name) + '</span><span class="muted">' + b.abilities.map(function (a) { return esc(a.name); }).join(' · ') + '</span></div>'; }).join('') + '</div>';
}
var recvAt = Date.now();
function updBtns() {
    var a = $('#btn-atk'); if (!a) return;
    var left = Math.max(0, cdUntil - Date.now()), ended = S.phase === 'ended' || (S.me && S.me.out);
    a.disabled = busy || left > 0 || ended;
    var cd = $('#cd'); if (cd) cd.style.width = (left / S.cooldown * 100) + '%';
    var r = $('#btn-rush'); if (r) r.disabled = busy || left <= 0 || ended;
    var j = $('#btn-join'); if (j) j.disabled = busy;
}
setInterval(updBtns, 150);

/* ───────── الأفعال ───────── */
async function refresh() {
    var r = await api('GET', '/infinity/state?since=' + lastEv);
    if (!r.ok) return;
    S = r.state; recvAt = Date.now(); if (r.tokens) TOK = r.tokens;
    lastEv = Math.max(lastEv, S.lastEventId || 0);
    renderBattle();
    // تحولات حصلت من لاعبين آخرين
    if (!busy && S.events) for (var i = 0; i < S.events.length; i++) {
        var e = S.events[i];
        if (e.kind === 'transform' && e.phase > playedStage && G) { busy = true; updBtns(); await playTransform(e.phase, e.name, e.fx); busy = false; updBtns(); }
    }
}
async function doJoin() {
    if (busy) return; busy = true; updBtns();
    var r = await api('POST', '/infinity/join');
    busy = false;
    if (!r.ok) toast(r.message || 'تعذر الانضمام', 'bad'); else toast('انضممت للقتال ⚔️', 'good');
    await refresh();
}
async function doRevive(i) {
    var r = await api('POST', '/infinity/revive', { i: i });
    if (!r.ok) return toast(r.message, 'bad');
    toast('💖 تم الإحياء', 'good'); TOK.revive = Math.max(0, TOK.revive - 1); await refresh();
}
async function doAttack(rush) {
    if (busy) return; busy = true; updBtns();
    var r = await api('POST', '/infinity/attack', { rush: !!rush });
    if (!r.ok) { toast(r.message || 'تعذر الهجوم', 'bad'); busy = false; await refresh(); return; }
    if (rush) TOK.rush = Math.max(0, TOK.rush - 1);
    var c = bossColor(), bpos = bp(), s0 = (r.strikes || [])[0] || { dmg: r.total || 0, crit: false };
    await giveBuffs((r.buffs || []).filter(function (b) { return b.type === 'damage'; }));
    await MYATK[atkN++ % 3](s0.dmg, s0.crit); cam();
    await sl(300);
    // 2) تحوّل؟
    if (r.phase > playedStage && !r.won) {
        var tf = S.boss.transforms[r.phase - 1];
        await playTransform(r.phase, tf.name, tf.fx);
    }
    // 3) نهاية أو رد الزعيم
    if (r.won) { title('سقط الزعيم! 👑', '#ffd24a'); flash('#ffd24a', 900); burst(bpos, '#ffd24a', 240, 24); await sl(1500); }
    else if (r.ability) {
        await giveBuffs((r.buffs || []).filter(function (b) { return b.type !== 'damage'; }));
        var hits = (r.strike && r.strike.hits) || [], T = hits.map(function (x) { var el = document.querySelector('#team [data-i="' + x.i + '"]'); return el ? mid(el) : { x: w / 2, y: h - 120 }; });
        if (!T.length) T = [{ x: w / 2, y: h - 120 }];
        title(r.ability.name, c); cam('translateZ(60px) rotateX(5deg)');
        await (ATK[r.ability.fx] || ATK.slash)(c, T, bp());
        cam(); shake(16); flash('#ff2d6f', 250);
        hits.forEach(function (x, i) {
            var el = document.querySelector('#team [data-i="' + x.i + '"]'), p = T[i] || T[0];
            if (el) { el.classList.remove('hurt'); void el.offsetWidth; el.classList.add('hurt'); }
            burst(p, '#ff3b5c', 18, 9);
            num(p, x.dodged ? 'تفادي ✨' : x.dmg ? '-' + fm(x.dmg) : '🛡️ ' + fm(x.absorbed || 0), x.dodged ? '#7ff6ff' : '#ff3b5c');
            if (x.died) setTimeout(function () { num(p, '☠', '#fff', true); }, 250);
        });
        await sl(600);
    }
    busy = false;
    await refresh();
}

/* ═══════════════════════ تبويب الفريق ═══════════════════════ */
function teamHTML() {
    var chars = TEAM.chars || [];
    if (chars.length < 3) return '<div class="card2"><div class="muted">تحتاج 3 شخصيات EX / أوميقا مختلفة على الأقل (عندك ' + chars.length + ').</div></div>';
    var opts = '<option value="">— تلقائي —</option>' + chars.map(function (c) { return '<option value="' + esc(c.n) + '">' + esc(c.n) + ' · ' + esc(c.r) + ' · ' + fm(c.p) + '</option>'; }).join('');
    var lab = ['⚔️ شخصية الهجوم (تضرب الزعيم)', '🛡️ مدافع (دفاع + درع للفريق)', '✨ سبورت (كريت + مراوغة + عكس)'];
    return '<div class="card2"><h3>🎯 فريق انفينتي</h3>' + lab.map(function (l, i) { return '<div class="muted">' + l + '</div><select id="ts' + i + '">' + opts + '</select>'; }).join('') +
        '<button class="btn gold" id="tsave">💾 حفظ الفريق</button>' +
        '<div class="muted" style="margin-top:8px">• EX مسموح بأي خانة لكن البفات والدرع تأتي من أوميقا Ω / ∞ فقط.<br>• الخانة الفاضية تتعبّى تلقائياً. يُطبَّق عند انضمامك للقتال القادم.</div></div>';
}
function mountTeam() {
    $('#pt').innerHTML = teamHTML();
    var sv = TEAM.saved || { fighters: [], supports: [] }, all = (sv.fighters || []).concat(sv.supports || []);
    for (var i = 0; i < 3; i++) { var el = $('#ts' + i); if (el) el.value = all[i] || ''; }
    for (var i2 = 0; i2 < 3; i2++) { var e2 = $('#ts' + i2); if (e2) e2.onchange = null; }
    var b = $('#tsave'); if (!b) return;
    b.onclick = async function () {
        var v = []; for (var i = 0; i < 3; i++) v.push($('#ts' + i).value);
        var f = v.slice(0, 1).filter(Boolean), s = v.slice(1).filter(Boolean), all = f.concat(s);
        if (new Set(all).size !== all.length) return toast('لا تكرر نفس الشخصية', 'bad');
        b.disabled = true; var r = await api('POST', '/infinity/team', { fighters: f, supports: s }); b.disabled = false;
        if (!r.ok) return toast(r.message || 'تعذر الحفظ', 'bad');
        TEAM.saved = { fighters: r.fighters, supports: r.supports }; toast('تم حفظ الفريق ✅', 'good');
    };
}

/* ═══════════════════════ تبويب التطوير ═══════════════════════ */
async function loadEvolve() { var r = await api('GET', '/infinity/evolve'); if (r.ok) EV = r.evolve; renderEvolve(); }
function renderEvolve(done) {
    var el = $('#pe');
    if (EV.done) { el.innerHTML = '<div class="card2 idle"><div class="big">∞</div><h3>طوّرت انفينتي</h3><div class="muted">الشخصية: <b style="color:#ffe27a">' + esc(EV.done) + '</b><br>تطوير واحد فقط لكل لاعب.</div></div>' + (done || ''); return; }
    var N = EV.need, om = EV.omegas || [], ex = EV.exs || [];
    el.innerHTML = '<div class="card2"><h3>♾️ تطوير انفينتي</h3>' +
        '<div class="muted">أوميقا Ω ← ∞ · القوة ' + fm(N.power) + ' · ' + 'قدرة عشوائية (ضرر الزعماء أو هجوم 50/50) بنسبة ' + N.pctMin + '–' + N.pctMax + '%</div>' +
        '<div style="margin-top:8px" class="muted">اختر شخصية الأوميقا:</div><select id="evt">' + (om.length ? om.map(function (o) { return '<option value="' + o.i + '">' + esc(o.name) + ' · ' + fm(o.power) + ' · 🧩' + o.shards + '</option>'; }).join('') : '<option value="">لا توجد شخصية أوميقا</option>') + '</select>' +
        '<div class="muted">اختر ' + N.sacrifice + ' شخصيات EX للتخلي عنها:</div><div class="cl" id="evx">' + (ex.length ? ex.map(function (e) { return '<label><input type="checkbox" value="' + e.i + '"> ' + esc(e.name) + '<em>' + fm(e.power) + '</em></label>'; }).join('') : '<div class="muted">لا توجد شخصيات EX</div>') + '</div>' +
        '<div id="evr"></div><button class="btn gold" id="evgo">♾️ طوّر الآن</button></div>';
    function reqs() {
        var sel = $('#evt').value, o = om.filter(function (x) { return String(x.i) === sel; })[0], n = el.querySelectorAll('#evx input:checked').length;
        var rows = [['🌌 شخصية أوميقا', !!o, o ? esc(o.name) : '—'], ['🧩 الشظايا', o && o.shards >= N.shards, (o ? o.shards : 0) + '/' + N.shards], ['💰 الذهب', EV.money >= N.money, fm(EV.money) + '/' + fm(N.money)],
            ['♾️ عملة انفينتي', EV.coins >= N.coins, EV.coins + '/' + N.coins], ['✨ شخصيات EX للتخلي', n === N.sacrifice, n + '/' + N.sacrifice]];
        $('#evr').innerHTML = rows.map(function (r) { return '<div class="rq ' + (r[1] ? 'ok' : 'no') + '"><span>' + r[0] + '</span><span>' + r[2] + ' ' + (r[1] ? '✓' : '✗') + '</span></div>'; }).join('');
    }
    reqs();
    $('#evt').onchange = reqs;
    el.querySelectorAll('#evx input').forEach(function (c) { c.onchange = function () { if (el.querySelectorAll('#evx input:checked').length > N.sacrifice) { c.checked = false; toast('الحد ' + N.sacrifice + ' فقط', 'bad'); } reqs(); }; });
    $('#evgo').onclick = async function () {
        var t = $('#evt').value, sac = [].map.call(el.querySelectorAll('#evx input:checked'), function (c) { return Number(c.value); });
        if (t === '') return toast('اختر شخصية أوميقا', 'bad');
        if (!confirm('تأكيد: ستتخلى عن ' + sac.length + ' شخصيات EX ولا يمكن التراجع. التطوير مرة واحدة فقط!')) return;
        var b = $('#evgo'); b.disabled = true;
        var r = await api('POST', '/infinity/evolve', { target: Number(t), sacrifice: sac });
        b.disabled = false;
        if (!r.ok) return toast(r.message || 'تعذر التطوير', 'bad');
        EV.done = r.character.name;
        renderEvolve('<div class="card2"><h3>🎉 النتيجة — +' + r.pct + '%</h3>' + r.abilities.map(function (a) { return '<div class="rq ok"><span>' + esc(a.name) + '</span><span>' + esc(a.description) + '</span></div>'; }).join('') + '</div>');
        toast('♾️ تم التطوير!', 'good');
    };
}

/* ═══════════════════════ تبويب المتجر ═══════════════════════ */
var TARGETS = [], SSSLIST = [];
async function loadShop() { var r = await api('GET', '/infinity/shop'); if (r.ok) { SHOP = r.shop; TARGETS = r.targets || []; SSSLIST = r.sssList || []; } renderShop(); }
function renderShop() {
    var el = $('#ps'); if (!SHOP) { el.innerHTML = '<div class="muted">تعذر تحميل المتجر</div>'; return; }
    el.innerHTML = '<div class="coins"><div>🪙 عملات المتجر: ' + fm(SHOP.coins) + '</div><div>♾️ عملات انفينتي: ' + fm(SHOP.stock) + '</div></div>' +
        SHOP.items.map(function (it) {
            return '<div class="item"><div class="t"><b>' + esc(it.name) + '</b><small>' + esc(it.desc) + ' · 🪙 ' + fm(it.price) + ' · متبقي ' + it.left + '/' + it.weeklyLimit + (it.weeklyLimit && !it.owned ? ' هذا الأسبوع' : '') + '</small>' + (it.needsTarget === 'sssCatalog' ? '<small style="color:#ff3b4e;font-weight:800;display:block">⚠️ تنبيه: هذه الشخصية تُحسب ضمن كتاب المجموعة</small>' : '') +
                (it.needsTarget === 'sssCatalog' ? '<input data-t="' + it.id + '" list="sssdl" placeholder="اكتب اسم شخصية SSS…" autocomplete="off" style="max-width:180px"><datalist id="sssdl">' + SSSLIST.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' : it.needsTarget ? '<select data-t="' + it.id + '"><option value="">اختر الشخصية</option>' + TARGETS.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('') + '</select>' : '') + '</div>' +
                '<button data-b="' + it.id + '"' + (it.left <= 0 || !it.available || SHOP.coins < it.price ? ' disabled' : '') + '>' + (it.owned ? 'مملوك' : 'شراء') + '</button></div>';
        }).join('');
    el.querySelectorAll('[data-b]').forEach(function (b) {
        b.onclick = async function () {
            var id = b.getAttribute('data-b'), sel = el.querySelector('[data-t="' + id + '"]'), ch = sel ? String(sel.value || '').trim() : '';
            b.disabled = true;
            var r = await api('POST', '/infinity/shop/buy', { id: id, character: ch });
            if (!r.ok) { toast(r.message || 'تعذر الشراء', 'bad'); return renderShop(); }
            SHOP = r.shop; toast('تم الشراء ✅ ' + (r.got || r.item.name), 'good'); await refresh(); renderShop();
        };
    });
}

/* ───────── تشغيل ───────── */
lastEv = S.lastEventId || 0;
recvAt = Date.now();
renderBattle();
mountTeam();
renderShop();
setInterval(function () { if (!busy && !document.hidden) refresh(); }, 2000);
})();
