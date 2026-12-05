// 🃏 الديول بالموقع — /u/:code/duel (ساحة + دوك 25 + سحب) و /duel/play (اللعبة) و POST /duel/{pull,deck,result}
// يُربط من characterSite.js (opts.duel) — راجع ملف تعليمات_الربط.md
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { seasonKey } = require('./duelSeason')
const { create: createCatalog } = require('./duelCatalog')

const DAILY_RANKED = 10      // مباريات مصنفة تُحتسب باليوم
const MIN_MATCH_MS = 40000   // أقصر مدة مقبولة لمباراة (ضد التلاعب)

const ek = s => String(s).replace(/%/g, '%25').replace(/\./g, '%2E').replace(/\$/g, '%24')
const dk = s => String(s).replace(/%24/g, '$').replace(/%2E/g, '.').replace(/%25/g, '%')
const { rankOf, today, TIERS, START, winPoints, afterLoss } = require('./duelRanks')
const jfs = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

function create({ Player, getCatalog }) {
    const cat = createCatalog({ getCatalog })
    const GAME = fs.readFileSync(path.join(__dirname, 'duelGame.html'), 'utf8')
    const SECRET = process.env.SESSION_SECRET || process.env.SITE_SESSION_SECRET || crypto.randomBytes(32).toString('hex')
    const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url')
    const lastReq = new Map()
    const throttle = u => { const n = Date.now(), l = lastReq.get(u) || 0; if (n - l < 800) return false; lastReq.set(u, n); if (lastReq.size > 5000) lastReq.clear(); return true }

    async function ensureDuel(player) {
        if (player.duel && player.duel.pid) {
            if (player.duel.stv !== 1) { // ترحيل: لاعب قديم يأخذ نسخة من كل سحر/فخ لا يملكها
                const cards = player.duel.cards || (player.duel.cards = {}), $set = { 'duel.stv': 1 }
                cat.stKeys().forEach(k => { if (!(cards['k:' + k] > 0)) { $set['duel.cards.k:' + k] = 1; cards['k:' + k] = 1 } })
                player.duel.stv = 1
                await Player.updateOne({ userId: player.userId, 'duel.stv': { $ne: 1 } }, { $set })
            }
            return player.duel
        }
        const st = cat.starter(), cards = {}
        st.forEach(c => { cards[ek(c.n)] = 1 })
        cat.stKeys().forEach(k => { cards['k:' + k] = 1 }) // 🎴 نسخة من كل سحر/فخ للبداية — الباقي بالسحب
        const duel = { pid: crypto.randomBytes(5).toString('hex'), cards, deck: cat.autoDeck(st), deckOk: true, stv: 1, season: seasonKey(), rating: START, wins: 0, losses: 0, defW: 0, defL: 0, aiWins: 0, pity: 0, daily: { day: '', n: 0 }, used: [] }
        const r = await Player.updateOne({ userId: player.userId, duel: null }, { $set: { duel } })
        if (r.modifiedCount || r.nModified) return duel
        const p2 = await Player.findOne({ userId: player.userId }).select('duel').lean()
        return (p2 && p2.duel) || duel
    }
    const ownedMap = duel => { const m = {}; for (const [k, v] of Object.entries(duel.cards || {})) if (v > 0) m[dk(k)] = v; return m }
    const ownedList = duel => {
        const out = []
        for (const [n, c] of Object.entries(ownedMap(duel))) { const d = cat.byName.get(n); if (d) out.push({ n: d.n, img: d.img, lv: d.lv, atk: d.atk, def: d.def, c }) }
        return out.sort((a, b) => b.lv - a.lv || b.atk - a.atk)
    }

    function hubClient() {
        var D = window.__D, $ = function (i) { return document.getElementById(i) }
        var deck = D.deck.slice(), tab = 'arena', flt = 0, q = '', busy = false
        var own = {}; D.cards.forEach(function (c) { own[c.n] = c })
        var ST = {}; D.st.forEach(function (x) { ST['k:' + x.k] = x })
        function E(t) { return String(t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';' }) }
        function cnt(k) { var n = 0; deck.forEach(function (x) { if (x === k) n++ }); return n }
        function mc(c, n, at, cls) { return '<div class="mc l' + c.lv + (cls || '') + '" ' + at + '><img loading="lazy" src="' + E(c.img) + '" alt=""><b>' + E(c.n) + '</b><i>★' + c.lv + '</i><s><span>' + c.atk + '<em>ATK</em></span><span>' + c.def + '<em class="df">DEF</em></span></s>' + (n > 0 ? '<u>×' + n + '</u>' : '') + '</div>' }
        function sc(x, n, at) { return '<div class="mc ' + x.t + '" ' + at + '><div class="e">' + x.e + '</div><b>' + E(x.n) + '</b><i>' + (x.t === 't' ? 'فخ' : 'سحر') + '</i>' + (n > 0 ? '<u>×' + n + '</u>' : '') + '</div>' }
        function stats() { var m = 0, s = 0, t = 0; deck.forEach(function (x) { if (x.indexOf('k:') === 0) { ST[x].t === 't' ? t++ : s++ } else m++ }); return { m: m, s: s, t: t } }
        function err() {
            if (deck.length !== D.size) return 'الدوك ' + deck.length + '/' + D.size
            var s = stats(); if (s.m < D.minMon) return 'لازم ' + D.minMon + ' وحوش على الأقل'
            return ''
        }
        function post(p, b) { b.csrf = D.csrf; return fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(function (r) { return r.json() }) }
        function toast(t) { var e = $('ts'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = '' }, 2600) }
        function arena() {
            var h = '<div class="bx"><div class="rt">' + D.me.icon + '</div><div><b style="color:' + D.me.color + ';font-size:18px">' + D.me.name + '</b><br>' + D.rating + ' نقطة · المركز #' + D.rank + (D.me.next ? '<br><small>باقي ' + (D.me.next - D.rating) + ' للرتبة الكبرى التالية</small>' : '') + '<br><small>فوز ' + D.wins + ' · خسارة ' + D.losses + ' · مصنّفة اليوم ' + D.dayN + '/' + D.dayMax + ' (تتجدد 1:00 ليلاً)</small></div></div>'
            h += '<a class="bt g" href="' + D.base + '/live">⚡ ديول مباشر</a>'
            h += '<a class="bt" href="' + D.play + '?vs=ai">🤖 تدريب ضد الذكاء</a>'
            h += '<h3>🏆 تحدَّ لاعباً (يلعب دوكه الذكاء الاصطناعي)</h3>'
            h += D.opps.length ? D.opps.map(function (o, i) { return '<div class="op"><b>' + o.r.icon + ' ' + E(o.name) + '</b><span>' + o.rating + '</span><a class="bt s" href="' + D.play + '?vs=' + o.pid + '">تحدّ</a></div>' }).join('') : '<div class="dim">ما فيه لاعبين آخرين بدوك جاهز بعد.</div>'
            return h
        }
        function topTab() {
            var h = '<h3>🏆 أقوى اللاعبين</h3>'
            h += D.top.length ? D.top.map(function (o, i) { return '<div class="op"' + (o.me ? ' style="border-color:#f0c04a"' : '') + '><span>' + (['🥇', '🥈', '🥉'][i] || '#' + (i + 1)) + '</span><b>' + E(o.name) + '<br><small style="color:' + o.r.color + '">' + o.r.icon + ' ' + o.r.name + '</small><br><small class="dim">فوز ' + o.w + ' · خسارة ' + o.l + '</small></b><span>' + o.rating + '</span></div>' }).join('') : '<div class="dim">ما فيه مباريات مصنفة بعد.</div>'
            h += '<h3>🏅 الرتب</h3>' + D.tiers.map(function (t) { return '<div class="op"><b style="color:' + t[3] + '">' + t[2] + ' ' + t[1] + '</b><span>' + t[0] + '+</span></div>' }).join('')
            return h
        }
        function deckTab() {
            var s = stats(), e = err(), h = '<div class="bx c"><b>' + deck.length + '/' + D.size + '</b> بطاقة · وحوش ' + s.m + ' · سحر ' + s.s + ' · أفخاخ ' + s.t + (e ? '<div class="er">' + e + '</div>' : '<div class="ok">✔ الدوك جاهز</div>') + '</div>'
            h += '<button class="bt" id="sv"' + (e ? ' disabled' : '') + '>💾 حفظ الدوك</button>'
            h += '<h3>الدوك (اضغط للإزالة)</h3><div class="gr" id="dk">'
            var seen = {}, keys = deck.slice().sort(function (a, b) { var A = own[a], B = own[b]; return (B ? B.lv : 0) - (A ? A.lv : 0) })
            keys.forEach(function (k) { if (seen[k]) return; seen[k] = 1; var n = cnt(k); h += ST[k] ? sc(ST[k], n, 'data-rm="' + k + '"') : mc(own[k] || { n: k, img: '', lv: 4, atk: 0, def: 0 }, n, 'data-rm="' + E(k) + '"') })
            h += '</div><h3>مجموعتي (اضغط للإضافة)</h3><div class="fl">' + ['الكل', '★8', '★7', '★6', '★5', '★4', 'سحر/فخ'].map(function (t, i) { return '<button class="ch' + (flt === i ? ' on' : '') + '" data-f="' + i + '">' + t + '</button>' }).join('') + '</div><input id="qs" class="qs" placeholder="بحث بالاسم" value="' + E(q) + '"><div class="gr" id="cl">'
            if (flt === 6) D.st.forEach(function (x) { var left = Math.min(x.c, D.stMax) - cnt('k:' + x.k); if (left < 0) left = 0; h += sc(x, left, 'data-add="k:' + x.k + '"' + (left ? '' : ' style="opacity:.35"')) })
            else D.cards.forEach(function (c) {
                if (flt && flt <= 5 && c.lv !== 9 - flt) return
                if (q && c.n.toLowerCase().indexOf(q.toLowerCase()) < 0) return
                var left = Math.min(c.c, D.monMax) - cnt(c.n); if (left < 0) left = 0
                h += mc(c, left, 'data-add="' + E(c.n) + '"', left ? '' : ' dim')
            })
            return h + '</div>'
        }
        function pullTab() {
            return '<div class="bx"><div class="rt">🃏 ' + D.bonus + '</div><div>سحبات الديول (من متجر الرايد)<br><small>×1 = ' + D.cost.one + ' · ×10 = ' + D.cost.ten + ' (يضمن ★6+) · ★8 مضمون كل ' + D.pity8 + ' سحبة<br>🎴 كل سحبة: ' + D.stRate + '% سحر أو فخ</small></div></div><div class="pr"><button class="bt" data-p="1">سحب ×1</button><button class="bt g" data-p="10">سحب ×10</button></div><div class="gr" id="pr"></div>'
        }
        function draw() {
            var v = $('v'); v.innerHTML = tab === 'arena' ? arena() : tab === 'top' ? topTab() : tab === 'deck' ? deckTab() : pullTab()
            document.querySelectorAll('.tb button').forEach(function (b) { b.className = b.dataset.t === tab ? 'on' : '' })
            var qs = $('qs'); if (qs) qs.addEventListener('input', function () { q = qs.value; var p = qs.selectionStart; draw(); var n = $('qs'); n.focus(); n.setSelectionRange(p, p) })
        }
        function flash(lv) { var f = $('fx'); f.style.setProperty('--c', lv >= 8 ? '#ff4d6d' : lv >= 7 ? '#f0c04a' : '#b46bff'); f.className = ''; void f.offsetWidth; f.className = 'on' }
        document.addEventListener('click', function (e) {
            var t = e.target.closest('[data-t],[data-f],[data-add],[data-rm],[data-p],#sv'); if (!t) return
            if (t.dataset.t) { tab = t.dataset.t; return draw() }
            if (t.dataset.f) { flt = +t.dataset.f; return draw() }
            if (t.dataset.add) { var k = t.dataset.add, isS = k.indexOf('k:') === 0
                if (deck.length >= D.size) return toast('الدوك ممتلئ')
                if (isS ? (cnt(k) >= D.stMax || cnt(k) >= (ST[k] ? ST[k].c : 0)) : (cnt(k) >= D.monMax || cnt(k) >= (own[k] ? own[k].c : 0))) return toast('وصلت الحد الأقصى لهذه البطاقة')
                deck.push(k); return draw() }
            if (t.dataset.rm) { deck.splice(deck.indexOf(t.dataset.rm), 1); return draw() }
            if (t.id === 'sv') { if (busy) return; busy = true; post(D.base + '/deck', { deck: deck }).then(function (j) { busy = false; toast(j.ok ? '✔ تم حفظ الدوك' : j.message || 'تعذر الحفظ') }).catch(function () { busy = false; toast('خطأ بالاتصال') }); return }
            if (t.dataset.p) { if (busy) return; busy = true; var n = +t.dataset.p
                post(D.base + '/pull', { n: n }).then(function (j) { busy = false
                    if (!j.ok) return toast(j.message || 'تعذر السحب')
                    D.bonus = j.balance; var best = 0
                    j.results.forEach(function (r) { if (r.st) { var sx = ST['k:' + r.k]; if (sx) sx.c++; return } best = Math.max(best, r.lv); var o = own[r.n]; if (o) o.c++; else { o = own[r.n] = { n: r.n, img: r.img, lv: r.lv, atk: r.atk, def: r.def, c: 1 }; D.cards.push(o) } })
                    D.cards.sort(function (a, b) { return b.lv - a.lv || b.atk - a.atk }); draw(); flash(best)
                    var g = $('pr'); g.innerHTML = j.results.map(function (r, i) { var at = 'style="animation-delay:' + (i * .13) + 's"'; return r.st ? sc({ t: r.t, e: r.e, n: r.n }, 0, at).replace('class="mc ' + r.t + '"', 'class="mc ' + r.t + ' rv"') : mc(r, 0, at, ' rv') }).join('')
                }).catch(function () { busy = false; toast('خطأ بالاتصال') }) }
        })
        document.querySelectorAll('.tb button').forEach(function (b) { b.dataset.t = b.dataset.t })
        draw()
    }

    const CSS = `
.dh{display:flex;align-items:center;gap:10px;padding:12px 14px;font:900 17px Cairo,sans-serif}
#dv{max-width:520px;margin:0 auto;padding:0 12px 110px;font-family:Cairo,sans-serif}
.tb{display:flex;gap:6px;margin:4px 0 10px}.tb button{flex:1;padding:9px;border-radius:12px;border:1px solid #2b3a78;background:#0c1430;color:#cfd6ee;font:800 13px Cairo}.tb a{flex:1;padding:9px;border-radius:12px;border:1px solid #f0c04a;background:#0c1430;color:#f0c04a;font:800 13px Cairo;text-align:center;text-decoration:none}.tb button.on{background:#f0c04a;color:#111;border-color:#f0c04a}
.bx{display:flex;gap:12px;align-items:center;background:#101a3d;border:1px solid #2b3a78;border-radius:14px;padding:12px;margin:8px 0;color:#eef1f8}.bx.c{display:block;text-align:center}.bx small{color:#8d97b5}.rt{font:900 34px 'Reem Kufi',Cairo;color:#f0c04a}
.bt{display:block;width:100%;text-align:center;text-decoration:none;background:#f0c04a;color:#111;border:0;border-radius:12px;padding:11px;font:900 14px Cairo;margin:8px 0;cursor:pointer}.bt.s{width:auto;padding:6px 14px;margin:0}.bt.g{background:linear-gradient(90deg,#ff4d6d,#f0c04a)}.bt:disabled{opacity:.35}
h3{color:#f0c04a;margin:14px 0 6px;font:900 14px Cairo}.dim{color:#8d97b5}.er{color:#ff8a80;font-weight:800}.ok{color:#6dffa8;font-weight:800}
.op{display:flex;align-items:center;gap:10px;background:#0c1430;border:1px solid #2b3a78;border-radius:12px;padding:8px 12px;margin:6px 0;color:#eef1f8}.op b{flex:1}.op span{color:#f0c04a;font-weight:900}
.pr{display:flex;gap:8px}
.gr{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.mc{position:relative;aspect-ratio:3/4.3;border-radius:7px;border:2px solid #6b4c12;background:#222;overflow:hidden;cursor:pointer;font:800 9px/1.15 Cairo;color:#fff;text-align:center}
.mc img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.mc b{position:absolute;top:0;left:0;right:0;background:#000b;padding:1px 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc i{position:absolute;top:13px;left:2px;font-style:normal;color:#ffb3a8;text-shadow:0 1px 2px #000}.mc s{position:absolute;bottom:0;left:0;right:0;background:#000b;text-decoration:none;color:#f0c04a}
.mc s{display:flex;justify-content:space-around;direction:rtl;line-height:1;padding:2px 0}.mc s span{display:flex;flex-direction:column}.mc s em{font-style:normal;font-size:7px;color:#ff8a80}.mc s em.df{color:#8ec5ff}
.mc u{position:absolute;bottom:24px;right:2px;background:#f0c04a;color:#111;border-radius:99px;padding:0 5px;text-decoration:none}.mc.dim{opacity:.35}
.mc.l8{border-color:#ff4d6d;box-shadow:0 0 10px #ff4d6d}.mc.l7{border-color:#f0c04a;box-shadow:0 0 8px #f0c04a}.mc.l6{border-color:#b46bff}.mc.l5{border-color:#6ab7ff}.mc.l4{border-color:#6b7280}
.mc.s,.mc.t{display:grid;place-items:center;background:linear-gradient(160deg,#1a7a6c,#0c3a34)}.mc.t{background:linear-gradient(160deg,#7a2a6c,#3a0c34)}.mc .e{font-size:30px}.mc.s b,.mc.t b{top:auto;bottom:13px;background:none}.mc.s i,.mc.t i{top:2px}
.mc.rv{animation:rv .6s backwards}@keyframes rv{from{transform:scale(.2) rotateY(90deg);opacity:0}}
.fl{display:flex;gap:5px;overflow-x:auto;margin:6px 0}.ch{flex:0 0 auto;padding:5px 12px;border-radius:99px;border:1px solid #2b3a78;background:#0c1430;color:#cfd6ee;font:800 12px Cairo}.ch.on{background:#f0c04a;color:#111}
.qs{width:100%;padding:9px;border-radius:10px;border:1px solid #2b3a78;background:#0c1430;color:#fff;font:600 13px Cairo;margin:4px 0 8px}
#ts{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#101a3d;border:1px solid #f0c04a;color:#fff;padding:8px 16px;border-radius:99px;font:800 13px Cairo;opacity:0;pointer-events:none;transition:.3s;z-index:60}#ts.on{opacity:1}
#fx{position:fixed;inset:0;z-index:55;pointer-events:none;opacity:0;background:radial-gradient(circle,var(--c),transparent 70%)}#fx.on{animation:fxa 1.1s}@keyframes fxa{20%{opacity:.85}to{opacity:0}}`

    const season = require('./duelSeason').createSeason({ Player, getCatalog })

    function mount(app, ctx) {
        const { auth, jsonBody, securityHeaders, CODE_RE, html404, ownerSession, esc, navDrawerHTML, NAV_BTN, shellHead } = ctx
        // قبل كل مسارات الديول (ومنها المباشر)
        app.use((req, res, next) => /\/duel(\/|$)/i.test(req.path) ? season.roll().then(() => next(), next) : next())
        const sel = 'userId name username siteCode sessionVersion bonusPulls money duel duelPulls'

        async function pageUser(req, res) {
            securityHeaders(res)
            const code = String(req.params.code || '')
            if (!CODE_RE.test(code)) { html404(res); return null }
            const player = await Player.findOne({ siteCode: code }).select(sel).lean()
            if (!player) { html404(res); return null }
            const sess = ownerSession(req, player)
            if (!sess) { res.redirect(303, `/login?code=${code}`); return null }
            player.duel = await ensureDuel(player)
            return { code, player, sess }
        }

        app.get('/u/:code/duel', async (req, res) => {
            try {
                const u = await pageUser(req, res); if (!u) return
                const { code, player, sess } = u, d = player.duel
                const opps = (await Player.find({ 'duel.deckOk': true, userId: { $ne: player.userId } }).sort({ 'duel.rating': -1 }).limit(25)
                    .select('name username duel.pid duel.rating').lean()).map(o => ({ pid: o.duel.pid, name: o.username || o.name || 'لاعب', rating: o.duel.rating ?? 1000, r: rankOf(o.duel.rating) }))
                const top = (await Player.find({ 'duel.deckOk': true, $or: [{ 'duel.wins': { $gt: 0 } }, { 'duel.losses': { $gt: 0 } }] }).sort({ 'duel.rating': -1 }).limit(20)
                    .select('userId name username duel.rating duel.wins duel.losses').lean()).map(o => ({ name: o.username || o.name || 'لاعب', rating: o.duel.rating ?? 1000, w: o.duel.wins || 0, l: o.duel.losses || 0, me: o.userId === player.userId, r: rankOf(o.duel.rating) }))
                const rank = 1 + await Player.countDocuments({ 'duel.deckOk': true, 'duel.rating': { $gt: d.rating ?? START } })
                const D = {
                    base: `/u/${code}/duel`, play: `/u/${code}/duel/play`, csrf: auth.csrfForSession(sess),
                    cards: ownedList(d), deck: d.deck || [], st: cat.ALL_ST.map(x => ({ k: x.k, n: x.n, e: x.e, t: x.t, c: ownedMap(d)['k:' + x.k] || 0 })), stRate: Math.round(cat.ST_RATE * 100),
                    size: cat.DECK_SIZE, minMon: cat.MIN_MON, monMax: cat.MAX_MON, stMax: cat.MAX_ST,
                    bonus: Number(player[cat.COST.field]) || 0, cost: cat.COST, pity8: cat.PITY_8,
                    top, tiers: TIERS, me: rankOf(d.rating),
                    rating: d.rating ?? 1000, wins: d.wins || 0, losses: d.losses || 0, rank, opps,
                    dayN: d.daily && d.daily.day === today() ? d.daily.n : 0, dayMax: DAILY_RANKED
                }
                res.send(`${shellHead('الديول')}
<style>${CSS}</style>
<body><div class="dh">${NAV_BTN}<span>🃏 ديول الشخصيات</span></div>
<div id="dv"><div class="tb"><button data-t="arena">⚔️ الساحة</button><button data-t="deck">🛠️ الدوك</button><button data-t="pull">✨ السحب</button><a href="/u/${code}/duel/top">🏆 التوب</a></div><div id="v"></div></div>
<div id="ts"></div><div id="fx"></div>
${navDrawerHTML(code, D.csrf, 'duel', player.name)}
<script>window.__D=${jfs(D)};</script>
<script>(${hubClient.toString()})()</script></body></html>`)
            } catch (err) { console.error('duel hub error:', err); res.status(500).send('خطأ بالخادم') }
        })

        app.get('/u/:code/duel/play', async (req, res) => {
            try {
                const u = await pageUser(req, res); if (!u) return
                const { code, player, sess } = u, d = player.duel
                const mine = (d.deck || []).map(cat.spec).filter(Boolean)
                if (!d.deckOk || mine.length !== cat.DECK_SIZE) return res.redirect(303, `/u/${code}/duel`)
                const vs = String(req.query.vs || 'ai')
                let opp, oppName, oppId = 'ai'
                if (vs === 'ai') { opp = cat.aiDeck().map(cat.spec).filter(Boolean); oppName = '🤖 الذكاء الاصطناعي' }
                else {
                    if (!/^[a-f0-9]{10}$/.test(vs)) return html404(res)
                    const o = await Player.findOne({ 'duel.pid': vs, 'duel.deckOk': true }).select('userId name username duel.deck').lean()
                    if (!o || o.userId === player.userId) return html404(res)
                    opp = (o.duel.deck || []).map(cat.spec).filter(Boolean); oppName = o.username || o.name || 'لاعب'; oppId = vs
                    if (opp.length !== cat.DECK_SIZE) return html404(res)
                }
                const payload = Buffer.from(JSON.stringify({ u: player.userId, o: oppId, t: Date.now(), x: crypto.randomBytes(6).toString('hex') })).toString('base64url')
                const BOOT = { mine, opp, oppName, token: payload + '.' + sign(payload), csrf: auth.csrfForSession(sess), report: `/u/${code}/duel/result`, back: `/u/${code}/duel` }
                res.send(GAME.replace('__BOOT__', () => jfs(BOOT)))
            } catch (err) { console.error('duel play error:', err); res.status(500).send('خطأ بالخادم') }
        })

        require('./duelLive').mount(app, ctx, { Player, cat, GAME, ensureDuel, jfs, season }) // ⚡ المباشر

        season.mount(app, ctx, postAuth) // 🏆 التوب والجوائز

        // ───── POST helpers ─────
        async function postAuth(req, res) {
            res.set('Cache-Control', 'no-store')
            const fail = (s, message) => { res.status(s).json({ ok: false, message }); return null }
            if (!auth.authEnabled()) return fail(503, 'غير مفعّل حالياً.')
            if (!auth.sameOrigin(req)) return fail(403, 'طلب غير مسموح.')
            const sess = auth.readSession(req); if (!sess) return fail(401, 'انتهت الجلسة — سجّل الدخول من جديد.')
            const b = req.body || {}
            if (!auth.verifyCsrf(sess, b.csrf)) return fail(403, 'انتهت صلاحية الصفحة — حدّثها.')
            if (!throttle(sess.u)) return fail(429, 'بالراحة شوي.')
            const me = await Player.findOne({ userId: sess.u }).select(sel).lean()
            if (!me || (me.sessionVersion || 0) !== sess.v) return fail(401, 'انتهت الجلسة — سجّل الدخول من جديد.')
            me.duel = await ensureDuel(me)
            return { sess, b, me, fail }
        }

        app.post('/u/:code/duel/pull', jsonBody, async (req, res) => {
            try {
                const c = await postAuth(req, res); if (!c) return
                const { sess, b, me, fail } = c, n = Number(b.n) === 10 ? 10 : 1, cost = n === 10 ? cat.COST.ten : cat.COST.one, field = cat.COST.field
                if ((Number(me[field]) || 0) < cost) return fail(400, 'عملات السحب غير كافية.')
                const { cards, pity } = cat.pull(n, me.duel.pity || 0), inc = { [field]: -cost }, counts = {}
                cards.forEach(x => { const key = x.st ? 'k:' + x.k : x.n; counts[key] = (counts[key] || 0) + 1 })
                for (const [name, k] of Object.entries(counts)) inc['duel.cards.' + ek(name)] = k // السحر/الفخ مفتاحه k:xxx
                const upd = await Player.findOneAndUpdate({ userId: sess.u, [field]: { $gte: cost } }, { $inc: inc, $set: { 'duel.pity': pity } }, { new: true }).select(field).lean()
                if (!upd) return fail(400, 'عملات السحب غير كافية.')
                res.json({ ok: true, balance: Number(upd[field]) || 0, results: cards.map(x => x.st ? { st: true, k: x.k, n: x.n, e: x.e, t: x.t } : { n: x.n, img: x.img, lv: x.lv, atk: x.atk, def: x.def }) })
            } catch (err) { console.error('duel pull error:', err); res.status(500).json({ ok: false, message: 'خطأ بالخادم' }) }
        })

        app.post('/u/:code/duel/deck', jsonBody, async (req, res) => {
            try {
                const c = await postAuth(req, res); if (!c) return
                const { sess, b, me, fail } = c, deck = b.deck
                const e = cat.validate(deck, ownedMap(me.duel)); if (e) return fail(400, e)
                await Player.updateOne({ userId: sess.u }, { $set: { 'duel.deck': deck, 'duel.deckOk': true } })
                res.json({ ok: true })
            } catch (err) { console.error('duel deck error:', err); res.status(500).json({ ok: false, message: 'خطأ بالخادم' }) }
        })

        app.post('/u/:code/duel/result', jsonBody, async (req, res) => {
            try {
                const c = await postAuth(req, res); if (!c) return
                const { sess, b, me, fail } = c, win = b.win === true
                const [pl, sg] = String(b.token || '').split('.')
                if (!pl || !sg || sg.length !== sign(pl).length || !crypto.timingSafeEqual(Buffer.from(sg), Buffer.from(sign(pl)))) return fail(400, 'مباراة غير صالحة.')
                let t; try { t = JSON.parse(Buffer.from(pl, 'base64url').toString()) } catch (e) { return fail(400, 'مباراة غير صالحة.') }
                if (t.u !== sess.u || Date.now() - t.t > 3 * 3600e3) return fail(400, 'انتهت صلاحية المباراة.')
                const mark = { 'duel.used': { $ne: t.x } }, pushUsed = { $push: { 'duel.used': { $each: [t.x], $slice: -30 } } }
                if (Date.now() - t.t < MIN_MATCH_MS) { await Player.updateOne({ userId: sess.u, ...mark }, pushUsed); return res.json({ ok: true, message: 'المباراة قصيرة جداً — لم تُحتسب.' }) }
                if (t.o === 'ai') {
                    const r = await Player.updateOne({ userId: sess.u, ...mark }, { ...pushUsed, $inc: { 'duel.aiWins': win ? 1 : 0 } })
                    return res.json({ ok: true, message: (r.modifiedCount || r.nModified) ? (win ? 'فوز ضد الذكاء الاصطناعي ✔' : 'خسارة تدريبية') : 'سبق احتساب هذه المباراة.' })
                }
                const day = today(), dl = me.duel.daily && me.duel.daily.day === day ? me.duel.daily.n : 0
                if (dl >= DAILY_RANKED) { await Player.updateOne({ userId: sess.u, ...mark }, pushUsed); return res.json({ ok: true, message: `وصلت حد المباريات المصنفة اليوم (${DAILY_RANKED}).` }) }
                const o = await Player.findOne({ 'duel.pid': t.o }).select('userId duel.rating').lean()
                if (!o) return res.json({ ok: true, message: 'الخصم غير موجود.' })
                const Rm = me.duel.rating ?? START, Ro = o.duel.rating ?? START
                const newR = win ? Rm + winPoints(Rm, Ro) : afterLoss(Rm, 15), delta = newR - Rm
                const newOpp = win ? afterLoss(Ro, 5) : Ro + 5 // المدافع: نقاط قليلة
                const r = await Player.updateOne({ userId: sess.u, ...mark }, { ...pushUsed, $set: { 'duel.rating': newR, 'duel.daily': { day, n: dl + 1 } }, $inc: win ? { 'duel.wins': 1 } : { 'duel.losses': 1 } })
                if (!(r.modifiedCount || r.nModified)) return res.json({ ok: true, message: 'سبق احتساب هذه المباراة.' })
                await Player.updateOne({ userId: o.userId }, { $set: { 'duel.rating': newOpp }, $inc: win ? { 'duel.defL': 1 } : { 'duel.defW': 1 } })
                await (win ? season.win : season.lose)(sess.u)
                const got = await season.grantRanks(sess.u)
                res.json({ ok: true, message: `التصنيف ${Rm} ← ${newR} (${delta >= 0 ? '+' : ''}${delta}) 💰 ${win ? '+' : '-'}50,000${got.length ? ' 🎁 ' + got.join('، ') : ''}` })
            } catch (err) { console.error('duel result error:', err); res.status(500).json({ ok: false, message: 'خطأ بالخادم' }) }
        })
    }

    return { mount, catalog: cat }
}

module.exports = { create }
