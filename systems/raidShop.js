const boxCap = require('./boxCap')
// =====================================================================
// systems/raidShop.js — 🛒 متجر الرايد (عملات الرايد 🪙)
//
// العملة: Player.raidCoins — تُمنح بنهاية كل غزو عالمي (انظر raidRewards.coinsFor).
// حدود الشراء تُخزَّن بـ Player.raidShop.<itemId>.k = مفتاح الفترة (يوم/أسبوع سعودي).
// الشراء ذرّي (update واحد بشرط): ما يتخصم شي إلا لو تمت الإضافة، ولا يمكن تجاوز الحد بالضغط المتكرر.
// =====================================================================

const DAY = 864e5
const SA = 3 * 3600e3 // توقيت السعودية UTC+3

const saudiDate = () => new Date(Date.now() + SA).toISOString().slice(0, 10)
// الأسبوع يبدأ الجمعة 00:00 سعودي (نفس getSaudiWeekKey في index.js)
function weekKey() {
    const d = new Date(saudiDate() + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - 5 + 7) % 7))
    return d.toISOString().slice(0, 10)
}
const periodKey = p => (p === 'weekly' ? weekKey() : saudiDate())
const nextReset = p => (p === 'weekly'
    ? Date.parse(weekKey() + 'T00:00:00Z') + 7 * DAY - SA
    : Date.parse(saudiDate() + 'T00:00:00Z') + DAY - SA)

// ⚙️ عدّل الأسعار والكميات من هنا
const ITEMS = [
    { id: 'duel',    icon: '🃏', name: 'سحبات الديول',      desc: '5 سحبات للديول الجديد',                 cost: 200, period: 'daily'  },
    { id: 'money',   icon: '💰', name: 'مال',                desc: '200,000 مال',                           cost: 50,  period: 'daily'  },
    { id: 'pulls',   icon: '🎴', name: 'سحبات الشخصيات',     desc: '5 سحبات لأمر .اسحب',                    cost: 200, period: 'weekly' },
    { id: 'shards',  icon: '🧩', name: 'شظايا عشوائية',      desc: '5 شظايا على 5 شخصيات عشوائية من الشظايا التي لديك',            cost: 300, period: 'weekly' },
    { id: 'high',    icon: '📦', name: 'صناديق SSS High',    desc: '5 صناديق SSS High',                     cost: 300, period: 'weekly' },
    { id: 'chance',  icon: '🎁', name: 'صناديق SSS Chance',  desc: '5 صناديق SSS Chance',                   cost: 300, period: 'weekly' },
    { id: 'char',    icon: '🌟', name: 'شخصية من اختيارك',   desc: 'اختر أي شخصية من شخصيات البوت',         cost: 500, period: 'weekly', pick: true }
]
const SHARD_COUNT = 5
const { pickOwnedShards } = require('./randomShards')

