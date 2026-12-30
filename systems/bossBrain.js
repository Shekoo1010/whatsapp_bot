// =====================================================================
// 🧠 systems/bossBrain.js — ذكاء الزعيم (محفوظ بقاعدة البيانات، models/BossMemory.js)
// يصطاد الأقوى • يتعلم • ضربة إبادة • أربع مراحل • قدرات جانبية • كلام
// =====================================================================

// ⚙️ كل الأرقام هنا للتعديل
const CFG = {
    ADAPT_STEP: 10, ADAPT_MAX: 40,          // يتعلم: -10% لكل ضربة متتالية حتى -40%
    TARGET_EVERY: 10,                       // يصطاد الأقوى كل 10 هجمات
    TARGET_PCT: [35, 40, 45, 55],           // ضرر الاصطياد % من دم اللاعب لكل مرحلة
    CHARGE_EVERY: [20, 18, 15, 12],         // هجمات بين كل ضربتي إبادة لكل مرحلة
    CHARGE_MIN: 5, CHARGE_MAX: 8,           // العداد 0/5 .. 0/8
    CHARGE_PLAYERS: 2,                      // أقل عدد لاعبين لكسره
    CHARGE_MS: 120000,                      // مدة العد التنازلي (كولداون الهجوم 30ث)
    BLAST_PCT: 65,                          // ضرر الإبادة % من دم اللاعب
    BLAST_ACTIVE_MS: 3 * 60 * 1000,         // تصيب من هاجم خلال آخر 3 دقائق
    SIDE_CHANCE: [0.10, 0.12, 0.15, 0.20],  // احتمال القدرة الجانبية لكل مرحلة
    HEAL_CAP: 0.5                           // أقصى علاج ذكي للزعيم طول المعركة (50% من دمه) ثم يتوقف
}

// قدرات جانبية لكل زعيم
// cut: ينقص ضرر الضربة % | hurt: ضرر على المهاجم | freeze: ثواني تجميد
// heal: الزعيم يتعالج % من دمه | shield: درع | noCrit: يلغي الحرج
const SIDE = {
    'Aizen':    [{ n: '🦋 كيوكا سويغيتسو', cut: 50 }, { n: '⬛ كوروهيتسوغي', hurt: 14000, freeze: 30 }],
    'Imu':      [{ n: '🕳️ المحو', freeze: 60 }, { n: '👁️ ظل العرش الفارغ', cut: 35, hurt: 10000 }],
    'Yhwach':   [{ n: '👁️ الرؤية المستقبلية', cut: 100 }, { n: '🩸 سلب القوة', hurt: 12000, heal: 0.2 }],
    'Tokinada': [{ n: '🪞 نسخ الهجوم', cut: 30, hurt: 12000 }, { n: '🔒 سجن المرآة', freeze: 45 }],
    'Joy Boy':  [{ n: '🎈 جسد المطاط', cut: 40 }, { n: '🥁 طبول التحرير', shield: true, heal: 0.15 }],
    'Madara':   [{ n: '🌕 تسوكيومي', freeze: 60 }, { n: '🌀 امتصاص التشاكرا', cut: 35, heal: 0.15 }],
    'Kaido':    [{ n: '🐉 قشور التنين', cut: 40 }, { n: '🔥 نَفَس التنين', hurt: 16000 }],
    'Roger':    [{ n: '👑 هاكي الملك', freeze: 45, cut: 20 }, { n: '⚔️ القطع الإلهي', hurt: 16000 }],
    'Teach':    [{ n: '🌑 الظلام', noCrit: true, cut: 20 }, { n: '💢 الزلزال', hurt: 14000, freeze: 20 }],
    'Meruem':   [{ n: '🧬 التطور', cut: 30, shield: true }, { n: '🍷 التهام الهالة', hurt: 12000, heal: 0.2 }]
}

