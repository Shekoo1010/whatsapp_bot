// =====================================================================
// systems/infinityBoss.js — محرك زعيم ∞ Infinity
//   • إعلان يومي 5 عصراً (توقيت السعودية) بمنشن للجميع
//   • قتال مفتوح بلا حد للمشاركين (HP الزعيم يكبر مع كل منضم) ومدته متوسطة
//   • كل لاعب: 3 مقاتلين + 2 داعمين (راجع infinityCore.js) — الزعيم يرد ويقتلهم
//   • جوائز: أول 3 + بقية المشاركين (data/infinityConfig.js)
// يُستخدم من: systems/infinitySite.js (الواجهة) + index.js (startLoop)
// =====================================================================
const InfinityRaid = require('../models/InfinityRaid')
const Player = require('../models/Player')
const bosses = require('../data/infinityBosses')
const { BATTLE, REWARDS, GROUPS } = require('../data/infinityConfig')
const core = require('./infinityCore')
const { playerMentionIds } = require('./groupMention')

// 🖼️ صورة الشخصية من الكتالوج الحالي بدل النسخة القديمة المخزّنة عند اللاعب (نفس أسلوب coopManager.js)
let _catIdx = null
function catalogImageFor(c) {
    try {
        if (!_catIdx) {
            _catIdx = new Map()
            for (const x of require('../characters.json')) {
                const k = `${x.name}|${x.rarity}|${x.form}`
                if (!_catIdx.has(k)) _catIdx.set(k, x)
            }
        }
        const latest = _catIdx.get(`${c.name}|${c.rarity}|${c.form}`)
        const u = (latest && latest.image) || c.image || ''
        return /res\.cloudinary\.com/.test(u) ? '' : u
    } catch (_) { return c.image || '' }
}

const SAUDI_OFFSET_MS = 3 * 60 * 60 * 1000
// ⏳ durationMin = 0 → بلا حد زمني: القتال مستمر حتى يموت الزعيم (endsAt بعيد جداً كي تبقى فحوصات الوقت تعمل)
const UNLIMITED = !(BATTLE.durationMin > 0)
const NO_END_MS = 365 * 24 * 60 * 60 * 1000
const num = v => Number(v) || 0

// ───────── قفل: عمليات الريد تمشي واحدة ورا الثانية ─────────
let chain = Promise.resolve()
const runLocked = fn => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r }

let sockRef = null
const setSock = s => { if (s) sockRef = s }
const getSock = () => sockRef

function saudiNow() {
    const d = new Date(Date.now() + SAUDI_OFFSET_MS)
    return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes() }
}

function groupIds() {
    if (GROUPS && GROUPS.length) return GROUPS
    try { return require('./coopManager').CONFIG.groups || [] } catch (_) { return [] }
}

async function getDoc() {
    let doc = await InfinityRaid.findOne()
    if (!doc) doc = await InfinityRaid.create({})
    return doc
}

const bossOf = id => bosses.find(b => b.id === id) || bosses[0]

function pickBoss(doc) {
    let cycle = (doc.bossCycle || []).map(String)
    let pool = bosses.filter(b => !cycle.includes(b.id))
    if (!pool.length) {
        // دورة جديدة: نخلط من جديد، لكن ما نسمح أن أول زعيم = آخر زعيم بالدورة السابقة (تكرار متتالي)
        const last = cycle[cycle.length - 1] || String(doc.bossId || '')
        cycle = []
        pool = bosses.filter(b => b.id !== last)
        if (!pool.length) pool = bosses
    }
    const b = pool[Math.floor(Math.random() * pool.length)]
    cycle.push(b.id)
    doc.bossCycle = cycle
    return b
}

function pushEvent(doc, ev) {
    doc.eventSeq = num(doc.eventSeq) + 1
    const list = Array.isArray(doc.events) ? doc.events : []
    list.push({ id: doc.eventSeq, t: Date.now(), ...ev })
    doc.events = list.slice(-BATTLE.eventsKeep)
    doc.markModified('events')
}

