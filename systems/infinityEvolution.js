// =====================================================================
// systems/infinityEvolution.js — تطوير ∞ انفينتي (أوميقا Ω → ∞)
//
// الشروط (كلها من data/infinityConfig.js → EVOLVE):
//   • شخصية أوميقا Ω (evolutionLevel = 7)
//   • 30 شظية لنفس الشخصية  +  50 مليون ذهب  +  عملة انفينتي (من المتجر بـ 1000)
//   • التخلي عن 3 شخصيات EX (evolutionLevel = 6)
//   • تطوير واحد فقط لكل لاعب مدى الحياة
// النتيجة: evolutionLevel = 8 · power = 60000 · قدرة واحدة عشوائية بنسبة 60–80%
// =====================================================================
const { EVOLVE } = require('../data/infinityConfig')

const num = v => Number(v) || 0
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const shardKey = name => String(name).replace(/\./g, '．')

// نوع القدرة → اسم + وصف (نفس الأنواع اللي يقرأها utils/useEXAbilities.js)
const POOL = {
    attack:     { name: '♾️ سيادة اللانهاية', label: 'هجوم' },
    bossDamage: { name: '♾️ لعنة اللانهاية',  label: 'ضرر ضد الزعماء' },
    defense:    { name: '♾️ جدار اللانهاية',  label: 'دفاع' },
    shield:     { name: '♾️ درع اللانهاية',   label: 'درع' },
    critRate:   { name: '♾️ عين اللانهاية',   label: 'فرصة ضربة حرجة' },
    dodge:      { name: '♾️ خطوة اللانهاية',  label: 'مراوغة' },
    reflect:    { name: '♾️ مرآة اللانهاية',  label: 'عكس ضرر' },
    lifesteal:  { name: '♾️ نهم اللانهاية',   label: 'امتصاص حياة' }
}

function rollAbilities(count = EVOLVE.abilityCount) {
    const pct = rint(EVOLVE.pctMin, EVOLVE.pctMax)               // نسبة واحدة موحّدة
    const types = Object.keys(POOL).sort(() => Math.random() - 0.5).slice(0, count)
    return {
        pct,
        abilities: types.map(t => ({
            name: POOL[t].name, type: t, value: pct, infinity: true,
            description: `+${pct}% ${POOL[t].label}`
        }))
    }
}

const locks = new Set()

function createInfinityEvolution({ Player }) {

    // معاينة لواجهة الموقع: المرشحين + رصيد المتطلبات
    function preview(player) {
        const chars = Array.from(player.characters || [])
        const omegas = [], exs = []
        chars.forEach((c, i) => {
            const lvl = num(c && c.evolutionLevel)
            if (lvl === 7) {
                const sh = player.shards && (typeof player.shards.get === 'function' ? player.shards.get(shardKey(c.name)) : player.shards[shardKey(c.name)])
                omegas.push({ i, name: c.name, power: num(c.power), shards: num(sh) })
            } else if (lvl === 6) exs.push({ i, name: c.name, power: num(c.power) })
        })
        return {
            done: player.infinityEvolved || '',
            need: { ...EVOLVE },
            money: num(player.money),
            coins: num(player.infinityCoinStock),
            omegas, exs
        }
    }

    async function evolve(userId, { target, sacrifice } = {}) {
        const fail = (code, message) => ({ ok: false, code, message })
        if (locks.has(userId)) return fail('BUSY', '⏳ عملية جارية، انتظر لحظة')
        locks.add(userId)
        try {
            const player = await Player.findOne({ userId })
            if (!player) return fail('NO_ACCOUNT', '❌ لا تملك حساباً')
            if (player.infinityEvolved) return fail('ONCE', `❌ طوّرت انفينتي بالفعل (${player.infinityEvolved}) — تطوير واحد فقط لكل لاعب`)

            const chars = player.characters
            const ti = Number(target)
            const tc = Number.isInteger(ti) ? chars[ti] : null
            if (!tc) return fail('TARGET', '❌ اختر شخصية أوميقا')
            if (num(tc.evolutionLevel) !== 7) return fail('TARGET', '❌ الشخصية لازم تكون أوميقا Ω')

            const sac = Array.isArray(sacrifice) ? [...new Set(sacrifice.map(Number))] : []
            if (sac.length !== EVOLVE.sacrifice || sac.some(i => !Number.isInteger(i) || i === ti || !chars[i]))
                return fail('SACRIFICE', `❌ اختر ${EVOLVE.sacrifice} شخصيات EX مختلفة للتخلي عنها`)
            if (sac.some(i => num(chars[i].evolutionLevel) !== 6))
                return fail('SACRIFICE', '❌ التخلي يكون عن شخصيات EX فقط')

            const key = shardKey(tc.name)
            if (!player.shards) player.shards = new Map()
            const have = num(player.shards.get(key))
            if (have < EVOLVE.shards) return fail('SHARDS', `❌ تحتاج ${EVOLVE.shards} شظية لـ ${tc.name} (لديك ${have})`)
            if (num(player.money) < EVOLVE.money) return fail('MONEY', `❌ تحتاج ${EVOLVE.money.toLocaleString('en-US')} ذهب`)
            if (num(player.infinityCoinStock) < EVOLVE.coins) return fail('COIN', '❌ تحتاج عملة انفينتي (من متجر الزعيم)')

            // ✅ كل الشروط تمام — نخصم ونطوّر
            player.shards.set(key, have - EVOLVE.shards)
            player.markModified('shards')
            player.money = num(player.money) - EVOLVE.money
            player.infinityCoinStock = num(player.infinityCoinStock) - EVOLVE.coins

            const shift = sac.filter(i => i < ti).length
            const gone = new Set(sac)
            player.characters = chars.filter((_, i) => !gone.has(i))
            const nc = player.characters[ti - shift]

            const roll = rollAbilities()
            nc.evolutionLevel = EVOLVE.level
            nc.power = EVOLVE.power
            if (!Array.isArray(nc.urAbilities)) nc.urAbilities = []
            nc.urAbilities.push(...roll.abilities)
            player.infinityEvolved = nc.name
            player.markModified('characters')

            await player.save()
            return {
                ok: true, pct: roll.pct, abilities: roll.abilities,
                character: { name: nc.name, power: EVOLVE.power, rarity: nc.rarity, form: nc.form, image: nc.image, customImage: nc.customImage },
                sacrificed: sac.length,
                cost: { money: EVOLVE.money, shards: EVOLVE.shards, coins: EVOLVE.coins }
            }
        } catch (err) {
            console.error('infinity evolve error:', err)
            return fail('SERVER', 'خطأ بالخادم')
        } finally {
            locks.delete(userId)
        }
    }

    return { preview, evolve }
}

module.exports = { createInfinityEvolution, rollAbilities, POOL }
