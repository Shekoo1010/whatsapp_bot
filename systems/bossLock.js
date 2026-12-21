// 🔒 حساب واحد لكل شخص على كل زعيم (كو اوب · رايد · انفينتي · العالمي)
// الجهاز (كوكي موقّع): يمنع أي حساب ثاني على نفس المتصفح/التطبيق.
// الشبكة (IP): تمنع فقط حساباً "لم يشارك بعد" بهذه الجولة — حتى لا ينقطع لاعب غيّر شبكته بوسط القتال.
const crypto = require('crypto')
const BossLock = require('../models/BossLock')
const auth = require('./siteAuth')

const DAY = 24 * 60 * 60 * 1000
const MESSAGE = '🚫 شاركت في هذا الزعيم بحساب آخر — تقدر تكمل بحسابك الأول فقط.'
let getWorldBoss = () => null
const configure = o => { getWorldBoss = o.getWorldBoss }

async function cycleOf(boss) {
    if (boss === 'world') {
        if (!getWorldBoss()) return null
        // من القاعدة: كل زعيم جديد يأخذ _id جديداً (النسخة بالذاكرة قد تكون بدونه)
        const b = await require('../models/Boss').findOne().select('_id').lean()
        return b ? String(b._id) : null
    }
    const Model = require({ raid: '../models/Raid', coop: '../models/CoOp', infinity: '../models/InfinityRaid' }[boss])
    const d = await Model.findOne(boss === 'raid' ? { active: true } : {}).select('active startedAt raidKey').lean()
    if (!d || !d.active) return null
    return `${d._id}:${boss === 'coop' ? d.raidKey || 0 : d.startedAt || 0}`
}

// الترويسات التي يضعها Cloudflare (أمام Render) أولاً لأن x-forwarded-for يمكن تزويره
function networkKey(req) {
    let ip = String(req.headers['cf-connecting-ip'] || req.headers['true-client-ip'] || auth.clientIp(req)).trim().replace(/^::ffff:/, '')
    if (!ip || ip === 'unknown' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$)/.test(ip)) return null
    if (ip.includes(':')) { // IPv6: أجهزة نفس الشبكة تشترك في أول 64 بت
        const [head, tail] = ip.split('::')
        const h = head ? head.split(':') : [], t = tail ? tail.split(':') : []
        const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
        ip = full.slice(0, 4).map(x => parseInt(x || '0', 16).toString(16)).join(':')
    }
    return 'ip:' + crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24)
}

// 📱 بصمة نوع الجهاز + نطاق الشبكة: تربط تطبيقين/متصفحين على نفس الجوال (تخزينهما منفصل وقد يختلف الـ IP)
function fingerprintKey(req) {
    const m = /(?:^|;\s*)nm_fp=([^;]{5,300})/.exec(String(req.headers.cookie || ''))
    let ip = String(req.headers['cf-connecting-ip'] || req.headers['true-client-ip'] || auth.clientIp(req)).trim().replace(/^::ffff:/, '')
    if (!m || !networkKey(req)) return null
    const range = ip.includes(':') ? ip.split(':').slice(0, 2).join(':') : ip.split('.').slice(0, 2).join('.')
    return 'f:' + crypto.createHash('sha256').update(m[1] + '|' + range).digest('hex').slice(0, 24)
}

// يُضاف لكل صفحة: يقرأ مواصفات الجهاز المشتركة بين المتصفحات
const FP_SCRIPT = `<script>(function(){try{var s=screen,r=window.devicePixelRatio||1,g='';try{var c=document.createElement('canvas').getContext('webgl'),x=c.getExtension('WEBGL_debug_renderer_info');g=c.getParameter(x?x.UNMASKED_RENDERER_WEBGL:c.RENDERER)}catch(e){}var v=[Math.round(Math.min(s.width,s.height)*r/10),Math.round(Math.max(s.width,s.height)*r/10),navigator.hardwareConcurrency||0,navigator.maxTouchPoints||0,Intl.DateTimeFormat().resolvedOptions().timeZone,g].join('_');document.cookie='nm_fp='+encodeURIComponent(v).slice(0,280)+';path=/;max-age=31536000;samesite=lax'}catch(e){}})()</script>`

