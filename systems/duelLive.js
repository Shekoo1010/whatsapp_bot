// ⚡ الديول المباشر: لاعب ضد لاعب (غرف بالذاكرة + مزامنة HTTP، بدون مكتبات جديدة)
const crypto = require('crypto')
const { rankOf, today, START, winPoints, afterLoss } = require('./duelRanks')
const GONE = 45000, DAILY = 10
const rooms = new Map(), queue = new Map()

// يعمل داخل صفحة اللعبة ويستبدل دوال الذكاء الاصطناعي بأوامر الخصم الحقيقي
function liveClient() {
    var L = BOOT.live, me = L.me, out = [], sent = 0, got = 0, acts = [], answers = [], inflight = false, reported = false, idle = Date.now()
    var s = L.seed >>> 0
    function rnd(n) { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n) }
    shuf = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t } return a }
    function send(m) { out.push(m); idle = Date.now() }
    function post(url, b) { b.csrf = BOOT.csrf; b.room = L.room; return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(function (r) { return r.json() }) }
    async function waitFor(f) { while (!f()) await sleep(120) }

    startDuel = function () {
        G = { p: [], turn: 0, n: 0, phase: 'draw', sum: false, sel: null, trib: null, busy: true, over: false }
        var both = L.decks.map(function (list) {
            var d = mkDeck(list), p = { lp: 8000, shown: 8000, deck: d, hand: [], mz: [null, null, null, null, null], sz: [null, null, null, null, null], gy: [] }
            for (var i = 0; i < 5; i++) p.hand.push(d.pop())
            var fr = function (c) { return c.t === 'm' && nd(c.lv) === 0 }
            for (var q = 0; q < 2; q++) if (p.hand.filter(fr).length < 2) { var k = d.findIndex(fr), h = p.hand.findIndex(function (c) { return !fr(c) }); if (k >= 0 && h >= 0) { var t = p.hand[h]; p.hand[h] = d[k]; d[k] = t } }
            return p
        })
        G.p = [both[me], both[1 - me]]
        var f = rnd(2) ^ me
        $('ovt').textContent = f ? 'القرعة: الخصم يبدأ' : 'القرعة: تبدأ أنت'; render()
        setTimeout(function () { $('ov').style.display = 'none'; startTurn(f); pump() }, 1600)
    }
    ai = function () {}
    var sum0 = doSummon, atk0 = attack, sp0 = spell, set0 = setTrap, end0 = endTurn
    doSummon = function (p, hi, pos, tb) { if (p === 0) send({ a: 'sum', hi: hi, pos: pos, tb: tb.slice() }); return sum0(p, hi, pos, tb) }
    attack = function (p, mi, ti) { if (p === 0) send({ a: 'atk', mi: mi, ti: ti }); return atk0(p, mi, ti) }
    spell = function (p, hi) { if (p === 0) send({ a: 'sp', hi: hi }); return sp0(p, hi) }
    setTrap = function (p, hi) { if (p === 0) send({ a: 'set', hi: hi }); return set0(p, hi) }
    endTurn = function () { if (G.turn === 0) send({ a: 'end' }); return end0() }

    trapWin = async function (o, w) {
        var O = G.p[o], el = [], was = G.busy, pk = -1
        O.sz.forEach(function (x, i) { if (x && x.c.w === w && x.at < G.n) el.push(i) })
        if (!el.length) return null
        G.busy = true
        if (o === 0) {
            var t = setTimeout(function () { var b = $('mdc').querySelector('[data-v="-1"]'); if (b) b.click() }, 10000)
            pk = await ask(w === 'atk' ? '⚠️ الخصم يهاجم! تفعّل فخاً؟' : '⚠️ الخصم استدعى وحشاً! تفعّل فخاً؟', el.map(function (i) { return [O.sz[i].c.n, i] }))
            clearTimeout(t); send({ a: 'trap', pk: pk })
        } else { await waitFor(function () { return answers.length || G.over }); pk = answers.length ? answers.shift() : -1 }
        G.busy = was
        if (el.indexOf(pk) < 0) return null
        var c = O.sz[pk].c; O.sz[pk] = null; O.gy.push(c); render(); await showCard(c, 'فخ مُفعَّل!'); return c.k
    }
    // تغيير الوضع / القلب / الطور
    document.addEventListener('click', function (e) {
        var b = e.target.closest('[data-a]'); if (!b || !G || G.over || G.turn !== 0 || G.busy) return
        var a = b.dataset.a
        if (a === 'fp' || a === 'ps') send({ a: a, i: G.sel.i })
        if (a === 'nx' && G.phase !== 'main2') send({ a: 'nx' })
    }, true)
    async function pump() {
        while (!G.over) {
            await waitFor(function () { return G.over || (acts.length && G.turn === 1 && G.phase !== 'draw') })
            if (G.over) return
            var m = acts.shift(), P = G.p[1]
            if (m.a === 'sum') await doSummon(1, m.hi, m.pos, m.tb)
            if (m.a === 'atk') await attack(1, m.mi, m.ti)
            if (m.a === 'sp') await spell(1, m.hi)
            if (m.a === 'set') setTrap(1, m.hi)
            if (m.a === 'end') await endTurn()
            if (m.a === 'nx') { G.phase = G.phase === 'main' ? 'battle' : 'main2'; render() }
            if (m.a === 'ps') { var x = P.mz[m.i]; x.pos = x.pos === 'a' ? 'd' : 'a'; x.chg = true; render() }
            if (m.a === 'fp') {
                var y = P.mz[m.i]; y.fd = false; y.pos = 'a'; y.chg = true; render(); fx($('m1_' + m.i))
                var k = await trapWin(0, 'sum')
                if (k === 'hol' && ea(y) <= 2000) await destroy(1, m.i); if (k === 'sel') { y.pos = 'd'; render() }
            }
        }
    }
    finish = function (w) {
        if (G.over) return; G.over = true
        $('md').style.display = 'none'
        var o = $('ov'); o.style.display = 'grid'
        o.innerHTML = '<div><h1>' + (w === 0 ? 'فزت! 👑' : 'خسرت') + '</h1><div id="rs" style="margin:10px">جاري تأكيد النتيجة...</div><a class="btn" href="' + L.lobby + '">رجوع</a></div>'
        var winner = w === 0 ? me : 1 - me, tries = 0
        reported = true
        ;(function report() {
            post(L.result, { winner: winner }).then(function (j) { $('rs').textContent = j.message; if (j.pending && ++tries < 40) setTimeout(report, 1500) }).catch(function () { if (++tries < 40) setTimeout(report, 1500) })
        })()
    }
    // ⏱️ 40 ثانية لكل حركة (استدعاء / فخ / سحر / هجوم)
    var clock = document.createElement('div')
    clock.style.cssText = 'position:fixed;left:8px;top:calc(50% - 18px);z-index:34;background:#000c;border:2px solid #f0c04a;border-radius:99px;padding:3px 10px;font:900 16px Cairo;display:none'
    document.body.appendChild(clock)
    setInterval(function () {
        var on = G && !G.over && G.turn === 0 && !G.busy
        if (!on) { idle = Date.now(); clock.style.display = 'none'; return }
        var left = Math.ceil((40000 - (Date.now() - idle)) / 1000)
        clock.style.display = 'block'; clock.textContent = '⏱️ ' + Math.max(0, left); clock.style.color = left <= 10 ? '#ff5a4d' : '#fff'
        if (left <= 0) { idle = Date.now(); G.sel = null; G.trib = null; endTurn() }
    }, 250)
    setInterval(function () {
        if (inflight) return; inflight = true
        var batch = out.slice(sent)
        post(L.sync, { at: sent, out: batch, from: got }).then(function (j) {
            inflight = false; if (!j.ok) return
            sent = j.have
            j.msgs.forEach(function (m) { got++; idle = Date.now(); if (m.a === 'trap') answers.push(m.pk); else acts.push(m) })
            if (j.gone && !reported && G) { G.over = false; finish(0) }
        }).catch(function () { inflight = false })
    }, 800)
}

