// ⛔ منع لاعب من جميع الزعماء (للمطور فقط) — باقي البوت يشتغل له عادي
// يشمل: الزعيم العالمي · الرايد · الكو اوب · انفينتي · زعيم السفينة · كوراما والجوبي
// التخزين: نفس كولكشن BossLock بنوع 'ban' (بدون تاريخ انتهاء = دائم لين المطور يرفعه)
const crypto = require('crypto')
const BossLock = require('../models/BossLock')

const MESSAGE = '⛔ تم منعك من دخول الزعماء من قبل الإدارة.'
const SITE_PATHS = new Set([
    '/boss/attack', '/raid/attack', '/coop/join', '/coop/ready', '/coop/attack',
    '/infinity/join', '/infinity/attack', '/infinity/revive',
    '/ship/boss/attack', '/ship/boss/summon'
])
const WA_COMMANDS = new Set([
    '.هجوم', '.اقضي', '.اباده', '.co-op', '.مقاتلة', '.غزو_رايد',
    '.هجوم_زعيم_السفينة', '.استدعاء_زعيم_السفينة'
])

const keyOf = userId => String(userId || '').split('@')[0].split(':')[0]
const publicId = userId => crypto.createHash('sha256').update('gal:' + String(userId)).digest('hex').slice(0, 12)

let cache = null // Set
let pending = null
async function list() {
    if (cache) return cache
    if (!pending) pending = BossLock.find({ boss: 'ban' }).lean()
        .then(rows => (cache = new Set(rows.map(r => r.key))))
        .finally(() => { pending = null })
    return pending
}
async function isBanned(userId) {
    try { return (await list()).has(keyOf(userId)) }
    catch (e) { console.error('boss ban check:', e.message); return false }
}
async function setBan(userId, on) {
    const q = { boss: 'ban', cycle: '-', key: keyOf(userId) }
    if (on) await BossLock.updateOne(q, { $set: { userId } }, { upsert: true })
    else await BossLock.deleteOne(q)
    cache = null
}

// رسالة أوامر الواتساب (يرجع true إذا انمنع)
async function blockWhatsApp(text, userId, reply) {
    const cmd = String(text || '').trim()
    const hit = WA_COMMANDS.has(cmd) || (cmd.startsWith('.هجوم ') && !cmd.startsWith('.هجوم الخصم'))
    if (!hit || !(await isBanned(userId))) return false
    await reply(MESSAGE)
    return true
}

// بوابة الموقع + راوتات المطور. لازم تُركّب قبل بقية الراوتات
function mount(app, { Player, isDev, jsonBody }) {
    const auth = require('./siteAuth')
    app.use(async (req, res, next) => {
        try {
            if (req.method !== 'POST') return next()
            const path = String(req.path || '').toLowerCase().replace(/\/+$/, '')
            if (!SITE_PATHS.has(path)) return next()
            const sess = auth.readSession(req)
            if (!sess || !(await isBanned(sess.u))) return next()
            res.set('Cache-Control', 'no-store')
            res.status(403).json({ ok: false, code: 'BOSS_BANNED', message: MESSAGE, error: MESSAGE })
        } catch (e) { console.error('boss ban gate:', e.message); next() }
    })

    async function findByPublicId(id) {
        const rows = await Player.find({}).select('userId').lean()
        const hit = rows.find(r => publicId(r.userId) === id)
        return hit ? hit.userId : null
    }

    app.post('/dev/bossban', jsonBody, async (req, res) => {
        res.set('Cache-Control', 'no-store')
        const fail = (s, message) => res.status(s).json({ ok: false, message })
        try {
            if (!auth.sameOrigin(req)) return fail(403, 'طلب غير مسموح.')
            const sess = auth.readSession(req)
            if (!sess || !isDev(sess.u)) return fail(403, 'للمطور فقط.')
            const b = req.body || {}
            if (!auth.verifyCsrf(sess, b.csrf)) return fail(403, 'حدّث الصفحة وأعد المحاولة.')
            const me = await Player.findOne({ userId: sess.u }).select('sessionVersion').lean()
            if (!me || (me.sessionVersion || 0) !== sess.v) return fail(401, 'سجّل الدخول من جديد.')
            const id = String(b.id || '')
            if (!/^[a-f0-9]{12}$/.test(id)) return fail(400, 'معرّف غير صحيح.')
            const userId = await findByPublicId(id)
            if (!userId) return fail(404, 'اللاعب غير موجود.')
            if (isDev(userId)) return fail(400, 'ما تقدر تمنع المطور.')
            if (typeof b.ban === 'boolean') await setBan(userId, b.ban)
            res.json({ ok: true, banned: await isBanned(userId) })
        } catch (e) { console.error('boss ban api:', e); fail(500, 'خطأ بالخادم') }
    })
}

