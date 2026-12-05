// 🏆 مواسم الديول: موسم شهري (يوم 1 بتوقيت السعودية) + جوائز الرتب والنهاية + صفحة التوب
const { rankOf, TIERS, START } = require('./duelRanks')
const MATCH_MONEY = 50000
const seasonKey = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7)
// [حد الرتبة، نوع الجائزة، الوصف]
const RANK_REWARDS = [
    [1100, 'money', '300 ألف مال'], [1250, 'pulls', '5 سحبات .اسحب'], [1450, 'duel', '5 سحبات ديول'],
    [1650, 'random', 'شخصية SSS عشوائية'], [1850, 'pick', 'شخصية SSS من اختيارك'], [2400, 'king', 'شخصية بقوة 13000']
]
const END = [{ shards: 5, money: 2000000 }, { shards: 3, money: 1500000 }, { shards: 2, money: 1000000 }]
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const skey = n => 'shards.' + String(n).replace(/\./g, '．')
const hasRoom = { $expr: { $lt: [{ $size: { $ifNull: ['$characters', []] } }, { $ifNull: ['$maxCharacters', 30] }] } }
const fresh = n => ({ ...JSON.parse(JSON.stringify(n)), originalPower: n.power, evolutionLevel: 0, urAbilities: [], currentHp: n.power, dead: false })

