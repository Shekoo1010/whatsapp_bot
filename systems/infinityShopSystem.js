const boxCap = require('./boxCap')
// =====================================================================
// systems/infinityShopSystem.js — متجر زعيم انفينتي
// يصرف player.infinityCoins على عناصر data/infinityShop.js مع حد أسبوعي
// (يتصفّر الاثنين بتوقيت السعودية) — نفس أسلوب coopShopSystem.js
// =====================================================================
const items = require('../data/infinityShop')
const { pickOwnedShards } = require('./randomShards')

const SAUDI_OFFSET_MS = 3 * 60 * 60 * 1000

function weekKey(now = Date.now()) {
    const d = new Date(now + SAUDI_OFFSET_MS)
    const day = (d.getUTCDay() + 6) % 7
    d.setUTCDate(d.getUTCDate() - day)
    return d.toISOString().slice(0, 10)
}

function addBox(p, key, n) {
    if (!p.boxes) p.boxes = {}
    p.boxes[key] = (p.boxes[key] || 0) + n
    if (typeof p.markModified === 'function') p.markModified('boxes')
}

const GRANTERS = {
    // عملة انفينتي (تُستهلك بالتطوير)
    infCoin: (p, n) => { p.infinityCoinStock = (p.infinityCoinStock || 0) + n },

    // 5 شظايا: كل شظية لشخصية مختلفة عشوائية من الشظايا التي يملكها اللاعب (النقص يُكمَّل من SSS)
    shards5: (p, n) => {
        const picked = pickOwnedShards(p.shards, require('../characters.json'), n)
        if (!picked.length) throw Object.assign(new Error('لا توجد شخصيات لمنح الشظايا'), { code: 'EMPTY' })
        if (!p.shards) p.shards = new Map()
        for (const name of picked) {
            const key = name.replace(/\./g, '．')
            p.shards.set(key, (p.shards.get(key) || 0) + 1)
        }
        if (typeof p.markModified === 'function') p.markModified('shards')
        return '+1 شظية لكل من: ' + picked.join('، ')
    },

    // 5 صناديق: 3 SSS Chance + 2 SSS High
    boxes5: p => {
        // نفحص مجموع الخمسة قبل أي إضافة
        if (!boxCap.canFit(p, 5))
            throw Object.assign(new Error(boxCap.fullMessage.replace('❌ ', '')), { code: 'TARGET' })
        addBox(p, 'sss_chance', 3); addBox(p, 'sss_high', 2)
    },

    // 5 تذاكر سحب = نفس رصيد .اسحب
    pulls5: (p, n) => { p.bonusPulls = (p.bonusPulls || 0) + n }, // فوق السحبات الحالية ولا تتصفّر مع تجديد الساعة

    revive: (p, n) => { p.infinityTokens = { ...(p.infinityTokens || {}), revive: ((p.infinityTokens || {}).revive || 0) + n }; if (p.markModified) p.markModified('infinityTokens') },
    rush:   (p, n) => { p.infinityTokens = { ...(p.infinityTokens || {}), rush: ((p.infinityTokens || {}).rush || 0) + n };   if (p.markModified) p.markModified('infinityTokens') },

    gold10m: (p, n) => { p.money = (p.money || 0) + n },

    badge: p => {
        if (p.infinityBadge) throw Object.assign(new Error('لديك اللقب بالفعل'), { code: 'OWNED' })
        p.infinityBadge = true
        const t = require('./titleSystem').INF_TITLE // يظهر بقائمة الألقاب للتفعيل
        if (!(p.titles || []).includes(t)) { p.titles = [...(p.titles || []), t] }
    }
}

