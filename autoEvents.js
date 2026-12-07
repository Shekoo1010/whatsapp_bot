const eventManager = require('./eventManager')
const { giveReward } = require('./eventRewards')
const { EVENT_GROUPS } = require('./eventGroups')

let autoEventsStarted = false
let expiredCheckInterval = null

// 🚀 يطلق حدث عشوائي واحد (من eventList.js) بقروب الفعاليات.
// ما عاد يشتغل بمؤقت مستقل (كل 20 دقيقة) — الآن يناديه eventRotation.js
// بدوره ضمن الجدولة الموحدة، ويمرر الحدث المختار من الكيس (بدون تكرار).
async function launchAutoEvent(sock, sharedEvent) {

    if (!sock || !sock.user) {
        console.log('⚠️ Connection Not Ready')
        return false
    }

    const event = sharedEvent || eventManager.getRandomEvent()

    if (!event) {
        console.log('❌ NO EVENT FOUND')
        return false
    }

    console.log('🚀 AUTO EVENT:', event.name)

    let started = false

    for (const groupId of EVENT_GROUPS) {
        try {
            const ok = await eventManager.startEvent(sock, groupId, event)
            console.log('EVENT RESULT:', groupId, ok)
            if (ok) started = true
        } catch (err) {
            console.log('EVENT GROUP ERROR:', groupId, err.message)
        }
    }

    return started
}

// ⏰ فحص انتهاء الأحداث العشوائية (كل 5 ثواني): يختار الفائزين ويوزع الجوائز
function startAutoEvents(sock) {

    console.log('🎯 Auto Events Watcher Started')

    if (autoEventsStarted) {
        console.log('⚠️ Auto Events Already Started')
        return
    }

    autoEventsStarted = true

    expiredCheckInterval = setInterval(async () => {

        try {

            const expired = eventManager.getExpiredEvents()

            for (const event of expired) {

                if (!event.participants.length) {
                    eventManager.finishEvent(event.jid)
                    continue
                }

                const eventName = event.event.name

                const winners = eventManager.finishEvent(event.jid)

                if (!Array.isArray(winners)) continue

                let result = `⏰ انتهى وقت الحدث\n\n🎯 ${eventName}\n\n🏆 الفائزون:\n\n`

                for (const id of winners) {

                    let reward = 'لا توجد جائزة'

                    try {
                        reward = await giveReward(id)
                    } catch (err) {
                        console.log('Reward Error:', id, err)
                    }

                    result += `👑 @${id.split('@')[0]}\n🎁 ${reward}\n\n`
                }

                if (!sock?.user?.id) continue

                await sock.sendMessage(event.jid, {
                    text: result,
                    mentions: winners
                })
            }

        } catch (err) {
            console.log('Expired Event Error:', err)
        }

    }, 5000)
}

function resetAutoEvents() {

    autoEventsStarted = false

    if (expiredCheckInterval) {
        clearInterval(expiredCheckInterval)
        expiredCheckInterval = null
    }

    if (typeof eventManager.resetAllEvents === 'function') {
        eventManager.resetAllEvents()
    }
}

module.exports = {
    startAutoEvents,
    launchAutoEvent,
    resetAutoEvents
}
