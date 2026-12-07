// =====================================================================
// systems/devLoadout.js — أمر المطور: .جهز <رقم> مضاربة | زعيم
//
//   .جهز 1 مضاربة → أفضل تجهيز للمضاربة (نفس منطق startBrawl: هجوم/هجوم%، كريت، دفاع%، مراوغة، امتصاص، عكس)
//   .جهز 1 زعيم   → أفضل تجهيز لضرب الزعيم (نفس معادلة .هجوم عبر computeCombatStats)
//
// الرقم = رقم الشخصية في .شخصياتي (نفس ترقيم sortCharactersByRank).
// يجهّز 5 إيكوز لفل 15 (ستات رئيسي بالسقف + 3 ساب ستات بأقصى قيمة) + أفضل سلاح.
// التجهيز يشمل الإيكوز والسلاح فقط — لا يلمس قدرات EX ولا الرفيق ولا بونصات اللاعب.
// قطع المطور القديمة (devLoadout) على نفس الشخصية تُحذف عند إعادة التجهيز.
// =====================================================================
const equipmentSystem = require('./equipmentSystem')
const echoFamilies = require('../data/echoFamilies')
const { affixes: SUBSTAT_POOL } = require('../data/equipmentAffixes')
const { weapons: WEAPONS } = require('../weapons')
const { computeCombatStats, critInfo } = require('./combatStats')
const useEXAbilities = require('../utils/useEXAbilities')

const num = v => Number(v) || 0
const { SLOT_KEYS, MAIN_STAT_POOL, MAX_LEVEL, calcMainStatValue } = equipmentSystem

// ترتيب السلوتات: [cost4, cost3_1, cost3_2, cost1_1, cost1_2]
const SLOT_COST = [4, 3, 3, 1, 1]
const SUB_TYPES = SUBSTAT_POOL.map(a => a.type)
const SUB_MAX = Object.fromEntries(SUBSTAT_POOL.map(a => [a.type, a.max]))
const SUB_NAME = Object.fromEntries(SUBSTAT_POOL.map(a => [a.type, a.name]))

// ─────────────────────────────────────────────
// 🎯 دوال التقييم (كلما كبر الرقم كان التجهيز أفضل)
// ─────────────────────────────────────────────

// 👹 زعيم: متوسط ضربة .هجوم الفعلية
function bossScore(player, character) {
    return num(computeCombatStats(player, character).hit.avg)
}

// 🥊 مضاربة: نسبة (ضررك المتوقع بالجولة) ÷ (ضرر الخصم المتوقع عليك)، بنفس خطوات startBrawl
//   هجوم+هجوم% → كريت موحّد (معدات+سلاح+EX متوسط) → امتصاص (+%) → عكس (من ضرر الخصم بعد دفاعك ومراوغتك)
//   ودفاعك% ومراوغتك يقللان ضرر الخصم. ضرر الخصم المرجعي = قوتك × 1.3 (ثابت).
function brawlScore(player, character) {
    const eq = equipmentSystem.calculateEquipmentStats(character) || {}
    const gear = { ...eq }
    const w = Array.isArray(player.weaponsInventory)
        ? player.weaponsInventory.find(x => x && x.equippedTo === character.name) : null
    if (w) {
        gear.attack = num(gear.attack) + num(w.baseAtk)
        if (w.subStatType) gear[w.subStatType] = num(gear[w.subStatType]) + num(w.subStatValue)
    }

    // قدرات EX النشطة بالمضاربة: 4 عشوائية — نستخدم المتوسط المتوقع (4/عدد القدرات)
    let exCritRate = 0, exCritDmg = 0
    const abil = Array.isArray(character.urAbilities) ? character.urAbilities : []
    if (num(character.evolutionLevel) >= 1 && abil.length) {
        try {
            const ex = useEXAbilities(character) || {}
            const f = Math.min(1, 4 / abil.length)
            exCritRate = num(ex.critRate) * f
            exCritDmg = num(ex.critDamage) * f
        } catch (_) { /* بدون EX */ }
    }

    let base = num(character.power) + num(gear.attack)
    if (num(gear.attackPercent) > 0) base = Math.floor(base * (1 + gear.attackPercent / 100))

    const crit = critInfo(num(gear.critRate) + exCritRate, num(gear.critDamage) + exCritDmg)
    const pC = crit.chance / 100
    const out0 = base * ((1 - pC) + pC * crit.mult)

    const defFactor = 1 - Math.min(95, Math.max(0, num(gear.defensePercent))) / 100
    const dodgeFactor = 1 - Math.min(95, Math.max(0, num(gear.dodge))) / 100
    // ضرر الخصم المرجعي ثابت (مستقل عن تجهيزك) وإلا يلغي الهجوم نفسه بالقسمة
    const enemyRaw = num(character.power) * 1.3
    const incoming = Math.max(1, enemyRaw * defFactor * dodgeFactor)       // ضرر الخصم المتوقع علينا

    const mine = out0 * (1 + num(gear.lifesteal) / 100) + incoming * num(gear.reflect) / 100
    return mine / incoming
}

