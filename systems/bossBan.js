// ⏳ تقييد الزعماء (للمطور فقط) — اللاعب المقيّد يقدر يشارك بزعيمين فقط من كل نوع باليوم، وباقي البوت يشتغل له عادي
// يشمل: الزعيم العالمي · الرايد · الكو اوب · انفينتي · زعيم السفينة · كوراما والجوبي
// الزعيم الواحد يُحسب مرة واحدة مهما تكررت ضرباته عليه. العداد يتصفّر 12 بالليل بتوقيت السعودية
// التخزين: كولكشن BossLock — 'ban' قائمة المقيّدين (دائمة) و 'quota' زعماء اليوم
const crypto = require('crypto')
const BossLock = require('../models/BossLock')

const DAILY_BOSSES = 2
const MESSAGE = '⛔ خلصت مشاركاتك: مسموح لك بزعيمين فقط من هذا النوع باليوم. تتجدد الساعة 12 بالليل بتوقيت السعودية.'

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

// تاريخ اليوم بتوقيت السعودية (UTC+3 ثابت)
const saudiDay = () => new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
// عدّاد مستقل لكل نوع (كوراما والجوبي نوع واحد: الوحوش)
const cycleKey = type => `${saudiDay()}|${type === 'kurama' || type === 'juubi' ? 'beast' : type}`

// معرّف الزعيم الحالي (null = لا يوجد زعيم نشط)
async function bossId(type, ref) {
    if (type === 'ship') {
        const s = await require('../models/Ship').findOne({ shipId: ref }).select('bossActive bossSessionId').lean()
        return s && s.bossActive ? `ship:${ref}:${s.bossSessionId}` : null
    }
    if (type === 'kurama' || type === 'juubi') return `${type}:${ref}`
    if (type === 'world') {
        const b = await require('../models/Boss').findOne().select('_id').lean()
        return b ? `world:${b._id}` : null
    }
    const Model = require({ raid: '../models/Raid', coop: '../models/CoOp', infinity: '../models/InfinityRaid' }[type])
    const d = await Model.findOne(type === 'coop' ? {} : { active: true }).select('active startedAt raidKey').lean()
    if (!d || !d.active) return null
    return `${type}:${d._id}:${type === 'coop' ? d.raidKey || 0 : d.startedAt || 0}`
}

const allowed = { ok: true, release: async () => {} }
const denied = { ok: false, message: MESSAGE, release: async () => {} }

// يحجز مشاركة قبل الهجوم/الانضمام. استدعِ release() لو فشلت المحاولة حتى ما تنحسب
async function claim(userId, type, ref) {
    if (!(await isBanned(userId))) return allowed
    try {
        const id = await bossId(type, ref)
        if (!id) return allowed // لا يوجد زعيم: الهجوم نفسه سيرفض
        const q = { boss: 'quota', cycle: cycleKey(type), key: keyOf(userId) }
        // عملية ذرّية: تنجح فقط لو الزعيم محسوب مسبقاً أو باقي خانة فاضية
        const prev = await BossLock.findOneAndUpdate(
            { ...q, $or: [{ bosses: id }, { [`bosses.${DAILY_BOSSES - 1}`]: { $exists: false } }] },
            { $addToSet: { bosses: id }, $set: { userId, expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) } },
            { upsert: true, new: false }
        ).lean()
        if (prev && (prev.bosses || []).includes(id)) return allowed
        return { ok: true, release: () => BossLock.updateOne(q, { $pull: { bosses: id } }).catch(() => {}) }
    } catch (e) {
        if (e.code !== 11000) { console.error('boss quota:', e.message); return denied }
        // تعارض المفتاح = الخانتين ممتلئة (أو طلبين بنفس اللحظة)
        const doc = await BossLock.findOne({ boss: 'quota', cycle: cycleKey(type), key: keyOf(userId) }).lean()
        const id = await bossId(type, ref)
        return doc && (doc.bosses || []).includes(id) ? allowed : denied
    }
}

// راوتات المطور
function mount(app, { Player, isDev, jsonBody }) {
    const auth = require('./siteAuth')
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
            st.textContent = banned ? '⏳ مقيّد: زعيمين من كل نوع باليوم' : '✅ بدون تقييد'
            ban.textContent = banned ? '🔓 رفع التقييد' : '⏳ تقييد: زعيمين من كل نوع'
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

module.exports = { mount, isBanned, setBan, claim, devAssets, publicId, MESSAGE }
