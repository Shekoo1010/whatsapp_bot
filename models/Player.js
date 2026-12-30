const mongoose = require('mongoose')

const PlayerSchema = new mongoose.Schema({

    userId: {
        type: String,
        required: true,
        unique: true
    },

    // =========================
    // 🔐 SITE LOGIN (تسجيل دخول موقع الشخصيات) — scrypt + salt
    // select:false = ما يظهر بأي استعلام عادي، يُطلب صراحة بـ .select('+passwordHash +passwordSalt')
    // =========================
    passwordHash: { type: String, default: null, select: false },
    passwordSalt: { type: String, default: null, select: false },
    // يزيد مع كل تغيير لكلمة المرور → يُلغي كل الجلسات القديمة
    sessionVersion: { type: Number, default: 0 },

    // =========================
    // 🎁 GIFT INBOX (صندوق الهدايا) — آخر 50 هدية، تُكتب بنفس transaction الإهداء
    // كل عنصر: { id, fromUserId, fromName, name, rarity, form, anime, evolutionLevel, power, image, at, seen, source }
    // =========================
    giftInbox: { type: Array, default: [] },

    // أرقام عمليات الإهداء الأخيرة (idempotency) — تمنع تنفيذ نفس الطلب مرتين
    giftOpKeys: { type: [String], default: [] },

    // 📜 سجل الإهداءات الدائم (آخر 100) — صادر ووارد، يظهر في الموقع
    // كل عنصر: { id, dir:'in'|'out', at, source, cost, otherName, otherUsername, chars:[{name,rarity,power,evolutionLevel}] }
    giftLog: { type: Array, default: [] },

    // =========================
    // 🔁 نظام حل مشكلة إرسال الرسائل الخاصة عبر @lid
    // =========================
    // الرقم الحقيقي (@s.whatsapp.net) المرافق لهوية اللاعب المخفية (@lid)،
    // يُلتقط تلقائياً من participantAlt أول ما يكتب اللاعب أي رسالة بالقروب.
    // يُستخدم عند إرسال رسائل خاصة له (.رسالة / .تبرع / .اهداء) بدل الـ lid مباشرة.
    phoneJid: {
        type: String,
        default: null
    },

    name: {
    type: String,
    default: ""
},

// =========================
// USERNAME SYSTEM (نظام اليوزر)
// =========================
// اليوزرنيم يُحفظ بحروف صغيرة (lowercase) عشان ما تكون حساسة لحالة الأحرف
// (موساشي بالإنجليزي أو الأحرف الكبيرة/الصغيرة تعتبر نفس اليوزر).
username: {
    type: String // الفهرس الفريد (partial) معرّف أسفل عبر PlayerSchema.index ليطابق index.js
},

// =========================
// 🌐 SITE LINK (رابط موقع الشخصيات) — كود عشوائي يولّده أمر .رابط
// =========================
siteCode: {
    type: String,
    unique: true,
    sparse: true
},

    // =========================
// BASIC
// =========================

pulls: {
    type: Number,
    default: 5
},

sssPity: {
    type: Number,
    default: 0
},

// 🎡 عملات سحب من عجلة الحظ — رصيد مستقل ينحفظ ولا يتصفّر مع تجديد السحبات كل ساعة
// (تتحول لسحبة وحدة فقط لما تنتهي السحبات العادية — انظر .اسحب و /pull بالموقع)
bonusPulls: {
    type: Number,
    default: 0
},

// 🎁 سجل الجوائز: آخر 10 جوائز من أي مصدر (systems/rewardLog.js)
rewardLog: { type: Array, default: [] },

// 🎡 عجلة الحظ اليومية (systems/siteWheel.js)
// lastSpin: يوم آخر لفة بتوقيت السعودية (YYYY-MM-DD) — pending: جائزة طلعت ولم تُستلم بعد
wheel: {
    lastSpin: { type: String, default: '' },
    pending: { type: mongoose.Schema.Types.Mixed, default: null },
    spins: { type: Number, default: 0 }
},

bannerPity: {
    type: Number,
    default: 0
},

bannerParticipated: {
    type: Boolean,
    default: false
},

towerTickets: {
    type: Number,
    default: 0
},
lastReset: {
    type: Number,
    default: Date.now
},

// =========================
// ⚔️ WEAPONS SYSTEM (نظام الأسلحة)
// =========================

// مخزون الأسلحة المسحوبة — كل عنصر: { instanceId, id, name, type, rarity, baseAtk, subStatType, subStatValue, image, equippedTo }
// equippedTo = اسم الشخصية المركب عليها السلاح، أو null لو غير مركب
weaponsInventory: {
    type: Array,
    default: []
},

weaponPulls: {
    type: Number,
    default: 10
},

weaponPity: {
    type: Number,
    default: 0
},

    characters: {
        type: Array,
        default: []
    },

    // =========================
    // 🖼️ GALLERY SYSTEM (نظام المعرض)
    // =========================
    // يخزن أسماء الشخصيات المختارة فقط (حتى 10)؛ التصميم يجيب أحدث
    // نسخة من player.characters وقت التوليد — راجع systems/gallerySystem.js
    gallery: {
        type: [String],
        default: []
    },

    // ⚔️ تشكيلة .تحدي (.فريق_تحدي من البوت أو زر "تشكيلة التحدي" من الموقع) — بأسماء الشخصيات مو بالأرقام
    challengeTeam: { type: [String], default: [] },

    // ❤️ لايكات المعرض من موقع الشخصيات — مصفوفة userId لمن أعطى لايك (لايك واحد لكل لاعب)
    galleryLikes: {
        type: [String],
        default: []
    },

    shards: {
    type: Map,
    of: Number,
    default: {}
},
    
    maxCharacters: {
    type: Number,
    default: 30
},
    clanStorageBonus: {
    type: Number,
    default: 0
},

clanStorageExpire: {
    type: Number,
    default: 0
},

    // =========================
// HP SYSTEM (PvP CORE)
// =========================
hp: { type: Number, default: 10000 },
maxHp: { type: Number, default: 10000 },

critRate: { type: Number, default: 5 },
critDamage: { type: Number, default: 50 },

dodge: { type: Number, default: 3 },

defense: { type: Number, default: 0 },
accuracy: { type: Number, default: 100 },

shield: { type: Number, default: 0 },
lifesteal: { type: Number, default: 0 },

xp: { type: Number, default: 0 },
level: { type: Number, default: 1 },

money: { type: Number, default: 0, set: v => (typeof v === 'number' ? Math.trunc(v) : v) },

// 🪙 عملات الرايد (متجر الرايد) — تُمنح بنهاية كل غزو عالمي (systems/raidShop.js)
raidCoins: { type: Number, default: 0 },
// حدود شراء متجر الرايد: { [itemId]: { k: مفتاح اليوم/الأسبوع } }
raidShop: { type: mongoose.Schema.Types.Mixed, default: {} },
// 🃏 سحبات الديول (تُشترى من متجر الرايد وتُصرف بتبويب السحب بالديول)
duelPulls: { type: Number, default: 0 },
// 🃏 نظام الديول (systems/siteDuel.js)
duel: { type: mongoose.Schema.Types.Mixed, default: null },

// 🏆 إجمالي المال المكتسب مدى الحياة (لإنجاز الثروة) — يزيد من addMoney فقط، لا ينقص أبداً
totalEarnedMoney: { type: Number, default: 0 },

// 🏆 إجمالي عدد السحوبات مدى الحياة (لإنجاز السحب)
totalPulls: { type: Number, default: 0 },

// 🏆 إجمالي عدد الصناديق المفتوحة مدى الحياة (لإنجاز فتح الصناديق)
boxesOpened: { type: Number, default: 0 },

// =========================
// BANK SYSTEM
// =========================

bank: {

    debt: {
        type: Number,
        default: 0
    },

    loanMoney: {
        type: Number,
        default: 0
    },

    spentLoan: {
        type: Number,
        default: 0
    },

    borrowedToday: {
        type: Boolean,
        default: false
    },

    lastBorrowDate: {
        type: String,
        default: ""
    }

},

// =========================
// CLAN SYSTEM
// =========================

clanId: {
    type: String,
    default: null
},

clanCooldown: {
    type: Number,
    default: 0
},

clanCoins: {
    type: Number,
    default: 0
},

clanShop: {
    type: Object,
    default: {}
},

renameClanTicket: {
    type: Number,
    default: 0
},

pendingClanLeave: {
    type: Number,
    default: null
},

// =========================
// SHIP SYSTEM
// =========================

shipId: {
    type: String,
    default: null
},

shipCooldown: {
    type: Number,
    default: 0
},

shipCoins: {
    type: Number,
    default: 0
},

// =========================
// SHIP BOSS COMBAT (دم اللاعب الخاص بمعارك زعيم السفينة)
// =========================
shipCombatHp: {
    type: Number,
    default: 0
},

shipCombatMaxHp: {
    type: Number,
    default: 0
},

// يطابق ship.bossSessionId الحالي — لو اختلف نصفّر الدم (معركة جديدة)
shipCombatSessionId: {
    type: Number,
    default: 0
},

// وقت (ms) اللي بعده يقدر اللاعب يهاجم زعيم السفينة من جديد بعد ما "مات"
shipDeathUntil: {
    type: Number,
    default: 0
},

shipShop: {
    type: Object,
    default: {}
},

renameShipTicket: {
    type: Number,
    default: 0
},

shipStorageBonus: {
    type: Number,
    default: 0
},

shipStorageExpire: {
    type: Number,
    default: 0
},

pendingShipLeave: {
    type: Number,
    default: null
},
    
    // =========================
    // PvP SYSTEM
    // =========================
    mmr: { type: Number, default: 1000 },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },

    rank: {
    type: String,
    default: "برونزي"
},

// نظام الرانك الجديد (خاص بـ .مضاربة و .تحدي فقط)
rankPoints: {
    type: Number,
    default: 0,
    index: true // ⚡ يسرّع .رانك (Player.find({}).sort({rankPoints:-1}))
},

rankTier: {
    type: String,
    default: "مبتدئ"
},

rankWins: {
    type: Number,
    default: 0
},

rankLosses: {
    type: Number,
    default: 0
},

titles: {
    type: [String],
    default: []
},

// 🏅 اللقب المفعّل (نص اللقب كما هو بـ titles) — يظهر بجانب الاسم بالموقع
activeTitle: {
    type: String,
    default: ''
},

favoriteCharacter: {
    type: String,
    default: null
},

favoriteExpires: {
    type: Number,
    default: 0
},

favoriteObtained: {
    type: Number,
    default: 0
},

// 💙 عدد النسخ المضافة من رفيق سونيك للمفضلة الحالية (الحد الأقصى 2)
sonicBonusUsed: {
    type: Number,
    default: 0
},

lastPvP: {
    type: Number,
    default: 0
},

    skillCooldown: { type: Number, default: 0 },
ultimateCooldown: { type: Number, default: 0 },

    // =========================
// DAILY SYSTEM
// =========================

fights: {
    type: Number,
    default: 5
},

lastFightReset: {
    type: Number,
    default: Date.now
},

// =========================
// NORMAL FIGHT SYSTEM
// =========================

normalFights: {
    type: Number,
    default: 5
},

lastNormalFightReset: {
    type: Number,
    default: Date.now
},

// =========================
// BOSS SYSTEM
// =========================

bossDamage: {
    type: Number,
    default: 0
},

totalBossDamage: {
    type: Number,
    default: 0
},

bossHits: {
    type: Number,
    default: 0,
    index: true // ⚡ يسرّع .الدم أثناء معركة الزعيم
},

lastBossAttack: {
    type: Number,
    default: 0
},

// =========================
// RAID SYSTEM
// =========================

lastRaidAttack: {
    type: Number,
    default: 0
},

bossHp: {
    type: Number,
    default: 100000
},

bossMaxHp: {
    type: Number,
    default: 100000
},

bossDead: {
    type: Boolean,
    default: false
},

bossRespawn: {
    type: Date,
    default: null
},

// =========================
// KURAMA SYSTEM (وحش كوراما - مستقل عن الزعيم)
// =========================

kuramaHp: {
    type: Number,
    default: 0
},

kuramaMaxHp: {
    type: Number,
    default: 0
},

kuramaDead: {
    type: Boolean,
    default: false
},

kuramaRespawn: {
    type: Date,
    default: null
},

// =========================
// JUUBI SYSTEM (وحش الجوبي - مستقل عن الزعيم)
// =========================

juubiHp: {
    type: Number,
    default: 0
},

juubiMaxHp: {
    type: Number,
    default: 0
},

juubiDead: {
    type: Boolean,
    default: false
},

juubiRespawn: {
    type: Date,
    default: null
},

// =========================
// BEAST CHOICE (اختيار حصري بين كوراما والجوبي بنفس الدورة)
// =========================

beastChoiceTarget: {
    type: String,
    default: null
},

beastChoiceCycle: {
    type: Number,
    default: null
},

    // =========================
    // TOWER SYSTEM
    // =========================
    towerFloor: { type: Number, default: 1 },

    // 🗼 عدّاد تراكمي لإنجاز برج التحدي (ما يتصفّر مع ريست البرج الأسبوعي)
    towerTotalFloors: { type: Number, default: 0 },

    usedCharacters: {
        type: Array,
        default: []
    },

    towerCompleted: {
        type: Boolean,
        default: false
    },

// 🏆 مستويات تم استلام مكافآتها بالفعل (يمنع تكرار استلام المكافأة لنفس المستوى)
rewardedLevels: {
    type: [Number],
    default: []
},

claimedLevelRewards: {
    type: [Number],
    default: []
},

// =========================
// BONUSES (PvP Boosts)
// =========================
attackBonus: { type: Number, default: 0 },
defenseBonus: { type: Number, default: 0 },
hpBonus: { type: Number, default: 0 },
speedBonus: { type: Number, default: 0 },

critRateBonus: { type: Number, default: 0 },
critDamageBonus: { type: Number, default: 0 },
critBonus: { type: Number, default: 0 },

dodgeBonus: { type: Number, default: 0 },

accuracyBonus: { type: Number, default: 0 },
shieldBonus: { type: Number, default: 0 },

lifestealBonus: { type: Number, default: 0 },

reflectBonus: { type: Number, default: 0 },

bossDamageBonus: { type: Number, default: 0 },

specialAbilities: {
    type: [String],
    default: []
},


    // =========================
    // SHOP SYSTEM
    // =========================
    shop: {
        items: {
            type: Array,
            default: []
        },
        lastRefresh: {
            type: Number,
            default: 0
        }
    },

// =========================
// BEAST SYSTEM
// =========================

eggTickets: {
    type: Number,
    default: 0
},

// عدد البيوض التي يملكها اللاعب
beastEggs: {
    type: Number,
    default: 0
},

// الوحوش المملوكة
ownedBeasts: {
    type: [String],
    default: []
},

// الوحش المجهز حالياً
equippedBeast: {
    type: String,
    default: null
},

// عدد البيوض المفتوحة
beastEggsOpened: {
    type: Number,
    default: 0
},

// عدد مرات المشاركة بقتل الوحوش العالمية
beastKills: {
    type: Number,
    default: 0
},
    beastCollection: {
    type: Number,
    default: 0
},

// =========================
// 🐾 COMPANION SYSTEM (نظام الرفيق) — غير قتالي، منفصل عن BEAST SYSTEM
// =========================

// عدد بيوض الرفيق غير المفقوسة (تُشترى من .شراء_وحش رفيق)
companionEggs: {
    type: Number,
    default: 0
},

// رفيق واحد فقط بنفس الوقت — لو باعه يقدر يربّي رفيق ثاني من جديد
companion: {

    key: {
        type: String, // مثلاً 'cat', 'dog', 'sonic'...
        default: null
    },

    customName: {
        type: String,
        default: null
    },

    level: {
        type: Number,
        default: 0
    },

    foodProgress: {
        type: Number,
        default: 0
    },

    // 🖼️ رقم الصورة اللي اختارها اللاعب لرفيقه (0-5) — يُضبط
    // عشوائياً وقت الفقس، ويتغيّر بأمر .رفيق_صورة
    imageIndex: {
        type: Number,
        default: 0
    },

    obtainedAt: {
        type: Number,
        default: null
    }

},

// رصيد طعام الرفيق (يُستهلك بأمر الإطعام)
companionFood: {
    type: Number,
    default: 0
},

// ⚡ بونص بيكاتشو: يُفتح لما يوصل بيكاتشو لأعلى مستوى (5) ويبقى دائماً حتى بعد بيعه
// (يرفع حد شراء الطعام اليومي من 2 إلى 4)
pikachuBonusUnlocked: {
    type: Boolean,
    default: false
},

// تاريخ آخر يوم اشترى فيه طعام من المتجر الشخصي + عدد مرات الشراء اليوم
// (يتصفر يومياً الساعة 12ص بتوقيت السعودية — نفس منطق dailyMissions.lastReset)
companionShop: {

    lastReset: {
        type: String,
        default: ''
    },

    buysToday: {
        type: Number,
        default: 0
    }

},

    // =========================
// PvP System
// =========================

pvpTeam: {
    type: Array,
    default: []
},

// فريق .قتال pvp (أسماء 3 شخصيات) — مستقل عن pvpTeam الخاص بـ .تشكيلة/.مضاربة
// يُحدَّد بأمر: .pvp 1 2 3
pvpBattleTeam: {
    type: [String],
    default: []
},

pvpWins: {
    type: Number,
    default: 0
},

pvpLosses: {
    type: Number,
    default: 0
},

pvpFights: {
    type: Number,
    default: 20
},

lastPvpReset: {
    type: Number,
    default: 0
},

// 🎭 درافت الأنمي PvP — الحد اليومي: 5 قتالات (day = يوم السعودية YYYY-MM-DD، يتصفّر تلقائياً مع يوم جديد)
// يُحدَّث ذرّياً من systems/siteDraftArena.js (useFight)
draftDaily: {
    day: { type: String, default: '' },
    count: { type: Number, default: 0 }
},

    // =========================
// BRAWL SYSTEM (المضاربة)
// =========================

brawlFights: {
    type: Number,
    default: 5
},

lastBrawlReset: {
    type: Number,
    default: 0
},

// ⚔️ التحدي (.تحدي PvP) — 5 محاولات تتجدد كل ساعتين بتوقيت السعودية
// (كانت غير معرّفة بالسكيما فكان Mongoose يتجاهلها والعداد يرجع 5/5 دائماً)
challengeFights: {
    type: Number,
    default: 5
},

lastChallengeReset: {
    type: Number,
    default: 0
},

pendingBrawl: {
    type: Object,
    default: null
},

brawlWins: {
    type: Number,
    default: 0
},

brawlLosses: {
    type: Number,
    default: 0
},
    
// =========================
// KINGDOM RAID SYSTEM
// =========================

kingdomRaid: {

    stage: {
        type: Number,
        default: 0
    },

    usedCharacters: {
        type: Array,
        default: []
    },

    lastReset: {
        type: String,
        default: ''
    }

},

// 🏆 إجمالي مراحل الغزو المكتملة مدى الحياة (لإنجاز غزو الممالك)
// مختلف عن kingdomRaid.stage اللي يتصفّر يومياً — هذا العداد لا يتصفّر أبداً
kingdomTotalStages: {
    type: Number,
    default: 0
},

// 🏦 إجمالي أرباح غزو المملكة مدى الحياة (لا يتصفّر يومياً)
kingdomTotalEarned: {
    type: Number,
    default: 0
},

    // =========================
// EVENTS SYSTEM
// =========================

eventWins: {
    type: Number,
    default: 0
},

quickShotWins: {
    type: Number,
    default: 0
},

luckyNumberWins: {
    type: Number,
    default: 0
},

lastEventReward: {
    type: Number,
    default: 0
},

// =========================
// DAILY MISSIONS
// =========================

dailyMissions: {

    login: {
        type: Boolean,
        default: false
    },

    wins: {
        type: Number,
        default: 0
    },

    bossKills: {
        type: Number,
        default: 0
    },

    pulls: {
        type: Number,
        default: 0
    },

    gotSSS: {
        type: Boolean,
        default: false
    },

    gotLegendary: {
        type: Number,
        default: 0
    },

    claimed: {
        type: Boolean,
        default: false
    },

    lastReset: {
        type: String,
        default: ''
    }

},

dailyReward: {

    lastClaim: {
        type: String,
        default: ''
    }

},

// =========================
// WEEKLY MISSIONS + .اسبوعي (يتجدد الجمعة 12 صباحاً بتوقيت السعودية)
// =========================

weeklyReward: {

    lastClaim: {
        type: String,
        default: ''
    }

},

weeklyMissions: {

    wins: { type: Number, default: 0 },

    bossHits: { type: Number, default: 0 },

    pulls: { type: Number, default: 0 },

    gotLegendary: { type: Number, default: 0 },

    dailyClaims: { type: Number, default: 0 },

    claimed: { type: Boolean, default: false },

    lastReset: { type: String, default: '' }

},

// 🏆 سلسلة المواظبة اليومية الحالية والأفضل (لإنجاز المواظبة اليومية)
dailyStreak: {
    type: Number,
    default: 0
},

dailyStreakBest: {
    type: Number,
    default: 0
},

    
// =========================
// BOXES
// =========================
boxes: {

    // Character Boxes
    basic: {
        type: Number,
        default: 0
    },

    rare: {
        type: Number,
        default: 0
    },

    epic: {
        type: Number,
        default: 0
    },

    legendary: {
        type: Number,
        default: 0
    },

    // SSS Boxes
    sss_chance: {
        type: Number,
        default: 0
    },

    sss_high: {
        type: Number,
        default: 0
    }

},

// =========================
// 🌍 WORLDS SYSTEM (نظام العوالم)
// =========================

world: {
    type: String,
    default: null
},

worldPoints: {
    type: Number,
    default: 0
},

// عدّادات أنظمة العوالم الأسبوعية (تُصفَّر كل أسبوع)
worldCtrBeast: { type: Number, default: 0 },   // ضربات كوراما/الجوبي (كل 3 = نقطة)
worldCtrWeapon: { type: Number, default: 0 },  // سحبات الأسلحة (كل 5 = نقطة)
worldCtrKingdom: { type: Number, default: 0 }, // طوابق غزو المملكة (كل 2 = نقطة)

// =========================
// 🤝 CO-OP (عملات الكو اوب + حدود المتجر الأسبوعية)
// =========================

coopCoins: {
    type: Number,
    default: 0
},

// 🎯 فريق الكو اوب المختار من الموقع: أسماء حتى 3 شخصيات (فاضي = يدخل بأقوى 3 تلقائياً)
coopTeam: {
    type: [String],
    default: []
},

// 🎲 تذاكر إعادة الرول (تُشترى من متجر الكو اوب)
rerollTickets: {
    type: Number,
    default: 0
},

// مشتريات متجر الكو اوب هذا الأسبوع: { week: 'YYYY-MM-DD' (بداية الأسبوع), items: { itemId: count } }
coopShopBought: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
},

