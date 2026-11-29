// 🃏 كتالوج الديول — يبني بطاقات الوحوش من characters.json (SSS فقط وبصورة صالحة)
// المستويات ★6/★7/★8 تُحدَّد من data/duelLevels.json، والباقي ★5 (قوة 4500+) أو ★4.
const crypto = require('crypto')

const BASE = { 4: 1700, 5: 2100, 6: 2400, 7: 2800, 8: 3200 }
const RATES = [[8, 0.015], [7, 0.05], [6, 0.14], [5, 0.50], [4, 0.295]] // احتمال كل مستوى بالسحبة
const PITY_8 = 80                  // سحبة ★8 مضمونة كل 80 سحبة
const COST = { field: 'duelPulls', one: 1, ten: 9 } // 🃏 سحبات الديول (تُشترى من متجر الرايد — Player.duelPulls)

const TRAPS = [
    { k: 'neg', n: 'الدرع الإلهي', e: '🛡️', w: 'atk', d: 'أبطل هجوماً واحداً.' },
    { k: 'zon', n: 'فخ الزون', e: '☣️', w: 'atk', d: 'أبطل الهجوم، ويدمّر المهاجم إن كان هجومه 2500 أو أقل.' },
    { k: 'poi', n: 'الصندوق المسموم', e: '🧪', w: 'atk', d: 'أبطل الهجوم ويخسر المهاجم 800 LP.' },
    { k: 'hol', n: 'حفرة الفناء', e: '🕳️', w: 'sum', d: 'عند استدعاء وحش بهجوم 2000 أو أقل دمّره.' },
    { k: 'sel', n: 'سلاسل الظل', e: '⛓️', w: 'sum', d: 'عند استدعاء وحش بوضع هجوم: حوّله لوضع دفاع.' }
]
const SPELLS = [
    { k: 'pot', n: 'حصاد الأرواح', e: '📜', d: 'اسحب بطاقتين.' },
    { k: 'dia', n: 'ينبوع الحياة', e: '💧', d: 'استعد 2000 LP.' },
    { k: 'rev', n: 'إحياء', e: '💉', d: 'أعد أقوى وحش من مقبرتك.' },
    { k: 'dhl', n: 'الثقب الأسود', e: '🌑', d: 'دمّر كل الوحوش في الساحة.' },
    { k: 'pwr', n: 'هالة القتال', e: '⚔️', d: 'أقوى وحوشك +1000 هجوم دائم.' }
]
const ST_RATE = 0.20 // 🎴 احتمال أن تكون السحبة سحراً أو فخاً (10 بطاقات متساوية الاحتمال) بدل وحش
const DECK_SIZE = 25, MAX_MON = 3, MAX_ST = 2, MIN_MON = 10

