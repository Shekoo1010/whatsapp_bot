// =====================================================================
// systems/fightEngine.js — محرك أمر .قتال (جولات بدم حقيقي)
//
// يعتمد على ستات الشخصية الفعلية بنفس نسب .احصائيات_كاملة / زعيم الانفينتي:
//   • الهجوم + الكريت: من computeCombatStats (قوة + معدات + سلاح + EX + رفيق)
//   • الدفاع % · المراوغة · الامتصاص · العكس · الدرع · الدم: قدرات EX + إيكوز (معدات) + سلاح
//   • السقوف: نفس سقوف زعيم الانفينتي (دفاع 90% · مراوغة 60% · عكس بوزن 0.5)
// الدم = قوة الشخصية × (1 + دم%) + دم ثابت  →  فرق القوة بين الرتب يبقى حاسماً
// (SSS قوته الأساسية ≤ 7000 ما يغلب أوميقا 40000 إلا بتجهيز خرافي مقابل لا شيء)
// =====================================================================
const CFG = require('../data/infinityConfig').BATTLE
const useEXAbilities = require('../utils/useEXAbilities')
const { computeCombatStats } = require('./combatStats')
const equipmentSystem = require('./equipmentSystem')

const num = v => Number(v) || 0

// ⚙️ إعدادات التوازن (عدّلها هنا فقط)
const FIGHT = {
    rounds: 20,              // أقصى عدد جولات
    rageFrom: 8,             // بعد هذي الجولة يبدأ الغضب: كل جولة يزيد الضرر ويضعف الامتصاص (ينهي التعادلات بضربة قاضية)
    rageDmgStep: 0.12,       // +12% ضرر لكل جولة بعد rageFrom
    rageHealMult: 0.5,       // الامتصاص يصير نصفه أثناء الغضب
    mitigationCap: 0.8,      // سقف مجموع التقليل (دفاع + مراوغة معاً) — يمنع خصماً بدفاع+مراوغة خرافيين من أن يصير غير قابل للضرب
    formSwing: 0.12,         // "حالة اليوم": كل مقاتل يأخذ مضاعف هجوم عشوائي ±12% طوال القتال (يعطي فرصة للأضعف في القتال المتقارب فقط)
    penCap: 0.4,             // أقصى اختراق (40%) من دفاع ومراوغة الخصم للأقوى بالقوة الأساسية
    hitFactor: 0.22,         // ضرر الجولة = هجوم × هذا (≈ 5 ضربات لقتل خصم متساوي)
    variance: 0.05,          // عشوائية الضرر ±5%
    lifestealCap: 35,        // أقصى امتصاص حياة %
    shieldCap: 50,           // أقصى درع (% من الدم)
    reflectCap: 100,         // أقصى عكس %
    hpPctCap: 300            // أقصى بونص دم %
}

function gearOf(character, player) {
    let eq = {}
    try { eq = { ...(equipmentSystem.calculateEquipmentStats(character) || {}) } } catch (_) { eq = {} }
    const weapons = player && Array.isArray(player.weaponsInventory) ? player.weaponsInventory : []
    const w = weapons.find(x => x && x.equippedTo === character.name)
    if (w) {
        eq.attack = num(eq.attack) + num(w.baseAtk)
        if (w.subStatType) eq[w.subStatType] = num(eq[w.subStatType]) + num(w.subStatValue)
    }
    return eq
}

// يبني مقاتلاً كاملاً من شخصية + صاحبها
function buildFighter(character, player) {
    const power = Math.max(1, num(character && character.power))
    const gear = gearOf(character, player)
    const hasEX = num(character.evolutionLevel) >= 1 &&
        Array.isArray(character.urAbilities) && character.urAbilities.length > 0
    const ex = hasEX ? useEXAbilities(character) : {
        attackBonus: 0, defenseBonus: 0, critRate: 0, critDamage: 0,
        lifesteal: 0, shield: 0, dodge: 0, reflect: 0
    }

    let cs = null
    try { cs = computeCombatStats(player || {}, character) } catch (_) { cs = null }

    // ⚔️ الهجوم = نفس رقم "الهجوم" بالإحصائيات الكاملة (قوة + سلاح/معدات + هجوم% + EX + بونص اللاعب)
    let atk = cs ? num(cs.atk) : power + num(gear.attack)
    if (!(atk > 0)) atk = power

    const critChance = cs && cs.crit && cs.crit.total ? Math.min(100, num(cs.crit.total.chance)) : 0
    const critMult = cs && cs.crit && cs.crit.total ? Math.max(1, num(cs.crit.total.mult)) : 1

    // ❤️ الدم
    const hpPct = Math.min(FIGHT.hpPctCap, Math.max(0, num(gear.hpPercent) + (cs ? num(cs.hpBonusPct) : 0)))
    const maxHp = Math.max(1, Math.floor((power + num(gear.hp)) * (1 + hpPct / 100)))

    // 🛡️ الدفاع % (قدرات EX + إيكوز + سلاح + بونص اللاعب لأصحاب EX كما بقية البونصات)
    const defPct = num(ex.defenseBonus) + num(gear.defense) + num(gear.defensePercent) +
        (hasEX && player ? num(player.defenseBonus) : 0)

    const shieldPct = Math.min(FIGHT.shieldCap, num(ex.shield) + num(gear.shield))

    return {
        name: character.name || '؟',
        rarity: character.rarity || '',
        power,
        atk,
        critChance,
        critMult,
        maxHp,
        hp: maxHp,
        shield: Math.floor(maxHp * shieldPct / 100),
        def: Math.min(CFG.defCap, Math.max(0, defPct) / 100),            // نسبة تخفيض (0.9 = 90%)
        dodge: Math.min(CFG.dodgeCap, Math.max(0, num(ex.dodge) + num(gear.dodge))),
        accuracy: Math.max(0, num(gear.accuracy)),
        lifesteal: Math.min(FIGHT.lifestealCap, Math.max(0, num(ex.lifesteal) + num(gear.lifesteal))),
        reflect: Math.min(FIGHT.reflectCap, Math.max(0, num(ex.reflect) + num(gear.reflect)))
    }
}

