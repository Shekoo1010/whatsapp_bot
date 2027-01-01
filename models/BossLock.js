const mongoose = require('mongoose')

const BossLockSchema = new mongoose.Schema({
    boss: String,      // ban (المقيّدين) | quota (مشاركات اليوم)
    cycle: String,     // معرّف الجولة الحالية للزعيم
    key: String,       // d:<جهاز> أو ip:<بصمة الشبكة>
    userId: String,
    info: String,
    bosses: { type: [String], default: undefined }, // زعماء اليوم للاعب المقيّد
    expiresAt: Date    // الحذف التلقائي (فاضي = يبقى)
}, { versionKey: false })

BossLockSchema.index({ boss: 1, cycle: 1, key: 1 }, { unique: true })
BossLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

module.exports = mongoose.models.BossLock || mongoose.model('BossLock', BossLockSchema)
