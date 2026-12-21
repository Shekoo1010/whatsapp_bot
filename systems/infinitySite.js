// =====================================================================
// systems/infinitySite.js — صفحة زعيم ∞ بالموقع (قتال + فريق + تطوير + متجر)
// تُسجَّل من characterSite.js بعد registerCoopSite:
//   require('./infinitySite').registerInfinitySite(app, { Player, auth, jsonBody, esc, securityHeaders, html404,
//        CODE_RE, ownerSession, bossSession, safeImageUrl, shell })
// الراوتات:
//   GET  /u/:code/infinity        الصفحة
//   GET  /infinity/state          حالة القتال (استطلاع)
//   POST /infinity/join           انضمام
//   POST /infinity/team           حفظ الفريق {fighters:[≤1], supports:[≤2]}
//   POST /infinity/attack         هجوم {rush?}
//   POST /infinity/revive         إحياء {i}
//   GET  /infinity/shop           المتجر  ·  POST /infinity/shop/buy {id, character?}
//   GET  /infinity/evolve         معاينة التطوير  ·  POST /infinity/evolve {target, sacrifice:[3]}
// =====================================================================
const fs = require('fs')
const path = require('path')
const engine = require('./infinityBoss')
const core = require('./infinityCore')
const { createInfinityShopSystem } = require('./infinityShopSystem')
const { createInfinityEvolution } = require('./infinityEvolution')

const CSS = fs.readFileSync(path.join(__dirname, 'infinitySite.css'), 'utf8')
const CLIENT = fs.readFileSync(path.join(__dirname, 'infinitySite.client.js'), 'utf8')

const RANKS = ['SSS', 'SSS+', 'SSS++', 'UR I', 'UR II', 'UR III', 'EX', 'Ω', '∞']
const rankOf = c => (Number(c.evolutionLevel) || 0) > 0 ? (RANKS[c.evolutionLevel] || '∞') : String(c.rarity || '')

