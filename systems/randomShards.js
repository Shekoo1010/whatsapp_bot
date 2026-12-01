// 🧩 اختيار شظايا عشوائية: كل شظية لشخصية SSS مختلفة (متجر الرايد + متجر انفينتي)
function pickRandomShards(catalog, count = 5, rnd = Math.random) {
    const pool = [...new Set((catalog || []).filter(c => c && c.rarity === 'SSS' && c.name).map(c => String(c.name)))]
    if (!pool.length) return []
    const bag = [...pool], out = []
    while (out.length < count) {
        if (!bag.length) bag.push(...pool) // احتياط لو عدد الشخصيات أقل من عدد الشظايا
        out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0])
    }
    return out
}

// 🧩 شظايا عشوائية من الشظايا التي يملكها اللاعب فعلاً (Map أو object): count شخصيات مختلفة
// لو عنده أقل من count شخصية بشظايا → تُكمَّل من شخصيات SSS العشوائية حتى يكتمل العدد
const unKey = k => String(k).replace(/．/g, '.')
function pickOwnedShards(owned, catalog, count = 5, rnd = Math.random) {
    const entries = !owned ? [] : (typeof owned.entries === 'function' ? [...owned.entries()] : Object.entries(owned))
    const have = entries.filter(([, v]) => Number(v) > 0).map(([k]) => unKey(k))
    const bag = [...new Set(have)], out = []
    while (out.length < count && bag.length) out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0])
    if (out.length < count) {
        const pool = [...new Set((catalog || []).filter(c => c && c.rarity === 'SSS' && c.name).map(c => String(c.name)))].filter(n => !out.includes(n))
        while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
    }
    return out
}

module.exports = { pickRandomShards, pickOwnedShards }