const WHO = ['أيها المقاتلون', 'يا من تجمعتم ضدي', 'أيها الضعفاء', 'أنتم جميعاً']
const SAY = {
    start: ['استيقظت من جديد', 'كنتم تنتظرونني، وها أنا', 'وصلتم أخيراً إلى نهايتكم'],
    top: ['{p} يظن نفسه بطلكم، سأبدأ به', 'عيني على {p}، ابتعدوا عنه إن أردتم النجاة', '{p} ضرباتك موجعة، ولهذا ستدفع الثمن'],
    adapt: ['حفظت أسلوبك يا {p}، جسدي تعلّمه', 'نفس الضربة مرة أخرى يا {p}؟', '{p} وحده لا يكفي، دعوا غيره يحاول'],
    charge: ['أجمع قوتي الآن، أوقفوني إن قدرتم', 'عدّوا اللحظات الأخيرة معي', 'هذه الضربة لن تُبقي منكم أحداً'],
    broken: ['كيف كسرتم تركيزي؟!', 'تعاونتم.. لم أحسب هذا', 'حسناً، هذه الجولة لكم'],
    blast: ['قلت لكم: تعاونوا أو اسقطوا', 'تفرّقكم هو سلاحي', 'هل هذا كل دفاعكم؟'],
    p2: ['ربع قوتي ذهب؟ الآن أصطادكم واحداً واحداً', 'خدشتموني، تهانينا. انتهى اللهو'],
    p3: ['الآن رأيتم غضبي الحقيقي', 'نصف دمي ثمنه أرواحكم'],
    p4: ['لن أسقط وحدي', 'سترون آخر ما عندي، ولن تنجوا منه'],
    dead: ['مستحيل.. في المرة القادمة لن أرحمكم', 'استمتعوا بنصركم، سأتذكر أسماءكم']
}
const END = {
    'Aizen': ['كل ما ترونه أنا من رسمه.', 'منذ متى وأنتم تظنون أنكم لستم تحت وهمي؟'],
    'Imu': ['من على العرش لا يُمس.', 'سأمحو أسماءكم من التاريخ.'],
    'Yhwach': ['رأيت هذا المستقبل بالفعل.', 'قوتكم ستعود إليّ.'],
    'Tokinada': ['ما أمتع يأسكم.', 'قوتكم صارت قوتي.'],
    'Joy Boy': ['هل تسمعون الطبول؟', 'أروني حريتكم إن استطعتم.'],
    'Madara': ['ارقصوا أكثر.', 'جيشكم لا يملأ عيني.'],
    'Kaido': ['هذا مجرد دغدغة!', 'لم يُسقطني أحد ولن تكونوا الأوائل.'],
    'Roger': ['أروني إرادتكم.', 'القمة لا تُمنح، بل تُنتزع.'],
    'Teach': ['زيهاهاها!', 'الظلام يبتلع كل شيء.'],
    'Meruem': ['أنا أتطور مع كل لحظة.', 'ملك لا يُهزم.']
}
const pick = a => a[Math.floor(Math.random() * a.length)]

function brainOf(boss) {
    return boss._brain || (boss._brain = {
        roster: {}, history: [], plan: null, nextPlan: null, thinking: null, gap: 0, boost: 0,
        hits: 0, sinceCharge: 0, phase: null, last: null, streak: 0,
        frozen: new Map(), charge: null, used: new Set()
    })
}

// ───────────── 💾 الحفظ الدائم ─────────────
const plans = require('./bossPlans')
let Store = null
const store = () => Store || (Store = require('../models/BossMemory'))
function useStore(s) { Store = s }