// =========================
// ♾️ INFINITY BOSS (زعيم انفينتي + متجره + تطوير ∞)
// =========================

// عملات المتجر (تُكسب من زعيم انفينتي وتُصرف بمتجره)
infinityCoins: { type: Number, default: 0 },

// "عملة انفينتي" المشتراة من المتجر بـ 1000 — تُستهلك عند التطوير
infinityCoinStock: { type: Number, default: 0 },

// اسم الشخصية التي طُوّرت إلى ∞ (تطوير واحد فقط لكل حساب)
infinityEvolved: { type: String, default: '' },

// فريق المعركة المحفوظ: { fighters:[أسماء≤3], supports:[أسماء≤2] }
infinityTeam: { type: mongoose.Schema.Types.Mixed, default: {} },

// رموز المتجر: { revive, rush }
infinityTokens: { type: mongoose.Schema.Types.Mixed, default: {} },

// مشتريات المتجر هذا الأسبوع: { week, items:{ id: count } }
infinityShopBought: { type: mongoose.Schema.Types.Mixed, default: {} },

infinityBadge: { type: Boolean, default: false },

// =========================
// 🌌 OMEGA EVOLUTION SYSTEM (تطوير أوميقا Ω)
// =========================

omegaEvolutions: {
    type: Number,
    default: 0
},