// ─────────────────────────────────────────────
// 🧩 تمثيل التجهيز أثناء البحث (خفيف، بدون uid)
// state = { fam: [5 عائلات حسب السلوت], mains: [5], subs: [[3] × 5] }
// ─────────────────────────────────────────────
function lightEchoes(state) {
    const echoes = {}
    SLOT_KEYS.forEach((key, i) => {
        echoes[key] = {
            cost: SLOT_COST[i],
            familyId: state.fam[i],
            mainStat: { type: state.mains[i], value: calcMainStatValue(state.mains[i], MAX_LEVEL) },
            subStats: state.subs[i].map(t => ({ type: t, value: SUB_MAX[t] }))
        }
    })
    return echoes
}

// نسخة بسيطة من اللاعب بالحقول اللي تقرأها المعادلات فقط (الـ spread على مستند Mongoose ما يعطي الحقول)
function plainPlayer(player) {
    return {
        companion: player.companion, attackBonus: player.attackBonus, bossDamageBonus: player.bossDamageBonus,
        damageBonus: player.damageBonus, defenseBonus: player.defenseBonus, specialAbilities: player.specialAbilities
    }
}

function makeEvaluator(mode, player, character) {
    const fn = mode === 'boss' ? bossScore : brawlScore
    const basePlayer = plainPlayer(player)
    const baseChar = typeof character.toObject === 'function' ? character.toObject() : { ...character }
    return (state, weapon) => {
        const ch = { ...baseChar, echoes: lightEchoes(state) }
        const pl = { ...basePlayer, weaponsInventory: weapon ? [{ ...weapon, equippedTo: character.name }] : [] }
        return fn(pl, ch)
    }
}

// أنماط العوائل: تأثير العائلة يعتمد على عدد القطع فقط (2 → bonus2 · 5 → bonus5) لا على السلوت
function familyPatterns(famIds) {
    const out = []
    for (const a of famIds) out.push([a, a, a, a, a])                                   // طقم كامل 5
    for (const a of famIds) for (const b of famIds) if (a !== b) out.push([a, a, a, b, b]) // 3 + 2
    for (let i = 0; i < famIds.length; i++) for (let j = i + 1; j < famIds.length; j++) {
        for (const c of famIds) if (c !== famIds[i] && c !== famIds[j]) out.push([famIds[i], famIds[i], famIds[j], famIds[j], c]) // 2 + 2 + 1
    }
    return out
}

function defaultSubs(mode, mains) {
    const pref = mode === 'boss'
        ? ['critRate', 'critDamage', 'bossDamage', 'attackPercent', 'attack']
        : ['attackPercent', 'critDamage', 'critRate', 'lifesteal', 'attack']
    return mains.map(m => pref.filter(t => t !== m).slice(0, 3))
}

