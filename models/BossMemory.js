const mongoose = require('mongoose')

// 🧠 ذاكرة كل زعيم — مستند واحد لكل اسم زعيم، لا يُحذف أبداً
const BossMemorySchema = new mongoose.Schema({
    boss: { type: String, unique: true },
    data: mongoose.Schema.Types.Mixed
}, { minimize: false })

module.exports = mongoose.models.BossMemory || mongoose.model('BossMemory', BossMemorySchema)