// =========================
// 🏆 ACHIEVEMENTS SYSTEM (نظام الإنجازات)
// =========================

achievements: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
},

// نقطة البداية لكل فئة إنجاز وقت آخر تصفير
// (التقدم المعروض = القيمة الحالية - القيمة هنا)
achievementBaseline: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
},

// =========================
// 🔗 FUSION SYSTEM (نظام الدمج)
// =========================

totalMerges: {
    type: Number,
    default: 0
},

// =========================
// 👑 DAILY BOSS CONTRIBUTION (مساهمات الزعيم اليومية)
// =========================

dailyBossDamage: {
    type: Number,
    default: 0,
    index: true // ⚡ يسرّع .مساهمات وتوزيع جوائز الزعيم اليومية
},

dailyBossHits: {
    type: Number,
    default: 0
},

dailyLastHits: {
    type: Number,
    default: 0,
    index: true // ⚡ يسرّع حساب أكثر ضربة قاضية يومياً
},

// =========================
// 🌀 DOMAIN SYSTEM (نظام الدومينات)
// =========================

stamina: {
    type: Number,
    default: 150
},

staminaUpdatedAt: {
    type: Number,
    default: Date.now
},

domainTeams: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
},

// =========================
// 🎐 ECHO SYSTEM (نظام الإيكوز)
// =========================