// ───────── إعلان واتساب بمنشن للجميع ─────────
async function announce(sock, boss, doc) {
    const durText = UNLIMITED ? 'مفتوحة حتى يسقط الزعيم' : `${BATTLE.durationMin} دقيقة`
    const text =
`╭━━━〔 ♾️ INFINITY RAID 〕━━━⬣

👹 *${boss.name}*
✨ ${boss.title}

⏳ المدة: ${durText}
👥 مفتوح للجميع — بلا حد للمشاركين!

━━━━━━━━━━━━━━

⚔️ ٣ مقاتلين + ٢ داعمين (مدافع وسبورت)
🌌 شخصيات EX مسموحة، لكن البفات والدرع من أوميقا Ω / ∞ فقط
💀 الزعيم يضرب فريقك وقد يُسقطهم!

🏆 أول 3: ذهب + عملات متجر
🎁 كل مشارك: 500,000 ذهب + 20 عملة متجر
⚠️ الجوائز فقط عند موت الزعيم

🌐 القتال من الموقع — صفحة «زعيم انفينتي»

╰━━━━━━━━━━━━━━━━⬣`
    for (const g of groupIds()) {
        try {
            const mentions = await playerMentionIds(sock, g)
            if (boss.image) await sock.sendMessage(g, { image: { url: boss.image }, caption: text, mentions })
            else await sock.sendMessage(g, { text, mentions })
        } catch (err) { console.log('Infinity announce error:', err.message) }
    }
}

// ───────── بدء ريد جديد ─────────
const spawn = (sock, { manual = false } = {}) => runLocked(async () => {
    setSock(sock)
    const doc = await getDoc()
    if (doc.active) return false
    const boss = pickBoss(doc)
    const now = Date.now()
    doc.active = true
    doc.bossId = boss.id
    doc.maxHp = BATTLE.baseHp
    doc.hp = BATTLE.baseHp
    doc.phase = 0
    doc.startedAt = now
    doc.endsAt = now + (UNLIMITED ? NO_END_MS : BATTLE.durationMin * 60 * 1000)
    doc.participants = []
    doc.events = []
    doc.eventSeq = 0
    // الاستدعاء اليدوي (للمطور) ما يلغي زعيم 5 العصر اليومي
    if (!manual) doc.lastAnnounceDay = saudiNow().day
    doc.markModified('bossCycle')
    await doc.save()
    await announce(sock || sockRef, boss, doc)
    return true
})

// ───────── استدعاء يدوي (أمر المطور) ─────────
let manualTimer = null
async function summon() {
    let doc = await getDoc()
    // زعيم قديم انتهى وقته ولم تُغلقه الحلقة (مثلاً وقت الإيقاف الليلي): ننهيه أولاً
    if (doc.active && (Date.now() >= doc.endsAt || doc.hp <= 0)) await finish(sockRef)
    const ok = await spawn(sockRef, { manual: true })
    doc = await getDoc()
    if (!ok) return { ok: false, minutesLeft: Math.max(1, Math.ceil((doc.endsAt - Date.now()) / 60000)) }
    if (UNLIMITED) return { ok: true, boss: bossOf(doc.bossId), minutes: 0, unlimited: true }   // بلا مؤقت: ينتهي بموت الزعيم فقط
    // مؤقت خاص لإنهاء الريد وتوزيع الجوائز حتى لو الحلقة متوقفة ليلاً
    clearTimeout(manualTimer)
    const endsAt = doc.endsAt
    manualTimer = setTimeout(async () => {
        try {
            const cur = await getDoc()
            if (cur.active && cur.endsAt === endsAt) await finish(sockRef)
        } catch (e) { console.log('Infinity manual finish error:', e.message) }
    }, Math.max(0, endsAt - Date.now()) + 1000)
    if (manualTimer.unref) manualTimer.unref()
    return { ok: true, boss: bossOf(doc.bossId), minutes: BATTLE.durationMin }
}

