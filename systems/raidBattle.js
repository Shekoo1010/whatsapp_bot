const Player =
require('../models/Player')

const Raid =
require('../models/Raid')

const kingdoms =
require('./raidKingdoms')

const raidAbilities =
require('./raidAbilities')

const {
    calculatePlayerDamage
} =
require('./raidUtils')

const {
    topReward,
    midReward,
    normalReward,
    rollTopSSS,
    coinsFor
} =
require('./raidRewards')

// =========================
// إعدادات الرايد
// =========================

const ATTACK_COOLDOWN =
30000

// =========================
// 🦊 مساعدة الوحش المركّب (كوراما / جوبي) — نفس منطق هجوم الزعيم (bossAttackSystem)
// الضرر الإضافي = ضرر الهجمة × (مجموع نسب إحصائيات الوحش في beasts.js ÷ 100)
// لكن بدل "كل 5 هجمات" صارت فرصة BEAST_CHANCE لكل هجوم، لمن مركّب كوراما أو جوبي.
// الأنميشن تلقائي في صفحة الرايد وتظهر للمهاجم فقط.
// =========================
const BEAST_CHANCE = 0.20
const BEAST_ICON = { kurama: '🔥', juubi: '🌑' }
function rollBeastAssist(player, damage){
    const id = player.equippedBeast
    if(!BEAST_ICON[id]) return null
    if(Math.random() >= BEAST_CHANCE) return null
    const b = require('./beasts').find(x => x.id === id)
    if(!b) return null
    const pct = (b.attack || 0) + (b.defense || 0) + (b.hp || 0) +
                (b.crit || 0) + (b.dodge || 0) + (b.reflect || 0)
    const extra = Math.floor(damage * (pct / 100))
    if(extra <= 0) return null
    return { id, name: b.name, icon: BEAST_ICON[id], damage: extra }
}

// =========================
// ثوابت مراحل الغضب وضربة الزعيم الحرجة
// =========================

const RAGE_PHASE_1 = 50
const RAGE_PHASE_2 = 20

// ضربة الزعيم الحرجة (bossCritRate) تضاعف الضرر بهالنسبة
const BOSS_CRIT_MULTIPLIER = 1.5

// 💚 سقف شفاء الزعيم: مجموع ما يستعيده الزعيم في الجولة الواحدة (باسف heal + قدرة ريسيون)
// لا يتجاوز هذه النسبة من الضرر الذي تلقّاه في نفس الضربة.
// قبل: كان يشفي نسبة من maxHp كاملة (مثلاً 10% = 135 مليون) فيتخطى ضرر أي لاعب ولا يموت أبداً.
// الآن: الزعيم دائماً يخسر صحة بشكل صافي، فيموت مهما كان باسفه.
const BOSS_HEAL_CAP_RATIO = 0.25

// الحد الأقصى لعدد أسماء المشاركين المعروضين في رسالة نتائج الغزو
const RESULT_LIST_MAX = 60

// عدد اللاعبين الذين تُحفظ جوائزهم بالتوازي (كل لاعب مستند مستقل)
const REWARD_BATCH = 10

// حقول لا تُقرأ ولا تُكتب في مسار الجوائز (استثناؤها آمن: الحفظ يكتب الحقول المعدّلة فقط)
const REWARD_EXCLUDE = '-giftInbox -giftLog -rewardLog -galleryLikes'

// =========================
// الشخصية الحية الحالية
// =========================

function getAliveCharacter(player){

    if(
        !player.characters ||
        !player.characters.length
    ){
        return null
    }

    for(
        const character
        of player.characters
    ){

        if(character.dead)
            continue

        if(
            character.currentHp ===
            undefined
        ){

            character.currentHp =
            character.power

        }

        if(
            character.currentHp > 0
        ){

            return character

        }

    }

    return null

}

// =========================
// هل اللاعب انتهى؟
// =========================

function isPlayerDead(player){

    return !getAliveCharacter(
        player
    )

}

// =========================
// إعادة الشخصيات للحياة
// =========================

function resetCharacters(player){

    if(
        !player.characters
    ) return

    for(
        const character
        of player.characters
    ){

        character.dead = false

        character.currentHp =
        character.power

    }

    // إعادة البونصات للوضع الطبيعي
    player.damageBonus = 0
    player.defenseBonus = 0
    player.critRateBonus = 0
    player.critDamageBonus = 0
    player.dodgeBonus = 0

}

// =========================
// مرحلة غضب البوس
// =========================

function getBossPhase(raid){

    const percent =
    (
        raid.hp /
        raid.maxHp
    ) * 100

    // =====================
    // passive: berserk
    // الزعيم يدخل مراحل الغضب أبكر من العادي
    // =====================

    let phase1Threshold =
        RAGE_PHASE_1

    let phase2Threshold =
        RAGE_PHASE_2

    if(
        raid.passive ===
        'berserk'
    ){

        const boost =
            (raid.passiveValue || 0) /
            100

        phase1Threshold =
        Math.min(
            90,
            RAGE_PHASE_1 *
            (1 + boost)
        )

        phase2Threshold =
        Math.min(
            phase1Threshold - 5,
            RAGE_PHASE_2 *
            (1 + boost)
        )

    }

    if(
        percent <=
        phase2Threshold
    ){

        return 3

    }

    if(
        percent <=
        phase1Threshold
    ){

        return 2

    }

    return 1

}

