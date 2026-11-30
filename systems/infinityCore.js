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

const num = v => Number(v) || 0
const levelOf = c => num(c && c.evolutionLevel)
const isEligible = c => levelOf(c) >= 6          // EX فما فوق
const isOmegaUp = c => levelOf(c) >= 7           // مصدر البفات

// إحصائيات القدرات الدفاعية/المساندة (EX = صفر حتى لو عنده قدرات)
function statsOf(c) {
    const z = { def: 0, shield: 0, crit: 0, dodge: 0, reflect: 0 }
    if (!isOmegaUp(c) || !Array.isArray(c.urAbilities)) return z
    const r = useEXAbilities(c)
    return { def: num(r.defenseBonus), shield: num(r.shield), crit: num(r.critRate), dodge: num(r.dodge), reflect: num(r.reflect) }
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
function resolveTeam(chars, saved = {}) {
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
    // تعبئة تلقائية للداعمين: أوميقا/انفينتي صاحب أعلى بفات مفيدة (مدافع: دفاع+درع · سبورت: كريت+مراوغة+عكس)
    const score = (c, slot) => { const o = statsOf(c); return slot === 0 ? o.def + o.shield : o.crit + o.dodge + o.reflect }
    for (const slot of [0, 1]) {
        if (supports.length > slot) continue
        const cand = [...pool.values()].filter(c => !used.has(c.name) && isOmegaUp(c) && score(c, slot) > 0)
            .sort((a, b) => score(b, slot) - score(a, slot))[0]
        if (cand) { supports.push(cand); used.add(cand.name) }
    }
    // المقاتل: الأقوى من المتبقي
    for (const c of [...pool.values()].sort(byPower)) if (fighters.length < 1 && !used.has(c.name)) { fighters.push(c); used.add(c.name) }
    // أي خانة داعم ناقصة: الأقوى من المتبقي
    for (const c of [...pool.values()].filter(c => !used.has(c.name)).sort(byPower)) if (supports.length < 2) { supports.push(c); used.add(c.name) }
    return { ok: true, fighters, supports }
}

function member(c, role) {
    const power = num(c.power)
    const maxHp = Math.max(1, Math.floor(power * CFG.charHpMult))
    return {
        name: c.name, role, lvl: levelOf(c), power, maxHp, hp: maxHp, alive: true, shield: 0,
        own: statsOf(c), image: c.image || '', rarity: c.rarity || ''
    }
}

// بفات الفريق من الداعمين
function teamBuffs(supports) {
    const d = (supports[0] && supports[0].own) || {}
    const s = (supports[1] && supports[1].own) || {}
    return { def: 0, shield: 0, crit: 0, dodge: 0, reflect: 0 }   // الداعمان لا يعطيان بفاً دائماً — بفاتهم لحظية (rollSupportBuffs)
}

// يبني الأعضاء الخمسة مع الدرع الابتدائي
function buildTeam(resolved) {
    const fighters = resolved.fighters.map(c => member(c, 'fighter'))
    const supports = resolved.supports.map((c, i) => member(c, i === 0 ? 'defender' : 'sport'))
    const buffs = teamBuffs(supports)
    const all = [...fighters, ...supports]
    for (const m of all) m.shield = Math.floor(m.maxHp * Math.min(300, m.own.shield + buffs.shield) / 100)
    return { members: all, buffs }
}

// ضربة مقاتل واحد على الزعيم
function playerHit(m, buffs, rnd = Math.random) {
    const rate = Math.min(100, 5 + m.own.crit + buffs.crit)
    const over = Math.max(0, 5 + m.own.crit + buffs.crit - 100)
    const crit = rnd() * 100 < rate
    const mult = crit ? 1.5 + over / 100 : 1
    return { dmg: Math.max(1, Math.floor(m.power * (0.92 + rnd() * 0.16) * mult)), crit }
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
        let d = m.own.def + buffs.def + num(tmp.def)
        if (ability.kind === 'pierce') d *= 0.5
        const red = Math.min(CFG.defCap, d / (d + 100))
        let dmg = Math.max(1, Math.floor(raw * (1 - red)))
        const absorbed = Math.min(m.shield, dmg)
        m.shield -= absorbed
        dmg -= absorbed
        m.hp = Math.max(0, m.hp - dmg)
        if (m.hp <= 0) m.alive = false
        const R = Math.min(100, m.own.reflect + buffs.reflect + num(tmp.reflect))
        const ref = R > 0 ? Math.floor(raw * (R / 100) * CFG.reflectWeight) : 0
        reflectTotal += ref
        hits.push({ i, name: m.name, dmg, absorbed, dodged: false, died: !m.alive, reflect: ref })
    }
    return { hits, reflect: reflectTotal }
}

// بفات الداعمين اللحظية: كل داعم يظهر بفرصة ويعطي بفاً عشوائياً
// المدافع: shield (درع للمهاجم) · defense (دفاع لهذه الضربة) — السبورت: damage (زيادة ضرر) · dodge (مراوغة) · reflect (عكس)
function rollSupportBuffs(members, chance = 0.45, rnd = Math.random) {
    const out = []
    for (const m of members) {
        if (m.role === 'fighter' || rnd() >= chance) continue
        const types = m.role === 'defender' ? ['shield', 'defense'] : ['damage', 'dodge', 'reflect']
        const type = types[Math.floor(rnd() * types.length)]
        const o = m.own || {}
        const src = { shield: o.shield, defense: o.def, damage: o.crit, dodge: o.dodge, reflect: o.reflect }[type]
        out.push({ role: m.role, type, value: Math.max(10, num(src)) })
    }
    return out
}

module.exports = { rollSupportBuffs, levelOf, isEligible, isOmegaUp, statsOf, eligibleByName, resolveTeam, buildTeam, playerHit, bossStrike, teamBuffs }
