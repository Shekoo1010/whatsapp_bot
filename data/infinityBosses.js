// =====================================================================
// data/infinityBosses.js — 9 زعماء (أنمي / مانهوا) غير موجودين في أي قائمة زعماء ثانية بالبوت
// (bosses.js · الكو اوب · الريد · السفينة · البرج)
//
// • image: ضع الرابط لاحقاً (فاضي = تظهر بطاقة ∞ بدل الصورة)
// • abilities: 3 قدرات لكل زعيم (واحدة من كل نوع)
//     kind: single = ضربة على عضو عشوائي | aoe = على كل أعضاء الفريق (أخف) | pierce = تخترق 50% من الدفاع
//     fx  : أنميشن الضربة بالواجهة — القدرة الثالثة (pierce) لكل زعيم لها أنميشن خاص به (sig_*)
//           الأساسية المتاحة: slash/beam/rain/shock/vortex/bolt/pillars/orbs/blackout
// • transforms: تحوّلان (عند 66% و33% من HP) — الأول أنميشن فريد لكل زعيم (tf_*) والثاني tf_final (تصميم المرحلة 3)
// • color: لون الزعيم (الإطار والتوهج) — filter: فلتر صورة الزعيم (CSS)
// =====================================================================
const IMG = '' // 👈 ضع رابط الصورة هنا لكل زعيم (image: 'https://...')