// ───────── الفريق المحفوظ ─────────
async function setTeam(userId, fighters, supports) {
    const p = await Player.findOne({ userId }).select('characters')
    if (!p) return { ok: false, message: 'لا تملك حساباً' }
    const pool = core.eligibleByName(p.characters)
    const f = [...new Set((fighters || []).map(String))].filter(n => pool.has(n)).slice(0, 1)
    const s = [...new Set((supports || []).map(String))].filter(n => pool.has(n) && !f.includes(n)).slice(0, 2)
    await Player.updateOne({ userId }, { $set: { infinityTeam: { fighters: f, supports: s } } })
    return { ok: true, fighters: f, supports: s }
}

// ───────── انضمام ─────────
const join = (userId, name) => runLocked(async () => {
    const doc = await getDoc()
    if (!doc.active || Date.now() >= doc.endsAt || doc.hp <= 0) return { ok: false, message: 'لا يوجد زعيم انفينتي حالياً' }
    if (doc.participants.some(p => p.userId === userId)) return { ok: true, already: true }

    // كل حقول القتال المطلوبة لنفس معادلة .هجوم (سلاح + رفيق + بونصات اللاعب + قدرات اللاعب) + الدفاع
    const player = await Player.findOne({ userId })
        .select('characters infinityTeam weaponsInventory companion attackBonus bossDamageBonus damageBonus defenseBonus specialAbilities')
        .lean()
    if (!player) return { ok: false, message: 'لا تملك حساباً' }
    const r = core.resolveTeam(player.characters, player.infinityTeam || {}, player)
    if (!r.ok) return { ok: false, message: r.message }
    const { members, buffs } = core.buildTeam(r, player)
    // 📖 بونص كتاب المجموعة (نفس .هجوم)
    let codex = 1
    try { codex = require('./siteCodexBook').bonusMult(userId, 'boss') || 1 } catch (_) {}
    if (codex !== 1) for (const m of members) { m.own.hitNormal = Math.floor(num(m.own.hitNormal) * codex); m.own.hitCrit = Math.floor(num(m.own.hitCrit) * codex) }
    const srcChars = [...r.fighters, ...r.supports]
    members.forEach((m, i) => { m.image = catalogImageFor(srcChars[i]) })

    doc.participants.push({ userId, playerDef: num(player.defenseBonus), name: String(name || 'لاعب').slice(0, 40), damage: 0, hits: 0, members, buffs, lastAttack: 0, joinedAt: Date.now() })
    doc.maxHp += BATTLE.hpPerPlayer
    doc.hp += BATTLE.hpPerPlayer
    doc.markModified('participants')
    await doc.save()
    return { ok: true }
})

function pickAbility(boss, phase, rnd = Math.random) {
    const r = rnd()
    const kinds = boss.abilities
    const pierce = kinds.find(a => a.kind === 'pierce'), aoe = kinds.find(a => a.kind === 'aoe'), single = kinds.find(a => a.kind === 'single')
    if (r < (phase >= 1 ? 0.22 : 0.1)) return pierce
    if (r < 0.5) return aoe
    return single
}