function mount(app, ctx, { Player, cat, GAME, ensureDuel, jfs, season }) {
    const { auth, jsonBody, securityHeaders, CODE_RE, html404, ownerSession, shellHead } = ctx
    async function page(req, res) {
        securityHeaders(res)
        const code = String(req.params.code || '')
        if (!CODE_RE.test(code)) { html404(res); return null }
        const player = await Player.findOne({ siteCode: code }).select('userId name username siteCode sessionVersion duel').lean()
        if (!player) { html404(res); return null }
        const sess = ownerSession(req, player)
        if (!sess) { res.redirect(303, `/login?code=${code}`); return null }
        player.duel = await ensureDuel(player)
        return { code, player, sess }
    }
    const api = fn => async (req, res) => {
        try {
            res.set('Cache-Control', 'no-store')
            const sess = auth.sameOrigin(req) && auth.readSession(req), b = req.body || {}
            if (!sess || !auth.verifyCsrf(sess, b.csrf)) return res.status(403).json({ ok: false, message: 'حدّث الصفحة.' })
            await fn(sess.u, b, res)
        } catch (e) { console.error('duel live error:', e); res.status(500).json({ ok: false, message: 'خطأ بالخادم' }) }
    }
    const clean = () => { const n = Date.now(); for (const [id, r] of rooms) if (n - r.made > 3 * 3600e3 || r.p.every(p => n - (p.seen || r.made) > 5 * 60e3)) rooms.delete(id) }

    app.get('/u/:code/duel/live', async (req, res) => {
        try {
            const u = await page(req, res); if (!u) return
            const D = { csrf: auth.csrfForSession(u.sess), base: `/u/${u.code}/duel` }
            res.send(`${shellHead('ديول مباشر')}<body style="text-align:center;font-family:Cairo,sans-serif;padding:80px 16px">
<h2>⚡ ديول مباشر</h2><p id="s">جاري البحث عن خصم...</p><a href="${D.base}" style="color:#f0c04a">إلغاء</a>
<script>var D=${jfs(D)};(function f(){fetch(D.base+'/live/find',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csrf:D.csrf})}).then(function(r){return r.json()}).then(function(j){if(j.room)return location.replace(D.base+'/live/play?r='+j.room);if(!j.ok)document.getElementById('s').textContent=j.message;setTimeout(f,2000)}).catch(function(){setTimeout(f,3000)})})()</script></body></html>`)
        } catch (e) { console.error(e); res.status(500).send('خطأ بالخادم') }
    })

    app.post('/u/:code/duel/live/find', jsonBody, api(async (uid, b, res) => {
        clean()
        const now = Date.now()
        for (const [id, r] of rooms) if (!r.done && now - r.made < 30000 && r.p.some(p => p.u === uid && !p.joined)) return res.json({ ok: true, room: id })
        const me = await Player.findOne({ userId: uid }).select('userId name username duel').lean()
        const deck = me && me.duel && me.duel.deckOk && (me.duel.deck || []).map(cat.spec).filter(Boolean)
        if (!deck || deck.length !== cat.DECK_SIZE) return res.json({ ok: false, message: 'جهّز دوكك أولاً.' })
        const day = me.duel.daily
        if (day && day.day === today() && day.n >= DAILY) return res.json({ ok: false, message: `خلصت مبارياتك (${DAILY}/${DAILY}). تتجدد الساعة 1:00 ليلاً.` })
        const mine = { u: uid, name: me.username || me.name || 'لاعب', deck }
        const other = [...queue.values()].find(q => q.u !== uid && now - q.at < 6000)
        if (!other) { queue.set(uid, { ...mine, at: now }); return res.json({ ok: true }) }
        queue.delete(other.u); queue.delete(uid)
        const id = crypto.randomBytes(8).toString('hex')
        rooms.set(id, { made: now, seed: crypto.randomInt(2 ** 31), p: [other, mine].map(x => ({ u: x.u, name: x.name, deck: x.deck, msgs: [], seen: 0, joined: false, claim: null })), done: null })
        res.json({ ok: true, room: id })
    }))

    app.get('/u/:code/duel/live/play', async (req, res) => {
        try {
            const u = await page(req, res); if (!u) return
            const base = `/u/${u.code}/duel`, id = String(req.query.r || ''), r = rooms.get(id)
            const me = r ? r.p.findIndex(p => p.u === u.player.userId) : -1
            if (me < 0 || r.done || r.p[me].joined) return res.redirect(303, base)
            r.p[me].joined = true; r.p[me].seen = Date.now()
            const op = await Player.findOne({ userId: r.p[1 - me].u }).select('duel.rating').lean(), rk = rankOf(op && op.duel && op.duel.rating)
            const BOOT = { oppName: `${rk.icon} ${r.p[1 - me].name}`, csrf: auth.csrfForSession(u.sess), back: base,
                live: { room: id, me, seed: r.seed, decks: r.p.map(p => p.deck), sync: base + '/live/sync', result: base + '/live/result', lobby: base } }
            const start = 'startDuel(BOOT.mine,BOOT.opp);'
            res.send(GAME.replace('__BOOT__', () => jfs(BOOT)).replace(start, () => `(${liveClient.toString()})();\n${start}`))
        } catch (e) { console.error(e); res.status(500).send('خطأ بالخادم') }
    })

    const find = (uid, id) => { const r = rooms.get(String(id)); const i = r ? r.p.findIndex(p => p.u === uid) : -1; return i < 0 ? null : { r, me: r.p[i], op: r.p[1 - i], i } }
    const isGone = (r, p) => Date.now() - (p.seen || r.made) > GONE

    app.post('/u/:code/duel/live/sync', jsonBody, api(async (uid, b, res) => {
        const f = find(uid, b.room); if (!f) return res.json({ ok: false })
        const { r, me, op } = f; me.seen = Date.now()
        const at = Number(b.at) || 0
        if (Array.isArray(b.out)) b.out.slice(0, 50).forEach((m, k) => { if (at + k === me.msgs.length && me.msgs.length < 2000) me.msgs.push(m) })
        res.json({ ok: true, have: me.msgs.length, msgs: op.msgs.slice(Math.max(0, Number(b.from) || 0)), gone: !r.done && isGone(r, op) })
    }))

    // تُحتسب النتيجة فقط إذا اتفق الطرفان، أو إذا انقطع الخصم
    app.post('/u/:code/duel/live/result', jsonBody, api(async (uid, b, res) => {
        const f = find(uid, b.room); if (!f) return res.json({ ok: true, message: 'انتهت الغرفة.' })
        const { r, me, op, i } = f; me.seen = Date.now()
        if (r.done) return res.json({ ok: true, message: r.done })
        me.claim = b.winner === 0 ? 0 : 1
        const left = isGone(r, op)
        if (left && (!op.joined || me.claim !== i)) return res.json({ ok: true, message: r.done = 'لم تُحتسب المباراة.' })
        if (!left && op.claim === null) return res.json({ ok: true, pending: true, message: 'بانتظار تأكيد الخصم...' })
        if (!left && op.claim !== me.claim) return res.json({ ok: true, message: r.done = 'النتيجتان مختلفتان — لم تُحتسب.' })
        r.done = 'جاري الحفظ...'
        const w = r.p[me.claim], l = r.p[1 - me.claim], day = today()
        const [a, c] = await Promise.all([w, l].map(p => Player.findOne({ userId: p.u }).select('duel.rating duel.daily').lean()))
        const n = x => x.duel.daily && x.duel.daily.day === day ? x.duel.daily.n : 0
        if (n(a) >= DAILY || n(c) >= DAILY) return res.json({ ok: true, message: r.done = 'انتهت المباراة (أحدكما وصل الحد اليومي).' })
        const Rw = a.duel.rating ?? START, Rl = c.duel.rating ?? START, d = winPoints(Rw, Rl), newL = afterLoss(Rl, 15)
        await Player.updateOne({ userId: w.u }, { $set: { 'duel.rating': Rw + d, 'duel.daily': { day, n: n(a) + 1 } }, $inc: { 'duel.wins': 1 } })
        await Player.updateOne({ userId: l.u }, { $set: { 'duel.rating': newL, 'duel.daily': { day, n: n(c) + 1 } }, $inc: { 'duel.losses': 1 } })
        await season.win(w.u); await season.lose(l.u)
        await season.grantRanks(w.u)
        const rw = rankOf(Rw + d), rl = rankOf(newL)
        res.json({ ok: true, message: r.done = `الفائز +${d} و+50 ألف ${rw.icon} ${rw.name} · الخاسر -${Rl - newL} و-50 ألف ${rl.icon} ${rl.name}` })
    }))
}

module.exports = { mount }