function registerInfinitySite(app, ctx) {
    const { Player, auth, jsonBody, esc, securityHeaders, html404, CODE_RE, ownerSession, bossSession, safeImageUrl, shell } = ctx
    const shop = createInfinityShopSystem({ Player, getCatalog: ctx.getCatalog || null })
    const evolution = createInfinityEvolution({ Player })

    // حد الطلبات لكل لاعب
    const hits = new Map()
    function rate(userId, max = 40, bucket = 'a') {
        const now = Date.now(), key = userId + ':' + bucket
        const arr = (hits.get(key) || []).filter(t => now - t < 60000)
        if (arr.length >= max) { hits.set(key, arr); return false }
        arr.push(now); hits.set(key, arr); return true
    }
    setInterval(() => {
        const now = Date.now()
        for (const [k, arr] of hits) { const f = arr.filter(t => now - t < 60000); if (f.length) hits.set(k, f); else hits.delete(k) }
    }, 5 * 60 * 1000).unref()

    // ───────── حالة آمنة للمتصفح ─────────
    async function stateOut(userId, since = 0) {
        const [st, p] = await Promise.all([
            engine.stateFor(userId, since),
            Player.findOne({ userId }).select('infinityTokens').lean()
        ])
        if (st.boss) st.boss.image = safeImageUrl(st.boss.image)
        if (st.me) st.me.members = st.me.members.map(m => ({ ...m, image: safeImageUrl(m.image) }))
        if (st.bosses) st.bosses = st.bosses.map(b => ({ ...b, image: safeImageUrl(b.image) }))
        if (st.result) st.result = { ...st.result, boss: { ...st.result.boss, image: safeImageUrl(st.result.boss.image) } }
        const t = (p && p.infinityTokens) || {}
        return { state: st, tokens: { revive: Number(t.revive) || 0, rush: Number(t.rush) || 0 } }
    }

    // الفريق: أقوى نسخة مؤهلة (EX+) من كل اسم
    function teamPayload(player) {
        const pool = core.eligibleByName(player.characters)
        const chars = [...pool.values()].map(c => ({ n: c.name, p: Number(c.power) || 0, r: rankOf(c) })).sort((a, b) => b.p - a.p)
        const sv = player.infinityTeam || {}
        return { chars, saved: { fighters: (sv.fighters || []).filter(n => pool.has(n)), supports: (sv.supports || []).filter(n => pool.has(n)) } }
    }

    // ───────── الصفحة ─────────
    app.get('/u/:code/infinity', async (req, res) => {
        try {
            securityHeaders(res)
            const code = String(req.params.code || '')
            if (!CODE_RE.test(code)) return html404(res)
            const player = await Player.findOne({ siteCode: code })
                .select('userId name username sessionVersion infinityTeam infinityEvolved infinityCoinStock money shards characters.name characters.power characters.rarity characters.evolutionLevel')
                .lean()
            if (!player) return html404(res)
            const sess = ownerSession(req, player)
            if (!sess) return res.redirect(303, `/login?code=${code}`)

            const [{ state, tokens }, shopData] = await Promise.all([stateOut(player.userId), shop.getShop(player.userId)])
            const data = { me: player.userId, state, tokens, shop: shopData, evolve: evolution.preview(player), team: teamPayload(player) }
            const js = CLIENT
                .split('__CODE__').join(shell.jsonForScript(code))
                .split('__CSRF__').join(shell.jsonForScript(auth.csrfForSession(sess)))
                .split('__DATA__').join(shell.jsonForScript(data))
            res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
${shell.head}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>زعيم انفينتي ∞</title>
<meta name="theme-color" content="#05010c">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;800&family=Oswald:wght@500;600;700&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <div class="topbar">${shell.navBtn}<span class="ttl">∞ INFINITY</span><a class="back" href="/u/${code}">↩ القائمة</a></div>
  ${shell.navDrawer(code, auth.csrfForSession(sess), 'infinity', player.name || player.username || 'لاعب')}
  <div class="tabs"><button type="button" id="tb" class="on">⚔ القتال</button><button type="button" id="tt">🎯 الفريق</button><button type="button" id="te">♾️ التطوير</button><button type="button" id="ts">🪙 المتجر</button></div>
  <section class="pane" id="pb"><div id="stagehost"></div><div id="binfo"></div></section>
  <section class="pane" id="pt" hidden></section>
  <section class="pane" id="pe" hidden></section>
  <section class="pane" id="ps" hidden></section>
</div>
<div class="toast" id="toast"></div>
<script>${js}</script>
</body>
</html>`)
        } catch (err) {
            console.error('infinity page error:', err)
            res.status(500).send('خطأ بالخادم')
        }
    })

    const guard = (fn, limit = 40, bucket = 'a') => async (req, res) => {
        res.set('Cache-Control', 'no-store')
        const fail = (status, code, message) => res.status(status).json({ ok: false, code, message })
        try {
            if (!auth.authEnabled()) return fail(503, 'DISABLED', 'غير مفعّل حالياً.')
            const sess = await bossSession(req)
            if (!sess) return fail(401, 'AUTH', 'انتهت الجلسة — سجّل الدخول من جديد.')
            if (req.method === 'POST') {
                if (!auth.sameOrigin(req)) return fail(403, 'ORIGIN', 'طلب غير مسموح.')
                if (!auth.verifyCsrf(sess, (req.body || {}).csrf)) return fail(403, 'CSRF', 'انتهت صلاحية الصفحة — حدّثها.')
            }
            if (!rate(sess.u, limit, bucket)) return fail(429, 'RATE', 'طلبات كثيرة، انتظر قليلاً.')
            await fn(req, res, sess, fail)
        } catch (err) {
            console.error('infinity route error:', err)
            fail(500, 'SERVER', 'خطأ بالخادم')
        }
    }

    app.get('/infinity/state', guard(async (req, res, sess) => {
        const since = Math.max(0, parseInt(req.query.since, 10) || 0)
        res.json({ ok: true, ...(await stateOut(sess.u, since)) })
    }, 120, 'state'))

    app.post('/infinity/join', jsonBody, guard(async (req, res, sess, fail) => {
        const p = await Player.findOne({ userId: sess.u }).select('name username').lean()
        const lock = await require('./bossLock').acquire('infinity', req, sess.u)
        if (!lock.ok) return fail(403, 'MULTI', lock.message)
        const r = await engine.join(sess.u, (p && (p.name || p.username)) || 'لاعب')
        if (r.ok) await lock.commit(); else lock.rollback()
        if (!r.ok) return fail(400, 'JOIN', r.message || 'تعذر الانضمام')
        res.json({ ok: true })
    }))

    app.post('/infinity/team', jsonBody, guard(async (req, res, sess, fail) => {
        const b = req.body || {}
        const clean = a => Array.isArray(a) ? a.map(x => typeof x === 'string' ? x.slice(0, 80) : '').filter(Boolean) : null
        const f = clean(b.fighters), s = clean(b.supports)
        if (!f || !s || f.length > 3 || s.length > 2) return fail(400, 'BAD', 'اختيار غير صحيح.')
        const all = [...f, ...s]
        if (new Set(all).size !== all.length) return fail(400, 'BAD', 'لا تكرر نفس الشخصية.')
        const r = await engine.setTeam(sess.u, f, s)
        if (!r.ok) return fail(400, 'TEAM', r.message || 'تعذر الحفظ')
        res.json({ ok: true, fighters: r.fighters, supports: r.supports })
    }, 20, 'team'))

    app.post('/infinity/attack', jsonBody, guard(async (req, res, sess, fail) => {
        const lock = await require('./bossLock').acquire('infinity', req, sess.u)
        if (!lock.ok) return fail(403, 'MULTI', lock.message)
        const r = await engine.attack(sess.u, { rush: !!(req.body || {}).rush })
        if (r.ok) await lock.commit(); else lock.rollback()
        if (!r.ok) return fail(400, 'ATTACK', r.message || 'تعذر الهجوم')
        res.json(r)
    }, 60, 'attack'))

    app.post('/infinity/revive', jsonBody, guard(async (req, res, sess, fail) => {
        const r = await engine.revive(sess.u, parseInt((req.body || {}).i, 10))
        if (!r.ok) return fail(400, 'REVIVE', r.message || 'تعذر الإحياء')
        res.json({ ok: true })
    }, 20, 'revive'))

    app.get('/infinity/shop', guard(async (req, res, sess) => {
        res.json({ ok: true, shop: await shop.getShop(sess.u), targets: await shop.getShardTargets(sess.u), sssList: shop.getSssList() })
    }))

    app.post('/infinity/shop/buy', jsonBody, guard(async (req, res, sess, fail) => {
        const b = req.body || {}
        const r = await shop.buy(sess.u, String(b.id || ''), { character: typeof b.character === 'string' ? b.character.slice(0, 80) : '' })
        if (!r.ok) return fail(400, r.code, r.message)
        res.json({ ok: true, item: r.item, got: r.got, shop: r.shop })
    }, 20, 'buy'))

    app.get('/infinity/evolve', guard(async (req, res, sess, fail) => {
        const p = await Player.findOne({ userId: sess.u }).select('infinityEvolved infinityCoinStock money shards characters.name characters.power characters.evolutionLevel').lean()
        if (!p) return fail(404, 'NO_ACCOUNT', 'لا تملك حساباً')
        res.json({ ok: true, evolve: evolution.preview(p) })
    }))

    app.post('/infinity/evolve', jsonBody, guard(async (req, res, sess, fail) => {
        const b = req.body || {}
        if (!Array.isArray(b.sacrifice) || b.sacrifice.length > 10) return fail(400, 'BAD', 'اختيار غير صحيح.')
        const r = await evolution.evolve(sess.u, { target: b.target, sacrifice: b.sacrifice })
        if (!r.ok) return fail(400, r.code, r.message)
        res.json(r)
    }, 6, 'evolve'))
}

module.exports = { registerInfinitySite }