// ───────── هجوم ─────────
const attack = (userId, { rush = false } = {}) => runLocked(async () => {
    const doc = await getDoc()
    const now = Date.now()
    if (!doc.active || now >= doc.endsAt || doc.hp <= 0) return { ok: false, message: 'انتهى القتال' }
    const idx = doc.participants.findIndex(p => p.userId === userId)
    if (idx < 0) return { ok: false, message: 'انضم للقتال أولاً' }
    const me = doc.participants[idx]
    if (me.out) return { ok: false, message: 'سقط فريقك بالكامل — انتهت مشاركتك' }

    let wait = BATTLE.attackCooldownMs - (now - num(me.lastAttack))
    if (wait > 0) {
        if (!rush) return { ok: false, message: `انتظر ${Math.ceil(wait / 1000)} ثانية`, wait }
        const upd = await Player.updateOne({ userId, 'infinityTokens.rush': { $gt: 0 } }, { $inc: { 'infinityTokens.rush': -1 } })
        if (!upd.modifiedCount) return { ok: false, message: 'ما عندك رمز تسريع', wait }
    }

    const boss = bossOf(doc.bossId)
    const fighters = me.members.filter(m => m.role === 'fighter' && m.alive)
    const out = { events: [] }
    // بفات الداعمين اللحظية
    const sup = core.rollSupportBuffs(me.members, BATTLE.supportChance)
    const fgt = fighters[0]
    // 🛡️ دفاع المدافع دائم (قدرات + إيكوز + سلاح) — يستفيد منه المهاجم في كل ضربة للزعيم
    const tmp = { def: 0, dodge: 0, reflect: 0, teamDef: num(me.playerDef) + me.members.filter(m => m.role === 'defender' && m.alive).reduce((a, m) => a + num(m.own && m.own.def), 0) }
    for (const b of sup) {
        if (b.type === 'shield') { b.amount = Math.floor(fgt.maxHp * b.value / 100 * 0.3); fgt.shield = num(fgt.shield) + b.amount }
        else if (b.type === 'defense') tmp.def += b.value
        else if (b.type === 'dodge') tmp.dodge += Math.min(100, b.value * 2)
        else if (b.type === 'reflect') tmp.reflect += b.value
    }

    // 1) ضربات المقاتلين الأحياء
    let total = 0
    const strikes = fighters.map(m => { const h = core.playerHit(m, me.buffs); total += h.dmg; return { name: m.name, dmg: h.dmg, crit: h.crit } })
    const dmgB = sup.filter(b => b.type === 'damage').reduce((a, b) => a + b.value, 0)
    if (dmgB) { total = 0; strikes.forEach(x => { x.dmg = Math.floor(x.dmg * (1 + dmgB / 100)); total += x.dmg }) }
    // ❤️ امتصاص الحياة: للسبورت (قدرات + إيكوز + سلاح) — يعالج الشخصية الأساسية (المقاتل) من ضررها الفعلي في كل هجوم، ثابت بلا عشوائية
    let heal = 0
    const sportAlive = me.members.find(m => m.role === 'sport' && m.alive)
    const lsPct = num(sportAlive && sportAlive.own && sportAlive.own.lifesteal) + (BATTLE.fighterOwnLifesteal ? num(fgt && fgt.own && fgt.own.lifesteal) : 0)
    if (fgt && fgt.alive && lsPct > 0) {
        const before = fgt.hp
        fgt.hp = Math.min(fgt.maxHp, fgt.hp + Math.floor(total * lsPct / 100))
        heal = fgt.hp - before
        if (strikes[0]) strikes[0].heal = heal
    }
    me.damage = num(me.damage) + total
    me.hits = num(me.hits) + 1
    me.lastAttack = now
    doc.hp = Math.max(0, doc.hp - total)
    pushEvent(doc, { kind: 'hit', who: me.name, uid: userId, dmg: total, strikes })

    // 2) تحولات الزعيم
    const ratio = () => doc.hp / doc.maxHp
    while (doc.phase < BATTLE.transformAt.length && doc.hp > 0 && ratio() <= BATTLE.transformAt[doc.phase]) {
        const tf = boss.transforms[doc.phase]
        doc.phase += 1
        pushEvent(doc, { kind: 'transform', phase: doc.phase, name: tf.name, fx: tf.fx })
    }

    // 3) رد الزعيم
    let strike = null, abInfo = null
    if (doc.hp > 0) {
        const ab = pickAbility(boss, doc.phase)
        abInfo = { name: ab.name, fx: ab.fx, kind: ab.kind }
        const pm = doc.phase ? BATTLE.transformAtkMult[doc.phase - 1] : 1
        strike = core.bossStrike(boss.atk * (BATTLE.bossAtkScale || 1), ab, pm, me.members, me.buffs, Math.random, tmp)
        if (strike.reflect) {
            me.damage += strike.reflect
            doc.hp = Math.max(0, doc.hp - strike.reflect)
        }
        pushEvent(doc, { kind: 'boss', ability: ab.name, fx: ab.fx, atype: ab.kind, uid: userId, hits: strike.hits })
        if (!me.members.some(m => m.role === 'fighter' && m.alive)) {
            me.out = true
            pushEvent(doc, { kind: 'out', who: me.name, uid: userId })
        }
    }

    const won = doc.hp <= 0
    if (won) pushEvent(doc, { kind: 'down' })
    doc.markModified(`participants.${idx}`)
    await doc.save()

    if (won) setImmediate(() => finish(sockRef).catch(console.log))
    return { ok: true, total, heal, strikes, strike, ability: abInfo, phase: doc.phase, won, out: me.out, buffs: sup }
})