// =========================
// ترتيب أعلى الضرر
// =========================

// damageMap قد يكون Map (في الموديل القديم) أو كائن عادي (Mixed)
// هذه الدوال تتعامل مع الحالتين حتى لا يضيع ضرر اللاعبين
function damageEntriesOf(raid){

    const m = raid && raid.damageMap

    if(!m) return []

    if(m instanceof Map){
        return [...m.entries()]
    }

    return Object.entries(m)

}

function addDamageTo(raid, userId, damage){

    if(
        raid.damageMap instanceof Map
    ){

        raid.damageMap.set(
            userId,
            (raid.damageMap.get(userId) || 0) + damage
        )

    }else{

        if(!raid.damageMap) raid.damageMap = {}

        raid.damageMap[userId] =
        (raid.damageMap[userId] || 0) + damage

    }

    raid.markModified('damageMap')

}

function getRanking(raid){

    return damageEntriesOf(raid)
    .sort(
        (a,b)=>
        b[1]-a[1]
    )

}
// =========================
// هجوم الزعيم
// =========================

function bossAttack(
    raid,
    player,
    healBudget = Infinity
){

    const character =
        getAliveCharacter(player)

    if(!character){

        return{

            playerDead:true,

            damage:0,

            text:
"☠️ جميع شخصياتك سقطت."

        }

    }

    // =====================
    // المرحلة الحالية
    // =====================

    const phase =
        getBossPhase(raid)

    let damage =
        raid.bossAttack

    if(phase === 2){

        damage =
        Math.floor(
            damage * 1.35
        )

    }

    else if(phase === 3){

        damage =
        Math.floor(
            damage * 1.8
        )

    }

    let battleText = ''

    // =====================
    // bossCritRate — فرصة ضربة حرجة من الزعيم
    // =====================

    const bossCritRate =
        raid.bossCritRate || 0

    if(
        Math.random()*100 <=
        bossCritRate
    ){

        damage =
        Math.floor(
            damage *
            BOSS_CRIT_MULTIPLIER
        )

        battleText +=

`💢 ضربة حرجة من
${raid.bossName}!

`

    }

    // =====================
    // passive: rage
    // كل ما نزلت صحة الزعيم، يزيد ضرره تدريجياً
    // (مستقل عن مراحل الغضب الثابتة)
    // =====================

    if(
        raid.passive ===
        'rage'
    ){

        const hpPercent =
        (
            raid.hp /
            raid.maxHp
        ) * 100

        const missingPercent =
            100 - hpPercent

        const rageBonus =
        (
            missingPercent / 100
        ) *
        (
            (raid.passiveValue || 0) /
            100
        )

        damage =
        Math.floor(
            damage *
            (1 + rageBonus)
        )

    }

    // =====================
    // passive: lightning
    // فرصة صاعقة إضافية تزيد الضرر
    // =====================

    if(
        raid.passive ===
        'lightning' &&
        Math.random()*100 <=
        (raid.passiveValue || 0)
    ){

        damage =
        Math.floor(
            damage * 1.3
        )

        battleText +=

`⚡ صاعقة برق إضافية
ضربتك بقوة!

`

    }

    // =====================
    // passive: summon
    // أعوان الزعيم يشاركون بالهجوم كل جولة
    // =====================

    if(
        raid.passive ===
        'summon'
    ){

        const summonDamage =
        Math.floor(
            raid.bossAttack *
            0.1 *
            (raid.passiveValue || 0)
        )

        if(summonDamage > 0){

            damage +=
            summonDamage

            battleText +=

`👥 استدعى
${raid.bossName}

أعوانه لمهاجمتك أيضاً!

`

        }

    }

    // =====================
    // قدرة المملكة
    // =====================

    const kingdom =
        kingdoms.find(
            k =>
            k.name ===
            raid.kingdom
        )

    // =====================
    // قدرة البوس الخاصة
    // تُختار عشوائياً من قائمة قدرات مملكته (kingdom.abilities)
    // ثم تُبحث بالاسم داخل raidAbilities
    // =====================

    if(
        kingdom &&
        kingdom.abilities &&
        kingdom.abilities.length
    ){

        const abilityName =
            kingdom.abilities[
                Math.floor(
                    Math.random() *
                    kingdom.abilities.length
                )
            ]

        const skill =
            raidAbilities[
                abilityName
            ]

        if(
            skill &&
            Math.random()*100 <=
            skill.chance
        ){

            // ليس لكل قدرة damageMultiplier (مثل ريسيون)،
            // وضربه بـ undefined كان يجعل الضرر NaN
            if(skill.damageMultiplier > 0){

                damage =
                Math.floor(
                    damage *
                    skill.damageMultiplier
                )

            }

            // قدرة الشفاء: البوس يستعيد جزءاً من صحته
            // (بسقف: لا يتجاوز ما تبقّى من ميزانية الشفاء لهذه الضربة — انظر BOSS_HEAL_CAP_RATIO)
            let abilityHealed = 0

            if(skill.healBoss > 0){

                abilityHealed =
                Math.max(
                    0,
                    Math.min(
                        Math.floor(
                            raid.maxHp *
                            skill.healBoss
                        ),
                        healBudget,
                        raid.maxHp - raid.hp
                    )
                )

                raid.hp += abilityHealed

            }

            // قدرة شفاء لم تشفِ شيئاً (الميزانية صفر) لا نعرض رسالتها
            if(!(skill.healBoss > 0 && abilityHealed <= 0 && !(skill.damageMultiplier > 0))){

                battleText +=

`${skill.message}

`

            }

        }

    }

    // =====================
    // دودج
    // =====================

    const dodgeChance =

        (player.dodge || 0)+

        (player.dodgeBonus || 0)

    if(
        Math.random()*100 <=
        dodgeChance
    ){

        return{

            playerDead:false,

            dodged:true,

            damage:0,

            current:character,

            text:

`${battleText}
🌀

${character.name}

تفادى الهجوم بنجاح.`

        }

    }

    // =====================
    // الدرع
    // =====================

    if(
        player.shield > 0
    ){

        const absorbed =
        Math.min(
            damage,
            player.shield
        )

        player.shield -=
        absorbed

        damage -=
        absorbed

        battleText +=

`🛡️ امتص الدرع

${absorbed.toLocaleString()}

ضرر

`

    }

    // =====================
    // الدفاع
    // =====================

    damage -=

    (player.defense||0)

    +

    (player.defenseBonus||0)

    if(
        damage < 1
    ){

        damage = 1

    }

    // =====================
    // passive: burn / poison
    // ضرر مستمر كل جولة، يتجاوز الدرع والدفاع
    // (لا يُحتسب إذا تفادى اللاعب الهجوم أصلاً)
    // =====================

    if(
        raid.passive === 'burn' ||
        raid.passive === 'poison'
    ){

        const dotDamage =
        Math.floor(
            character.power *
            (raid.passiveValue || 0) /
            100
        )

        if(dotDamage > 0){

            damage +=
            dotDamage

            const dotIcon =
                raid.passive === 'burn'
                ? '🔥'
                : '☠️'

            const dotLabel =
                raid.passive === 'burn'
                ? 'الحريق المستمر'
                : 'السم المستمر'

            battleText +=

`${dotIcon} ${dotLabel}
يلحق بك ضرر إضافي
${dotDamage.toLocaleString()}

`

        }

    }

    character.currentHp -=
    damage
      // =====================
    // الشخصية ماتت
    // =====================

    if(
        character.currentHp <= 0
    ){

        character.currentHp = 0

        character.dead = true

        const nextCharacter =
            getAliveCharacter(
                player
            )

        // =====================
        // يوجد شخصية أخرى
        // =====================

        if(nextCharacter){

            return{

                playerDead:false,

                damage,

                current:
                nextCharacter,

                text:

`${battleText}
╔══════『 💀 سقوط مقاتل 』══════╗

⚔️ الزعيم

${raid.bossName}

ألحق

💥 ${damage.toLocaleString()}

ضرر

━━━━━━━━━━━━━━━━━━

❌ تم القضاء على

👤 ${character.name}

━━━━━━━━━━━━━━━━━━

⚔️ دخل أرض المعركة

👤 ${nextCharacter.name}

❤️ HP

${nextCharacter.currentHp.toLocaleString()}

╚══════════════════════╝`

            }

        }

        // =====================
        // جميع الشخصيات ماتت
        // =====================

        return{

            playerDead:true,

            damage,

            current:null,

            text:

`${battleText}
╔══════『 ☠️ الهزيمة 』══════╗

💀

سقطت جميع شخصياتك

━━━━━━━━━━━━━━━━━━

🏴 انتهت مشاركتك

في هذا الغزو

💔 حاول مجدداً

في الغزو القادم

╚══════════════════════╝`

        }

    }

    // =====================
    // الشخصية بقيت حية
    // =====================

    return{

        playerDead:false,

        damage,

        current:character,

        text:

`${battleText}
╔══════『 ⚔️ هجوم الزعيم 』══════╗

👹

${raid.bossName}

━━━━━━━━━━━━━━━━━━

💥 الضرر

${damage.toLocaleString()}

━━━━━━━━━━━━━━━━━━

👤

${character.name}

❤️ المتبقي

${character.currentHp.toLocaleString()} HP

╚══════════════════════╝`

    }

}
// =========================
// هجوم اللاعب
// =========================