function bestMains(evalFn, state, weapon) {
    let best = null
    for (const m4 of MAIN_STAT_POOL[4]) for (const a of MAIN_STAT_POOL[3]) for (const b of MAIN_STAT_POOL[3])
        for (const c of MAIN_STAT_POOL[1]) for (const d of MAIN_STAT_POOL[1]) {
            const mains = [m4, a, b, c, d]
            // لو تعارض ساب مع الرئيسي الجديد نبدله بأول نوع غير مستخدم بنفس القطعة
            const subs = state.subs.map((s, i) => {
                const used = new Set([mains[i]])
                return s.map(t => {
                    if (!used.has(t)) { used.add(t); return t }
                    const alt = SUB_TYPES.find(x => !used.has(x))
                    used.add(alt)
                    return alt
                })
            })
            const cand = { ...state, mains, subs }
            const sc = evalFn(cand, weapon)
            if (!best || sc > best.score) best = { score: sc, state: cand }
        }
    return best
}

function refineSubs(evalFn, state, weapon, passes = 3) {
    let cur = { ...state, subs: state.subs.map(s => s.slice()) }
    let curScore = evalFn(cur, weapon)
    for (let p = 0; p < passes; p++) {
        let improved = false
        for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) {
            const taken = new Set([cur.mains[i], ...cur.subs[i].filter((_, j) => j !== k)])
            let bestT = cur.subs[i][k], bestS = curScore
            for (const t of SUB_TYPES) {
                if (taken.has(t) || t === cur.subs[i][k]) continue
                const trial = { ...cur, subs: cur.subs.map(s => s.slice()) }
                trial.subs[i][k] = t
                const sc = evalFn(trial, weapon)
                if (sc > bestS + 1e-9) { bestS = sc; bestT = t }
            }
            if (bestT !== cur.subs[i][k]) { cur.subs[i][k] = bestT; curScore = bestS; improved = true }
        }
        if (!improved) break
    }
    return { score: curScore, state: cur }
}

function pickWeapon(evalFn, state) {
    let best = null
    for (const w of WEAPONS) {
        const sc = evalFn(state, w)
        if (!best || sc > best.score) best = { score: sc, weapon: w }
    }
    return best
}

// 🔍 البحث الكامل
function findBest(mode, player, character) {
    const evalFn = makeEvaluator(mode, player, character)
    const famIds = echoFamilies.map(f => f.id)

    // 1) سلاح مبدئي + أفضل ستات رئيسية على طقم مؤقت
    const seedFam = famIds[0]
    let state = { fam: Array(5).fill(seedFam), mains: ['critRate', 'attack', 'attack', 'attack', 'attack'], subs: [] }
    state.subs = defaultSubs(mode, state.mains)
    let weapon = pickWeapon(evalFn, state).weapon
    state = bestMains(evalFn, state, weapon).state

    // 2) نرتّب العوائل بقيمتها ونأخذ أفضل 5 لبناء الأنماط (5 / 3+2 / 2+2+1)
    const ranked = famIds
        .map(id => ({ id, score: evalFn({ ...state, fam: Array(5).fill(id) }, weapon) }))
        .sort((x, y) => y.score - x.score)
    const top = ranked.slice(0, 5).map(x => x.id)
    let bestPat = null
    for (const fam of familyPatterns(top)) {
        const sc = evalFn({ ...state, fam }, weapon)
        if (!bestPat || sc > bestPat.score) bestPat = { score: sc, fam }
    }
    state = { ...state, fam: bestPat.fam }

    // 3) نعيد اختيار الستات الرئيسية على أفضل نمط، ثم السلاح، ثم الساب ستات بالتحسين التدريجي
    state = bestMains(evalFn, state, weapon).state
    weapon = pickWeapon(evalFn, state).weapon
    state = refineSubs(evalFn, state, weapon).state
    state = bestMains(evalFn, state, weapon).state       // الرئيسية قد تتغير بعد الساب
    state = refineSubs(evalFn, state, weapon, 2).state
    weapon = pickWeapon(evalFn, state).weapon

    return { state, weapon, score: evalFn(state, weapon) }
}

