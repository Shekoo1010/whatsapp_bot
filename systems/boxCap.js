// 📦 حدود الصناديق ومخزون الشخصيات — كل الأرقام من هنا فقط
const BOX_CAP = 100            // أقصى مجموع لكل أنواع الصناديق معاً
const MONEY_PER_BOX = 10000    // كل صندوق زائد يتحول لهذا المبلغ
const CHAR_OVERFLOW = 100      // فتح الصناديق والإهداء يتجاوزان المخزون بهذا العدد فقط

const TYPES = ['basic', 'rare', 'epic', 'legendary', 'sss_chance', 'sss_high']
const num = v => Number(v) || 0
const totalBoxes = p => TYPES.reduce((s, t) => s + num(p && p.boxes && p.boxes[t]), 0)
const boxRoom = p => Math.max(0, BOX_CAP - totalBoxes(p))
const fmt = n => Number(n).toLocaleString('en-US')
const convertedNote = c => c > 0 ? `\n♻️ ${c} صندوق زائد عن الحد (${BOX_CAP}) تحول إلى ${fmt(c * MONEY_PER_BOX)} مال` : ''

// هل يتسع المخزون لـ n صندوق إضافي؟ (للشراء من المتاجر: نرفض بدل التحويل)
const canFit = (player, n) => n <= boxRoom(player)
const fullMessage = `❌ وصلت حد الصناديق (${BOX_CAP} لكل الأنواع معاً) — افتح من صناديقك أولاً`

// إضافة لمستند بالذاكرة (يتبعها save). من عنده أكثر من الحد سابقاً لا يُسحب منه شيء.
// يرجع { added, converted }
function giveBoxes(player, type, n) {
    n = Math.max(0, Math.floor(num(n)))
    if (!player.boxes) player.boxes = {}
    const have = num(player.boxes[type])
    const added = Math.min(n, boxRoom(player))
    const converted = n - added
    player.boxes[type] = have + added
    if (converted) {
        const money = converted * MONEY_PER_BOX
        player.money = num(player.money) + money
        player.totalEarnedMoney = num(player.totalEarnedMoney) + money
    }
    if (typeof player.markModified === 'function') player.markModified('boxes')
    return { added, converted }
}

// تحديث ذري (aggregation pipeline) لمن يمنح بدون تحميل المستند. يُستخدم مع Player.collection
function grantPipeline({ boxes = {}, inc = {}, push = {}, addToSet = {} } = {}) {
    const set = {}
    const excess = []
    const adds = { ...inc }
    // المساحة المشتركة بين كل الأنواع (تُحسب من المستند قبل التعديل)
    const room = { $max: [0, { $subtract: [BOX_CAP, { $add: TYPES.map(t => ({ $ifNull: [`$boxes.${t}`, 0] })) }] }] }
    let before = 0 // ما طلبته الأنواع السابقة بنفس الجائزة
    for (const [type, n] of Object.entries(boxes)) {
        if (!(n > 0)) continue
        const have = { $ifNull: [`$boxes.${type}`, 0] }
        const added = { $min: [n, { $max: [0, { $subtract: [room, before] }] }] }
        set[`boxes.${type}`] = { $add: [have, added] }
        excess.push({ $subtract: [n, added] })
        before += n
    }
    if (excess.length) {
        const money = { $multiply: [{ $add: excess }, MONEY_PER_BOX] }
        for (const f of ['money', 'totalEarnedMoney']) {
            set[f] = { $add: [{ $ifNull: [`$${f}`, 0] }, adds[f] || 0, money] }
            delete adds[f]
        }
    }
    for (const [f, n] of Object.entries(adds)) set[f] = { $add: [{ $ifNull: [`$${f}`, 0] }, n] }
    for (const [f, v] of Object.entries(push)) set[f] = { $concatArrays: [{ $ifNull: [`$${f}`, []] }, [{ $literal: v }]] }
    for (const [f, v] of Object.entries(addToSet)) {
        const cur = { $ifNull: [`$${f}`, []] }
        set[f] = { $cond: [{ $in: [{ $literal: v }, cur] }, cur, { $concatArrays: [cur, [{ $literal: v }]] }] }
    }
    return [{ $set: set }]
}

// شرط ذري للشراء: مجموع الصناديق + n لا يتجاوز الحد
const shopExpr = n => ({ $lte: [{ $add: [n, ...TYPES.map(t => ({ $ifNull: [`$boxes.${t}`, 0] }))] }, BOX_CAP] })

// ───── مخزون الشخصيات ─────
const hardCap = p => (num(p && p.maxCharacters) || 30) + CHAR_OVERFLOW
const charRoom = p => Math.max(0, hardCap(p) - ((p && p.characters) || []).length)
// شرط ذري: بعد إضافة n شخصية لا يتجاوز المخزون + 100
const roomExpr = n => ({ $lte: [
    { $add: [{ $size: { $ifNull: ['$characters', []] } }, n] },
    { $add: [{ $ifNull: ['$maxCharacters', 30] }, CHAR_OVERFLOW] }
] })
const charFullMessage = `❌ مخزونك ممتلئ حتى الزيادة المسموحة (+${CHAR_OVERFLOW} فوق السعة)\nادمج أو حوّل أو بع شخصيات ثم افتح من جديد`

module.exports = { shopExpr, TYPES, totalBoxes, boxRoom, BOX_CAP, MONEY_PER_BOX, CHAR_OVERFLOW, convertedNote, canFit, fullMessage, giveBoxes, grantPipeline, hardCap, charRoom, roomExpr, charFullMessage }
