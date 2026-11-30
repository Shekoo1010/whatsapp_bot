// 🏅 رتب الديول + اليوم المصنّف (يتجدد الساعة 1:00 ليلاً بتوقيت الرياض)
// [بداية الرتبة، الاسم، الرمز، اللون، عدد الأقسام]
const TIERS = [
    [0, 'مبتدئ', '🪨', '#9ca3af', 1],
    [950, 'برونزي', '🥉', '#cd8a55', 3],
    [1100, 'فضي', '🥈', '#cfd8e3', 3],
    [1250, 'ذهبي', '🥇', '#f0c04a', 3],
    [1400, 'بلاتيني', '💠', '#5eead4', 3],
    [1550, 'ماسي', '💎', '#6ab7ff', 3],
    [1700, 'ماستر', '🔮', '#b46bff', 3],
    [1900, 'ملك المبارزين', '👑', '#ff4d6d', 1]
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
module.exports = { TIERS, rankOf, today }