module.exports = [

{
    id: 'sukuna', name: 'Ryomen Sukuna', title: 'ملك اللعنات',
    image: 'https://i.postimg.cc/wvv3p6VH/2b01ec6676af0590292002892eb725e5.jpg', color: '#ff2a3c', filter: 'hue-rotate(320deg) saturate(2.6) contrast(1.3)',
    atk: 120000,
    abilities: [
        { id: 'su1', name: 'Cleave',            kind: 'single', mult: 1.2,  fx: 'slash' },
        { id: 'su2', name: 'Dismantle',         kind: 'aoe',    mult: 0.62, fx: 'rain' },
        { id: 'su3', name: 'Malevolent Shrine', kind: 'pierce', mult: 1.7,  fx: 'sig_sukuna' }
    ],
    transforms: [ { name: 'الأذرع الأربعة — القوة الكاملة', fx: 'tf_quake' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'whitebeard', name: 'Whitebeard', title: 'أقوى رجل في العالم',
    image: 'https://i.postimg.cc/C5n1Rm9R/4f1da46f9ab2358858cda05eb935f068-(1).jpg', color: '#9fd8ff', filter: 'hue-rotate(160deg) saturate(1.6) brightness(1.15)',
    atk: 125000,
    abilities: [
        { id: 'wb1', name: 'Gura Gura Punch',   kind: 'single', mult: 1.25, fx: 'shock' },
        { id: 'wb2', name: 'Tsunami Shock',     kind: 'aoe',    mult: 0.65, fx: 'pillars' },
        { id: 'wb3', name: 'Tremor Break',      kind: 'pierce', mult: 1.6,  fx: 'sig_whitebeard' }
    ],
    transforms: [ { name: 'تشقّق العالم', fx: 'tf_shatter' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'antares', name: 'Antares', title: 'ملك التنانين',
    image: 'https://i.postimg.cc/6pfd6prN/b32ff1e81465e52695a66591bbf4b6af.jpg', color: '#9b5cff', filter: 'hue-rotate(250deg) saturate(1.5) contrast(1.15)',
    atk: 118000,
    abilities: [
        { id: 'an1', name: 'Dragon Claw',       kind: 'single', mult: 1.15, fx: 'beam' },
        { id: 'an2', name: "Dragon's Fear",     kind: 'aoe',    mult: 0.6,  fx: 'blackout' },
        { id: 'an3', name: "Sovereign's Roar",  kind: 'pierce', mult: 1.7,  fx: 'sig_antares' }
    ],
    transforms: [ { name: 'غضب الملك', fx: 'tf_rage' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'zahard', name: 'Zahard', title: 'ملك البرج',
    image: 'https://i.postimg.cc/N0NmTCCH/2c782fd454468ad35fd3a90db92aab8a.jpg', color: '#c9c9d6', filter: 'grayscale(.5) contrast(1.4) brightness(1.2)',
    atk: 122000,
    abilities: [
        { id: 'za1', name: 'Shinsu Lance',      kind: 'single', mult: 1.1,  fx: 'bolt' },
        { id: 'za2', name: 'Tower Judgement',   kind: 'aoe',    mult: 0.6,  fx: 'orbs' },
        { id: 'za3', name: "Zahard's Authority", kind: 'pierce', mult: 1.65, fx: 'sig_zahard' }
    ],
    transforms: [ { name: 'صعود العرش', fx: 'tf_ascend' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'netero', name: 'Isaac Netero', title: 'رئيس الجمعية',
    image: 'https://i.postimg.cc/wvZN4ypj/0973fab08bcd521d90a3bb8a8abe11cb.jpg', color: '#58e07a', filter: 'hue-rotate(80deg) saturate(1.7) contrast(1.2)',
    atk: 112000,
    abilities: [
        { id: 'ne1', name: 'Hundred-Type Fist', kind: 'single', mult: 1.1,  fx: 'shock' },
        { id: 'ne2', name: 'Prayer Barrage',    kind: 'aoe',    mult: 0.58, fx: 'rain' },
        { id: 'ne3', name: 'Zero Hand',         kind: 'pierce', mult: 1.75, fx: 'sig_netero' }
    ],
    transforms: [ { name: 'تفتّح البوديساتفا', fx: 'tf_bloom' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'yamamoto', name: 'Yamamoto Genryusai', title: 'قائد الفرقة الأولى',
    image: 'https://i.postimg.cc/pV5zhZfy/223f4a5117571768b7dbc772da396dbb.jpg', color: '#ff7a1a', filter: 'sepia(1) saturate(3.2) hue-rotate(-20deg)',
    atk: 116000,
    abilities: [
        { id: 'ya1', name: 'Ryujin Jakka Slash', kind: 'single', mult: 1.15, fx: 'slash' },
        { id: 'ya2', name: 'Hell Fire Wave',     kind: 'aoe',    mult: 0.62, fx: 'beam' },
        { id: 'ya3', name: 'Zanka no Tachi: East', kind: 'pierce', mult: 1.7, fx: 'sig_yamamoto' }
    ],
    transforms: [ { name: 'صحوة النار الأولى', fx: 'tf_nova' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'kaguya', name: 'Kaguya Otsutsuki', title: 'أم الشاكرا',
    image: 'https://i.postimg.cc/XY4CP6Tq/c463d7fdac3455368da0cd55a18a78d4.jpg', color: '#ff6bd6', filter: 'hue-rotate(290deg) saturate(1.9) brightness(1.12)',
    atk: 114000,
    abilities: [
        { id: 'ka1', name: 'Truth-Seeking Orb',    kind: 'single', mult: 1.1,  fx: 'orbs' },
        { id: 'ka2', name: 'Bone Forest',          kind: 'aoe',    mult: 0.6,  fx: 'pillars' },
        { id: 'ka3', name: 'Infinite Tsukuyomi',   kind: 'pierce', mult: 1.7,  fx: 'sig_kaguya' }
    ],
    transforms: [ { name: 'كسوف القمر', fx: 'tf_eclipse' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'gilgamesh', name: 'Gilgamesh', title: 'الملك الأول للأبطال',
    image: 'https://i.postimg.cc/BnpK9w0Y/06c6cf715115b243d75f5af20070024f-(2).jpg', color: '#ffe27a', filter: 'sepia(.8) saturate(2.6) brightness(1.2)',
    atk: 119000,
    abilities: [
        { id: 'gi1', name: 'Noble Phantasm Throw', kind: 'single', mult: 1.1,  fx: 'beam' },
        { id: 'gi2', name: 'Gate of Babylon',      kind: 'aoe',    mult: 0.62, fx: 'rain' },
        { id: 'gi3', name: 'Enuma Elish',          kind: 'pierce', mult: 1.7,  fx: 'sig_gilgamesh' }
    ],
    transforms: [ { name: 'فتح كنوز الملك', fx: 'tf_fold' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
},

{
    id: 'escanor', name: 'Escanor', title: 'الأسد المتعجرف — The One',
    image: 'https://i.postimg.cc/6QQG9LWD/722bd6d9a3674566287841281fcbb160.jpg', color: '#ff9a2e', filter: 'saturate(2.4) brightness(1.25) hue-rotate(-10deg)',
    atk: 124000,
    abilities: [
        { id: 'es1', name: 'Divine Axe Rhitta', kind: 'single', mult: 1.2,  fx: 'slash' },
        { id: 'es2', name: 'Sunshine Flare',    kind: 'aoe',    mult: 0.65, fx: 'orbs' },
        { id: 'es3', name: 'Cruel Sun',         kind: 'pierce', mult: 1.65, fx: 'sig_escanor' }
    ],
    transforms: [ { name: 'الظهيرة — ذروة الشمس', fx: 'tf_time' }, { name: 'انهيار اللانهاية', fx: 'tf_final' } ]
}

]