const cache = new Map() // boss → { cycle, ready, owners: Map(key → userId), saved: Set }
function load(boss, cycle) {
    let c = cache.get(boss)
    if (c && c.cycle === cycle) return c
    c = { cycle, owners: new Map(), saved: new Set() }
    c.ready = BossLock.find({ boss, cycle }).lean().then(rows => {
        for (const r of rows) { c.owners.set(r.key, r.userId); c.saved.add(r.key) }
    }).catch(e => { cache.delete(boss); throw e })
    cache.set(boss, c)
    return c
}

let exempt = null
async function exemptSet() {
    if (!exempt) exempt = new Set((await BossLock.find({ boss: 'exempt' }).lean()).map(r => r.userId))
    return exempt
}
async function setExempt(userId, on) {
    const q = { boss: 'exempt', cycle: '-', key: userId }
    if (on) await BossLock.updateOne(q, { $set: { userId } }, { upsert: true })
    else await BossLock.deleteOne(q)
    exempt = null
}

function logBlock(boss, cycle, userId, owner, why) {
    BossLock.updateOne({ boss: 'log', cycle: `${boss}|${cycle}`, key: userId },
        { $set: { userId, info: `${boss} | ${why} | ${owner}`, expiresAt: new Date(Date.now() + 7 * DAY) } },
        { upsert: true }).catch(() => {})
}
const recentBlocks = () => BossLock.find({ boss: 'log' }).sort({ expiresAt: -1 }).limit(15).lean()

const open = { ok: true, commit: async () => {}, rollback: () => {} }

// يحجز فوراً بالذاكرة، ثم commit عند نجاح الهجوم/الانضمام أو rollback عند فشله
async function acquire(boss, req, userId) {
    try {
        const cycle = await cycleOf(boss)
        if (!cycle) return open
        const c = load(boss, cycle)
        await c.ready
        const free = await exemptSet()
        const dev = req.nmDevice ? 'd:' + req.nmDevice : null
        const net = free.has(userId) ? null : networkKey(req)
        const fp = free.has(userId) ? null : fingerprintKey(req)
        const joined = [...c.owners.values()].includes(userId)
        const devOwner = dev && c.owners.get(dev), netOwner = net && c.owners.get(net)
        const fpOwner = fp && c.owners.get(fp)

        if (devOwner && devOwner !== userId) { logBlock(boss, cycle, userId, devOwner, 'نفس الجهاز'); return { ok: false, message: MESSAGE } }
        if (!joined && netOwner && netOwner !== userId) { logBlock(boss, cycle, userId, netOwner, 'نفس الشبكة'); return { ok: false, message: MESSAGE } }

        if (!joined && fpOwner && fpOwner !== userId) { logBlock(boss, cycle, userId, fpOwner, 'نفس نوع الجهاز ونطاق الشبكة'); return { ok: false, message: MESSAGE } }

        const keys = [dev, net, fp].filter(k => k && (!c.owners.has(k) || c.owners.get(k) === userId))
        const added = keys.filter(k => !c.owners.has(k))
        for (const k of added) c.owners.set(k, userId)

        return {
            ok: true,
            rollback: () => { for (const k of added) if (!c.saved.has(k)) c.owners.delete(k) },
            commit: async () => {
                for (const k of keys) {
                    if (c.saved.has(k)) continue
                    c.owners.set(k, userId); c.saved.add(k)
                    await BossLock.updateOne({ boss, cycle, key: k },
                        { $setOnInsert: { userId, expiresAt: new Date(Date.now() + 2 * DAY) } }, { upsert: true })
                        .catch(e => console.error('boss lock save:', e.message))
                }
            }
        }
    } catch (e) {
        console.error('boss lock error:', e.message) // خلل بالقفل لا يوقف اللعبة
        return open
    }
}

module.exports = { configure, acquire, setExempt, recentBlocks, networkKey, FP_SCRIPT, MESSAGE }