// يحمّل ذاكرة الزعيم مرة واحدة (بعد التشغيل أو عند ظهوره)
function load(boss, onBlast) {
    if (boss._memLoad) return boss._memLoad
    boss._memLoad = (async () => {
        const doc = await store().findOne({ boss: boss.name }).lean()
        const d = (doc && doc.data) || {}
        const b = brainOf(boss)
        // 📚 دائم مع هذا الزعيم حتى بعد موته وعودته
        b.last = d.last || null
        b.streak = d.streak || 0
        b.used = new Set(d.used || [])
        b.history = d.history || []
        // ⚔️ حالة المعركة الحالية فقط (إعادة تشغيل أثناء نفس الزعيم)
        const f = d.fight
        if (f && f.id === String(boss._id)) {
            b.hits = f.hits || 0
            b.roster = Object.fromEntries(f.roster || [])
            b.plan = f.plan || null
            b.gap = f.gap || 0
            b.boost = f.boost || 0
            b.sinceCharge = f.sinceCharge || 0
            b.phase = f.phase || null
            b.healed = f.healed || 0
            b.frozen = new Map(f.frozen || [])
            boss._shield = f.shield || 0
            boss._adapt = new Map(f.adapt || [])
            const c = f.charge
            if (c && c.end > Date.now()) {
                arm(boss, { need: c.need, n: c.n, who: new Set(c.who || []), end: c.end }, onBlast)
            }
        }
        b.ready = true
    })().catch(e => {
        boss._memLoad = null // نحاول مرة ثانية، ولا نكتب فوق المحفوظ
        console.log('boss memory load error:', e?.message || e)
    })
    return boss._memLoad
}

function save(boss) {
    const b = boss._brain
    if (!b || !b.ready || b.saving) return
    b.saving = setTimeout(async () => {
        b.saving = null
        const c = b.charge
        const data = {
            last: b.last, streak: b.streak,
            used: [...b.used].slice(-200),
            history: b.history,
            fight: {
                id: String(boss._id), roster: Object.entries(b.roster), plan: b.plan, gap: b.gap, boost: b.boost, hits: b.hits, sinceCharge: b.sinceCharge, phase: b.phase, healed: b.healed || 0,
                frozen: [...b.frozen].filter(x => x[1] > Date.now()),
                shield: boss._shield || 0,
                adapt: [...(boss._adapt || [])],
                charge: c ? { need: c.need, n: c.n, who: [...c.who], end: c.end } : null
            }
        }
        try {
            await store().updateOne({ boss: boss.name }, { $set: { data } }, { upsert: true })
        } catch (e) { console.log('boss memory save error:', e?.message || e) }
    }, 1000)
}

function phaseOf(boss) {
    const r = (Number(boss.hp) || 0) / (Number(boss.maxHp) || 1)
    return r > 0.75 ? 1 : r > 0.5 ? 2 : r > 0.25 ? 3 : 4
}

// جملة كاملة جديدة (لا تتكرر حتى تنفد الاحتمالات)
function line(boss, key, p) {
    const b = brainOf(boss)
    let t, i = 0
    do {
        t = `${pick(WHO)}.. ${pick(SAY[key]).replace('{p}', () => p || '')}. ${pick(END[boss.name] || ['لن تنتصروا.'])}`
    } while (b.used.has(t) && ++i < 30)
    b.used.add(t)
    save(boss)
    return t
}

function frozenLeft(boss, userId) {
    const until = brainOf(boss).frozen.get(userId) || 0
    return Math.max(0, until - Date.now())
}

function chargeView(boss) {
    const c = boss._brain && boss._brain.charge
    return c ? { need: c.need, n: c.n, players: c.who.size, leftMs: Math.max(0, c.end - Date.now()), totalMs: CFG.CHARGE_MS } : null
}

