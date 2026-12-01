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

module.exports = { pickRandomShards }