async function attackRaid({

    sock,
    jid,
    userId,
    preload

}){

    // ⚡ preload (اختياري): { raid, player } محمّلان مسبقاً من الموقع بنفس الاستعلامين
    // — بدون preload (أمر الشات) السلوك نفسه حرفياً، لكن الاستعلامان يشتغلان بالتوازي بدل واحد بعد الآخر
    // (ومن غير الحقول الثقيلة التي لا يلمسها الهجوم، مثل مسار الموقع تماماً).
    const [raid, player] = await Promise.all([
        (preload && preload.raid) ||
        Raid.findOne({

            active:true

        }),
        (preload && preload.player) ||
        Player.findOne({

            userId

        }).select(REWARD_EXCLUDE)
    ])

    if(!raid){

        return sock.sendMessage(

            jid,

            {

text:

`❌ لا يوجد أي غزو نشط حالياً.

استخدم

.رايد

لمعرفة موعد الغزو القادم.`

            }

        )

    }

    if(!player){

        return sock.sendMessage(

            jid,

            {

                text:
"❌ لا يوجد حساب."

            }

        )

    }
// =====================
// تفعيل الباسف للشخصيات
// =====================

    // =====================
    // جميع الشخصيات ماتت
    // =====================

    if(

        isPlayerDead(player)

    ){

        return sock.sendMessage(

            jid,

            {

text:

`☠️ جميع شخصياتك سقطت.

لا يمكنك المشاركة

حتى ينتهي الرايد.`

            }

        )

    }

    // =====================
    // كولداون
    // =====================

    const now = Date.now()

    if(

        player.lastRaidAttack &&

        now -

        player.lastRaidAttack

        < ATTACK_COOLDOWN

    ){

        const remain =

        Math.ceil(

            (

                ATTACK_COOLDOWN -

                (

                    now -

                    player.lastRaidAttack

                )

            ) / 1000

        )

        return sock.sendMessage(

            jid,

            {

text:

`⏳ انتظر

${remain}

ثانية

ثم هاجم مرة أخرى.`

            }

        )

    }

    player.lastRaidAttack = now

    // صحة الزعيم لحظة قراءة المستند — نحتاجها لحفظ التغيير ذرّياً (انظر ⚛️ أسفل)
    const hpAtLoad = raid.hp

    // =====================
    // حساب ضرر اللاعب
    // =====================

    const battle =

    calculatePlayerDamage(

        player

    )

    let damage =
    battle.damage

    // 📖 بونص كتاب المجموعة: هجوم في الرايد (Hunter x Hunter / Resident Evil)
    try { damage = Math.floor(damage * require('./siteCodexBook').bonusMult(player.userId, 'raid')) } catch (e) {}

    let abilityText =
    battle.abilityText

    let passiveText = ""

    // 🦊 مساعدة الوحش المركّب: بنسبة BEAST_CHANCE لمن مركّب كوراما/جوبي
    const beastAssist = rollBeastAssist(player, damage)
    if(beastAssist){
        damage += beastAssist.damage
        abilityText = (abilityText ? abilityText + '\n\n' : '') +
            `${beastAssist.icon} ${beastAssist.name} هجم معك +${beastAssist.damage.toLocaleString()} ضرر`
    }

    // =====================
    // passive: shield
    // يمتص الزعيم نسبة من ضررك
    // =====================

    if(
        raid.passive ===
        'shield'
    ){

        const absorbed =
        Math.floor(
            damage *
            (raid.passiveValue || 0) /
            100
        )

        if(absorbed > 0){

            damage -=
            absorbed

            if(damage < 1){

                damage = 1

            }

            passiveText +=

`🛡️ درع
${raid.bossName}

امتص
${absorbed.toLocaleString()}

من ضررك

`

        }

    }

    // =====================
    // passive: counter
    // يرد الزعيم نسبة من ضررك على شخصيتك مباشرة
    // =====================

    if(
        raid.passive ===
        'counter'
    ){

        const activeCharacter =
            getAliveCharacter(
                player
            )

        if(activeCharacter){

            const reflected =
            Math.floor(
                damage *
                (raid.passiveValue || 0) /
                100
            )

            if(reflected > 0){

                activeCharacter.currentHp -=
                reflected

                if(
                    activeCharacter.currentHp <= 0
                ){

                    activeCharacter.currentHp = 0
                    activeCharacter.dead = true

                }

                passiveText +=

`🔁
${raid.bossName}

رد عليك
${reflected.toLocaleString()}

ضرر مرتد

`

            }

        }

    }

    // =====================
    // مرحلة البوس
    // =====================

    const phase =

    getBossPhase(

        raid

    )

    let phaseText = ""

    if(

        phase === 2 &&

        !raid.phase2

    ){

        raid.phase2 = true

        phaseText =

`🔥════════════════════

😡 دخل الزعيم

مرحلة الغضب

━━━━━━━━━━━━━━

زاد ضرره بنسبة

35%

════════════════════🔥`

    }

    if(

        phase === 3 &&

        !raid.phase3

    ){

        raid.phase3 = true

        phaseText =

`☠️════════════════════

👹 الزعيم

فقد السيطرة

━━━━━━━━━━━━━━

دخل المرحلة الأخيرة

وزاد ضرره بشكل هائل

════════════════════☠️`

    }

    raid.hp -= damage

if (raid.hp <= 0) {

    raid.hp = 0

}

// =====================
// passive: heal
// يشفي الزعيم نفسه كل جولة طالما بقي حياً
// ⚠️ بسقف: لا يشفي أكثر من BOSS_HEAL_CAP_RATIO من ضررك في نفس الضربة،
// وإلا كان يستعيد (نسبة من maxHp كاملة) أكثر من ضرر أي لاعب فلا يموت أبداً.
// =====================

// ميزانية الشفاء لهذه الضربة (يتشاركها الباسف وقدرة ريسيون)
let healBudget =
    Math.floor(
        damage *
        BOSS_HEAL_CAP_RATIO
    )

if(
    raid.passive === 'heal' &&
    raid.hp > 0
){

    const healAmount =
    Math.max(
        0,
        Math.min(
            Math.floor(
                raid.maxHp *
                (raid.passiveValue || 0) /
                100
            ),
            healBudget,
            raid.maxHp - raid.hp
        )
    )

    if(healAmount > 0){

        raid.hp += healAmount

        healBudget -= healAmount

        passiveText +=

`💚
${raid.bossName}

استعاد
${healAmount.toLocaleString()}

من صحته

`

    }

}

// =====================
// حفظ الضرر
// (damageMap حقل من نوع كائن حر (Mixed) داخل الموديل،
//  والتعديل المباشر على خصائصه الفرعية لا يُكتشف تلقائياً
//  من طرف Mongoose، لذلك يجب استدعاء markModified حتى
//  يتم حفظ ضرر كل لاعب فعلياً ولا يُفقد عند أول قراءة جديدة
//  للرايد من قِبل لاعب آخر — وهذا هو سبب ظهور "آخر ضرر فقط")
// =====================

addDamageTo(raid, userId, damage)

raid.totalDamage =
(
    raid.totalDamage || 0
) + damage

// =====================
// إذا مات الزعيم
// لا يهاجم اللاعب
// =====================

let bossResult = {

    text: "🏆 تم القضاء على الزعيم!",

    damage: 0,

    playerDead: false

}

if (raid.hp > 0) {

    bossResult = bossAttack(
        raid,
        player,
        healBudget
    )

}


    // =====================
    // نسبة الصحة
    // =====================

    const hpPercent =
    Math.floor(

        (
            raid.hp /
            raid.maxHp
        ) * 100

    )

    const barLength = 20

const filled = Math.round(
    (hpPercent / 100) * barLength
)

const hpBar =
    "█".repeat(filled) +
    "░".repeat(barLength - filled)

// =====================
// رسالة القتال
// =====================

await sock.sendMessage(

    jid,

    {


text:

`🏰 ═════〔 غــزو المملكة 〕═════ 🏰

⚔️ المهاجم

👤 @${userId.split("@")[0]}

━━━━━━━━━━━━━━━━━━

👹 الزعيم

${raid.bossName}

🏰 المملكة

${raid.kingdom}

━━━━━━━━━━━━━━━━━━

${phaseText}

${passiveText}

${abilityText || "⚔️ هجوم عادي"}

${battle.crit ? "🔥 ضربة حرجة" : ""}

━━━━━━━━━━━━━━━━━━

💥 الضرر

${damage.toLocaleString()}

━━━━━━━━━━━━━━━━━━

❤️ صحة الزعيم

${hpBar}

${hpPercent}%

${raid.hp.toLocaleString()} / ${raid.maxHp.toLocaleString()}

━━━━━━━━━━━━━━━━━━

${bossResult.text}`,

mentions:[
userId
]

        }

    )

// =====================
// ⚛️ حفظ صحة الزعيم ذرّياً (إصلاح: رجوع دم الزعيم / عدم موته)
//
// المشكلة: كل لاعب يقرأ مستند الرايد كاملاً ثم يحفظ hp كقيمة مطلقة. لو ضرب لاعبان معاً
// (أو ضرب لاعب أثناء توزيع جوائز القتل الطويل) يكتب الأخير قيمته القديمة فوق الجديدة، فتضيع
// ضربات ويرجع دم الزعيم (وقد يُحيا بعد موته بقيمة قديمة).
// الحل: نطبّق «التغيير» فقط ($inc) على المستند الحالي في القاعدة بشرط أن الرايد ما زال active،
// ونحذف hp من الحفظ العادي. ومن يوصل بالصحة إلى 0 يحجز القتل (active=false) بعملية ذرّية،
// فلا تُوزَّع الجوائز مرتين ولا يستطيع أحد ضرب الزعيم بعد موته.
// =====================

let killClaimed = false   // هل أنا من قتل الزعيم فعلياً ويحق لي توزيع الجوائز؟
let raidAlreadyEnded = false
let atomicFailed = false

try {

    const delta = raid.hp - hpAtLoad

    const after = await Raid.findOneAndUpdate(
        { _id: raid._id, active: true },
        { $inc: { hp: delta } },
        { new: true, projection: { hp: 1, maxHp: 1 } }
    ).lean()

    if (!after) {

        // الرايد انتهى (قُتل الزعيم أو انتهى الوقت) أثناء ضربتي — ما أحيي شيئاً ولا أوزع جوائز
        raidAlreadyEnded = true

    } else {

        let realHp = Number(after.hp) || 0
        const max = Number(after.maxHp) || 0

        // سقف/أرضية للصحة (الشفاء لا يتجاوز maxHp، والضرر لا يقلّ عن 0)
        if (max > 0 && realHp > max) {
            await Raid.updateOne({ _id: raid._id, active: true, hp: { $gt: max } }, { $set: { hp: max } })
            realHp = max
        }

        if (realHp <= 0) {

            realHp = 0

            // حجز القتل: أول من ينجح بتحويل active إلى false هو من يوزع الجوائز
            const claim = await Raid.updateOne(
                { _id: raid._id, active: true, hp: { $lte: 0 } },
                { $set: { active: false, hp: 0 } }
            )

            killClaimed = !!(claim && claim.modifiedCount === 1)

        }

        raid.hp = realHp

    }

} catch (atomicErr) {

    // أي خلل بالطريقة الذرّية: نرجع للسلوك القديم حرفياً (حفظ عادي) حتى ما يتعطل الهجوم
    console.log('Raid atomic hp error (fallback to save):', atomicErr && atomicErr.message)

    atomicFailed = true

    raid.markModified('hp')

    killClaimed = raid.hp <= 0

}

// hp تمّ حفظها أعلاه ذرّياً — نمنع الحفظ العادي من كتابتها (وإلا لكتب قيمة قديمة فوق الذرّية)
if (!atomicFailed) {
    try { raid.unmarkModified('hp') } catch (e) {}
}

// =====================
// إزالة البونصات المؤقتة
// =====================
// ⚡ من الموقع (preload): نحفظ الغارة واللاعب بالتوازي — مستندان مستقلان.
// لو فشل أحدهما نرمي نفس الخطأ ونسجّل أي واحد فشل ونجح (تشخيص)، لأن النجاح الجزئي ممكن نظرياً.
// من الشات (بدون preload): نفس النتيجة (الغارة ثم اللاعب) لكن بالتوازي أيضاً.
player.damageBonus = 0
player.defenseBonus = 0
player.critRateBonus = 0
player.critDamageBonus = 0
player.dodgeBonus = 0

// characters من نوع Array عام في الموديل، والتعديل المباشر
// على currentHp / dead داخل عناصره لا يُكتشف تلقائياً من Mongoose
// (نفس سبب مشكلة damageMap أعلاه) لذلك نستخدم markModified هنا أيضاً
player.markModified('characters')

// الرايد الذي انتهى (active=false) لا نكتب عليه ضرر/مراحل هذه الضربة المتأخرة
const [rRes, pRes] = await Promise.allSettled([
    raidAlreadyEnded ? Promise.resolve() : raid.save(),
    player.save()
])

if(rRes.status === 'rejected' || pRes.status === 'rejected'){
    console.error('raid parallel save failed — raid:', rRes.status, 'player:', pRes.status,
        (rRes.reason && rRes.reason.message) || '', (pRes.reason && pRes.reason.message) || '')
    throw (rRes.status === 'rejected' ? rRes.reason : pRes.reason)
}

    // =====================
    // انتهاء الرايد
    // =====================

    if (killClaimed) {

        const result = await finishRaid({ sock, jid, userId, raid })

        return result

    }

}