function createRaidShop({ Player, getCatalog }) {

    const catalog = () => {
        try { return (typeof getCatalog === 'function' ? getCatalog() : require('../characters.json')) || [] } catch (e) { return [] }
    }
    const shardKey = name => String(name).replace(/\./g, '．') // نفس مفتاح نظام الشظايا بالبوت

    // قائمة مختصرة للبحث بالواجهة (اسم/أنمي/ندرة) — تُبنى مرة وتُعاد بنفس الطول
    let listCache = null, listLen = -1
    function charList() {
        const cat = catalog()
        if (listCache && listLen === cat.length) return listCache
        const seen = new Set(), out = []
        for (const c of cat) {
            if (!c || !c.name || seen.has(c.name)) continue
            seen.add(c.name)
            out.push({ n: String(c.name), a: String(c.anime || ''), r: String(c.rarity || '') })
        }
        listCache = out; listLen = cat.length
        return out
    }

    async function getState(userId) {
        const p = await Player.findOne({ userId }).select('raidCoins raidShop maxCharacters characters.name').lean()
        if (!p) return null
        const shop = p.raidShop || {}
        return {
            coins: Number(p.raidCoins) || 0,
            slots: Math.max(0, (p.maxCharacters || 30) - (p.characters || []).length),
            items: ITEMS.map(it => {
                const used = !!(shop[it.id] && shop[it.id].k === periodKey(it.period))
                return { id: it.id, icon: it.icon, name: it.name, desc: it.desc, cost: it.cost, period: it.period, pick: !!it.pick, used, resetAt: nextReset(it.period) }
            })
        }
    }

    async function buy(userId, itemId, opt = {}) {
        const it = ITEMS.find(x => x.id === itemId)
        if (!it) return { ok: false, code: 'ITEM', message: 'عنصر غير موجود.' }

        const key = periodKey(it.period)
        const filter = { userId, raidCoins: { $gte: it.cost }, [`raidShop.${it.id}.k`]: { $ne: key } }
        const upd = { $inc: { raidCoins: -it.cost }, $set: { [`raidShop.${it.id}.k`]: key } }
        let got = ''
        let grantedChar = null // 📖 لتسجيل شخصية SSS بكتاب المجموعة بعد نجاح الشراء

        if (it.id === 'duel')        { upd.$inc.duelPulls = 5; got = '+5 سحبات ديول' }
        else if (it.id === 'money')  { upd.$inc.money = 200000; got = '+200,000 مال' }
        else if (it.id === 'pulls')  { upd.$inc.bonusPulls = 5; got = '+5 سحبات شخصيات' }
        else if (it.id === 'high')   { upd.$inc['boxes.sss_high'] = 5; filter.$expr = boxCap.shopExpr(5); got = '+5 صناديق SSS High' }
        else if (it.id === 'chance') { upd.$inc['boxes.sss_chance'] = 5; filter.$expr = boxCap.shopExpr(5); got = '+5 صناديق SSS Chance' }
        else if (it.id === 'shards') {
            let owned = null
            try { owned = (await Player.findOne({ userId }).select('shards').lean() || {}).shards } catch (e) { owned = null }
            const picked = pickOwnedShards(owned, catalog(), SHARD_COUNT)   // من شظاياك أنت (والنقص يُكمَّل من SSS)
            if (!picked.length) return { ok: false, code: 'EMPTY', message: 'لا توجد شخصيات لمنح الشظايا.' }
            for (const name of picked) {
                const k = 'shards.' + shardKey(name)
                upd.$inc[k] = (upd.$inc[k] || 0) + 1
            }
            got = '+1 شظية لكل من: ' + picked.join('، ')
        } else if (it.id === 'char') {
            const name = String(opt.name || '').trim()
            const base = catalog().find(c => c && c.name === name)
            if (!base) return { ok: false, code: 'CHAR', message: 'اختر شخصية من القائمة.' }
            const c = JSON.parse(JSON.stringify(base))
            c.originalPower = c.power; c.evolutionLevel = 0; c.urAbilities = []; c.currentHp = c.power; c.dead = false
            upd.$push = { characters: c }
            filter['characters.name'] = { $ne: base.name }
            filter.$expr = { $lt: [{ $size: { $ifNull: ['$characters', []] } }, { $ifNull: ['$maxCharacters', 30] }] }
            got = `🌟 ${base.name}`
            grantedChar = base
        }

        let after = null
        try {
            after = await Player.findOneAndUpdate(filter, upd, { new: true }).select('raidCoins').lean()
        } catch (e) { console.error('raid shop buy error:', e); return { ok: false, code: 'SERVER', message: 'خطأ بالخادم' } }

        if (!after) { // نحدد سبب الرفض بدون ما نغيّر شي
            const p = await Player.findOne({ userId }).select('raidCoins raidShop maxCharacters characters.name boxes').lean()
            if (!p) return { ok: false, code: 'NO_PLAYER', message: 'لا يوجد حساب.' }
            if ((Number(p.raidCoins) || 0) < it.cost) return { ok: false, code: 'COINS', message: 'عملات الرايد غير كافية.' }
            if (p.raidShop && p.raidShop[it.id] && p.raidShop[it.id].k === key) return { ok: false, code: 'LIMIT', message: it.period === 'daily' ? 'اشتريته اليوم — يتجدد منتصف الليل.' : 'اشتريته هذا الأسبوع — يتجدد الجمعة.' }
            const boxType = { high: 'sss_high', chance: 'sss_chance' }[it.id]
            if (boxType && !boxCap.canFit(p, 5)) return { ok: false, code: 'BOXFULL', message: boxCap.fullMessage }
            if (it.id === 'char') {
                if ((p.characters || []).some(c => c.name === opt.name)) return { ok: false, code: 'OWNED', message: 'تملك هذه الشخصية مسبقاً.' }
                if ((p.characters || []).length >= (p.maxCharacters || 30)) return { ok: false, code: 'FULL', message: 'مخزون الشخصيات ممتلئ.' }
            }
            return { ok: false, code: 'FAILED', message: 'تعذّر الشراء، حاول مرة ثانية.' }
        }

        // 📖 شخصية SSS من «شخصية من اختيارك» تفتح مكانها بكتاب المجموعة (نفس تسجيل السحب)
        if (grantedChar && grantedChar.rarity === 'SSS') {
            try { await require('./siteCodexBook').recordPull(userId, grantedChar) } catch (e) { /* الكتاب ما يكسر الشراء */ }
        }

        try { // سجل الجوائز بالموقع
            require('./rewardLog').logReward(userId, { src: 'متجر الرايد', icon: '🛒', lines: [`${it.icon} ${it.name}: ${got}`, `🪙 -${it.cost}`] })
        } catch (e) { /* السجل ما يكسر الشراء */ }

        return { ok: true, item: it.id, got, coins: Number(after.raidCoins) || 0 }
    }

    return { getState, buy, charList, ITEMS }
}

module.exports = { createRaidShop, ITEMS }