// حقيبة قطع الإيكو الغير مجهزة (القطع المجهزة تُخزّن داخل character.echoes مباشرة)
inventory: {
    type: Array,
    default: []
},

// سعة حقيبة الإيكوز (افتراضياً 100 قطعة)
maxInventory: {
    type: Number,
    default: 100
},

// 🎼 تيونر الصدى — مادة ترقية قطع الإيكو (تُمنح 5 لكل فوز بدومين)
echoTuners: {
    type: Number,
    default: 0
},

// =========================
// 🏟️ ARENA SYSTEM (نظام الأرينا — غير متزامن، مستقل تماماً)
// =========================
// كل شي هنا خاص بالأرينا فقط — لا يُقرأ ولا يُعدَّل بأي نظام ثاني بالبوت.
// راجع systems/arenaData.js و systems/arenaSystem.js و systems/arenaCommands.js

arena: {

    // فريق الدفاع — 3 أرقام (فهارس) داخل player.characters
    team: {
        type: Array,
        default: []
    },

    // نقاط الترافي (Trophies) — تحدد الرتبة
    points: {
        type: Number,
        default: 0
    },

    wins: {
        type: Number,
        default: 0
    },

    losses: {
        type: Number,
        default: 0
    },

    rank: {
        type: String,
        default: 'رتبة 10'
    },

    // عملة الأرينا الخاصة (ميداليات) — تُصرف بمتجر الأرينا فقط
    medals: {
        type: Number,
        default: 0
    },

    attemptsToday: {
        type: Number,
        default: 10
    },

    lastAttemptReset: {
        type: String,
        default: ''
    },

    // تطوير كل شخصية على حدة: { "اسم الشخصية": { focus, sp, def, stamina } }
    charDev: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },

    // متجر الأرينا اليومي (خاص لكل لاعب — يتجدد 11:30م بتوقيت السعودية)
    shop: {

        lastReset: {
            type: String,
            default: ''
        },

        items: {
            type: Array,
            default: []
        },

        purchasedToday: {
            type: Boolean,
            default: false
        }
    }
}

})

