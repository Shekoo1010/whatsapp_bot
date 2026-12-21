const Beast = require('../database/Beast')
const Player = require('../models/Player')

// 🖼️ روابط صور كوراما والجوبي — المصدر الحقيقي لهالصور بالبوت كله
const KURAMA_IMAGE = 'https://files.catbox.moe/2zadbq.jpg'
const JUUBI_IMAGE = 'https://files.catbox.moe/fdgy5g.webp'

let sockInstance = null

function setSocket(sock) {

    sockInstance = sock
}

function getNextRespawn() {

    const now = new Date()

    const next = new Date(now)

    next.setMinutes(0)
    next.setSeconds(0)
    next.setMilliseconds(0)

    const currentHour =
        now.getHours()

    const nextHour =
        currentHour % 2 === 0
            ? currentHour + 2
            : currentHour + 1

    next.setHours(nextHour)

    return next
}

async function resetBeasts() {

    const beasts =
        await Beast.find({})

    if (beasts.length < 2)
        return

    // 🔄 تناوب حقيقي: نلاقي مين كان حامل البيضة بالجولة
    // السابقة ونعطيها هالمرة للوحش الثاني، بدل الاختيار
    // العشوائي اللي كان ممكن يعطي نفس الوحش البيضة أكثر
    // من مرة متتالية
    const previousCarrierIndex =
        beasts.findIndex(b => b.eggCarrier)

    const eggIndex =
        previousCarrierIndex === -1
            ? Math.floor(Math.random() * beasts.length)
            : (previousCarrierIndex + 1) % beasts.length

    const respawnTime =
        getNextRespawn()

    for (
        let i = 0;
        i < beasts.length;
        i++
    ) {

        beasts[i].hp =
            beasts[i].maxHp

        beasts[i].rankings =
            {}

        beasts[i].eggCarrier =
            i === eggIndex

        beasts[i].currentAbility =
            null

        beasts[i].respawnAt =
            respawnTime

        await beasts[i].save()
    }

    // 🔄 تجديد دم كل اللاعبين لكوراما والجوبي مع كل دورة جديدة
    // (قبل كان الدم يتراكم وما يرجع، فتبدأ الضربة من 6000 بدل 60000)
    await Player.updateMany(
        {},
        {
            $set: {
                kuramaHp: 60000,
                kuramaMaxHp: 60000,
                kuramaDead: false,
                kuramaRespawn: null,
                juubiHp: 60000,
                juubiMaxHp: 60000,
                juubiDead: false,
                juubiRespawn: null
            }
        }
    )

    console.log(
        '✅ Beasts Reset'
    )
}

async function checkRespawn() {

    // 🌙 وقت القفل (12ص–10ص): لا تجديد ولا رسالة ولا منشن — يتم الاثنان مع أول تكة بعد الفتح
    if (global.botNightPaused && global.botNightPaused())
        return

    const beasts =
        await Beast.find({})

    if (!beasts.length)
        return

    const now =
        Date.now()

    for (const beast of beasts) {

        if (
            beast.respawnAt &&
            now >=
            beast.respawnAt.getTime()
        ) {

            await resetBeasts()

            if (sockInstance) {

                const groups = [

        

                    "120363409897316453@g.us"
                ]

                // 🥚 نجيب حالة حامل بيضة الرفيق بعد resetBeasts —
                // eggCarrier يتبدّل عشوائياً بين كوراما والجوبي كل
                // ريسبون، فنعلن بوضوح مين معه هالدورة
                const kuramaBeast =
                    await Beast.findOne({ name: 'كوراما' })

                const juubiBeast =
                    await Beast.findOne({ name: 'الجوبي' })

                const kuramaEggLine =
                    kuramaBeast?.eggCarrier
                        ? '\n\n🥚 يحمل بيضة رفيق لأول 3 هالدورة!'
                        : ''

                const juubiEggLine =
                    juubiBeast?.eggCarrier
                        ? '\n\n🥚 يحمل بيضة رفيق لأول 3 هالدورة!'
                        : ''

                const kuramaText =
`🦊 استيقظ كوراما

🔥 عاد الوحش العالمي

❤️ HP: 3,000,000

⚔️ استخدم:

.اقضي${kuramaEggLine}`

                const juubiText =
`🌌 استيقظ الجوبي

☠️ عاد الوحش العالمي

❤️ HP: 3,000,000

⚔️ استخدم:

.اباده${juubiEggLine}`

                for (const groupId of groups) {

                    // 🔧 حماية إضافية: لف الإرسال بـ try/catch عشان
                    // لو قروب وحد فشل إرساله (مثلاً انقطاع اتصال
                    // مؤقت) ما يوقف إرسال باقي القروبات، ونشوف
                    // الخطأ بالـ console بدل ما يختفي بصمت
                    try {

                        // 🔔 منشن خفي واحد فقط للجميع لإعلان كوراما/الجوبي (على رسالة كوراما فقط
                        // حتى ما يوصل تنبيهان للاعب). فشل جلب المنشن ما يوقف الإعلان.
                        let hiddenMentions = []

                        try {
                            hiddenMentions = await require('./groupMention').playerMentionIds(sockInstance, groupId)
                        } catch (mErr) {
                            console.log('beast mention error:', mErr && mErr.message ? mErr.message : mErr)
                        }

                        await sockInstance.sendMessage(
                            groupId,
                            KURAMA_IMAGE
                                ? {
                                    image: { url: KURAMA_IMAGE },
                                    caption: kuramaText,
                                    ...(hiddenMentions.length ? { mentions: hiddenMentions } : {})
                                }
                                : {
                                    text: kuramaText,
                                    ...(hiddenMentions.length ? { mentions: hiddenMentions } : {})
                                }
                        )

                        await sockInstance.sendMessage(
                            groupId,
                            JUUBI_IMAGE
                                ? {
                                    image: { url: JUUBI_IMAGE },
                                    caption: juubiText
                                }
                                : { text: juubiText }
                        )

                    } catch (err) {

                        console.log(
                            `❌ خطأ إرسال إعلان استيقاظ الوحوش (${groupId}):`,
                            err
                        )
                    }
                }
            }

            break
        }
    }
}

module.exports = {

    getNextRespawn,

    resetBeasts,

    checkRespawn,

    setSocket
}
