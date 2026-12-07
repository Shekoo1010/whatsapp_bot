// =====================================================================
// systems/myRosterCard.js
// -----------------------------------------------------------------
// نظام تصميم بطاقة "شخصياتي" — ملف مستقل بالكامل عن باقي البوت.
// مسؤول فقط عن: تحويل قائمة شخصيات (name/anime/rarity/power/image)
// إلى صورة PNG جاهزة للإرسال بالواتساب.
//
// ما فيه أي منطق لعبة هنا (شظايا/فلوس/تطوير). فقط عرض.
// =====================================================================

const puppeteer = require('puppeteer')
// ⚡ تحسين أداء: المتصفح مشترك ومحمي من التشغيل المتزامن (utils/sharedBrowser.js)
const { getBrowser, newLimitedPage } = require('../utils/sharedBrowser')
const fs = require('fs')
const path = require('path')

// يحوّل image الشخصية (رابط خارجي أو مسار ملف محلي نسبي لجذر المشروع،
// نفس منطق .عرض) إلى مصدر يقدر Puppeteer يعرضه دايمًا. الروابط
// الخارجية تُستخدم كما هي، والملفات المحلية تُقرأ وتُحوَّل base64
// عشان ما تعتمد على مسار قابل للوصول من المتصفح.
// ⚡ تحسين أداء: async بدل fs.readFileSync. كانت تُستدعى بشكل متزامن
// مرة لكل شخصية (حتى 10 مرات متتالية بـ .المعرض) قبل أي await — هذا
// يحجب البوت بالكامل (كل اللاعبين) طول مدة قراءة كل الصور من القرص
// واحدة تلو الثانية. الآن تُستدعى async ومتوازية عبر Promise.all
// (شوف renderRosterImage/renderSingleCharacterCard تحت) فتُقرأ كل
// الصور بنفس الوقت بدون حجب أي شي. نفس المدخل، نفس المخرج بالضبط.
async function resolveImageSrc(imagePath) {
    if (!imagePath) return null
    if (/^https?:\/\//i.test(imagePath)) return imagePath

    try {
        const abs = path.isAbsolute(imagePath)
            ? imagePath
            : path.join(__dirname, '..', imagePath)

        const buf = await fs.promises.readFile(abs)
        const ext = (path.extname(abs).replace('.', '') || 'jpg').toLowerCase()
        return `data:image/${ext};base64,${buf.toString('base64')}`
    } catch (err) {
        return null
    }
}

// ---------------------------------------------------------------
// 1) جدول الندرات بالكامل — من "عادي" لحد "Ω أوميقا"
//    كل ندرة: كم نجمة ثابتة + لون إطار مختلف + هل اسمها عربي أو إنجليزي
// ---------------------------------------------------------------
const TIER_ORDER = [
    { key: 'عادي',    lang: 'ar', stars: 1,  color: '#8b93a1' },
    { key: 'ممتاز',   lang: 'ar', stars: 2,  color: '#3ea8ff' },
    { key: 'اسطوري',  lang: 'ar', stars: 3,  color: '#f0c04a' },
    { key: 'SSS',     lang: 'en', stars: 4,  color: '#ff3860' },
    { key: 'SSS+',    lang: 'en', stars: 5,  color: '#ff6b3d' },
    { key: 'SSS++',   lang: 'en', stars: 6,  color: '#ff2f92' },
    { key: 'UR I',    lang: 'en', stars: 7,  color: '#b83fff' },
    { key: 'UR II',   lang: 'en', stars: 8,  color: '#7c4dff' },
    { key: 'UR III',  lang: 'en', stars: 9,  color: '#4d7cff' },
    { key: 'EX',      lang: 'en', stars: 10, color: '#00e5ff' },
    { key: 'Ω OMEGA', lang: 'en', stars: 11, color: '#c04aff' },
    { key: '∞ INFINITY', lang: 'en', stars: 12, color: '#c13bff' },
]
const TIERS = Object.fromEntries(TIER_ORDER.map(t => [t.key, t]))

// شخصية مطوَّرة عبر .تطوير تجي رتبتها كـ char.rarity = 'SSS' + evolutionLevel (0-7)
// هذي الدالة تحول (rarity الأصلية + evolutionLevel) إلى مفتاح TIERS الصحيح
function resolveTierKey(rarity, evolutionLevel = 0) {
    if (rarity !== 'SSS' || !evolutionLevel) return rarity
    const evoMap = ['SSS', 'SSS+', 'SSS++', 'UR I', 'UR II', 'UR III', 'EX', 'Ω OMEGA', '∞ INFINITY']
    return evoMap[evolutionLevel] || '∞ INFINITY'
}

// ---------------------------------------------------------------
// 1.5) توهج احترافي حول إطار البطاقة المفردة (.عرض/.تطوير/.بروفايل
//    فقط) — طبقات box-shadow متعددة تتبع شكل الكرت نفسه (rim glow)
//    بدل مستطيل/دائرة منفصلة خلف الكرت. كل رتبة تاخذ لون إطارها
//    (t.color)، وأوميقا تاخذ الأربع ألوان نفسها من إطارها الفعلي،
//    كل لون بنفس الزاوية اللي يطلع فيها بالإطار (أعلى يسار/يمين..).
//    ⚠️ هذا التأثير خاص ببطاقة singleCardHTML فقط — ما يمس renderRosterImage
//    ولا بطاقات المعرض (cardHTML/fullPageHTML) إطلاقًا.
// ---------------------------------------------------------------
function hexToRgba(hex, alpha) {
    const h = hex.replace('#', '')
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
    const bigint = parseInt(full, 16)
    const r = (bigint >> 16) & 255
    const g = (bigint >> 8) & 255
    const b = bigint & 255
    return `rgba(${r},${g},${b},${alpha})`
}


// ---------------------------------------------------------------
// ♾️ إطار ∞ INFINITY — نفس تصميم الموقع (infinity-frame.html) لكن ثابت (صورة PNG بلا حركة)
//   k = مقياس الحجم (1 للكرت الصغير بالمعرض، ~1.8 للكرت الكبير)
// ---------------------------------------------------------------
function infCardCss(k = 1) {
    const px = n => Math.round(n * k) + 'px'
    return `
  .card.inf{border-color:transparent; border-image:none; background:linear-gradient(#0a0414,#0a0414) padding-box, conic-gradient(from 35deg,#c13bff,#ffe27a,#26e0ff,#ffffff,#c13bff) border-box; box-shadow:0 14px 34px rgba(0,0,0,.5),0 0 34px rgba(193,59,255,.55),0 0 64px rgba(255,226,122,.28);}
  .card.inf::after{display:none;}
  .card.inf .tier-name{background:linear-gradient(90deg,#c13bff,#ffe27a,#26e0ff); -webkit-background-clip:text; background-clip:text; color:transparent;}
  .card.inf .pwr-badge{background:linear-gradient(90deg,#ffe27a,#fff); box-shadow:0 0 14px rgba(255,226,122,.6);}
  .card.inf .stars{color:#ffe27a; text-shadow:0 0 10px rgba(193,59,255,.8);}
  .card.inf .anime-chip{border-color:#ffe27a99; color:#ffe27a;}
  .card.inf .art::before{content:""; position:absolute; inset:0; z-index:1; pointer-events:none; background:radial-gradient(circle at 50% 38%,transparent 45%,rgba(193,59,255,.22) 100%),linear-gradient(115deg,transparent 42%,rgba(255,255,255,.16) 50%,transparent 58%);}
  .iwm{position:absolute; z-index:1; inset:auto 0 18% 0; text-align:center; font:900 ${px(120)}/1 serif; color:#ffe27a; opacity:.16; mix-blend-mode:screen; pointer-events:none;}
  .icorner{position:absolute; z-index:3; width:${px(26)}; height:${px(26)}; border:${px(3)} solid #ffe27a; filter:drop-shadow(0 0 6px #c13bff); pointer-events:none;}
  .icorner.tl{top:${px(8)}; right:${px(8)}; border-left:0; border-bottom:0; border-radius:0 ${px(10)} 0 0;}
  .icorner.tr{top:${px(8)}; left:${px(8)}; border-right:0; border-bottom:0; border-radius:${px(10)} 0 0 0;}
  .icorner.bl{bottom:${px(8)}; right:${px(8)}; border-left:0; border-top:0; border-radius:0 0 ${px(10)} 0;}
  .icorner.br{bottom:${px(8)}; left:${px(8)}; border-right:0; border-top:0; border-radius:0 0 0 ${px(10)};}
  .ispark{position:absolute; z-index:3; width:${px(4)}; height:${px(4)}; border-radius:50%; background:#ffe27a; box-shadow:0 0 ${px(8)} #ffe27a; opacity:.9;}`
}


// ---------------------------------------------------------------
// 👑 إطار Ω OMEGA — الزوايا الملكية (نسخة ثابتة للصورة): حد ذهبي + تاج + 4 زوايا بألوان الأوميقا
//   نفس تصميم الموقع (characterSite.js → OMEGA_FRAME_CSS) بدون حركة. k = مقياس الحجم.
// ---------------------------------------------------------------
const OMEGA_DECOR = ['tl|#ff3860', 'tr|#f0c04a', 'br|#3ea8ff', 'bl|#c04aff'].map(x => { const p = x.split('|'); return `<i class="ocn ${p[0]}" style="--c:${p[1]}"></i>` }).join('')
function omegaCardCss(k = 1) {
    const px = n => Math.round(n * k) + 'px'
    const o = px(7), r = px(16)
    return `
  .card.omega.oc{overflow:visible; border-image:none; border-color:#9a7a2c; background:#0f1422;}
  .card.oc .art{overflow:hidden;}
  .card.oc .plate{border-radius:0 0 ${px(12)} ${px(12)};}
  .card.omega.oc .tier-name{background:linear-gradient(90deg,#fff0a8,#ffc933); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 0 6px rgba(255,201,51,.55));}
  .ocn{position:absolute; z-index:6; width:${px(30)}; height:${px(30)}; border:${px(3)} solid var(--c); filter:drop-shadow(0 0 ${px(7)} var(--c)); pointer-events:none;}
  .ocn::after{content:""; position:absolute; width:${px(8)}; height:${px(8)}; background:var(--c); transform:rotate(45deg); box-shadow:0 0 ${px(8)} var(--c);}
  .ocn.tl{top:-${o}; left:-${o}; border-right:0; border-bottom:0; border-radius:${r} 0 0 0;} .ocn.tl::after{top:-${px(5)}; left:-${px(5)};}
  .ocn.tr{top:-${o}; right:-${o}; border-left:0; border-bottom:0; border-radius:0 ${r} 0 0;} .ocn.tr::after{top:-${px(5)}; right:-${px(5)};}
  .ocn.bl{bottom:-${o}; left:-${o}; border-right:0; border-top:0; border-radius:0 0 0 ${r};} .ocn.bl::after{bottom:-${px(5)}; left:-${px(5)};}
  .ocn.br{bottom:-${o}; right:-${o}; border-left:0; border-top:0; border-radius:0 0 ${r} 0;} .ocn.br::after{bottom:-${px(5)}; right:-${px(5)};}
  .card.oc::before{content:""; position:absolute; z-index:7; top:-${px(24)}; left:50%; width:${px(58)}; height:${px(32)}; margin-left:-${px(29)}; pointer-events:none; filter:drop-shadow(0 0 ${px(8)} rgba(255,201,51,.85)); background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 116 64'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='%23fff0a8'/><stop offset='1' stop-color='%23c8901a'/></linearGradient></defs><path fill='url(%23g)' stroke='%238a6d24' stroke-width='2' stroke-linejoin='round' d='M8 58L2 14L32 34L58 4L84 34L114 14L108 58Z'/><rect x='8' y='50' width='100' height='8' fill='%23b8860b' opacity='.55'/><circle cx='2' cy='12' r='4' fill='%23fff0a8'/><circle cx='58' cy='3' r='4.5' fill='%23fff0a8'/><circle cx='114' cy='12' r='4' fill='%23fff0a8'/><circle cx='58' cy='32' r='6' fill='%23ff3860'/><circle cx='30' cy='45' r='4.5' fill='%233ea8ff'/><circle cx='86' cy='45' r='4.5' fill='%23c04aff'/></svg>") center/contain no-repeat;}`
}

const INF_ART_DECOR =
    [[18, 30], [36, 18], [62, 38], [80, 24]].map(([l, b]) => `<i class="ispark" style="left:${l}%;bottom:${b}%"></i>`).join('')

function singleCardGlow(tierKey, color) {
    if (tierKey === 'Ω OMEGA') {
        // نفس ترتيب ألوان إطار الأوميقا الفعلي (border-image gradient تحت)
        const c1 = '#ff3860' // أعلى يسار
        const c2 = '#f0c04a' // أسفل يسار
        const c3 = '#3ea8ff' // أعلى يمين
        const c4 = '#c04aff' // أسفل يمين
        return [
            `-16px -16px 55px 4px ${hexToRgba(c1, .55)}`,
            `16px -16px 55px 4px ${hexToRgba(c3, .55)}`,
            `16px 16px 55px 4px ${hexToRgba(c4, .55)}`,
            `-16px 16px 55px 4px ${hexToRgba(c2, .55)}`,
            `0 0 16px 2px rgba(255,255,255,.22)`,
            `0 0 200px 60px ${hexToRgba(c4, .32)}`,
            `0 0 340px 120px rgba(160,90,220,.2)`,
            `0 0 480px 180px rgba(160,90,220,.1)`
        ].join(', ')
    }

    if (tierKey === '∞ INFINITY') {
        return [
            `0 0 16px 2px rgba(255,226,122,.45)`,
            `0 0 50px 8px rgba(193,59,255,.6)`,
            `0 0 120px 30px rgba(193,59,255,.38)`,
            `0 0 220px 70px rgba(255,226,122,.22)`,
            `0 0 340px 120px rgba(38,224,255,.12)`
        ].join(', ')
    }

    return [
        `0 0 8px 2px ${hexToRgba(color, .95)}`,
        `0 0 28px 6px ${hexToRgba(color, .6)}`,
        `0 0 65px 13px ${hexToRgba(color, .4)}`,
        `0 0 200px 60px ${hexToRgba(color, .26)}`,
        `0 0 340px 120px ${hexToRgba(color, .15)}`,
        `0 0 480px 180px ${hexToRgba(color, .08)}`
    ].join(', ')
}

// خلفية المسرح خلف الكرت — تدرّج شفاف بنفس لون الرتبة يمتد لحد آخر
// زاوية بالإطار (100%) عشان يتلاقى مع توهج الكرت وما يبقى أي فراغ
// أسود صامت بالزوايا.
function singleCardStageBg(color) {
    return `radial-gradient(circle at center, ${hexToRgba(color, .2)} 0%, ${hexToRgba(color, .08)} 55%, ${hexToRgba(color, .03)} 80%, #06070c 100%)`
}

// ملاحظة: ما نحتاج نبحث بملف characters.json هنا — عناصر
// player.characters بالداتابيس أصلاً نسخة كاملة من الشخصية وقت
// سحبها (فيها name/anime/image/rarity/power)، وأمر .تطوير يحدّث
// power و evolutionLevel على نفس الكائن. فهذا الملف يستقبل الكائن
// جاهز كما هو من player.characters ولا يحتاج مصدر ثاني.

// ---------------------------------------------------------------
// 2) توزيع البطاقات على صفوف — أقصى 6 بالصف الواحد، وتوزيع متساوي
//    (10 شخصيات => صفين 5+5، مو صف 6 وصف 4 لوحيد)
// ---------------------------------------------------------------
const MAX_PER_ROW = 6

function splitIntoRows(items) {
    const n = items.length
    if (n === 0) return []
    const rowCount = Math.max(1, Math.ceil(n / MAX_PER_ROW))
    const base = Math.floor(n / rowCount)
    let extra = n % rowCount
    const rows = []
    let i = 0
    for (let r = 0; r < rowCount; r++) {
        const size = base + (extra > 0 ? 1 : 0)
        if (extra > 0) extra--
        rows.push(items.slice(i, i + size))
        i += size
    }
    return rows
}

// ---------------------------------------------------------------
// 3) بناء HTML لبطاقة واحدة
// ---------------------------------------------------------------
function starGlyphs(n) { return '★'.repeat(n) }

function tierLabelHTML(tierKey) {
    const t = TIERS[tierKey] || TIERS['SSS']
    const cls = t.lang === 'ar' ? 'ar' : 'en'
    return `<span class="tier-name ${cls}">${tierKey}</span>`
}

function cardHTML(char) {
    const tierKey = resolveTierKey(char.rarity, char.evolutionLevel)
    const t = TIERS[tierKey] || TIERS['SSS']
    const isOmega = tierKey === 'Ω OMEGA'
    const isInf = tierKey === '∞ INFINITY'
    // 🖼️ نفس منطق singleCardHTML بالضبط: char.image ممكن يكون رابط
    // خارجي (يمشي كما هو) أو مسار ملف محلي نسبي (زي custom_images/xxx.jpg
    // اللي يحطه .استبدال) — لازم يتحول base64 عبر resolveImageSrc، وإلا
    // ما ينعرض أبدًا لأن الصفحة تُحمَّل بـ page.setContent() بدون base URL
    // فأي مسار نسبي ما له معنى للمتصفح. قبل هذا الإصلاح كانت .عرض/
    // .بروفايل/.تطوير تشتغل صح (تستخدم resolveImageSrc) بينما .المعرض
    // (اللي يستخدم هذي الدالة) يفشل بعرض الصور المستبدلة.
    // ⚡ imgSrc الآن يُحل مسبقًا (async, متوازي) قبل بناء الـ HTML —
    // شوف renderRosterImage. نفس القيمة بالضبط، فقط جاهزة سلفًا.
    const imgSrc = char.__imgSrc ?? null
    const artStyle = imgSrc
        ? `background-image:url('${imgSrc}')`
        : `background:linear-gradient(160deg,#333,#111)`
    const power = Number(char.power || 0).toLocaleString('en-US')

    return `
    <div class="card ${isOmega ? 'omega oc' : ''}${isInf ? ' inf' : ''}" style="--tier:${t.color}">
      <div class="tier-tag">${tierLabelHTML(tierKey)}<span class="pwr-badge">${power} PWR</span></div>
      <div class="stars">${starGlyphs(t.stars)}</div>
      <div class="art" style="${artStyle}">${isInf ? INF_ART_DECOR : ''}<div class="fade"></div></div>
      <div class="plate">
        <div class="name-en">${char.name}</div>
        <div class="anime-chip">${char.anime}</div>
      </div>
      ${isOmega ? OMEGA_DECOR : ''}
    </div>`
}

function rowHTML(rowChars) {
    return `<div class="roster">${rowChars.map(cardHTML).join('')}</div>`
}

// ---------------------------------------------------------------
// 4) الصفحة الكاملة (نفس تصميم المعاينة اللي وافق عليها المستخدم)
// ---------------------------------------------------------------
function fullPageHTML(characters, title = 'شخصياتي', subtitle = 'MY CHARACTERS') {
    const rows = splitIntoRows(characters)
    const rowsHTML = rows.map(rowHTML).join('')

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800;900&family=Oswald:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  :root{
    --bg:#0a0d16; --bg2:#0f1422; --line:rgba(240,192,74,.18);
    --gold:#f0c04a; --gold-dim:#8a6d24;
    --text:#eef1f8; --text-dim:#8891a3;
  }
  *{box-sizing:border-box;margin:0;padding:0;}
  body{
    background:
      radial-gradient(1200px 500px at 50% -10%, rgba(240,192,74,.08), transparent 60%),
      linear-gradient(180deg,#070911,#0a0d16 40%,#070911);
    color:var(--text); font-family:'Cairo',sans-serif;
    padding:50px 40px 60px;
  }
  .frame{max-width:2450px; margin:0 auto; position:relative;}
  .corner{position:absolute; width:46px; height:46px; border-color:var(--gold-dim); opacity:.7;}
  .corner.tl{top:-30px; right:-10px; border-top:2px solid var(--gold-dim); border-right:2px solid var(--gold-dim);}
  .corner.br{bottom:-30px; left:-10px; border-bottom:2px solid var(--gold-dim); border-left:2px solid var(--gold-dim);}
  .eyebrow{text-align:center; font-family:'Oswald',sans-serif; letter-spacing:.45em; font-size:11px; color:var(--gold-dim); text-transform:uppercase; margin-bottom:10px;}
  h1{text-align:center; font-size:52px; font-weight:900; background:linear-gradient(180deg,#fff6d8,var(--gold) 55%,#a9791f); -webkit-background-clip:text; background-clip:text; color:transparent;}
  .sub{text-align:center; font-family:'Oswald',sans-serif; font-size:13px; letter-spacing:.35em; color:var(--text-dim); margin:6px 0 40px; text-transform:uppercase;}

  .roster{display:flex; flex-wrap:wrap; justify-content:center; gap:28px; margin-bottom:26px;}
  .card{
    position:relative; width:375px; flex:0 0 375px; border-radius:15px; overflow:hidden; background:var(--bg2);
    border:2.5px solid var(--tier); display:flex; flex-direction:column;
    box-shadow:0 14px 34px rgba(0,0,0,.45), 0 0 26px color-mix(in srgb, var(--tier) 35%, transparent);
  }
  .card.omega{border-image:linear-gradient(135deg,#ff3860,#f0c04a,#3ea8ff,#c04aff,#ff3860) 1;}
  ${infCardCss(1)}
  ${omegaCardCss(1)}
  .tier-tag{display:flex; align-items:center; justify-content:space-between; padding:13px 18px 7px;}
  .tier-name{font-size:20px; font-weight:700; color:var(--tier);}
  .tier-name.en{font-family:'Oswald',sans-serif; letter-spacing:.14em; text-transform:uppercase; font-size:18px; direction:ltr;}
  .tier-name.ar{font-family:'Cairo',sans-serif; font-weight:800;}
  .pwr-badge{font-family:'Oswald',sans-serif; font-size:15px; font-weight:600; color:#0a0d16; background:var(--tier); padding:4px 12px; border-radius:20px; direction:ltr;}
  .stars{padding:0 18px 13px; font-size:20px; letter-spacing:1.5px; color:var(--tier); text-shadow:0 0 8px color-mix(in srgb, var(--tier) 60%, transparent); direction:ltr; text-align:right; line-height:1.3;}
  .art{position:relative; flex:1; min-height:440px; background-size:cover; background-position:center top; background-color:#151a28;}
  .art .fade{position:absolute; inset:0; background:linear-gradient(180deg, transparent 55%, rgba(10,13,22,.92) 100%);}
  .plate{padding:18px 18px 20px; text-align:center; background:linear-gradient(180deg, transparent, rgba(0,0,0,.5));}
  .name-en{font-family:'Oswald',sans-serif; font-weight:600; font-size:24px; letter-spacing:.03em; color:#fff; direction:ltr;}
  .anime-chip{margin-top:12px; display:inline-block; font-size:15px; font-family:'Oswald',sans-serif; letter-spacing:.08em; color:var(--tier); border:1px solid color-mix(in srgb, var(--tier) 50%, transparent); border-radius:20px; padding:4px 14px; text-transform:uppercase; background:color-mix(in srgb, var(--tier) 10%, transparent); direction:ltr;}
</style>
</head>
<body>
  <div class="frame" id="capture">
    <div class="corner tl"></div>
    <div class="corner br"></div>
    <div class="eyebrow">Character Roster</div>
    <h1>${title}</h1>
    <div class="sub">${subtitle}</div>
    ${rowsHTML}
  </div>
</body>
</html>`
}

// ---------------------------------------------------------------
// 4.5) بطاقة شخصية واحدة كبيرة — نفس تصميم/ألوان إطار .المعرض
//    بالضبط (TIERS نفسها)، لكن كصورة مستقلة كبيرة بدل كرت صغير
//    بشبكة. تُستخدم بأوامر .عرض / .بروفايل / .تطوير (EX وأوميقا)
//    فقط — لا علاقة لها بـ renderRosterImage ولا تؤثر بالمعرض أبدًا.
// ---------------------------------------------------------------
function singleCardHTML(char) {
    const tierKey = resolveTierKey(char.rarity, char.evolutionLevel)
    const t = TIERS[tierKey] || TIERS['SSS']
    const isOmega = tierKey === 'Ω OMEGA'
    const isInf = tierKey === '∞ INFINITY'
    // ⚡ نفس التعليق أعلاه بـ cardHTML — imgSrc محلولة سلفًا الآن
    const imgSrc = char.__imgSrc ?? null
    const artStyle = imgSrc
        ? `background-image:url('${imgSrc}')`
        : `background:linear-gradient(160deg,#333,#111)`
    const power = Number(char.power || 0).toLocaleString('en-US')
    const glow = singleCardGlow(tierKey, t.color)
    const stageBg = singleCardStageBg(t.color)

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800;900&family=Oswald:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{background:#06070c;}
  .stage{
    display:inline-flex; align-items:center; justify-content:center;
    background:${stageBg}; padding:56px 80px;
  }
  .card{
    position:relative; width:700px; height:1000px; border-radius:22px; overflow:hidden; background:#0f1422;
    border:4px solid ${t.color}; display:flex; flex-direction:column;
    box-shadow:${glow};
  }
  .card.omega{border-image:linear-gradient(135deg,#ff3860,#f0c04a,#3ea8ff,#c04aff,#ff3860) 1;}
  ${infCardCss(1.8)}
  ${omegaCardCss(1.8)}
  .tier-tag{display:flex; align-items:center; justify-content:space-between; padding:20px 24px 9px;}
  .tier-name{font-size:25px; font-weight:700; color:${t.color};}
  .tier-name.en{font-family:'Oswald',sans-serif; letter-spacing:.16em; text-transform:uppercase; font-size:21px; direction:ltr;}
  .tier-name.ar{font-family:'Cairo',sans-serif; font-weight:900;}
  .pwr-badge{font-family:'Oswald',sans-serif; font-size:17px; font-weight:600; color:#0a0d16; background:${t.color}; padding:5px 16px; border-radius:30px; direction:ltr;}
  .stars{padding:0 27px 15px; font-size:25px; letter-spacing:2.9px; color:${t.color}; text-shadow:0 0 12px color-mix(in srgb, ${t.color} 60%, transparent); direction:ltr; text-align:right;}
  .art{position:relative; flex:1; background-size:cover; background-position:center top; background-color:#151a28;}
  .art .fade{position:absolute; inset:0; background:linear-gradient(180deg, transparent 55%, rgba(10,13,22,.94) 100%);}
  .plate{padding:18px 20px 25px; text-align:center; background:linear-gradient(180deg, transparent, rgba(0,0,0,.55));}
  .name-en{font-family:'Oswald',sans-serif; font-weight:600; font-size:35px; letter-spacing:.03em; color:#fff; direction:ltr;}
  .anime-chip{margin-top:12px; display:inline-block; font-size:17px; font-family:'Oswald',sans-serif; letter-spacing:.08em; color:${t.color}; border:2px solid color-mix(in srgb, ${t.color} 50%, transparent); border-radius:30px; padding:6px 19px; text-transform:uppercase; background:color-mix(in srgb, ${t.color} 10%, transparent); direction:ltr;}
</style>
</head>
<body>
  <div class="stage" id="capture">
    <div class="card ${isOmega ? 'omega oc' : ''}${isInf ? ' inf' : ''}">
      <div class="tier-tag">${tierLabelHTML(tierKey)}<span class="pwr-badge">${power} PWR</span></div>
      <div class="stars">${starGlyphs(t.stars)}</div>
      <div class="art" style="${artStyle}">${isInf ? INF_ART_DECOR : ''}<div class="fade"></div></div>
      <div class="plate">
        <div class="name-en">${char.name}</div>
        <div class="anime-chip">${char.anime}</div>
      </div>
      ${isOmega ? OMEGA_DECOR : ''}
    </div>
  </div>
</body>
</html>`
}

/**
 * يولّد صورة PNG لبطاقة شخصية واحدة بنفس تصميم إطار .المعرض
 * (لون حسب الرتبة + نجوم + شارة القوة + الاسم + شريحة الأنمي).
 * البيانات (name/anime/rarity/power/image/evolutionLevel) تُقرأ من
 * الكائن اللي تمرره مباشرة — فأي تعديل بـ characters.json ينعكس
 * تلقائيًا بمجرد ما .عرض/.بروفايل/.تطوير يجيبون أحدث نسخة (نفس
 * الطريقة الحالية بالضبط)، بدون أي تغيير بمنطق المعرض.
 * @param {Object} char - {name, anime, rarity, power, image, evolutionLevel?}
 * @returns {Promise<Buffer>} PNG buffer
 */
async function renderSingleCharacterCard(char) {
    if (!char) {
        throw new Error('لا يوجد شخصية لعرضها')
    }

    // ⚡ نحل مصدر الصورة async قبل بناء الـ HTML — بدل ما singleCardHTML
    // تقرأ الملف من القرص بشكل متزامن (يحجب البوت كامل أثناء القراءة)
    const imgSrc = await resolveImageSrc(char.image)
    const html = singleCardHTML({ ...char, __imgSrc: imgSrc })

    const page = await newLimitedPage() // ⚡ حد للصفحات المتزامنة (utils/sharedBrowser.js)
    try {
        await page.setViewport({
            width: 860,
            height: 1112,
            deviceScaleFactor: 2
        })
        await page.setContent(html, { waitUntil: 'networkidle0' })
        await applySmartArtPositioning(page)
        const el = await page.$('#capture')
        const shot = await el.screenshot({ type: 'png' })
        return Buffer.from(shot)
    } finally {
        await page.close()
    }
}

// ---------------------------------------------------------------
// 4.7) قص ذكي لصور البطاقات الطويلة جدًا — يفحص أبعاد كل صورة
//    *لحالها* داخل صفحة Puppeteer نفسها (بدون أي مكتبة خارجية).
//    ⚠️ ما يأثر إلا على الصور اللي نسبة طولها لعرضها كبيرة جدًا
//    (بورتريه مطوّل زي صور الأنمي الطويلة) — أي صورة نسبتها طبيعية
//    (أغلب صور الشخصيات الحالية) تبقى بنفس `background-position:
//    center top` الافتراضي بدون أي تغيير إطلاقًا، لأن الشرط
//    (ratio >= 1.8) أصلاً ما ينطبق عليها.
//    كل صورة تُفحص وتُعدَّل بشكل مستقل — فما فيه أي احتمال تأثير
//    متبادل بين بطاقة وبطاقة ثانية بنفس الصفحة.
// ---------------------------------------------------------------
async function applySmartArtPositioning(page) {
    await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('.art'))
        return Promise.all(els.map(el => new Promise(resolve => {
            const bg = el.style.backgroundImage
            const match = bg && bg.match(/url\(["']?(.*?)["']?\)/)
            if (!match || !match[1]) return resolve()

            const img = new Image()
            img.onload = () => {
                const ratio = img.naturalWidth
                    ? img.naturalHeight / img.naturalWidth
                    : 0

                // فقط الصور الطويلة جدًا (نسبة طول/عرض ≥ 1.8) — صور
                // البورتريه العادية أو المربعة ما تدخل هالشرط أبدًا
                if (ratio >= 1.8) {
                    const extra = Math.min(ratio - 1.8, 1.2)
                    const percent = 18 + extra * 14 // ~18% إلى ~35%
                    el.style.backgroundPosition = `center ${percent.toFixed(1)}%`
                }
                resolve()
            }
            img.onerror = () => resolve()
            img.src = match[1]
        })))
    })
}

// ---------------------------------------------------------------
// 5) تحويل HTML لصورة PNG عبر Puppeteer
//    (نعيد استخدام نفس المتصفح لو موجود عشان السرعة)
// ---------------------------------------------------------------
// ⚡ تحسين أداء: المتصفح صار مشترك ومحمي من التشغيل المتزامن — شوف
// utils/sharedBrowser.js (نفس خيارات التشغيل القديمة + تشغيل مفرد).

/**
 * @param {Array} characters - [{name, anime, rarity, power, image, evolutionLevel?}]
 * @param {Object} opts - {title, subtitle}
 * @returns {Promise<Buffer>} PNG buffer
 */
async function renderRosterImage(characters, opts = {}) {
    if (!characters || characters.length === 0) {
        throw new Error('لا يوجد شخصيات لعرضها')
    }

    // ⚡ نحل كل مصادر الصور async ومتوازية (Promise.all) قبل بناء الـ
    // HTML — بدل قراءة كل صورة من القرص بشكل متزامن وواحدة تلو
    // الثانية (كانت تحجب البوت كامل طول مدة قراءة كل الصور، ممكن
    // تصل 10 صور بمعرض واحد). نفس النتيجة النهائية بالضبط، فقط بدون
    // حجب وبوقت أقل (متوازي بدل متسلسل).
    const imgSrcs = await Promise.all(characters.map(c => resolveImageSrc(c.image)))
    const charactersWithImg = characters.map((c, i) => ({ ...c, __imgSrc: imgSrcs[i] }))

    const html = fullPageHTML(charactersWithImg, opts.title, opts.subtitle)

    const page = await newLimitedPage() // ⚡ حد للصفحات المتزامنة (utils/sharedBrowser.js)
    try {
        const rowCount = Math.ceil(characters.length / MAX_PER_ROW)
        await page.setViewport({
            width: 2530,
            height: 300 + rowCount * 640,
            deviceScaleFactor: 2
        })
        await page.setContent(html, { waitUntil: 'networkidle0' })
        await applySmartArtPositioning(page)
        const el = await page.$('#capture')
        const shot = await el.screenshot({ type: 'png' })
        // ⚠️ Puppeteer v23+ يرجع Uint8Array بدل Buffer (breaking change رسمي).
        // Baileys يتحقق بـ Buffer.isBuffer() قبل الإرسال — لو مو Buffer حقيقي
        // يفتكره رابط ويحاول .toString() عليه فينهار. لازم نحوله صراحة هنا.
        return Buffer.from(shot)
    } finally {
        await page.close()
    }
}

module.exports = {
    TIER_ORDER,
    TIERS,
    resolveTierKey,
    renderRosterImage,
    fullPageHTML, // مفيدة للتجربة/الديبق بدون puppeteer
    renderSingleCharacterCard,
}