// =========================
// 🖼️ CUSTOM CHARACTER IMAGE (نظام استبدال صورة الشخصية الشخصي)
// =========================
// كل عنصر بمصفوفة `characters` يقدر ياخذ حقل إضافي `customImage`
// (مسار ملف محلي نسبي لجذر المشروع، مثال: "custom_images/xxx.jpg").
// ما يحتاج تعريف بالسكيمة لأن `characters` أصلاً Array غير مقيّد
// (Mixed) — أي حقل إضافي يُحفظ تلقائيًا طالما استخدمنا markModified.
//
// الحقل هذا يُستخدم بأمر .استبدال، ويُقرأ بكل مكان يعرض صورة شخصية
// لهذا اللاعب (.عرض/.بروفايل/.تطوير/.المعرض...) — لو موجود يُستخدم
// بدل الصورة الافتراضية من characters.json، وإلا ترجع الصورة
// الافتراضية تلقائيًا. ما يأثر أبدًا على نفس الشخصية عند لاعبين
// ثانيين ولا على الكتالوج العام نفسه.
// 🖼️ imagePath الآن رابط Cloudinary دائم (https://...) بدل مسار محلي —
// يبقى موجود مهما صار للسيرفر (ريستارت/إعادة نشر) بدون أي نسخة
// احتياطية base64 داخل مستند اللاعب نفسه (هذا كان سبب تضخم المستندات
// وتبطيء كل الأوامر). cloudinaryId هو public_id بـ Cloudinary — نحتفظ
// فيه فقط عشان نقدر نحذف الصورة القديمة عند استبدال/حذف لاحقًا.
PlayerSchema.methods.setCharacterCustomImage = async function(characterIndex, imageUrl, cloudinaryId) {
    const char = this.characters?.[characterIndex]
    if (!char) return false

    char.customImage = imageUrl
    if (cloudinaryId) {
        char.customImageId = cloudinaryId
    } else {
        delete char.customImageId
    }
    delete char.customImageData // 🧹 يشيل أي نسخة base64 قديمة كانت محفوظة على هذي الشخصية
    this.markModified('characters')
    await this.save()

    return true
}