// ───────── إحياء (رمز إحياء من المتجر) ─────────
const revive = (userId, memberIdx) => runLocked(async () => {
    const doc = await getDoc()
    if (!doc.active || Date.now() >= doc.endsAt || doc.hp <= 0) return { ok: false, message: 'انتهى القتال' }
    const idx = doc.participants.findIndex(p => p.userId === userId)
    if (idx < 0) return { ok: false, message: 'لست مشاركاً' }
    const me = doc.participants[idx]
    const m = me.members[Number(memberIdx)]
    if (!m || m.alive) return { ok: false, message: 'اختر شخصية ساقطة' }
    const upd = await Player.updateOne({ userId, 'infinityTokens.revive': { $gt: 0 } }, { $inc: { 'infinityTokens.revive': -1 } })
    if (!upd.modifiedCount) return { ok: false, message: 'ما عندك رمز إحياء' }
    m.alive = true
    m.hp = Math.floor(m.maxHp * 0.5)
    me.out = !me.members.some(x => x.role === 'fighter' && x.alive)
    doc.markModified(`participants.${idx}`)
    await doc.save()
    return { ok: true }
})

// ───────── حالة للواجهة ─────────
function bossPublic(b) {
    return {
        id: b.id, name: b.name, title: b.title, image: b.image, color: b.color, filter: b.filter,
        abilities: b.abilities.map(a => ({ name: a.name, kind: a.kind, fx: a.fx })),
        transforms: b.transforms.map(t => ({ name: t.name, fx: t.fx }))
    }
}

async function stateFor(userId, since = 0) {
    const doc = await InfinityRaid.findOne().lean()
    const base = { serverNow: Date.now(), hour: BATTLE.hour, cooldown: BATTLE.attackCooldownMs, unlimited: UNLIMITED }
    if (!doc || !doc.active) {
        return { ...base, phase: 'idle', result: doc && doc.lastResult && Date.now() - doc.lastResult.at < 60 * 60 * 1000 ? doc.lastResult : null, bosses: bosses.map(bossPublic) }
    }
    const boss = bossOf(doc.bossId)
    const parts = doc.participants || []
    const mine = parts.find(p => p.userId === userId)
    const ranked = [...parts].sort((a, b) => num(b.damage) - num(a.damage))
    const rank = mine ? ranked.findIndex(p => p.userId === userId) + 1 : 0
    const ended = Date.now() >= doc.endsAt || doc.hp <= 0
    return {
        ...base,
        phase: ended ? 'ended' : (mine ? 'battle' : 'lobby'),
        boss: { ...bossPublic(boss), hp: doc.hp, maxHp: doc.maxHp, stage: doc.phase },
        endsIn: Math.max(0, doc.endsAt - Date.now()),
        players: parts.length,
        top: ranked.slice(0, 10).map((p, i) => ({ rank: i + 1, name: p.name, damage: p.damage, mine: p.userId === userId })),
        me: mine ? {
            members: mine.members, buffs: mine.buffs, damage: mine.damage, hits: mine.hits, rank, out: !!mine.out,
            cdLeft: Math.max(0, BATTLE.attackCooldownMs - (Date.now() - num(mine.lastAttack)))
        } : null,
        events: (doc.events || []).filter(e => e.id > since && (e.kind === 'transform' || e.kind === 'down')),
        lastEventId: doc.eventSeq || 0
    }
}

