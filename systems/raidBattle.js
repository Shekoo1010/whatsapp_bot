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
    player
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
            if(skill.healBoss > 0){

                raid.hp =
                Math.min(
                    raid.maxHp,
                    raid.hp +
                    Math.floor(
                        raid.maxHp *
                        skill.healBoss
                    )
                )

            }

            battleText +=

`${skill.message}

`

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
    // — بدون preload (أمر الشات) السلوك نفسه حرفياً: نقرأهما هنا.
    const raid =
    (preload && preload.raid) ||
    await Raid.findOne({

        active:true

    })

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

    const player =
    (preload && preload.player) ||
    await Player.findOne({

        userId

    })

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
// =====================

if(
    raid.passive === 'heal' &&
    raid.hp > 0
){

    const healAmount =
    Math.floor(
        raid.maxHp *
        (raid.passiveValue || 0) /
        100
    )

    if(healAmount > 0){

        raid.hp =
        Math.min(
            raid.maxHp,
            raid.hp + healAmount
        )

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
        player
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
// إزالة البونصات المؤقتة
// =====================
// ⚡ من الموقع (preload): نحفظ الغارة واللاعب بالتوازي — مستندان مستقلان.
// لو فشل أحدهما نرمي نفس الخطأ ونسجّل أي واحد فشل ونجح (تشخيص)، لأن النجاح الجزئي ممكن نظرياً.
// من الشات (بدون preload): الترتيب القديم حرفياً (الغارة ثم اللاعب).
if(!preload){
    await raid.save()
}
player.damageBonus = 0
player.defenseBonus = 0
player.critRateBonus = 0
player.critDamageBonus = 0
player.dodgeBonus = 0

// characters من نوع Array عام في الموديل، والتعديل المباشر
// على currentHp / dead داخل عناصره لا يُكتشف تلقائياً من Mongoose
// (نفس سبب مشكلة damageMap أعلاه) لذلك نستخدم markModified هنا أيضاً
player.markModified('characters')

if(preload){
    const [rRes, pRes] = await Promise.allSettled([raid.save(), player.save()])
    if(rRes.status === 'rejected' || pRes.status === 'rejected'){
        console.error('raid parallel save failed — raid:', rRes.status, 'player:', pRes.status,
            (rRes.reason && rRes.reason.message) || '', (pRes.reason && pRes.reason.message) || '')
        throw (rRes.status === 'rejected' ? rRes.reason : pRes.reason)
    }
}else{
    await player.save()
}
    
      // =====================
    // انتهاء الرايد
    // =====================

    if (raid.hp <= 0) {

        raid.active = false

        const ranking =
            getRanking(raid)

        await sock.sendMessage(jid, {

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

        })

        // 🎲 رمية واحدة مشتركة: لو نجحت يأخذ الثلاثة الأوائل شخصية SSS
        const topSSSHit = rollTopSSS()

        for (

            let i = 0;

            i < ranking.length;

            i++

        ) {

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

                })

            if (!targetPlayer)
                continue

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

            // =====================
            // رسالة الجائزة
            // =====================

            await sock.sendMessage(jid, {

text:

`🏆 ═════〔 الجائزة 〕═════ 🏆

${i == 0 ? "🥇 الأول" :
i == 1 ? "🥈 الثاني" :
i == 2 ? "🥉 الثالث" :
"🎖️ مشارك"}

👤 @${targetId.split("@")[0]}

━━━━━━━━━━━━━━━━━━

💰 ${reward.money.toLocaleString()}

🪙 ${reward.coins} عملة رايد

${reward.character ?

`🌟 حصل على

${reward.character.name}

⭐ ${reward.character.rarity === 'SSS' ? 'SSS' : 'أسطوري'}`

:

(i < 3 ? "❌ لم يحصل على شخصية SSS" : "")

}

${reward.boxes.sss_chance ? `🎁 SSS Chance ×${reward.boxes.sss_chance}\n\n` : ''}${reward.boxes.sss_high ? `🎁 SSS High ×${reward.boxes.sss_high}\n\n` : ''}${reward.boxes.legendary ? `🎁 صندوق أسطوري ×${reward.boxes.legendary}\n\n` : ''}
💥 إجمالي الضرر

${totalDamage.toLocaleString()}`,

mentions: [

targetId

]

            })

            } catch (rewardErr) {

                console.log(
                    "Raid Reward Error for",
                    targetId,
                    ":",
                    rewardErr
                )

            }

        }

        raid.active = false

raid.phase2 = false
raid.phase3 = false

raid.totalDamage = 0
raid.damageMap = {}

raid.hp = 0
raid.maxHp = 0

raid.endedAt = Date.now()

await raid.save()

// ♻️ نهاية الزعيم: أحيِ شخصيات الجميع (مشاركين وغير مشاركين) بعملية واحدة
try { await require('./raidManager').resetAllRaidCharacters() } catch (e) { console.log('Raid end reset error:', e && e.message) }

    }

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