function create({ getCatalog, levelsPath }) {
    let levelsRaw = {}
    try { levelsRaw = require(levelsPath || '../data/duelLevels.json') } catch (e) { console.error('duelLevels.json missing:', e.message) }
    const lvOf = new Map()
    ;[8, 7, 6].forEach(l => (levelsRaw[l] || []).forEach(n => lvOf.set(String(n), l)))

    const byName = new Map()
    const tiers = { 4: [], 5: [], 6: [], 7: [], 8: [] }
    for (const c of (getCatalog() || [])) {
        if (!c || c.rarity !== 'SSS' || !/^https:\/\//i.test(c.image || '') || byName.has(c.name)) continue
        const power = Number(c.power) || 0
        const lv = lvOf.get(c.name) || (power >= 4500 ? 5 : 4)
        const atk = BASE[lv] + Math.round(Math.max(0, power - 4000) / 3000 * 2) * 100
        const card = { n: c.name, img: String(c.image).replace(/\(/g, '%28').replace(/\)/g, '%29'), lv, atk, def: Math.round(atk * 0.7 / 100) * 100, anime: c.anime || '' }
        byName.set(c.name, card); tiers[lv].push(card)
    }
    const pick = a => a[crypto.randomInt(a.length)]
    const rollLv = pity => {
        if (pity >= PITY_8 - 1 && tiers[8].length) return 8
        let r = crypto.randomInt(1e6) / 1e6, acc = 0
        for (const [lv, p] of RATES) { acc += p; if (r < acc && tiers[lv].length) return lv }
        return tiers[5].length ? 5 : 4
    }
    // سحب N بطاقات — بكل 10 سحبات مضمون وحش ★6 فأعلى. السحبة قد تكون وحشاً أو سحراً أو فخاً (ST_RATE)
    const ALL_ST = [...TRAPS.map(x => ({ ...x, t: 't' })), ...SPELLS.map(x => ({ ...x, t: 's' }))]
    function pull(n, pity) {
        const out = []
        for (let i = 0; i < n; i++) {
            const needGuarantee = n === 10 && i === 9 && !out.some(c => c.lv >= 6)
            if (!needGuarantee && pity < PITY_8 - 1 && crypto.randomInt(1e6) / 1e6 < ST_RATE) {
                const x = pick(ALL_ST); pity++
                out.push({ st: true, k: x.k, n: x.n, e: x.e, t: x.t, d: x.d })
                continue
            }
            let lv = rollLv(pity); pity = lv === 8 ? 0 : pity + 1
            if (needGuarantee && lv < 6) lv = 6
            out.push(pick(tiers[lv].length ? tiers[lv] : tiers[5]))
        }
        return { cards: out, pity }
    }
    const stKeys = () => [...TRAPS, ...SPELLS].map(x => x.k)
    function starter() {
        const cards = [], take = (lv, n) => { const s = new Set(); while (s.size < n && s.size < tiers[lv].length) s.add(pick(tiers[lv])); cards.push(...s) }
        take(4, 5); take(5, 8); take(6, 2)
        return cards
    }
    // بطاقة جاهزة للّعبة من نص الدوك ("الاسم" أو "k:xxx")
    function spec(s) {
        if (s.startsWith('k:')) {
            const k = s.slice(2), tr = TRAPS.find(x => x.k === k)
            if (tr) return { t: 't', k }
            if (SPELLS.find(x => x.k === k)) return { t: 's', k }
            return null
        }
        const c = byName.get(s); return c ? { t: 'm', n: c.n, img: c.img, lv: c.lv, atk: c.atk, def: c.def } : null
    }
    function validate(deck, owned) { // owned: {name: count}
        if (!Array.isArray(deck) || deck.length !== DECK_SIZE) return `الدوك لازم ${DECK_SIZE} بطاقة بالضبط.`
        const cnt = {}; let mons = 0
        for (const s of deck) {
            if (typeof s !== 'string' || !spec(s)) return 'بطاقة غير معروفة بالدوك.'
            cnt[s] = (cnt[s] || 0) + 1
            if (s.startsWith('k:')) { if (cnt[s] > MAX_ST) return `الحد ${MAX_ST} نسخ من السحر/الفخ الواحد.`; if (cnt[s] > (owned[s] || 0)) return 'ما تملك نسخ كافية من هذا السحر/الفخ.' }
            else { mons++; if (cnt[s] > MAX_MON) return `الحد ${MAX_MON} نسخ من الوحش الواحد.`; if (cnt[s] > (owned[s] || 0)) return `ما تملك نسخ كافية من ${s}.` }
        }
        if (mons < MIN_MON) return `لازم ${MIN_MON} وحوش على الأقل.`
        return null
    }
    function autoDeck(cards) { // دوك افتراضي 25 من قائمة وحوش + كل السحر والفخاخ
        const mons = cards.slice().sort((a, b) => b.lv - a.lv).map(c => c.n)
        const st = stKeys().map(k => 'k:' + k), deck = []
        for (const m of mons) { if (deck.length >= DECK_SIZE - st.length) break; if (deck.filter(x => x === m).length < MAX_MON) deck.push(m) }
        for (let i = 0; deck.length < DECK_SIZE - st.length; i++) deck.push(mons[i % mons.length])
        return deck.concat(st).slice(0, DECK_SIZE)
    }
    function aiDeck() { // دوك الذكاء الاصطناعي: متوازن
        const mons = []
        const add = (lv, n) => { for (let i = 0; i < n; i++) mons.push(pick(tiers[lv].length ? tiers[lv] : tiers[5]).n) }
        add(4, 5); add(5, 7); add(6, 2); add(7, 1)
        return mons.concat(stKeys().map(k => 'k:' + k))
    }
    return { byName, tiers, pull, starter, spec, validate, autoDeck, aiDeck, TRAPS, SPELLS, ALL_ST, ST_RATE, stKeys, COST, DECK_SIZE, MAX_MON, MAX_ST, MIN_MON, RATES, PITY_8 }
}

module.exports = { create }
