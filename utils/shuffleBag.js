// 🎒 "كيس عشوائي" يصمد عبر الريستارت (محفوظ بـ BotState):
// يمر على كل العناصر مرة وحدة بترتيب عشوائي، وبعد ما تخلص كلها يعيد خلطها
// ويبدأ دورة جديدة بترتيب مختلف — بدون تكرار عنصر قبل ما تنتهي الدورة.
// وكمان نمنع أن أول عنصر بالدورة الجديدة = آخر عنصر بالدورة السابقة.
const BotState = require('../models/BotState')

const mem = {}

function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
}

// يرجّع رقم العنصر التالي (0 .. size-1)
async function drawFromBag(field, size) {
    size = Number(size) || 0
    if (size <= 0) return -1

    let bag = null
    let last = -1

    try {
        const st = await BotState.findOne().lean()
        const saved = st && st[field]
        bag = Array.isArray(saved)
            ? saved.filter(i => Number.isInteger(i) && i >= 0 && i < size)
            : []
        last = Number.isInteger(st && st[field + 'Last']) ? st[field + 'Last'] : -1
    } catch (e) {
        console.log('shuffleBag: خطأ قراءة', field, e?.message || e)
        // احتياط: لو القاعدة فشلت نكمل من الذاكرة
        const m = mem[field] || { bag: [], last: -1 }
        bag = m.bag.filter(i => i < size)
        last = m.last
    }

    if (!bag.length) {
        bag = shuffle([...Array(size).keys()])
        if (size > 1 && bag[0] === last) {
            const k = 1 + Math.floor(Math.random() * (size - 1))
            ;[bag[0], bag[k]] = [bag[k], bag[0]]
        }
    }

    const idx = bag.shift()
    mem[field] = { bag: [...bag], last: idx }

    try {
        await BotState.updateOne(
            {},
            { $set: { [field]: bag, [field + 'Last']: idx } },
            { upsert: true, strict: false }
        )
    } catch (e) {
        console.log('shuffleBag: خطأ حفظ', field, e?.message || e)
    }

    return idx
}

module.exports = { drawFromBag }