// قوة المقاتل الفعلية (لاختيار أقوى شخصية عند الخصم)
const ratingOf = f => f.atk * f.maxHp * (1 + f.def) * (1 + f.dodge / 100)

// 🗡️ اختراق: صاحب القوة الأساسية الأعلى يخترق جزءاً من دفاع ومراوغة خصمه (بحد أقصى penCap)
//    pen = 1 - قوة الأضعف / قوة الأقوى  → قوة متساوية = بدون اختراق، فرق كبير = اختراق كامل الحد
function penetration(aPower, bPower) {
    if (!(aPower > bPower)) return 0
    return Math.min(FIGHT.penCap, Math.max(0, 1 - bPower / aPower))
}

// ضربة واحدة من a على b — تعدّل b فقط (الامتصاص والعكس تُطبّق بعد فحص الموت في simulate)
function strike(a, b, rnd, log, rage) {
    const pen = penetration(a.power, b.power)
    const effDef = b.def * (1 - pen)
    let effDodge = b.dodge * (1 - pen)
    // سقف التقليل الكلي: (1-دفاع) × (1-مراوغة) ≥ 1 - mitigationCap
    const keep = 1 - effDef
    if (keep > 0) {
        const maxDodge = Math.max(0, (1 - (1 - FIGHT.mitigationCap) / keep) * 100)
        if (effDodge > maxDodge) effDodge = maxDodge
    }

    const miss = Math.max(0, effDodge - a.accuracy)
    if (rnd() * 100 < miss) { log.dodges[b.side]++; return { dmg: 0, real: 0, dodged: true } }

    let dmg = a.atk * FIGHT.hitFactor * rage * (1 - FIGHT.variance + rnd() * FIGHT.variance * 2)
    let crit = false
    if (a.critChance > 0 && rnd() * 100 < a.critChance) { dmg *= a.critMult; crit = true; log.crits[a.side]++ }

    dmg = Math.max(1, Math.floor(dmg * (1 - effDef)))
    const absorbed = Math.min(b.shield, dmg)
    b.shield -= absorbed
    log.shieldAbsorbed[b.side] += absorbed
    const real = dmg - absorbed
    b.hp = Math.max(0, b.hp - real)
    return { dmg, real, crit }
}