function createSeason({ Player, getCatalog }) {
    const sss = () => (getCatalog() || []).filter(c => c && c.rarity === 'SSS')
    const rand = a => a[Math.floor(Math.random() * a.length)]
    const codex = (u, c) => Promise.resolve().then(() => require('./siteCodexBook').recordPull(u, c)).catch(() => {})
    let done = '', running = null

    async function doRoll(cur) {
        const old = await Player.find({ 'duel.pid': { $exists: true }, 'duel.season': { $ne: cur } })
            .select('userId duel.season duel.rating duel.wins duel.losses').lean()
        const store = Player.db.collection('duelseasons')
        const tops = {}
        for (const key of new Set(old.map(p => p.duel.season).filter(s => typeof s === 'string'))) {
            const top = old.filter(p => p.duel.season === key && (p.duel.wins || p.duel.losses))
                .sort((a, b) => b.duel.rating - a.duel.rating || (b.duel.wins || 0) - (a.duel.wins || 0)).slice(0, 3).map(p => p.userId)
            await store.updateOne({ _id: key }, { $setOnInsert: { top } }, { upsert: true }) // يثبّت الترتيب لو انقطع السيرفر
            tops[key] = (await store.findOne({ _id: key })).top
        }
        for (const p of old) {
            const d = p.duel, inc = {}
            // موسم البيتا (بدون مفتاح شهر) يتصفر بدون جوائز
            if (typeof d.season === 'string' && (d.wins || d.losses)) {
                const i = tops[d.season].indexOf(p.userId)
                if (i >= 0) { inc.money = END[i].money; inc['duel.picks.shards'] = END[i].shards }
                else { inc.money = 500000; const c = rand(sss()); if (c) inc[skey(c.name)] = 1 }
            }
            const upd = { $set: { 'duel.season': cur, 'duel.rating': START, 'duel.wins': 0, 'duel.losses': 0, 'duel.defW': 0, 'duel.defL': 0, 'duel.aiWins': 0, 'duel.daily': { day: '', n: 0 }, 'duel.claimed': [] } }
            if (Object.keys(inc).length) upd.$inc = inc
            await Player.updateOne({ userId: p.userId, 'duel.season': d.season === undefined ? null : d.season }, upd)
        }
        done = cur
        console.log('duel season reset:', cur, old.length)
    }
    function roll() {
        const cur = seasonKey()
        if (done === cur) return Promise.resolve()
        return running || (running = doRoll(cur).finally(() => { running = null }))
    }
    setInterval(() => roll().catch(e => console.error('duel season:', e)), 3600e3).unref()

    // جوائز الرتبة: مرة واحدة لكل رتبة بالموسم (لو المخزون ممتلئ تبقى معلّقة)
    async function grantRanks(userId) {
        const p = await Player.findOne({ userId }).select('duel.rating duel.claimed').lean()
        const got = []
        if (!p || !p.duel) return got
        for (const [min, type, label] of RANK_REWARDS) {
            if ((p.duel.rating ?? START) < min || (p.duel.claimed || []).includes(min)) continue
            const filter = { userId, 'duel.claimed': { $ne: min } }, upd = { $push: { 'duel.claimed': min } }
            let char = null
            if (type === 'money') upd.$inc = { money: 300000 }
            if (type === 'pulls') upd.$inc = { bonusPulls: 5 }
            if (type === 'duel') upd.$inc = { duelPulls: 5 }
            if (type === 'pick') upd.$inc = { 'duel.picks.sss': 1 }
            if (type === 'random') { const b = rand(sss()); if (!b) continue; char = fresh(b) }
            if (type === 'king') char = await require('../tower/towerReward').createTowerReward()
            if (char) { upd.$push.characters = char; Object.assign(filter, hasRoom) }
            const r = await Player.updateOne(filter, upd)
            if (r.modifiedCount) { got.push(label + (char ? ': ' + char.name : '')); if (char) codex(userId, char) }
        }
        return got
    }

    // مال المباراة المصنفة: الفائز +50 ألف، الخاسر -50 ألف (ما ينزل تحت الصفر)
    const win = userId => Player.updateOne({ userId }, { $inc: { money: MATCH_MONEY } })
    const lose = userId => Player.collection.updateOne({ userId }, [{ $set: { money: { $max: [0, { $subtract: [{ $ifNull: ['$money', 0] }, MATCH_MONEY] }] } } }])

    function avatar(p) {
        const own = (p.characters || [])[0]
        const name = p.favoriteCharacter || (own && own.name)
        const base = (getCatalog() || []).find(c => c.name === name)
        for (const img of [base && base.image, own && own.image]) {
            if (typeof img !== 'string') continue
            if (/^https:\/\/[^'"\s<>\\]+$/i.test(img)) return img
            if (/^\.?\/?custom_images\/[\w.\-]+$/i.test(img)) return '/custom_images/' + img.split('/').pop()
        }
        return ''
    }

    function mount(app, ctx, postAuth) {
        const { auth, jsonBody, securityHeaders, CODE_RE, html404, ownerSession, shellHead } = ctx
        app.get('/u/:code/duel/top', async (req, res) => {
            try {
                securityHeaders(res)
                const code = String(req.params.code || '')
                if (!CODE_RE.test(code)) return html404(res)
                const me = await Player.findOne({ siteCode: code }).select('userId sessionVersion').lean()
                if (!me) return html404(res)
                const sess = ownerSession(req, me)
                if (!sess) return res.redirect(303, `/login?code=${code}`)
                const fresh = await grantRanks(me.userId)
                const list = await Player.find({ 'duel.deckOk': true, $or: [{ 'duel.wins': { $gt: 0 } }, { 'duel.losses': { $gt: 0 } }] })
                    .sort({ 'duel.rating': -1, 'duel.wins': -1 }).limit(20)
                    .select({ userId: 1, name: 1, username: 1, favoriteCharacter: 1, characters: { $slice: 1 }, 'duel.rating': 1, 'duel.wins': 1, 'duel.losses': 1 }).lean()
                const mine = await Player.findOne({ userId: me.userId }).select('duel.picks').lean()
                const picks = (mine && mine.duel && mine.duel.picks) || {}
                const face = p => { const u = avatar(p); return `<div class="av">${esc(Array.from(p.username || p.name || '؟')[0])}${u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</div>` }
                const info = p => { const r = rankOf(p.duel.rating); return `<b>${esc(p.username || p.name || 'لاعب')}</b><span style="color:${r.color}">${r.icon} ${r.name}</span><small>فوز ${p.duel.wins || 0}، خسارة ${p.duel.losses || 0}</small><strong>${p.duel.rating}</strong>` }
                const podium = [1, 0, 2].filter(i => list[i]).map(i => `<div class="pd p${i + 1}${list[i].userId === me.userId ? ' me' : ''}"><i>${['👑', '🥈', '🥉'][i]}</i><div class="fr">${face(list[i])}</div>${info(list[i])}</div>`).join('')
                const rows = list.slice(3).map((p, i) => `<div class="rw${p.userId === me.userId ? ' me' : ''}"><em>${i + 4}</em>${face(p)}<div class="in">${info(p)}</div></div>`).join('')
                const pickBox = (type, n, label) => n > 0 ? `<div class="cl"><b>${label}: ${n}</b><input list="sl" id="i-${type}" placeholder="اكتب اسم شخصية SSS"><button data-c="${type}">استلام</button></div>` : ''
                const names = (picks.sss > 0 || picks.shards > 0) ? `<datalist id="sl">${[...new Set(sss().map(c => c.name))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>` : ''
                res.send(`${shellHead('توب الديول')}<style>
body{background:radial-gradient(circle at 50% 0,#3a1d6e,#0b0620 55%,#050310)}.w{max-width:480px;margin:0 auto;padding:16px 12px 60px;text-align:center}
.w a.bk{color:#f0c04a}.w h1{color:#f6d26b;text-shadow:0 0 18px #c8921e;margin:8px 0}.w h3{color:#f6d26b;margin:22px 0 8px}
.po{display:flex;align-items:flex-end;gap:7px;margin-top:34px}.pd{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:3px;padding:10px 4px;border:2px solid var(--c);border-radius:12px 12px 4px 4px;background:linear-gradient(#241448,#0d0822);box-shadow:0 0 22px -4px var(--c);animation:up .7s both}
.p1{--c:#f6d26b;padding-bottom:28px;animation:up .7s .35s both,gl 2s 1.1s infinite}.p2{--c:#cfd8e3;animation-delay:.18s}.p3{--c:#cd8a55}.pd i{font-style:normal;font-size:26px;margin-top:-34px}.p1 i{animation:bob 1.6s infinite}
.fr{position:relative;width:100%;max-width:100px;padding:4px;border-radius:10px;overflow:hidden}.fr:before{content:"";position:absolute;inset:-60%;background:conic-gradient(var(--c),transparent 30%,#fff 50%,transparent 70%,var(--c));animation:sp 3s linear infinite}
.av{position:relative;aspect-ratio:3/4;border-radius:7px;overflow:hidden;background:#160d35;display:grid;place-items:center;font-size:26px;font-weight:900}.av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.pd b,.in b{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px}.pd span,.pd small,.in span,.in small{font-size:11px}.pd strong,.in strong{color:#f6d26b;font-size:18px}
.rw{display:flex;align-items:center;gap:10px;margin:8px 0;padding:7px 10px;border:1px solid #6b4c12;border-radius:8px;background:linear-gradient(90deg,#1d1140,#0d0822);text-align:right}.rw em{font:900 18px Oswald;color:#f6d26b;width:26px}.rw .av{width:44px;flex:none}.in{flex:1;min-width:0;display:grid;grid-template-columns:1fr auto;column-gap:8px}.in strong{grid-column:2;grid-row:1/4;align-self:center}.in b,.in span,.in small{grid-column:1}
.me{outline:2px solid #5eead4}.cl{border:1px dashed #f0c04a;border-radius:10px;padding:10px;margin:10px 0}.cl input,.cl button{width:100%;margin-top:7px;padding:10px;border-radius:8px;font:700 15px Cairo}.cl button{background:#f0c04a;color:#111;border:0}
.pz{font-size:13px;line-height:2;background:#120b2b;border-radius:10px;padding:10px}
@keyframes up{from{opacity:0;transform:translateY(60px) scale(.7)}}@keyframes sp{to{transform:rotate(360deg)}}@keyframes gl{50%{box-shadow:0 0 44px 2px #f6d26b}}@keyframes bob{50%{transform:translateY(-7px)}}
@media(prefers-reduced-motion:reduce){.pd,.pd i,.fr:before{animation:none!important}}</style>
<body><div class="w"><a class="bk" href="/u/${code}/duel">← رجوع للديول</a><h1>ملوك المبارزة</h1><small>موسم ${seasonKey()}، ينتهي مع بداية الشهر القادم</small>
${fresh.length ? `<div class="cl">🎁 استلمت: ${fresh.map(esc).join('، ')}</div>` : ''}${pickBox('sss', picks.sss, '🌟 شخصيات للاختيار')}${pickBox('shard', picks.shards, '🧩 شظايا للاختيار')}${names}
${list.length ? `<div class="po">${podium}</div>${rows}` : '<p>الموسم بدأ، وما أحد لعب مباراة مصنفة بعد.</p>'}
<h3>جوائز أول وصول للرتبة</h3><div class="pz">${RANK_REWARDS.map(([m, , l]) => `${rankOf(m).icon} ${TIERS.find(t => t[0] === m)[1]}: ${l}`).join('<br>')}</div>
<h3>جوائز نهاية الموسم</h3><div class="pz">🥇 5 شظايا من اختيارك ومليونين<br>🥈 3 شظايا ومليون ونص<br>🥉 شظيتين ومليون<br>بقية من لعب: شظية عشوائية و500 ألف</div></div>
<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-c]');if(!b)return;var t=b.getAttribute('data-c');b.disabled=true;
fetch(${JSON.stringify(`/u/${code}/duel/claim`)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csrf:${JSON.stringify(auth.csrfForSession(sess)).replace(/</g, '\\u003c')},type:t,name:document.getElementById('i-'+t).value.trim()})}).then(function(r){return r.json()}).then(function(j){if(j.ok)location.reload();else{b.disabled=false;b.textContent=j.message||'تعذر الاستلام'}}).catch(function(){b.disabled=false})})</script></body></html>`)
            } catch (err) { console.error('duel top error:', err); res.status(500).send('خطأ بالخادم') }
        })

        app.post('/u/:code/duel/claim', jsonBody, async (req, res) => {
            try {
                const c = await postAuth(req, res); if (!c) return
                const { sess, b, fail } = c
                const base = sss().find(x => x.name === String(b.name || ''))
                if (!base) return fail(400, 'اختر اسماً من القائمة')
                const isChar = b.type === 'sss', field = isChar ? 'duel.picks.sss' : 'duel.picks.shards'
                const filter = { userId: sess.u, [field]: { $gte: 1 }, ...(isChar ? hasRoom : {}) }
                const upd = { $inc: { [field]: -1 } }
                if (isChar) upd.$push = { characters: fresh(base) }; else upd.$inc[skey(base.name)] = 1
                const r = await Player.updateOne(filter, upd)
                if (!r.modifiedCount) return fail(400, isChar ? 'المخزون ممتلئ أو لا يوجد رصيد' : 'لا يوجد رصيد')
                if (isChar) codex(sess.u, base)
                res.json({ ok: true })
            } catch (err) { console.error('duel claim error:', err); res.status(500).json({ ok: false, message: 'خطأ بالخادم' }) }
        })
    }
    return { roll, grantRanks, win, lose, mount }
}
module.exports = { createSeason, seasonKey, RANK_REWARDS }