// ───────── نهاية الريد + الجوائز ─────────
async function finish(sock) {
    return runLocked(async () => {
        const doc = await getDoc()
        if (!doc.active) return false
        const boss = bossOf(doc.bossId)
        const victory = doc.hp <= 0
        const rows = [...doc.participants].filter(p => num(p.hits) >= 1).sort((a, b) => num(b.damage) - num(a.damage))

        const result = { at: Date.now(), victory, boss: { id: boss.id, name: boss.name, image: boss.image }, rows: [] }
        for (let i = 0; i < rows.length; i++) {
            const p = rows[i]
            // 🏆 الجوائز فقط عند موت الزعيم — لو انتهى الوقت بدون إسقاطه: لا جوائز
            const rw = (victory && doc.hp <= 0) ? (i < 3 ? REWARDS.top[i] : REWARDS.rest) : { gold: 0, coins: 0 }
            if (victory && rw.gold + rw.coins > 0) try {
                await Player.updateOne({ userId: p.userId }, { $inc: { money: rw.gold, totalEarnedMoney: rw.gold, infinityCoins: rw.coins } })
            } catch (e) { console.log('Infinity reward error:', e.message) }
            result.rows.push({ rank: i + 1, userId: p.userId, name: p.name, damage: p.damage, gold: rw.gold, coins: rw.coins })
        }

        doc.active = false
        doc.lastResult = result
        doc.markModified('lastResult')
        await doc.save()

        // رسالة النتيجة
        const medals = ['🥇', '🥈', '🥉']
        const top = result.rows.slice(0, 3).map((r, i) => victory
            ? `${medals[i]} @${r.userId.split('@')[0]} — ${r.damage.toLocaleString('en-US')}\n   💰 ${r.gold.toLocaleString('en-US')} + 🪙 ${r.coins}`
            : `${medals[i]} @${r.userId.split('@')[0]} — ${r.damage.toLocaleString('en-US')}`).join('\n')
        const text =
`╭━━━〔 ♾️ نهاية INFINITY RAID 〕━━━⬣

👹 ${boss.name}
${victory ? '🏆 سقط الزعيم!' : '⌛ انتهى الوقت'}
👥 المشاركون: ${result.rows.length}

${top || 'لا مشاركين'}

${victory ? `🎁 بقية المشاركين: ${REWARDS.rest.gold.toLocaleString('en-US')} ذهب + ${REWARDS.rest.coins} عملة متجر` : '❌ لم يسقط الزعيم — لا جوائز (الجوائز عند موته فقط)'}

╰━━━━━━━━━━━━━━━━⬣`
        const s = sock || sockRef
        if (s) for (const g of groupIds()) {
            try { await s.sendMessage(g, { text, mentions: result.rows.slice(0, 3).map(r => r.userId) }) } catch (e) { console.log('Infinity result send error:', e.message) }
        }
        return true
    })
}

// ───────── الحلقة: إعلان 5 عصراً + إنهاء المنتهي ─────────
let timer = null
function startLoop(sock) {
    setSock(sock)
    if (timer) return
    timer = setInterval(async () => {
        try {
            // إسقاط (projection): الحلقة تشتغل كل 20 ثانية وما تحتاج المشاركين/الأحداث
            const doc = await InfinityRaid.findOne().select('active endsAt hp lastAnnounceDay').lean()
            const { day, hour } = saudiNow()
            if (doc && doc.active && (Date.now() >= doc.endsAt || doc.hp <= 0)) return void await finish(sockRef)
            const active = !!(doc && doc.active)
            if (!active && hour >= BATTLE.hour && hour <= 22 && (!doc || doc.lastAnnounceDay !== day)) await spawn(sockRef)
        } catch (err) { console.log('Infinity loop error:', err.message) }
    }, 20000)
    if (timer.unref) timer.unref()
}

module.exports = { startLoop, summon, spawn, finish, join, attack, revive, setTeam, stateFor, setSock, getSock, bossOf, bosses }
