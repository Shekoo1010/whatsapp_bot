// =====================================================================
// systems/infinityCore.js — منطق قتال زعيم ∞ (دوال صافية بلا قاعدة بيانات)
//
// الفكرة: القتال يعتمد على "قوة الشخصية + قدرات أوميقا/انفينتي" بنفس أسلوب الزعماء،
// لكن بدون: هجوم% / ضرر الزعيم / امتصاص الحياة / ضرر الكريت (كلها تُتجاهل هنا).
// القدرات المحسوبة فقط: defense · shield · critRate · dodge · reflect
//
// الفريق: مقاتل واحد (يضرب) + 2 داعمين: [0]=🛡️ مدافع (دفاع+درع للفريق) · [1]=✨ سبورت (كريت+مراوغة+عكس للفريق)
// EX مسموح بأي خانة لكن قوته فقط؛ البفات والدرع تأتي من أوميقا Ω / انفينتي ∞ (evolutionLevel ≥ 7).
// =====================================================================
const CFG = require('../data/infinityConfig').BATTLE
const useEXAbilities = require('../utils/useEXAbilities')
const { computeCombatStats } = require('./combatStats')   // نفس معادلة .هجوم (قدرات + إيكوز + سلاح + رفيق)

const num = v => Number(v) || 0
const levelOf = c => num(c && c.evolutionLevel)
const isEligible = c => levelOf(c) >= 6          // EX فما فوق
const isOmegaUp = c => levelOf(c) >= 7           // مصدر البفات

// إحصائيات الشخصية الكاملة: قدرات أوميقا/∞ + إيكوز + سلاح (نفس مصدر .هجوم عبر combatStats)
//   • الهجوم: hitNormal / hitCrit / critChance من computeCombatStats (يطابق .هجوم)
//   • الدفاع/الدرع/المراوغة/العكس/الامتصاص: قدرات (أوميقا+ فقط) + إيكوز + سلاح (لكل الرتب)
// ❤️ مفاتيح بونص الدم في القدرات/الإيكوز/السلاح (نسبة % ورقم ثابت) — عدّلها لو أسماء الحقول عندك مختلفة
const HP_PCT_KEYS = ['hpPercent', 'healthPercent', 'hpBonus', 'healthBonus', 'maxHpPercent', 'lifePercent']
const HP_FLAT_KEYS = ['hp', 'health', 'hpFlat', 'healthFlat', 'maxHp']
const sumKeys = (o, keys) => keys.reduce((t, k) => t + num(o && o[k]), 0)

function statsOf(c, player) {
    const z = { def: 0, shield: 0, crit: 0, dodge: 0, reflect: 0, lifesteal: 0, hpPct: 0, hpFlat: 0, hitNormal: 0, hitCrit: 0, hitAvg: 0, critChance: 0 }
    if (!c) return z
    let cs = null
    try { cs = computeCombatStats(player || {}, c) } catch (_) { cs = null }
    const omega = isOmegaUp(c) && Array.isArray(c.urAbilities)
    const ex = omega ? useEXAbilities(c) : { defenseBonus: 0, shield: 0, critRate: 0, dodge: 0, reflect: 0, lifesteal: 0 }
    // معدات + سلاح (كل الرتب)
    let gear = {}
    try {
        const eq = require('./equipmentSystem').calculateEquipmentStats(c) || {}
        const w = player && Array.isArray(player.weaponsInventory) ? player.weaponsInventory.find(x => x && x.equippedTo === c.name) : null
        gear = { ...eq }
        if (w && w.subStatType) gear[w.subStatType] = num(gear[w.subStatType]) + num(w.subStatValue)
    } catch (_) { gear = {} }
    const out = {
        // الدفاع % = قدرات + إيكوز + سلاح (بونص اللاعب يُضاف مرة واحدة للفريق في teamDefense)
        def: num(ex.defenseBonus) + num(gear.defense) + num(gear.defensePercent),
        shield: num(ex.shield) + num(gear.shield),
        crit: num(ex.critRate) + num(gear.critRate),
        dodge: num(ex.dodge) + num(gear.dodge),
        reflect: num(ex.reflect) + num(gear.reflect),
        lifesteal: num(ex.lifesteal) + num(gear.lifesteal),
        // ❤️ بونص الدم: قدرات أوميقا/∞ + إيكوز + سلاح
        hpPct: sumKeys(ex, HP_PCT_KEYS) + sumKeys(gear, HP_PCT_KEYS),
        hpFlat: sumKeys(ex, HP_FLAT_KEYS) + sumKeys(gear, HP_FLAT_KEYS)
    }
    if (cs) {
        out.hitNormal = num(cs.hit && cs.hit.min)
        out.hitCrit = num(cs.hit && cs.hit.max)
        out.hitAvg = num(cs.hit && cs.hit.avg)
        out.critChance = num(cs.crit && cs.crit.total && cs.crit.total.chance)
        out.lifesteal = Math.max(out.lifesteal, num(cs.sustain && cs.sustain.lifesteal))
    }
    return out
}

