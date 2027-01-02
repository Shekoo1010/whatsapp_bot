// =====================================================================
// systems/kingdomMultiRaid.js — .غزو بعدة أرقام دفعة واحدة
// مثال: .غزو 1 2 3 4   |   .غزو 11 120 300
// =====================================================================
const MAX_PICKS = 200     // حد أمان لعدد الأرقام بالرسالة الواحدة
const MAX_SKIP_LINES = 25 // أقصى سطور للشخصيات الفاشلة/المتخطاة

const fmt = n => Math.floor(Number(n) || 0).toLocaleString('en')

// يرجع مصفوفة أرقام (بدون تكرار، بنفس ترتيب اللاعب) أو null لو فيه شي غير مفهوم
function parsePicks(text) {
    const raw = String(text)
        .replace(/^\.غزو/, '')
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .split(/[\s,،+\-–]+/)
        .filter(Boolean)

    const picks = new Set()
    for (const token of raw) {
        if (!/^\d+$/.test(token)) return null
        if (picks.size < MAX_PICKS) picks.add(Number(token))
    }
    return [...picks]
}

// يمشي على الشخصيات بالترتيب ويوقف عند أول فشل، والمرة الجاية يستأنف من نفس المرحلة
function runRaid({ raid, picks, characters, stages }) {
    const wins = []
    const skips = []
    for (const n of picks) {
        if (raid.stage >= stages.length) break
        const char = characters[n - 1]
        if (!char) { skips.push(`❓ ${n}. الشخصية غير موجودة`); continue }
        if (raid.usedCharacters.includes(char.name)) { skips.push(`🔒 ${n}. ${char.name} — مستنزفة اليوم`); continue }
        const stage = stages[raid.stage]
        if (char.power < stage.power) {
            skips.push(`❌ ${n}. ${char.name} — فشل الاقتحام: قوتها ${fmt(char.power)} والمطلوب ${fmt(stage.power)}`)
            break
        }
        raid.usedCharacters.push(char.name)
        raid.stage++
        wins.push({ n, name: char.name, stage })
    }
    return { wins, skips }
}

function buildReport({ raid, wins, skips, stages, catPercent, worldText }) {
    const done = raid.stage >= stages.length
    const parts = []

    parts.push(done
        ? '👑 تم فتح العرش الإمبراطوري\n\n🏆 اكتمل غزو المملكة'
        : '👑 ═════〔 غزو المملكة 〕═════ 👑')

    if (wins.length) {
        const first = raid.stage - wins.length
        parts.push(wins.map((w, i) =>
            `✅ ${first + i + 1}. ${w.stage.name}\n⚔️ ${w.name} ← 💰 ${fmt(w.stage.reward)}`
        ).join('\n\n'))
    } else {
        parts.push('⚠️ ولا شخصية قدرت تقتحم هذه المرة')
    }

    if (skips.length) {
        const more = skips.length - MAX_SKIP_LINES
        parts.push('━━━━━━━━━━━━\n' + skips.slice(0, MAX_SKIP_LINES).join('\n') +
            (more > 0 ? `\n… و${more} غيرها` : ''))
    }

    // أرباح اليوم كله (حتى المراحل اللي انغزت قبل هذي الرسالة)
    const base = stages.slice(0, raid.stage).reduce((s, x) => s + x.reward, 0)
    const earned = raid.totalEarned || 0
    const shadow = Math.max(0, earned - base)
    const cat = Math.floor(earned * (catPercent || 0) / 100)

    let money = `━━━━━━━━━━━━\n💰 إجمالي الأرباح:\n${fmt(base)}`
    if (shadow) money += `\n\n⚫ بونص شادو:\n+${fmt(shadow)}`
    if (cat) money += `\n\n🐱 بونص القط:\n+${fmt(cat)}`
    if (shadow || cat) money += `\n\n💎 المجموع الكلي:\n${fmt(earned + cat)}`
    parts.push(money)

    parts.push(done
        ? '⏳ يتجدد عند 12:00 ليلاً'
        : `📍 التقدم: ${raid.stage}/${stages.length}\n🔁 تستأنف من المرحلة ${raid.stage + 1}\n🏰 ${stages[raid.stage].name} (⚔️ ${fmt(stages[raid.stage].power)})`)

    if (worldText) parts.push(worldText)
    return parts.join('\n\n')
}

module.exports = { parsePicks, runRaid, buildReport }