PlayerSchema.methods.removeCharacterCustomImage = async function(characterIndex) {
    const char = this.characters?.[characterIndex]
    if (!char || !char.customImage) return false

    const cloudinaryId = char.customImageId
    delete char.customImage
    delete char.customImageId
    delete char.customImageData
    this.markModified('characters')
    await this.save()

    return cloudinaryId || true
}

// 🖼️ .استبدال حذف بدون رقم — يحذف كل الصور المستبدلة دفعة وحدة (كل
// شخصيات اللاعب ترجع لصورها الأساسية). يرجع عدد الشخصيات اللي تأثرت،
// أو 0 لو ما كان عنده أي صورة مستبدلة أصلاً.
PlayerSchema.methods.removeAllCustomImages = async function() {
    if (!this.characters?.length) return { count: 0, cloudinaryIds: [] }

    let count = 0
    const cloudinaryIds = []
    for (const char of this.characters) {
        if (char.customImage) {
            if (char.customImageId) cloudinaryIds.push(char.customImageId)
            delete char.customImage
            delete char.customImageId
            delete char.customImageData
            count++
        }
    }

    if (count > 0) {
        this.markModified('characters')
        await this.save()
    }

    return { count, cloudinaryIds }
}

// opts.save === false: يحسب المال/الدين بالذاكرة فقط ويترك الحفظ للمستدعي (يستخدم حين يتبعه save() مباشرة)
PlayerSchema.methods.addMoney = async function(amount, opts) {

    amount = Number(amount)

    if (!amount || amount <= 0)
        return 0

    // 🐱 بونص رفيق القط — نسبة زيادة على كل مال مكتسب (يبدأ من مستوى 1)
    if (this.companion && this.companion.key === 'cat' && (this.companion.level || 0) >= 1) {

        const companionsData = require('../systems/companionsData')

        const bonusPercent =
            companionsData.getCompanionBonus('cat', this.companion.level)

        amount = amount * (1 + bonusPercent / 100)
    }

    // 🏆 المبلغ الأصلي المكتسب قبل أي اقتطاع لسداد الدين
    // يُستخدم لإنجاز الثروة عشان يحسب من أي مصدر مال بالبوت تلقائياً
    const earnedAmount = amount

    const { repayDebt } = require("../bankSystem/repay")

    amount = await repayDebt(this, amount)

    this.money = (this.money || 0) + amount

    this.totalEarnedMoney =
        (this.totalEarnedMoney || 0) + earnedAmount

    if (!(opts && opts.save === false)) await this.save()

    return amount
}