// يُستدعى مع كل هجمة: يعدّل الضرر ويرجّع ما يجب تنفيذه
function react(boss, { userId, name, damage }) {
    const b = brainOf(boss)
    const out = { damage, notes: [], says: [], hurt: 0, heal: 0, shield: false, noCrit: false, target: 0, charge: null, broken: false }
    const phase = phaseOf(boss)
    if (b.phase === null) { b.phase = phase; out.says.push(['start']) }
    b.hits++

    // 🧬 يتعلم
    b.streak = b.last === userId ? b.streak + 1 : 0
    b.last = userId
    const resist = Math.min(CFG.ADAPT_MAX, b.streak * CFG.ADAPT_STEP)
    if (resist && out.damage > 0) {
        out.damage = Math.floor(out.damage * (1 - resist / 100))
        out.notes.push(`🧠 تعلّم أسلوبك — ضررك -${resist}%`)
        if (b.streak === 2) out.says.push(['adapt', name])
    }

    // ✨ قدرة جانبية
    const list = SIDE[boss.name] || []
    if (list.length && Math.random() < CFG.SIDE_CHANCE[phase - 1]) {
        const s = pick(list)
        const parts = []
        if (s.cut) { out.damage = Math.floor(out.damage * (1 - s.cut / 100)); parts.push(`ضررك -${s.cut}%`) }
        if (s.noCrit) { out.noCrit = true; parts.push('أُلغي الحرج') }
        if (s.hurt) { out.hurt = s.hurt; parts.push(`❤️ -${s.hurt}`) }
        if (s.freeze) { b.frozen.set(userId, Date.now() + s.freeze * 1000); parts.push(`❄️ مجمّد ${s.freeze} ثانية`) }
        if (s.heal) { out.heal = Math.floor(boss.maxHp * s.heal / 100); parts.push(`💚 عالج نفسه ${out.heal.toLocaleString()}`) }
        if (s.shield) { out.shield = true; parts.push('🛡️ درع جديد') }
        out.notes.push(`${s.n}: ${parts.join(' • ')}`)
    }

    // ☄️ ضربة الإبادة
    if (b.charge) {
        b.charge.n = Math.min(b.charge.need, b.charge.n + 1)
        b.charge.who.add(userId)
        if (b.charge.n >= b.charge.need && b.charge.who.size >= CFG.CHARGE_PLAYERS) {
            clearTimeout(b.charge.timer)
            b.charge = null
            out.broken = true
            out.says.push(['broken'])
        }
    } else if (++b.sinceCharge >= CFG.CHARGE_EVERY[phase - 1]) {
        out.charge = CFG.CHARGE_MIN + Math.floor(Math.random() * (CFG.CHARGE_MAX - CFG.CHARGE_MIN + 1))
    }

    // ♟️ خطة مبتكرة
    plans.apply(boss, b, { userId, name }, out)
    if (out.freeze) b.frozen.set(userId, Date.now() + out.freeze * 1000)

    // 💚 سقف العلاج: يمنع الزعيم من البقاء للأبد
    if (out.heal) {
        const missing = Math.max(0, boss.maxHp - boss.hp)
        const room = Math.max(0, boss.maxHp * CFG.HEAL_CAP - (b.healed || 0))
        out.heal = Math.floor(Math.min(out.heal, room, missing))
        b.healed = (b.healed || 0) + out.heal
    }

    // 🎯 يصطاد الأقوى
    if (b.hits % CFG.TARGET_EVERY === 0) out.target = CFG.TARGET_PCT[phase - 1]
    save(boss)
    return out
}

function arm(boss, c, onBlast) {
    const b = brainOf(boss)
    c.timer = setTimeout(() => {
        if (b.charge !== c) return
        b.charge = null
        save(boss)
        onBlast()
    }, Math.max(0, c.end - Date.now()))
    if (c.timer.unref) c.timer.unref()
    b.charge = c
}

function startCharge(boss, need, onBlast) {
    brainOf(boss).sinceCharge = 0
    arm(boss, { need, n: 0, who: new Set(), end: Date.now() + CFG.CHARGE_MS }, onBlast)
    save(boss)
}

// المرحلة الجديدة (مرة واحدة لكل مرحلة، ولا ترجع للخلف لو تعالج)
function phaseChange(boss) {
    const b = brainOf(boss)
    const p = phaseOf(boss)
    if (b.phase !== null && p > b.phase) { b.phase = p; return p }
    return 0
}

function stop(boss) {
    const c = boss && boss._brain && boss._brain.charge
    if (c) { clearTimeout(c.timer); boss._brain.charge = null; save(boss) }
}

module.exports = { plans, useStore, load, save, CFG, SIDE, react, line, frozenLeft, chargeView, startCharge, phaseChange, phaseOf, stop }