// أقوى نسخة مؤهلة من كل اسم
function eligibleByName(chars) {
    const best = new Map()
    for (const c of Array.from(chars || [])) {
        if (!c || !c.name || !isEligible(c)) continue
        const b = best.get(c.name)
        if (!b || num(c.power) > num(b.power)) best.set(c.name, c)
    }
    return best
}

// يحل الفريق: saved = { fighters:[أسماء], supports:[أسماء] } — النقص يُكمَّل تلقائياً
function resolveTeam(chars, saved = {}, player = null) {
    const pool = eligibleByName(chars)
    if (pool.size < 3) return { ok: false, message: `تحتاج 3 شخصيات EX/أوميقا مختلفة على الأقل (عندك ${pool.size})` }
    const used = new Set()
    const take = (names, n) => {
        const out = []
        for (const nm of names || []) if (out.length < n && pool.has(nm) && !used.has(nm)) { out.push(pool.get(nm)); used.add(nm) }
        return out
    }
    const byPower = (a, b) => num(b.power) - num(a.power)
    const fighters = take(saved.fighters, 1)
    const supports = take(saved.supports, 2)
    // ⚔️ المقاتل التلقائي = أعلى ضرر فعلي (قدرات + إيكوز + سلاح) — يُختار قبل الداعمين حتى لا يُسرق أقوى مهاجم كداعم
    const dmgOf = c => { const o = statsOf(c, player); return o.hitAvg || o.hitNormal || num(c.power) }
    if (!fighters.length) {
        const best = [...pool.values()].filter(c => !used.has(c.name)).sort((a, b) => dmgOf(b) - dmgOf(a))[0]
        if (best) { fighters.push(best); used.add(best.name) }
    }
    // الداعمون: 🛡️ المدافع = أعلى دفاع+درع · ✨ السبورت = أعلى كريت+مراوغة+عكس+امتصاص (من القدرات + الإيكوز + السلاح)
    const score = (c, slot) => { const o = statsOf(c, player); return slot === 0 ? o.def + o.shield : o.crit + o.dodge + o.reflect + o.lifesteal }
    for (const slot of [0, 1]) {
        if (supports.length > slot) continue
        const cand = [...pool.values()].filter(c => !used.has(c.name) && score(c, slot) > 0)
            .sort((a, b) => score(b, slot) - score(a, slot))[0]
        if (cand) { supports.push(cand); used.add(cand.name) }
    }
    for (const c of [...pool.values()].filter(c => !used.has(c.name)).sort(byPower)) if (supports.length < 2) { supports.push(c); used.add(c.name) }
    return { ok: true, fighters, supports }
}

function member(c, role, player = null) {
    const power = num(c.power)
    let maxHp = Math.max(1, Math.floor(power * CFG.charHpMult))
    const own = statsOf(c, player)
    // ❤️ المقاتل (المهاجم) فقط: دمه = القوة الأساسية (+ دم ثابت) × (1 + بونص الدم % من قدرات + إيكوز + سلاح)
    if (role === 'fighter') maxHp = Math.max(1, Math.floor((maxHp + own.hpFlat) * (1 + Math.max(0, own.hpPct) / 100)))
    return {
        name: c.name, role, lvl: levelOf(c), power, maxHp, hp: maxHp, alive: true, shield: 0,
        own, image: c.image || '', rarity: c.rarity || ''
    }
}

// بفات الفريق من الداعمين
function teamBuffs(supports) {
    const d = (supports[0] && supports[0].own) || {}
    const s = (supports[1] && supports[1].own) || {}
    return { def: 0, shield: 0, crit: 0, dodge: 0, reflect: 0 }   // الداعمان لا يعطيان بفاً دائماً — بفاتهم لحظية (rollSupportBuffs)
}

// يبني الأعضاء الخمسة مع الدرع الابتدائي
function buildTeam(resolved, player = null) {
    const fighters = resolved.fighters.map(c => member(c, 'fighter', player))
    const supports = resolved.supports.map((c, i) => member(c, i === 0 ? 'defender' : 'sport', player))
    const buffs = teamBuffs(supports)
    const all = [...fighters, ...supports]
    for (const m of all) m.shield = Math.floor(m.maxHp * Math.min(300, m.own.shield + buffs.shield) / 100)
    return { members: all, buffs }
}

