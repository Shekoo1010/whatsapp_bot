const guessAnime = require("./guessAnime")
const completeName = require("./completeName")
const animeWar = require("./animeWar")
const guessCharacter = require("./guessCharacter")
const treasure = require("./treasure")

const events = [
    guessAnime,
    completeName,
    animeWar,
    guessCharacter,
    treasure
]

const { EVENT_GROUPS: GROUPS } = require("../eventGroups")

const activeEvents = new Map()

let currentEventIndex = 0

// من فاز/استلم جائزة في هذه الجولة (في أي قروب) ما ياخذ جائزة ثانية بقروب آخر
let roundWinners = new Set()
const pendingUsers = new Set()

const EVENT_DURATION = 5 * 60 * 1000

// ⚠️ ما عاد لفعاليات الأنمي مؤقت خاص (كل 17 دقيقة).
// الجدولة الموحدة eventRotation.js تنادي startEventAt(sock, رقم) بدورها
// (فعالية جديدة كل 20 دقيقة وتمر على كل الفعاليات).

// عدد فعاليات الأنمي (يستخدمه eventRotation.js)
const EVENT_COUNT = events.length

async function launchEvent(sock, event) {

    if (!event) return false

    roundWinners = new Set()
    pendingUsers.clear()

    let started = false

    for (const jid of GROUPS) {
        try {
            activeEvents.set(jid, event)
            await event.start(sock, jid)
            started = true
            setTimeout(() => {
                if (activeEvents.get(jid) === event) {
                    activeEvents.delete(jid)
                }
            }, EVENT_DURATION)
        } catch (e) {
            console.log(`Anime Event Error (${jid})`, e)
            if (activeEvents.get(jid) === event) activeEvents.delete(jid)
        }
    }

    return started
}

// يبدأ فعالية أنمي محددة بالرقم (0 تخمين الأنمي، 1 أكمل الاسم، 2 حرب الأنميات، 3 من هذه الشخصية، 4 الكنز)
async function startEventAt(sock, index) {
    return launchEvent(sock, events[index])
}

// قديم: يبدأ الفعالية التالية بالتناوب (للاستخدام اليدوي من المطور لو احتجته)
async function startNextEvent(sock) {
    const event = events[currentEventIndex]
    currentEventIndex = (currentEventIndex + 1) % events.length
    return launchEvent(sock, event)
}

// ما عاد يبدأ مؤقت — الجدولة بيد eventRotation.js (تركناها عشان index.js ما ينكسر)
async function startScheduler(sock) {}

function stopScheduler() {
    activeEvents.clear()
}

async function handleAnswer(sock, msg, text, player, userId) {

    const jid = msg.key.remoteJid

    const event = activeEvents.get(jid)

    if (!event) return false

    if (typeof event.answer !== "function")
        return false

    const uid = userId || (player && player.userId)

    // رسائل الإجابة فقط: إذا اللاعب أخذ جائزة بقروب آخر بنفس الجولة، نتجاهله بصمت
    // (السؤال يبقى مفتوح بهذا القروب ويقدر يفوز فيه شخص ثاني)
    const isAnswerMsg =
        typeof text === "string" &&
        (text.startsWith(".جواب") || text.startsWith(".اختيار"))

    if (isAnswerMsg && uid) {

        if (roundWinners.has(uid) || pendingUsers.has(uid))
            return true

        pendingUsers.add(uid)

    }

    let result

    try {

        result = await event.answer(
            sock,
            msg,
            player,
            text,
            userId
        )

    } catch (err) {

        console.error(
            "[Anime Event Error]",
            event.name,
            err
        )

        activeEvents.delete(jid)

        return false

    } finally {

        if (isAnswerMsg && uid) pendingUsers.delete(uid)

    }

    if (!result)
        return false

    if (result.handled && result.winner) {

    roundWinners.add(result.winner)
    if (uid) roundWinners.add(uid)

    // 🛟 لو الإرسال فشل لا نكسر الدالة (عشان الحدث المنتهي ينحذف تحت)
    // ولو الجائزة ما رجعت ما ينهار الكود
    try {

        await sock.sendMessage(jid, {

            text:
`🏆 إجابة صحيحة!

🎉 الفائز:
@${result.winner.split("@")[0]}

━━━━━━━━━━━━━━

${result.extraText ? result.extraText + "\n\n" : ""}${result.reward?.text || ""}`,

            mentions: [result.winner]

        })

    } catch (err) {

        console.error("[Anime Event] winner message failed:", err?.message || err)

    }

    // لا نحذف الحدث إلا إذا انتهى
    if (result.finished) {
        activeEvents.delete(jid)
    }

}

    return result.handled

}

module.exports = {

    startScheduler,

    stopScheduler,

    startNextEvent,

    // 🔗 ربط فعاليات الأنمي بالجدولة الموحدة (eventRotation.js تنادي startEventAt)
    startEventAt,

    EVENT_COUNT,

    handleAnswer,

    getCurrentEvent(jid) {

        return activeEvents.get(jid)

    }

}
