// =====================================================================
// data/infinityShop.js — متجر زعيم انفينتي (يُصرف بـ player.infinityCoins "عملات المتجر")
// weeklyLimit: حد أسبوعي (يتصفّر الاثنين بتوقيت السعودية) — lifetime: مرة واحدة مدى الحياة
// needsTarget: 'character' = يختار اللاعب شخصية SSS
// =====================================================================
module.exports = [

{ id: 'infCoin', name: '♾️ عملة انفينتي',          desc: 'تُستعمل في تطوير انفينتي (مع بقية المتطلبات)', price: 1000, amount: 1,  weeklyLimit: 5 },

{ id: 'shards5', name: '🧩 5 شظايا (اختيارك)',     desc: '5 شظايا لشخصية SSS تختارها',                 price: 200,  amount: 5,  weeklyLimit: 1, needsTarget: 'character' },

{ id: 'boxes5',  name: '📦 5 صناديق SSS',          desc: '3 SSS Chance + 2 SSS High',                   price: 200,  amount: 5,  weeklyLimit: 1 },

{ id: 'pulls5',  name: '🎲 5 تذاكر سحب',           desc: '5 سحبات (.اسحب)',                             price: 300,  amount: 5,  weeklyLimit: 1 },

// ───── مقترحات إضافية ─────
{ id: 'revive',  name: '💖 رمز إحياء',             desc: 'يُحيي شخصية سقطت داخل معركة انفينتي',          price: 60,   amount: 1,  weeklyLimit: 5 },

{ id: 'rush',    name: '⚡ رمز تسريع',             desc: 'يتخطى انتظار الهجوم مرة واحدة',               price: 40,   amount: 1,  weeklyLimit: 5 },

{ id: 'gold10m', name: '💰 10,000,000 ذهب',        desc: 'تساعدك على متطلب الـ 50 مليون',               price: 150,  amount: 10000000, weeklyLimit: 3 },

{ id: 'badge',   name: '🏅 لقب «حارس اللانهاية»',  desc: 'لقب حصري (مرة واحدة فقط)',                    price: 800,  amount: 1,  weeklyLimit: 1, lifetime: true }

]