// ضربة مقاتل واحد على الزعيم — نفس معادلة .هجوم: بدون عشوائية في الضرر، والعشوائية الوحيدة رمية الكريت
// (hitNormal/hitCrit محسوبة مسبقاً عند الانضمام من combatStats = قدرات + إيكوز + سلاح)
function playerHit(m, buffs, rnd = Math.random, extraCrit = 0) {
    const o = m.own || {}
    if (o.hitNormal) {
        const chance = Math.min(100, num(o.critChance) + num(buffs && buffs.crit) + num(extraCrit))
        const crit = o.hitCrit > o.hitNormal && rnd() * 100 < chance
        return { dmg: Math.max(1, crit ? o.hitCrit : o.hitNormal), crit }
    }
    // احتياطي لو ما انحسبت الإحصائيات (بيانات قديمة)
    return { dmg: Math.max(1, Math.floor(m.power)), crit: false }
}

// ضربة الزعيم على فريق اللاعب — تعدّل members مباشرة وترجع التقرير
function bossStrike(atk, ability, phaseMult, members, buffs, rnd = Math.random, tmp = {}) {
    const alive = members.map((m, i) => ({ m, i })).filter(x => x.m.alive && x.m.role === 'fighter')   // الزعيم يضرب المهاجم فقط
    if (!alive.length) return { hits: [], reflect: 0 }
    const targets = ability.kind === 'aoe' ? alive : [alive[Math.floor(rnd() * alive.length)]]
    const raw = Math.floor(atk * ability.mult * phaseMult * (0.9 + rnd() * 0.2))
    const hits = []
    let reflectTotal = 0
    for (const { m, i } of targets) {
        const dodge = Math.min(CFG.dodgeCap, m.own.dodge + buffs.dodge + num(tmp.dodge))
        if (rnd() * 100 < dodge) { hits.push({ i, name: m.name, dmg: 0, dodged: true, died: false }); continue }
        let d = num(tmp.teamDef) + m.own.def + buffs.def + num(tmp.def)   // teamDef = دفاع المدافع + بونص اللاعب (قدرات+إيكوز+سلاح)
        if (ability.kind === 'pierce') d *= 0.5
        const red = Math.min(CFG.defCap, Math.max(0, d) / 100)   // الدفاع نسبة تخفيض مباشرة (90 = 90%)
        let dmg = Math.max(1, Math.floor(raw * (1 - red)))
        const absorbed = Math.min(m.shield, dmg)
        m.shield -= absorbed
        dmg -= absorbed
        m.hp = Math.max(0, m.hp - dmg)
        if (m.hp <= 0) m.alive = false
        const R = Math.min(100, m.own.reflect + buffs.reflect + num(tmp.reflect))
        const ref = R > 0 ? Math.floor(raw * (R / 100) * CFG.reflectWeight) : 0
        reflectTotal += ref
        hits.push({ i, name: m.name, dmg, absorbed, dodged: false, died: !m.alive, reflect: ref, reduced: Math.round(red * 100) })
    }
    return { hits, reflect: reflectTotal }
}

// بفات الداعمين اللحظية: كل داعم يظهر بفرصة ويعطي بفاً عشوائياً
// المدافع: shield (درع للمهاجم) · defense (دفاع لهذه الضربة) — السبورت: damage (زيادة ضرر) · dodge (مراوغة) · reflect (عكس)
function rollSupportBuffs(members, chance = 0.45, rnd = Math.random) {
    const out = []
    for (const m of members) {
        if (m.role === 'fighter' || rnd() >= chance) continue
        const types = m.role === 'defender' ? ['shield'] : ['damage', 'dodge', 'reflect']   // دفاع المدافع صار دائماً (tmp.teamDef)
        const type = types[Math.floor(rnd() * types.length)]
        const o = m.own || {}
        const src = { shield: o.shield, defense: o.def, damage: o.crit, dodge: o.dodge, reflect: o.reflect }[type]   // o = قدرات + إيكوز + سلاح
        out.push({ role: m.role, type, value: Math.max(10, num(src)) })
    }
    return out
}

module.exports = { rollSupportBuffs, levelOf, isEligible, isOmegaUp, statsOf, eligibleByName, resolveTeam, buildTeam, playerHit, bossStrike, teamBuffs }