// =========================
// 🏆 إنهاء الرايد وتوزيع الجوائز
// السرعة: بدل لاعب بعد لاعب (قراءة + حفظ + إرسال رسالة لكل واحد) صار:
//   • حساب جائزة كل لاعب ثم حفظها بدفعات متوازية (كل لاعب مستند مستقل)
//   • رسالة واحدة فقط بأسماء الفائزين والجوائز (مثل نتائج الزعيم العالمي) بدل رسالة لكل لاعب
// المنطق نفسه: نفس النسب، نفس الجوائز، نفس الترتيب، نفس إعادة الإحياء.
// يرجع { killed:true, rewards:[...] } وتستعمله صفحة الموقع مباشرة بدل تحليل نص الرسائل.
// =========================

async function finishRaid({ sock, jid, userId, raid }){

    raid.active = false

    // ترتيب الضرر: ندمج ما في الذاكرة مع آخر نسخة بالقاعدة (ضربات لاعبين آخرين حُفظت أثناء ضربتي)
    // نأخذ الأكبر لكل لاعب (الضرر يزيد فقط)
    let ranking = getRanking(raid)

    try {

        const fresh = await Raid.findById(raid._id).select('damageMap').lean()

        if(fresh && fresh.damageMap){

            const merged = new Map(ranking)

            for(const [k, v] of Object.entries(fresh.damageMap)){

                const n = Number(v) || 0

                if(n > (merged.get(k) || 0)){
                    merged.set(k, n)
                }

            }

            ranking = [...merged.entries()].sort((a, b) => b[1] - a[1])

        }

    } catch (e) { /* نكتفي بترتيب الذاكرة */ }

    // رسالة «تحرير المملكة» تنطلق فوراً بالتوازي مع حساب الجوائز (لا تنتظر القاعدة)
    const freedMsg = Promise.resolve().then(() => sock.sendMessage(jid, {

text:

`🎉 ═════〔 تم تحرير المملكة 〕═════ 🎉

🏰 المملكة

${raid.kingdom}

👹 الزعيم

${raid.bossName}

تمت هزيمته بنجاح!

━━━━━━━━━━━━━━━━━━

🏆 يتم الآن احتساب الجوائز...

🎁 يرجى الانتظار...`

    })).catch(e => console.log('Raid freed message error:', e && e.message))

    // 🎲 رمية واحدة مشتركة: لو نجحت يأخذ الثلاثة الأوائل شخصية SSS
    const topSSSHit = rollTopSSS()

    const rows = new Array(ranking.length).fill(null)

    const grantOne = async (i) => {

        const [
            targetId,
            totalDamage
        ] = ranking[i]

        // أي خطأ في توزيع جائزة لاعب واحد (مثلاً حساب تالف)
        // لا يجب أن يوقف توزيع بقية الجوائز على باقي المشاركين
        try {

            const targetPlayer =
                await Player.findOne({

                    userId: targetId

                }).select(REWARD_EXCLUDE)

            if (!targetPlayer)
                return

            let reward

            if (i < 3) {

                reward =
                    topReward(

                        i + 1,

                        raid.anime,

                        raid.rewardMultiplier,

                        topSSSHit

                    )

            }

            else if (i < 6) {

                reward =
                    midReward(
                        i + 1,
                        raid.rewardMultiplier
                    )

            }

            else {

                reward =
                    normalReward(
                        raid.rewardMultiplier
                    )

            }

            // =====================
            // فلوس
            // =====================

            targetPlayer.money +=
                reward.money

            // 🪙 عملات الرايد (متجر الرايد)
            reward.coins = coinsFor(i + 1)
            targetPlayer.raidCoins =
                (targetPlayer.raidCoins || 0) + reward.coins

            // =====================
            // الصناديق
            // =====================

            if (!targetPlayer.boxes) {

                targetPlayer.boxes = {}

            }

            if (reward.boxes) {

                targetPlayer.boxes.sss_chance =
                    (targetPlayer.boxes.sss_chance || 0) +
                    (reward.boxes.sss_chance || 0)

                targetPlayer.boxes.sss_high =
                    (targetPlayer.boxes.sss_high || 0) +
                    (reward.boxes.sss_high || 0)

                targetPlayer.boxes.legendary =
                    (targetPlayer.boxes.legendary || 0) +
                    (reward.boxes.legendary || 0)

            }

            // =====================
            // شخصية SSS
            // =====================

            if (reward.character) {

                targetPlayer.characters.push({

                    ...reward.character,

                    originalPower:
                        reward.character.power,

                    evolutionLevel: 0,

                    urAbilities: [],

                    currentHp:
                        reward.character.power,

                    dead: false

                })

            }

            // =====================
            // إعادة الشخصيات للحياة
            // =====================

            resetCharacters(
                targetPlayer
            )

            targetPlayer.markModified('characters')
            targetPlayer.markModified('boxes')

            await targetPlayer.save()

            // 📖 شخصية SSS من جائزة الرايد تفتح مكانها بكتاب المجموعة (نفس تسجيل السحب)
            if (reward.character && reward.character.rarity === 'SSS') {
                try { await require('./siteCodexBook').recordPull(targetId, reward.character) } catch (e) { /* الكتاب ما يكسر الجوائز */ }
            }

            // 🎁 سجل الجوائز بالموقع
            try {
                const _rl = [`💰 ${Number(reward.money || 0).toLocaleString('en')} مال`, `🪙 ${reward.coins} عملة رايد`]
                if (reward.boxes && reward.boxes.sss_chance) _rl.push(`📦 ${reward.boxes.sss_chance} × SSS Chance`)
                if (reward.boxes && reward.boxes.sss_high) _rl.push(`📦 ${reward.boxes.sss_high} × SSS High`)
                if (reward.boxes && reward.boxes.legendary) _rl.push(`📦 ${reward.boxes.legendary} × صندوق أسطوري`)
                if (reward.character) _rl.push(`🎴 ${reward.character.name}`)
                require('./rewardLog').logReward(targetId, {
                    src: `الرايد — ${i < 3 ? 'المركز ' + ['الأول', 'الثاني', 'الثالث'][i] : 'مشارك'}`,
                    icon: ['🥇', '🥈', '🥉'][i] || '🎖️',
                    lines: _rl
                })
            } catch (e) { /* السجل ما يكسر الجوائز */ }

            rows[i] = {

                rank: i + 1,
                id: targetId,
                num: String(targetId).split('@')[0],
                name: String(targetPlayer.name || targetPlayer.username || '').trim(),
                dmg: totalDamage,
                money: reward.money,
                coins: reward.coins,
                character: reward.character ? String(reward.character.name || '') : '',
                characterRarity: reward.character ? reward.character.rarity : '',
                chance: (reward.boxes && reward.boxes.sss_chance) || 0,
                high: (reward.boxes && reward.boxes.sss_high) || 0,
                legendary: (reward.boxes && reward.boxes.legendary) || 0

            }

        } catch (rewardErr) {

            console.log(
                "Raid Reward Error for",
                targetId,
                ":",
                rewardErr
            )

        }

    }

    // ⚡ دفعات متوازية صغيرة (كل لاعب مستند مستقل، والهوكات آمنة)
    for (let s = 0; s < ranking.length; s += REWARD_BATCH) {

        const batch = []

        for (let i = s; i < Math.min(s + REWARD_BATCH, ranking.length); i++) {
            batch.push(grantOne(i))
        }

        await Promise.all(batch)

    }

    const winners = rows.filter(Boolean)

    // =====================
    // 📢 رسالة واحدة: أسماء الفائزين والجوائز (مثل نتائج الزعيم العالمي)
    // =====================

    try {

        await freedMsg

        const tag = r => '@' + r.num

        const medal = ['🥇', '🥈', '🥉']

        const rewardLines = r => {

            const L = [`💰 ${Number(r.money || 0).toLocaleString()} مال`, `🪙 ${r.coins} عملة رايد`]

            if (r.character) L.push(`🌟 ${r.character} ⭐ ${r.characterRarity === 'SSS' ? 'SSS' : 'أسطوري'}`)
            if (r.chance) L.push(`🎁 SSS Chance ×${r.chance}`)
            if (r.high) L.push(`🎁 SSS High ×${r.high}`)
            if (r.legendary) L.push(`🎁 صندوق أسطوري ×${r.legendary}`)

            return L.join('\n')

        }

        let body = ''

        // الثلاثة الأوائل
        winners.filter(r => r.rank <= 3).forEach(r => {

            body +=
`${medal[r.rank - 1]} ═══ المركز ${['الأول', 'الثاني', 'الثالث'][r.rank - 1]} ═══

👑 ${tag(r)}

${rewardLines(r)}

💥 إجمالي الضرر: ${Number(r.dmg || 0).toLocaleString()}

━━━━━━━━━━━━━━━━━━

`

        })

        // المراكز 4 إلى 6
        const mids = winners.filter(r => r.rank >= 4 && r.rank <= 6)

        if (mids.length) {

            mids.forEach(r => {

                body +=
`🏅 المركز ${r.rank}

⚔️ ${tag(r)}

${rewardLines(r)}

💥 إجمالي الضرر: ${Number(r.dmg || 0).toLocaleString()}

━━━━━━━━━━━━━━━━━━

`

            })

        }

        // بقية المشاركين (جوائزهم مختلفة قليلاً لكل واحد: فلوس + صندوق أسطوري)
        const rest = winners.filter(r => r.rank > 6)

        if (rest.length) {

            body += `🎖️ ═══ بقية المشاركين (${rest.length}) ═══\n\n`

            rest.slice(0, RESULT_LIST_MAX).forEach(r => {

                body += `${r.rank}- ${tag(r)}\n💰 ${Number(r.money || 0).toLocaleString()} · 🪙 ${r.coins}${r.legendary ? ` · 🎁 أسطوري ×${r.legendary}` : ''}${r.chance ? ` · SSS Chance ×${r.chance}` : ''}${r.high ? ` · SSS High ×${r.high}` : ''}\n💥 ${Number(r.dmg || 0).toLocaleString()}\n\n`

            })

            if (rest.length > RESULT_LIST_MAX) {
                body += `… و ${rest.length - RESULT_LIST_MAX} مشارك آخرين حصلوا على جوائزهم\n\n`
            }

            body += `━━━━━━━━━━━━━━━━━━\n\n`

        }

        const listed = winners.slice(0, 6 + RESULT_LIST_MAX)

        const mentions = [...new Set([...listed.map(r => r.id), userId].filter(Boolean))]

        if (winners.length) {

            await sock.sendMessage(jid, {

text:

`🏆 ═══════〔 نتائج الغزو العالمي 〕══════ 🏆

🏰 ${raid.kingdom}
👹 ${raid.bossName}

━━━━━━━━━━━━━━━━━━

${body}☠️ ═══ الضربة القاضية ═══

@${String(userId).split('@')[0]}

━━━━━━━━━━━━━━━━━━

🎉 تم توزيع جميع الجوائز بنجاح

🌍 الزعيم سقط! استعدوا للغزو القادم!`,

mentions

            })

        }

    } catch (e) {

        console.log('Raid results message error:', e && e.message)

    }

    raid.active = false

    raid.phase2 = false
    raid.phase3 = false

    raid.totalDamage = 0
    raid.damageMap = {}

    raid.hp = 0
    raid.maxHp = 0

    raid.endedAt = Date.now()

    raid.markModified('damageMap')

    await raid.save()

    // ♻️ نهاية الزعيم: أحيِ شخصيات الجميع (مشاركين وغير مشاركين) بعملية واحدة
    try { await require('./raidManager').resetAllRaidCharacters() } catch (e) { console.log('Raid end reset error:', e && e.message) }

    return { killed: true, rewards: winners }

}
// =========================
// هل يوجد رايد؟
// =========================

async function isRaidRunning(){

    return await Raid.findOne({

        active:true

    })

}

// =========================
// معلومات الرايد
// =========================

async function getRaidInfo(){

    return await Raid.findOne({

        active:true

    })

}

// =========================
// EXPORTS
// =========================

module.exports = {

    ATTACK_COOLDOWN,

    attackRaid,

    isRaidRunning,

    getRaidInfo

}