function createInfinityShopSystem({ Player, getCatalog = null }) {
    const locks = new Set()

    const catalog = () => {
        try { return (typeof getCatalog === 'function' ? getCatalog() : require('../characters.json')) || [] } catch (e) { return [] }
    }

    // 🌟 شخصية SSS من اختيارك: تُضاف للمخزون (نفس متجر الكو اوب) — لو فشل الاختيار لا تُخصم العملات
    GRANTERS.sssChar = (p, n, opts) => {
        const name = String((opts && opts.character) || '').trim()
        if (!name) throw Object.assign(new Error('اختر الشخصية'), { code: 'TARGET' })
        const base = catalog().find(c => c && c.name === name && c.rarity === 'SSS')
        if (!base) throw Object.assign(new Error('اختر شخصية SSS من القائمة'), { code: 'TARGET' })
        const chars = p.characters || []
        if (chars.length >= (p.maxCharacters || 30)) throw Object.assign(new Error('مخزون الشخصيات ممتلئ'), { code: 'TARGET' })
        const c = JSON.parse(JSON.stringify(base))
        c.originalPower = c.power; c.evolutionLevel = 0; c.urAbilities = []; c.currentHp = c.power; c.dead = false
        p.characters.push(c)
        if (typeof p.markModified === 'function') p.markModified('characters')
        if (opts) opts.__granted = base // لتسجيلها بكتاب المجموعة بعد الحفظ
        return '🌟 ' + base.name
    }

    let sssCache = null, sssLen = -1
    function getSssList() {
        const cat = catalog()
        if (sssCache && sssLen === cat.length) return sssCache
        const set = new Set()
        for (const c of cat) if (c && c.rarity === 'SSS' && c.name) set.add(String(c.name))
        sssCache = [...set].sort((a, b) => a.localeCompare(b))
        sssLen = cat.length
        return sssCache
    }

    const boughtMap = (player, now = Date.now()) => {
        const d = player.infinityShopBought || {}
        return d.week === weekKey(now) ? (d.items || {}) : {}
    }

    function view(player) {
        const bought = boughtMap(player)
        return {
            coins: player.infinityCoins || 0,
            stock: player.infinityCoinStock || 0,
            week: weekKey(),
            items: items.map(it => {
                const n = bought[it.id] || 0
                const owned = it.lifetime && it.id === 'badge' && !!player.infinityBadge
                return {
                    id: it.id, name: it.name, desc: it.desc, price: it.price, amount: it.amount,
                    weeklyLimit: it.weeklyLimit, bought: n, left: owned ? 0 : Math.max(0, it.weeklyLimit - n),
                    available: !!GRANTERS[it.id], needsTarget: it.needsTarget || null, owned: !!owned
                }
            })
        }
    }

    async function getShop(userId) {
        const p = await Player.findOne({ userId }).select('infinityCoins infinityCoinStock infinityShopBought infinityBadge')
        return p ? view(p) : null
    }

    async function getShardTargets(userId) {
        const p = await Player.findOne({ userId }).select('characters')
        if (!p) return []
        return [...new Set((p.characters || []).filter(c => c.rarity === 'SSS').map(c => c.name))]
    }

    async function buy(userId, itemId, opts = {}) {
        const fail = (code, message) => ({ ok: false, code, message })
        const item = items.find(i => i.id === itemId)
        if (!item) return fail('NO_ITEM', '❌ عنصر غير موجود')
        if (!GRANTERS[item.id]) return fail('UNAVAILABLE', '🚧 هذا العنصر غير متاح حالياً')
        if (locks.has(userId)) return fail('BUSY', '⏳ عملية شراء جارية، انتظر لحظة')
        locks.add(userId)
        try {
            const player = await Player.findOne({ userId })
            if (!player) return fail('NO_ACCOUNT', '❌ لا تملك حساباً')

            const wk = weekKey()
            if (!player.infinityShopBought || player.infinityShopBought.week !== wk)
                player.infinityShopBought = { week: wk, items: {} }
            const bought = player.infinityShopBought.items || {}
            const count = bought[item.id] || 0

            if (count >= item.weeklyLimit) return fail('LIMIT', `❌ وصلت الحد الأسبوعي (${item.weeklyLimit}) لهذا العنصر`)
            if ((player.infinityCoins || 0) < item.price) return fail('COINS', `❌ تحتاج ${item.price} عملة (لديك ${player.infinityCoins || 0})`)

            // نمنح أولاً: لو فشل الهدف لا تُخصم العملات
            let got
            try { got = GRANTERS[item.id](player, item.amount, opts) }
            catch (e) { if (e.code === 'EMPTY' || e.code === 'OWNED' || e.code === 'TARGET') return fail(e.code, `❌ ${e.message}`); throw e }

            player.infinityCoins = (player.infinityCoins || 0) - item.price
            player.infinityShopBought = { week: wk, items: { ...bought, [item.id]: count + 1 } }
            player.markModified('infinityShopBought')
            await player.save()
            // 📖 شخصية SSS الاختيارية تفتح مكانها بكتاب المجموعة (نفس تسجيل السحب)
            if (item.id === 'sssChar' && opts.__granted) {
                try { await require('./siteCodexBook').recordPull(userId, opts.__granted) } catch (e) {}
            }
            return { ok: true, item: { id: item.id, name: item.name }, got: typeof got === 'string' ? got : '', shop: view(player) }
        } catch (err) {
            console.error('infinity shop buy error:', err)
            return fail('SERVER', 'خطأ بالخادم')
        } finally {
            locks.delete(userId)
        }
    }

    return { getShop, getShardTargets, getSssList, buy }
}

module.exports = { createInfinityShopSystem, weekKey }