// ─────────────────────────────────────────────
// 🛠️ بناء القطع الحقيقية وتركيبها
// ─────────────────────────────────────────────
function buildPiece(cost, familyId, mainType, subTypes) {
    const piece = equipmentSystem.generateEchoPiece(cost, familyId)
    if (!piece) return null
    piece.level = MAX_LEVEL
    piece.mainStat = { type: mainType, value: calcMainStatValue(mainType, MAX_LEVEL) }
    piece.subStats = subTypes.map(t => ({ type: t, name: SUB_NAME[t], value: SUB_MAX[t] }))
    piece.devLoadout = true
    return piece
}

function applyLoadout(player, character, result) {
    player.inventory = Array.isArray(player.inventory) ? player.inventory : []
    player.weaponsInventory = Array.isArray(player.weaponsInventory) ? player.weaponsInventory : []
    const echoes = equipmentSystem.ensureEquipmentSlots(character)

    // قطع المطور القديمة تُحذف (على الشخصية وفي الحقيبة)، وقطع اللاعب الحقيقية ترجع للحقيبة
    player.inventory = player.inventory.filter(it => !(it && it.devLoadout))
    for (const key of SLOT_KEYS) {
        const old = echoes[key]
        if (old && !old.devLoadout) player.inventory.push(old)
        echoes[key] = null
    }

    SLOT_KEYS.forEach((key, i) => {
        echoes[key] = buildPiece(SLOT_COST[i], result.state.fam[i], result.state.mains[i], result.state.subs[i])
    })

    // السلاح: نحذف أسلحة المطور القديمة، ونفك أي سلاح مركب على الشخصية، ثم نركب الأفضل
    player.weaponsInventory = player.weaponsInventory.filter(w => !(w && w.devLoadout))
    for (const w of player.weaponsInventory) if (w && w.equippedTo === character.name) w.equippedTo = null
    const w = result.weapon
    player.weaponsInventory.push({
        instanceId: `dev_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
        id: w.id, name: w.name, type: w.type, rarity: w.rarity,
        baseAtk: w.baseAtk, subStatType: w.subStatType, subStatValue: w.subStatValue,
        image: w.image || '', equippedTo: character.name, devLoadout: true
    })

    for (const f of ['characters', 'inventory', 'weaponsInventory']) {
        if (typeof player.markModified === 'function') player.markModified(f)
    }
}

// ─────────────────────────────────────────────
// 📝 الرسالة
// ─────────────────────────────────────────────
const STAT_AR = {
    critRate: 'نسبة الحرج', critDamage: 'ضرر الحرج', bossDamage: 'ضرر الزعيم', lifesteal: 'امتصاص حياة',
    attack: 'هجوم %', defense: 'دفاع %', dodge: 'مراوغة', accuracy: 'دقة', reflect: 'عكس ضرر', hp: 'HP %'
}
const fmt = n => Math.floor(num(n)).toLocaleString('en-US')

function famName(id) {
    const f = echoFamilies.find(x => x.id === id)
    return f ? `${f.nameAr}` : id
}

function summary(mode, player, character, result) {
    const lines = []
    lines.push(`✅ جُهّزت ${character.name} (${fmt(character.power)}) — ${mode === 'boss' ? '👹 زعيم' : '🥊 مضاربة'}`)
    lines.push('')
    const counts = {}
    result.state.fam.forEach(f => { counts[f] = (counts[f] || 0) + 1 })
    lines.push('🎐 العوائل: ' + Object.entries(counts).map(([f, c]) => `${famName(f)} ×${c}`).join(' + '))
    SLOT_KEYS.forEach((key, i) => {
        const subs = result.state.subs[i].map(t => SUB_NAME[t]).join(' · ')
        lines.push(`• كوست ${SLOT_COST[i]}: ${STAT_AR[result.state.mains[i]] || result.state.mains[i]} (لفل ${MAX_LEVEL}) | ${subs}`)
    })
    lines.push(`⚔️ السلاح: ${result.weapon.name} (+${result.weapon.baseAtk} هجوم، ${result.weapon.subStatType} ${result.weapon.subStatValue})`)
    lines.push('')

    const eq = equipmentSystem.calculateEquipmentStats(character)
    const g = { ...eq }
    g.attack = num(g.attack) + num(result.weapon.baseAtk)
    g[result.weapon.subStatType] = num(g[result.weapon.subStatType]) + num(result.weapon.subStatValue)

    if (mode === 'boss') {
        const cs = computeCombatStats(player, character)
        lines.push(`🎯 كريت: ${cs.crit.total.chance}% | ضرر الكريت ×${cs.crit.total.mult.toFixed(2)}`)
        lines.push(`👹 ضرر الزعيم: ${cs.bossDamagePct}%${cs.hasEX ? '' : ' (ما يشتغل بدون EX)'}`)
        lines.push(`💥 الضربة: ${fmt(cs.hit.min)} – ${fmt(cs.hit.max)} (متوسط ${fmt(cs.hit.avg)})`)
    } else {
        lines.push(`⚔️ هجوم: +${fmt(g.attack)} · +${num(g.attackPercent)}%`)
        lines.push(`🎯 حرج: ${num(g.critRate)}% | ضرر الحرج: ${num(g.critDamage)}%`)
        lines.push(`🛡️ دفاع: ${num(g.defensePercent)}% | 👻 مراوغة: ${num(g.dodge)}%`)
        lines.push(`🩸 امتصاص: ${num(g.lifesteal)}% | 🪞 عكس: ${num(g.reflect)}%`)
    }
    return lines.join('\n')
}

// ─────────────────────────────────────────────
// 🚪 نقطة الدخول من index.js
// ترجع true لو عالجت الأمر (يتوقف index.js)، وfalse لو الرسالة مو من هذا الأمر
// ─────────────────────────────────────────────
async function handle({ text, msg, userId, Player, isOwner, safeSend, sortCharactersByRank }) {
    if (typeof text !== 'string' || !text.startsWith('.جهز')) return false
    const m = text.trim().match(/^\.جهز\s+(\d+)\s+(مضاربة|مضاربه|زعيم)$/)
    const jid = msg.key.remoteJid

    if (!isOwner(msg)) { await safeSend(jid, { text: '❌ للمطور فقط' }); return true }
    if (!m) {
        await safeSend(jid, { text: '❌ استخدم:\n.جهز 1 مضاربة\n.جهز 1 زعيم\n(1 = رقم الشخصية في .شخصياتي)' })
        return true
    }

    try {
        const idx = parseInt(m[1], 10)
        const mode = m[2] === 'زعيم' ? 'boss' : 'brawl'
        const player = await Player.findOne({ userId })
        if (!player || !Array.isArray(player.characters) || !player.characters.length) {
            await safeSend(jid, { text: '❌ لا توجد شخصيات لديك' }); return true
        }
        const sorted = sortCharactersByRank(player.characters)
        const character = sorted[idx - 1]
        if (!character) {
            await safeSend(jid, { text: `❌ ما عندك شخصية برقم ${idx}. اكتب .شخصياتي (من 1 إلى ${sorted.length})` }); return true
        }

        const result = findBest(mode, player, character)
        applyLoadout(player, character, result)
        await player.save()
        await safeSend(jid, { text: summary(mode, player, character, result) })
    } catch (err) {
        console.log('[devLoadout]', err)
        await safeSend(jid, { text: '❌ حدث خطأ أثناء التجهيز' })
    }
    return true
}

module.exports = { handle, findBest, bossScore, brawlScore }