// =====================================================
// 🎖️ نظام المستويات التلقائي (حتى 300)
// كل مكان بالبوت يزيد player.xp ثم يسوي save() يرفع المستوى تلقائياً.
// منطق الجوائز والرسالة موجود في index.js (processLevelUps) ويُسجَّل هنا عبر
// Player.setLevelUpHandler / Player.setLevelUpNotifier
// =====================================================
const MAX_PLAYER_LEVEL = 300

// ⚙️ منحنى الخبرة — عدّل هذي الأرقام فقط لو تبي تغيّر صعوبة الوصول لـ 300
// من 1 إلى 199: الخبرة المطلوبة = XP_BASE + المستوى × XP_PER_LEVEL
// من 200 فما فوق: تبدأ من HIGH_LEVEL_BASE (10,000) وتزيد HIGH_LEVEL_STEP لكل مستوى
const XP_BASE = 150
const XP_PER_LEVEL = 15
const HIGH_LEVEL_START = 200
const HIGH_LEVEL_BASE = 10000
const HIGH_LEVEL_STEP = 100

function xpForLevel(level) {
    level = Number(level) || 1

    if (level >= HIGH_LEVEL_START) {
        return Math.floor(HIGH_LEVEL_BASE + (level - HIGH_LEVEL_START) * HIGH_LEVEL_STEP)
    }

    return Math.floor(XP_BASE + level * XP_PER_LEVEL)
}

