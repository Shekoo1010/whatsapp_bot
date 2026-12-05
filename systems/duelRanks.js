// 🏅 رتب الديول + اليوم المصنّف (يتجدد الساعة 1:00 ليلاً بتوقيت الرياض)
// [بداية الرتبة، الاسم، الرمز، اللون، عدد الأقسام]
const TIERS = [
    [0, 'مبتدئ', '🪨', '#9ca3af', 1],
    [1100, 'برونزي', '🥉', '#cd8a55', 3],
    [1250, 'فضي', '🥈', '#cfd8e3', 3],
    [1450, 'ذهبي', '🥇', '#f0c04a', 3],
    [1650, 'بلاتيني', '💠', '#5eead4', 3],
    [1850, 'ماسي', '💎', '#6ab7ff', 3],
    [2100, 'ماستر', '🔮', '#b46bff', 3],
    [2400, 'ملك المبارزين', '👑', '#ff4d6d', 1]
]
function rankOf(rating) {
    const r = Number.isFinite(rating) ? rating : 1000
    let i = TIERS.length - 1
    while (i > 0 && r < TIERS[i][0]) i--
    const [min, name, icon, color, divs] = TIERS[i], next = TIERS[i + 1] ? TIERS[i + 1][0] : null
    const div = divs > 1 ? divs - Math.min(divs - 1, Math.floor((r - min) / ((next - min) / divs))) : 0
    return { name: div ? `${name} ${div}` : name, icon, color, next }
}
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10) // UTC+3 ناقص ساعة
const SEASON = 2        // غيّر الرقم لتصفير التصنيف من جديد (مرة واحدة)
const START = 1000
const SAFE_BELOW = 1250 // مبتدئ وبرونزي: الخسارة ما تنقص نقاط، وبعد الفضي ما تنزل تحته

// نقاط الفائز: 20، ضد أقوى منك بـ100+ تصير 25، وضد أضعف منك بـ100+ تصير 15
const winPoints = (mine, other) => other - mine >= 100 ? 25 : mine - other >= 100 ? 15 : 20
// تصنيف الخاسر بعد الخصم (من الفضي وفوق فقط)
const afterLoss = (rating, pts) => rating < SAFE_BELOW ? rating : Math.max(SAFE_BELOW, rating - pts)

module.exports = { TIERS, rankOf, today, SEASON, START, SAFE_BELOW, winPoints, afterLoss }