// ───────── واجهة المطور: اضغط على لاعب ← قائمة خيارات ─────────
function devClient(CSRF, CODE) {
    var box = null
    function close() { if (box) { box.remove(); box = null } }
    function api(body) {
        body.csrf = CSRF
        return fetch('/dev/bossban', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
            .then(function (r) { return r.json() })
    }
    function el(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e }
    function open(id, name) {
        close()
        box = el('div', 'dv-ov')
        var sh = el('div', 'dv-sh'), title = el('div', 'dv-t', name), st = el('div', 'dv-s', '⏳ جاري التحميل…')
        var view = el('a', 'dv-b', '👁️ الدخول إلى شخصياته'); view.href = '/players/open?id=' + id + '&b=' + CODE
        var ban = el('button', 'dv-b dv-x', '…'); ban.type = 'button'; ban.disabled = true
        var no = el('button', 'dv-b', 'إلغاء'); no.type = 'button'; no.onclick = close
        sh.append(title, st, ban, view, no); box.appendChild(sh); document.body.appendChild(box)
        box.addEventListener('click', function (e) { if (e.target === box) close() })
        var banned = false, armed = false
        function paint() {
            armed = false
            st.textContent = banned ? '⛔ ممنوع من جميع الزعماء' : '✅ مسموح له بالزعماء'
            ban.textContent = banned ? '🔓 رفع الباند' : '⛔ باند من الزعماء'
            ban.disabled = false
        }
        function done(j) { if (j.ok) { banned = j.banned; paint() } else { st.textContent = '❌ ' + j.message; ban.disabled = true } }
        function err() { st.textContent = '❌ تعذّر الاتصال' }
        api({ id: id }).then(done).catch(err)
        ban.onclick = function () {
            if (!banned && !armed) { armed = true; ban.textContent = 'اضغط مرة ثانية للتأكيد'; return }
            ban.disabled = true
            api({ id: id, ban: !banned }).then(done).catch(err)
        }
    }
    var badge = el('div', 'dv-on', '🛠️ وضع المطور')
    document.body.appendChild(badge)
    document.addEventListener('click', function (e) {
        if (e.target.closest('.dv-ov')) return
        var t = e.target.closest('[data-pid], a.pc[href*="/players/open"]')
        if (!t) return
        e.preventDefault(); e.stopPropagation()
        var id = t.getAttribute('data-pid') || new URL(t.href, location.href).searchParams.get('id')
        var n = t.querySelector('.tp-mid>b, .tp-un, .pi>b')
        open(id, n ? n.textContent : 'لاعب')
    }, true)
}

const DEV_CSS = `.dv-on{position:fixed;top:calc(4px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:998;pointer-events:none;background:#151b2e;border:1px solid #f0c04a;color:#f0c04a;border-radius:10px;padding:2px 10px;font:800 11px Cairo,sans-serif}
[data-pid]{cursor:pointer}.dv-ov{position:fixed;inset:0;z-index:999;background:rgba(3,5,12,.72);display:flex;align-items:flex-end;justify-content:center;font-family:'Cairo',sans-serif}
.dv-sh{width:100%;max-width:480px;background:#0f1422;border:1.5px solid #f0c04a;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;color:#eef1f8;text-align:center}
.dv-t{font-weight:900;font-size:17px}.dv-s{font-size:13px;color:#8891a3}
.dv-b{display:block;box-sizing:border-box;width:100%;padding:13px;border-radius:14px;border:1px solid #2a3350;background:#151b2e;color:#eef1f8;font:900 15px 'Cairo',sans-serif;text-decoration:none;cursor:pointer}
.dv-x{border-color:#ff3860;color:#ff6b85}.dv-b:disabled{opacity:.5}`

function devAssets(csrf, code) {
    const j = v => JSON.stringify(String(v)).replace(/</g, '\\u003c')
    return `<style>${DEV_CSS}</style><script>(${devClient.toString()})(${j(csrf)},${j(code)})</script>`
}

module.exports = { mount, isBanned, setBan, blockWhatsApp, devAssets, publicId, MESSAGE }