const levelHooks = { handler: null, notifier: null }
// 🎯 إشعار إكمال المهام (systems/siteMissions.js) — يُستدعى بعد أي حفظ للاعب (بوت أو موقع)
const missionHooks = { notifier: null }
// 🏆 فاحص الإنجازات (systems/achievementSweeper.js) — يمنح أي إنجاز وصل هدفه ولم يُستلم بعد أي حفظ
const achHooks = { sweeper: null }

PlayerSchema.pre('save', async function () {

    // 🛡️ حارس: مستند محمّل بدون الشخصيات (select('-characters')) ثم عُدّلت characters = كان سيكتب فوق شخصيات اللاعب كلها.
    // نوقف الحفظ بخطأ واضح بدل فقدان البيانات.
    if (!this.isNew && this.isModified('characters')) {
        // يشمل التحميل بدون الشخصيات، والتحميل الجزئي (select('characters.name ...')) الذي يُرجع isSelected('characters') = true
        const sel = this.$__ && this.$__.selected
        const partial = !!sel && Object.keys(sel).some(k => k.startsWith('characters.'))
        const missing = typeof this.isSelected === 'function' && !this.isSelected('characters')
        if (missing || partial) {
            throw new Error('Player.save blocked: characters modified on a ' + (missing ? 'document loaded without characters' : 'partially loaded document') + ' (userId=' + this.userId + ')')
        }
    }

    try {

        if (!levelHooks.handler || this.isNew) return

        if ((this.level || 1) > MAX_PLAYER_LEVEL) {
            this.level = MAX_PLAYER_LEVEL
        }

        if ((this.level || 1) >= MAX_PLAYER_LEVEL) {
            if ((this.xp || 0) !== 0) this.xp = 0
            return
        }

        if ((this.xp || 0) < xpForLevel(this.level || 1)) return

        const levelBefore = this.level || 1 // 🏅 نحفظ المستوى قبل الترقية عشان الإشعار يعرف المستويات الفاصلة

        const message = await levelHooks.handler(this)

        if (message) {
            this.$locals.levelUpMessage = message
            this.$locals.levelUpFrom = levelBefore
        }

    } catch (err) {
        console.log('Level-up pre-save error:', err)
    }
})

PlayerSchema.post('save', function (doc) {

    try {
        if (missionHooks.notifier) missionHooks.notifier(doc)
    } catch (err) { /* ما يوقف الحفظ */ }

    try {
        if (achHooks.sweeper) achHooks.sweeper(doc)
    } catch (err) { /* ما يوقف الحفظ */ }

    try {

        const message = doc.$locals && doc.$locals.levelUpMessage

        if (!message) return

        doc.$locals.levelUpMessage = null

        if (levelHooks.notifier) {
            Promise
                .resolve(levelHooks.notifier(doc, message))
                .catch(err => console.log('Level-up notify error:', err))
        }

    } catch (err) {
        console.log('Level-up post-save error:', err)
    }
})

// نفس تعريف الفهرس الذي ينشئه index.js (username_1 partial unique) — بدون تعارض
PlayerSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: 'string' } } })

// ⚡ بحث الخصوم القريبين بالـMMR (.قتال pvp) — استعلام مدى mmr بدون فهرس يمسح كل اللاعبين (مستنداتهم ثقيلة)
PlayerSchema.index({ mmr: -1 })
PlayerSchema.index({ 'duel.deckOk': 1, 'duel.rating': -1 })
PlayerSchema.index({ 'duel.pid': 1 }, { sparse: true })

// ⚡ حل هوية الرقم الحقيقي (resolveDmJid / الاستعلامات بـ $or على userId و phoneJid)
PlayerSchema.index({ phoneJid: 1 })

// ⚡ فهرس ترتيب الأرينا — بدونه كل فتح لصفحة تحدي ارينا يمسح كل مستندات اللاعبين (ثقيلة بسبب characters) ويسبب التأخير
PlayerSchema.index({ 'arena.points': -1 })

const PlayerModel = mongoose.model('Player', PlayerSchema)

PlayerModel.MAX_LEVEL = MAX_PLAYER_LEVEL
PlayerModel.xpForLevel = xpForLevel
PlayerModel.setLevelUpHandler = fn => { levelHooks.handler = fn }
PlayerModel.setLevelUpNotifier = fn => { levelHooks.notifier = fn }
PlayerModel.setMissionNotifier = fn => { missionHooks.notifier = fn }
PlayerModel.setAchievementSweeper = fn => { achHooks.sweeper = fn }

module.exports = PlayerModel