// القتال كامل: me (المهاجم) ضد enemy (المدافع) — جولات متزامنة
// ⚖️ العدالة: الضربتان في الجولة متزامنتان؛ الميت لا يمتص ولا يعكس؛ التعادل التام للمدافع
function simulate(meF, enF, rnd = Math.random) {
    const me = { ...meF, side: 'me' }
    const en = { ...enF, side: 'en' }
    me.atk = me.atk * (1 - FIGHT.formSwing + rnd() * FIGHT.formSwing * 2)
    en.atk = en.atk * (1 - FIGHT.formSwing + rnd() * FIGHT.formSwing * 2)
    const log = {
        crits: { me: 0, en: 0 }, dodges: { me: 0, en: 0 },
        shieldAbsorbed: { me: 0, en: 0 }, healed: { me: 0, en: 0 }, reflected: { me: 0, en: 0 },
        dealt: { me: 0, en: 0 },
        rounds: 0
    }

    for (let r = 1; r <= FIGHT.rounds; r++) {
        log.rounds = r

        const raged = Math.max(0, r - FIGHT.rageFrom)
        const rage = 1 + raged * FIGHT.rageDmgStep
        const healMult = raged > 0 ? FIGHT.rageHealMult : 1

        const h1 = strike(me, en, rnd, log, rage)   // me → en
        const h2 = strike(en, me, rnd, log, rage)   // en → me
        log.dealt.me += h1.real || 0
        log.dealt.en += h2.real || 0

        // 🔄 عكس الضرر — فقط لمن بقي حياً بعد الضربتين
        if (h1.dmg > 0 && en.hp > 0 && en.reflect > 0) {
            const ref = Math.floor(h1.dmg * en.reflect / 100 * CFG.reflectWeight)
            me.hp = Math.max(0, me.hp - ref); log.reflected.en += ref; log.dealt.en += ref
        }
        if (h2.dmg > 0 && me.hp > 0 && me.reflect > 0) {
            const ref = Math.floor(h2.dmg * me.reflect / 100 * CFG.reflectWeight)
            en.hp = Math.max(0, en.hp - ref); log.reflected.me += ref; log.dealt.me += ref
        }

        // ❤️ امتصاص الحياة من الضرر الفعلي — الميت ما يستفيد (لا يعيش بعد ضربة قاتلة)
        if (h1.real > 0 && me.hp > 0 && me.lifesteal > 0) {
            const heal = Math.floor(h1.real * me.lifesteal / 100 * healMult)
            const before = me.hp
            me.hp = Math.min(me.maxHp, me.hp + heal)
            log.healed.me += me.hp - before
        }
        if (h2.real > 0 && en.hp > 0 && en.lifesteal > 0) {
            const heal = Math.floor(h2.real * en.lifesteal / 100 * healMult)
            const before = en.hp
            en.hp = Math.min(en.maxHp, en.hp + heal)
            log.healed.en += en.hp - before
        }

        if (me.hp <= 0 || en.hp <= 0) break
    }

    // 🏆 الفائز
    let meWon
    if (me.hp <= 0 && en.hp <= 0) {                                    // سقطا معاً: الأعلى ضرراً نسبياً، ثم الأقوى، والتعادل للمدافع
        const a = log.dealt.me / en.maxHp, b = log.dealt.en / me.maxHp
        meWon = a > b ? true : a < b ? false : me.power > en.power
    }
    else if (en.hp <= 0) meWon = true
    else if (me.hp <= 0) meWon = false
    else {
        const a = me.hp / me.maxHp, b = en.hp / en.maxHp               // انتهت الجولات: الأعلى دماً نسبياً
        meWon = a > b ? true : a < b ? false : me.power > en.power     // تعادل تام: للمدافع
    }

    return {
        meWon,
        rounds: log.rounds,
        me: { hp: me.hp, maxHp: me.maxHp, pct: Math.max(0, Math.round(me.hp / me.maxHp * 100)) },
        en: { hp: en.hp, maxHp: en.maxHp, pct: Math.max(0, Math.round(en.hp / en.maxHp * 100)) },
        log
    }
}

// يختار أقوى شخصية عند الخصم فعلياً (قوة + معدات + قدرات) من أقوى 5 بالقوة الأساسية
function pickStrongest(player, topN = 5) {
    const chars = Array.isArray(player && player.characters) ? Array.from(player.characters) : []
    if (!chars.length) return null
    const top = chars.slice().sort((a, b) => num(b.power) - num(a.power)).slice(0, topN)
    let best = null
    for (const c of top) {
        const f = buildFighter(c, player)
        const rt = ratingOf(f)
        if (!best || rt > best.rating) best = { character: c, fighter: f, rating: rt }
    }
    return best
}

const fmt = n => Math.floor(num(n)).toLocaleString('en-US')

// 📝 تقرير مختصر للرسالة
function report(res, meF, enF) {
    const L = res.log
    const lines = []
    lines.push(`📊 ${res.rounds} جولات`)
    lines.push(`❤️ دمك: ${res.me.pct}% (${fmt(res.me.hp)}/${fmt(res.me.maxHp)})`)
    lines.push(`💔 دم الخصم: ${res.en.pct}% (${fmt(res.en.hp)}/${fmt(res.en.maxHp)})`)
    const ev = []
    if (L.crits.me) ev.push(`⚡ كريتيكال منك ×${L.crits.me}`)
    if (L.crits.en) ev.push(`⚡ كريتيكال الخصم ×${L.crits.en}`)
    if (L.dodges.me) ev.push(`💨 راوغت ×${L.dodges.me}`)
    if (L.dodges.en) ev.push(`💨 راوغ الخصم ×${L.dodges.en}`)
    if (L.healed.me) ev.push(`🩸 امتصصت +${fmt(L.healed.me)}`)
    if (L.healed.en) ev.push(`🩸 امتص الخصم +${fmt(L.healed.en)}`)
    if (L.reflected.me) ev.push(`🔄 عكست ${fmt(L.reflected.me)}`)
    if (L.reflected.en) ev.push(`🔄 عكس الخصم ${fmt(L.reflected.en)}`)
    if (L.shieldAbsorbed.me) ev.push(`🛡️ درعك امتص ${fmt(L.shieldAbsorbed.me)}`)
    if (L.shieldAbsorbed.en) ev.push(`🛡️ درع الخصم امتص ${fmt(L.shieldAbsorbed.en)}`)
    if (ev.length) lines.push('', ...ev)
    return lines.join('\n')
}

module.exports = { buildFighter, simulate, pickStrongest, report, FIGHT }
