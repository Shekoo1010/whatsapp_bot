// =====================================================================
// systems/groupMention.js — منشن خفي للاعبين المسجلين في قروب (نفس أسلوب التصويت على البنر)
//   • استعلام واحد للـ groupMetadata + استعلام واحد للاعبين (lean + select)
//   • كاش قصير (3 دقائق) عشان إعلانين متقاربين على نفس القروب ما يكررون الاستعلام
// =====================================================================
const Player = require('../models/Player')

const TTL_MS = 3 * 60 * 1000
const cache = new Map()

async function playerMentionIds(sock, jid) {
    const hit = cache.get(jid)
    if (hit && Date.now() - hit.t < TTL_MS) return hit.ids
    let ids = []
    try {
        const meta = await sock.groupMetadata(jid)
        const members = (meta.participants || []).map(p => p.id)
        const players = await Player.find({ userId: { $in: members } }).select('userId').lean()
        ids = players.map(p => p.userId)
        cache.set(jid, { t: Date.now(), ids })
    } catch (e) {
        console.log('groupMention error:', jid, e && e.message ? e.message : e)
    }
    return ids
}

module.exports = { playerMentionIds }
