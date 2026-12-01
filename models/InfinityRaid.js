const mongoose = require('mongoose')

// وثيقة واحدة للريد الحالي + سجل الدورة (مستند واحد بالمجموعة)
const MemberSchema = new mongoose.Schema({
    name: String, role: String, lvl: Number, power: Number,
    maxHp: Number, hp: Number, shield: Number, alive: { type: Boolean, default: true },
    own: { type: Object, default: {} }, image: String, rarity: String
}, { _id: false })

const ParticipantSchema = new mongoose.Schema({
    userId: String, name: String,
    playerDef: { type: Number, default: 0 },       // بونص دفاع اللاعب (يُطبَّق مرة واحدة للفريق)
    damage: { type: Number, default: 0 },
    hits: { type: Number, default: 0 },
    members: { type: [MemberSchema], default: [] },
    buffs: { type: Object, default: {} },
    lastAttack: { type: Number, default: 0 },
    rush: { type: Boolean, default: false },      // رمز تسريع مفعّل للضربة القادمة
    out: { type: Boolean, default: false },        // سقط كل المقاتلين
    joinedAt: { type: Number, default: 0 }
}, { _id: false })

const InfinityRaidSchema = new mongoose.Schema({
    active: { type: Boolean, default: false },
    bossId: String,
    maxHp: { type: Number, default: 0 },
    hp: { type: Number, default: 0 },
    phase: { type: Number, default: 0 },           // 0 عادي · 1 بعد التحول الأول · 2 بعد الثاني
    startedAt: { type: Number, default: 0 },
    endsAt: { type: Number, default: 0 },
    participants: { type: [ParticipantSchema], default: [] },
    events: { type: Array, default: [] },          // آخر الأحداث للأنميشن { id, t, kind, ... }
    eventSeq: { type: Number, default: 0 },
    // دورة الزعماء (كل زعيم مرة قبل أن يتكرر)
    bossCycle: { type: [String], default: [] },
    lastAnnounceDay: { type: String, default: '' },
    lastWarnDay: { type: String, default: '' },     // آخر يوم أُرسل فيه تنبيه "الزعيم بعد دقيقتين"
    // آخر نتيجة (للعرض بعد الانتهاء)
    lastResult: { type: Object, default: null }
}, { minimize: false })

module.exports = mongoose.models.InfinityRaid || mongoose.model('InfinityRaid', InfinityRaidSchema)
