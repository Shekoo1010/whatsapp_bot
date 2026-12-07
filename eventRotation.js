// 🔁 الجدولة الموحدة لكل فعاليات القروب
// ─────────────────────────────────────────────
// فعالية جديدة كل 20 دقيقة، وتمر على كل الفعاليات بالتناوب ثم تعيد الدورة.
// مثال: تخمين الأنمي 1:20 → بعد 20 دقيقة القناص 1:40 → بعدها حدث عشوائي 2:00 ... وهكذا.
//
// 🆔 القروب: eventGroups.js (قروب واحد لكل الفعاليات)
// 🌙 وقت قفل البوت (12 ص → 10 ص): ما تبدأ فعاليات، وتكمل الدورة بعد 10 ص
// 💾 رقم الفعالية القادمة + وقتها يتحفظون بقاعدة البيانات (BotState)،
//    فلو البوت انقفل/أعيد تشغيله يكمل من نفس المكان بدل ما يبدأ من أول.
const BotState = require('./models/BotState')
const quick = require('./quickEvents')
const animeEvents = require('./animeEvents')
const { launchAutoEvent } = require('./autoEvents')
const autoEventList = require('./eventList')
const { drawFromBag } = require('./utils/shuffleBag')

// ⏱️ الفاصل بين كل فعالية والتي بعدها
const EVENT_INTERVAL = 20 * 60 * 1000

// 📋 ترتيب الدورة (عدّله بحرية — كل سطر = فعالية وحدة):
//   anime  → فعاليات الأنمي: 0 تخمين اسم الأنمي، 1 أكمل الاسم، 2 حرب الأنميات، 3 من هذه الشخصية (صورة)، 4 البحث عن الكنز
//   quick  → sniper القناص، lucky رقم الحظ، typer اكتب التالي
//   auto   → حدث عشوائي من eventList.js (19 حدث، يمر عليهم كلهم بدون تكرار قبل ما تنتهي الدورة)
const SLOTS = [
    { type: 'anime', index: 0 },
    { type: 'quick', key: 'sniper' },
    { type: 'auto' },
    { type: 'anime', index: 1 },
    { type: 'quick', key: 'lucky' },
    { type: 'auto' },
    { type: 'anime', index: 2 },
    { type: 'quick', key: 'typer' },
    { type: 'auto' },
    { type: 'anime', index: 3 },
    { type: 'auto' },
    { type: 'anime', index: 4 }
]

let timer = null
let running = false
let generation = 0
let liveSock = null

async function loadState() {
    try {
        const st = await BotState.findOne().lean()
        return {
            nextRunAt: Number(st && st.eventRotationNextRunAt) || 0,
            index: Number(st && st.eventRotationIndex)
        }
    } catch (e) {
        console.log('Event Rotation: خطأ قراءة الحالة', e?.message || e)
        return { nextRunAt: 0, index: NaN }
    }
}

async function saveState(nextRunAt, index) {
    try {
        await BotState.updateOne(
            {},
            { $set: { eventRotationNextRunAt: nextRunAt, eventRotationIndex: index } },
            { upsert: true, strict: false }
        )
    } catch (e) {
        console.log('Event Rotation: خطأ حفظ الحالة', e?.message || e)
    }
}

async function runSlot(sock, slot) {

    if (slot.type === 'anime') {
        console.log('🔁 ROTATION → anime', slot.index)
        return animeEvents.startEventAt(sock, slot.index)
    }

    if (slot.type === 'quick') {
        console.log('🔁 ROTATION → quick', slot.key)
        if (quick.quickEvents[slot.key]) {
            console.log('⚠️ فعالية سريعة ما زالت شغالة، تخطيناها:', slot.key)
            return false
        }
        if (slot.key === 'sniper') return quick.startSniper(sock)
        if (slot.key === 'lucky') return quick.startLucky(sock)
        if (slot.key === 'typer') return quick.startTyper(sock)
        return false
    }

    if (slot.type === 'auto') {
        const idx = await drawFromBag('eventAutoBag', autoEventList.length)
        console.log('🔁 ROTATION → auto', idx)
        return launchAutoEvent(sock, autoEventList[idx])
    }

    return false
}

function scheduleNext(gen, delay) {

    if (gen !== generation) return

    timer = setTimeout(async () => {

        if (gen !== generation) return

        // 😴 قفل البوت (12 ص → 10 ص): نعيد الفحص كل دقيقة وتبدأ الفعالية فور 10 ص
        if (global.botNightPaused && global.botNightPaused()) {
            return scheduleNext(gen, 60000)
        }

        // الاتصال مو جاهز: ما نحرق الفعالية، نعيد المحاولة بعد 30 ثانية
        if (!liveSock || !liveSock.user) {
            console.log('⚠️ Event Rotation: الاتصال مو جاهز، إعادة المحاولة')
            return scheduleNext(gen, 30000)
        }

        const st = await loadState()
        const idx =
            Number.isInteger(st.index) && st.index >= 0 && st.index < SLOTS.length
                ? st.index
                : 0

        // نحفظ الوقت القادم والرقم التالي قبل الإرسال (لو انقطع البوت أثناء الإرسال ما تتكرر)
        const nextRunAt = Date.now() + EVENT_INTERVAL
        await saveState(nextRunAt, (idx + 1) % SLOTS.length)

        try {
            await runSlot(liveSock, SLOTS[idx])
        } catch (e) {
            console.log('Event Rotation Error', e)
        }

        scheduleNext(gen, Math.max(0, nextRunAt - Date.now()))

    }, Math.max(0, delay))
}

async function startEventRotation(sock) {

    liveSock = sock

    if (running) return
    running = true

    const gen = ++generation

    const st = await loadState()

    if (gen !== generation) return

    const now = Date.now()

    // أول تشغيل أو فات الموعد: تبدأ الآن — وإلا تنتظر المتبقي من الوقت المحفوظ
    const delay = st.nextRunAt > now ? st.nextRunAt - now : 0

    console.log(`🔁 Event Rotation: أول فعالية بعد ${Math.round(delay / 1000)} ثانية`)

    scheduleNext(gen, delay)
}

function stopEventRotation() {
    generation++
    if (timer) {
        clearTimeout(timer)
        timer = null
    }
    running = false
}

module.exports = {
    startEventRotation,
    stopEventRotation,
    EVENT_INTERVAL,
    SLOTS
}
