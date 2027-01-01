// ميكانيكيات الزعيم بالكو اوب: كل أرقام التوازن في CFG
const CFG = {
  energyStep: 25, energyMult: 2,          // شحن اللاعب: الضربة الرابعة ×2
  crystalStep: 25,                        // بلورة الزعيم: تنفجر كل 4 جولات
  warnEvery: 3, warnMin: 10, warnDmg: 0.35,
  jailEvery: 4, jailHits: 5, jailRounds: 2,
  shadowAt: 50, shadowHp: 0.8, shadowDmg: 0.18,
  lastAt: 10, lastRounds: 2, lastHeal: 0.15,
  reviveHp: 0.3, leechReviveHp: 0.5
}
// kind: drain(سحب دم) heal shield strike seal poison power
const CRYSTALS = {
  hollow:          { n: 'التهام الأرواح', e: '👻', c: '#b9c2ff', kind: 'drain', t: 3, d: .12, h: 1 },
  igris:           { n: 'درع الفارس القرمزي', e: '🗡️', c: '#ff3d57', kind: 'shield', v: 3 },
  venom:           { n: 'امتصاص السيمبيوت', e: '🕷️', c: '#8a5cff', kind: 'drain', t: 20, d: .08, h: 1.5 },
  devil_jin:       { n: 'ليزر الشيطان', e: '👁️', c: '#ff0044', kind: 'strike', t: 1, d: .45 },
  darkeater_midir: { n: 'لهب الهاوية', e: '🔥', c: '#7b2dff', kind: 'poison', t: 4 },
  chaos_max:       { n: 'حاجز الفوضى', e: '🔷', c: '#2ad4ff', kind: 'shield', v: 4 },
  vasto_lorde:     { n: 'التجدد الفائق', e: '🦴', c: '#e8f7e0', kind: 'heal', h: 3 },
  placidusax:      { n: 'برق التنين العتيق', e: '⚡', c: '#ffd23f', kind: 'strike', t: 20, d: .18 },
  slifer:          { n: 'غضب السماء', e: '🐉', c: '#ff5a36', kind: 'power' },
  exodia:          { n: 'الختم المحرّم', e: '⛓️', c: '#f0c04a', kind: 'seal', t: 4 }
}
const crystalOf = coop => CRYSTALS[coop.boss.id] || CRYSTALS.hollow
const alive = coop => coop.players.filter(p => !p.finished)
const cur = p => p.characters[p.currentCharacter]
const idx = (coop, p) => coop.players.findIndex(x => x.userId === p.userId)
const pick = (list, n) => [...list].sort(() => Math.random() - .5).slice(0, n)
const avgHit = m => m.hits ? m.dmg / m.hits : 100000

function fresh() { return { hits: 0, dmg: 0, energy: {}, used: {}, crystal: 0, seq: 0, fx: [] } }
// قاعدة البيانات تحذف الكائنات الفارغة عند الحفظ، فنرجعها هنا
function mech(coop) {
  if (!coop.mech || !coop.mech.fx) coop.mech = fresh()
  coop.mech.energy = coop.mech.energy || {}
  coop.mech.used = coop.mech.used || {}
  coop.markModified('mech')
  return coop.mech
}
function emit(coop, type, text, extra) {
  const m = mech(coop)
  m.fx = [...m.fx, { n: ++m.seq, type, text, ...extra }].slice(-6)
  coop.battleLog.push(text)
}
function hit(player, ratio, coop) {
  const c = cur(player)
  if (!c || !c.alive) return 0
  let d = Math.floor(c.maxHp * ratio * (coop.mech.power > 0 ? 1.25 : 1))
  const a = Math.min(d, c.shield || 0); c.shield -= a; d -= a
  c.hp = Math.max(0, c.hp - d)
  if (!c.hp) {
    c.alive = false
    const next = player.characters.findIndex(x => x.alive)
    if (next < 0) player.finished = true; else player.currentCharacter = next
  }
  return d
}

// يطبق ضرر اللاعب ويرجع الضرر المحسوب له
function damage(coop, player, amount, manual) {
  const m = mech(coop), i = idx(coop, player)
  if (manual) {
    m.energy[i] = (m.energy[i] || 0) + CFG.energyStep
    if (m.energy[i] >= 100) {
      m.energy[i] = 0
      amount = Math.floor(amount * CFG.energyMult)
      emit(coop, 'burst', `⚡ ${player.name} أطلق الضربة الخاصة!`, { who: player.name })
    }
  }
  m.hits++; m.dmg += amount
  if (m.shadow) {
    const d = Math.min(amount, m.shadow.hp)
    m.shadow.hp -= d
    if (m.shadow.hp <= 0) { emit(coop, 'shadowEnd', '🌑 تحطمت نسخة الظل!'); m.shadow = null }
    return d
  }
  const absorbed = Math.min(amount, coop.boss.shield || 0)
  if (absorbed) coop.boss.shield -= absorbed
  amount -= absorbed
  coop.boss.hp = Math.max(0, coop.boss.hp - amount)
  if (!coop.boss.hp && !m.finisher) m.finisher = { userId: player.userId, name: player.name }
  return amount
}

// أحداث نسبة الدم
function onHp(coop) {
  const m = mech(coop), pct = coop.boss.hp / coop.boss.maxHp * 100
  if (pct <= CFG.shadowAt && !m.shadowDone && alive(coop).length) {
    m.shadowDone = true
    const top = [...alive(coop)].sort((a, b) => (cur(b)?.power || 0) - (cur(a)?.power || 0))[0]
    const hp = Math.max(1, Math.floor(avgHit(m) * alive(coop).length * CFG.shadowHp))
    m.shadow = { name: top.name, hp, max: hp, power: cur(top)?.power || 0 }
    emit(coop, 'shadow', `🌑 الزعيم نسخ ${top.name}! اهزموا نسخة الظل أولاً`, { who: top.name })
  }
  if (pct <= CFG.lastAt && !m.last && coop.boss.hp > 0) {
    m.last = { until: coop.round + CFG.lastRounds }
    emit(coop, 'last', `🩸 الغضب الأخير! أمامكم جولتين قبل ما يسترجع دمه`)
  }
}

function crystalBurst(coop) {
  const x = crystalOf(coop), list = alive(coop)
  emit(coop, 'crystal', `${x.e} ${coop.boss.name}: ${x.n}!`, { boss: coop.boss.id })
  const targets = x.t === 1
    ? [...list].sort((a, b) => b.totalDamage - a.totalDamage).slice(0, 1)
    : pick(list, x.t || 0)
  if (x.kind === 'drain' || x.kind === 'strike') targets.forEach(p => hit(p, x.d, coop))
  if (x.h) coop.boss.hp = Math.min(coop.boss.maxHp, coop.boss.hp + Math.floor(coop.boss.maxHp * x.h / 100))
  if (x.kind === 'shield') coop.boss.shield += Math.floor(avgHit(coop.mech) * x.v)
  if (x.kind === 'power') coop.mech.power = 3
  if (x.kind === 'seal' || x.kind === 'poison') targets.forEach(p => {
    const c = cur(p)
    const d = x.kind === 'seal' ? { type: 'seal', percent: 30, duration: 2 } : { type: 'poison', damage: Math.floor(c.maxHp * .07), duration: 3 }
    c.debuffs = [...(c.debuffs || []).filter(o => o.type !== d.type), d]
  })
}

// نهاية الجولة. يرجع true إذا كان فيها إنذار (بدل الهجمة الجماعية العادية)
function endRound(coop) {
  const m = mech(coop), warn = m.warn
  if (warn) {
    // الأسير والمتجمد ما يقدرون يدافعون فما ينحسبون
    const need = Math.min(warn.need, Math.max(1, alive(coop).length - (warn.skipped || 0)))
    const ok = warn.defs.length >= need
    emit(coop, ok ? 'broken' : 'nuke', ok ? '🛡️ الفريق كسر الضربة الكبرى!' : '☄️ نزلت الضربة الكبرى!')
    if (!ok) alive(coop).forEach(p => hit(p, CFG.warnDmg * (warn.defs.includes(idx(coop, p)) ? .5 : 1), coop))
    m.warn = null
  }
  if (m.shadow) pick(alive(coop), 3).forEach(p => {
    const ratio = CFG.shadowDmg * (m.shadow.power || 0) / (cur(p)?.maxHp || 1)
    hit(p, Math.min(0.35, Math.max(0.1, ratio)), coop)
  })
  m.crystal += CFG.crystalStep
  if (m.crystal >= 100) { m.crystal = 0; crystalBurst(coop) }
  if (m.power > 0) m.power--
  if (m.jail && (--m.jail.rounds <= 0 || alive(coop).length < 2)) m.jail = null
  if (m.last && !m.last.healed && coop.round >= m.last.until) {
    m.last.healed = true
    coop.boss.hp = Math.min(coop.boss.maxHp, coop.boss.hp + Math.floor(coop.boss.maxHp * CFG.lastHeal))
    emit(coop, 'regain', '💚 الزعيم استرجع جزءاً من دمه!')
  }
  return !!warn
}

function startRound(coop) {
  const m = mech(coop), list = alive(coop)
  if (coop.round % CFG.warnEvery === 0 && list.length) {
    const need = Math.min(list.length, CFG.warnMin)
    m.warn = { need, defs: [] }
    emit(coop, 'warn', `⚠️ الزعيم يجهز ضربة جماعية! لازم ${need} يدافعون بأنفسهم`)
  }
  if (coop.round % CFG.jailEvery === 0 && list.length >= 3 && !m.jail) {
    const p = pick(list, 1)[0]
    m.jail = { i: idx(coop, p), name: p.name, hits: 0, rounds: CFG.jailRounds }
    emit(coop, 'jail', `⛓️ ${p.name} وقع أسيراً! فكوه بـ${CFG.jailHits} ضربات`, { who: p.name })
  }
  if (m.warn) m.warn.need = Math.min(m.warn.need, Math.max(1, list.length - (m.jail ? 1 : 0)))
}

const jailed = (coop, p) => !!(coop.mech && coop.mech.jail && coop.mech.jail.i === idx(coop, p))

// لاعب ضاع دوره (تجمد) وقت الإنذار
function skip(coop) {
  const m = mech(coop)
  if (m.warn) m.warn.skipped = (m.warn.skipped || 0) + 1
}

// دفاع / فك أسير / إنعاش (تستهلك الدور). leech = صاحب الدور عنده امتصاص حياة
function action(coop, player, type, target, leech) {
  const m = mech(coop), i = idx(coop, player)
  if (type === 'defend') {
    if (!m.warn) return 'لا يوجد إنذار الآن.'
    if (!m.warn.defs.includes(i)) m.warn.defs.push(i)
    emit(coop, 'defend', `🛡️ ${player.name} يدافع (${m.warn.defs.length}/${m.warn.need})`)
  } else if (type === 'free') {
    if (!m.jail) return 'لا يوجد أسير.'
    m.jail.hits++
    emit(coop, 'chain', `🔨 ${player.name} ضرب القيد (${m.jail.hits}/${CFG.jailHits})`)
    if (m.jail.hits >= CFG.jailHits) { emit(coop, 'freed', `🔓 تحرر ${m.jail.name}!`); m.jail = null }
  } else if (type === 'revive') {
    if (m.used[i]) return 'استخدمت الإنعاش هذه المعركة.'
    const dead = coop.players.filter(p => p.finished)
    const p = leech ? pick(dead, 1)[0] : coop.players[target]
    if (!p || !p.finished) return 'لا يوجد زميل ميت.'
    const c = cur(p)
    c.alive = true; c.hp = Math.floor(c.maxHp * (leech ? CFG.leechReviveHp : CFG.reviveHp)); c.debuffs = []
    p.finished = false; m.used[i] = true
    emit(coop, 'revive', `✨ ${player.name} أنعش ${p.name}`, { who: p.name })
  } else return 'أمر غير معروف.'
  return null
}

function view(coop, userId) {
  const m = coop.mech
  if (!m || !m.fx) return null
  const i = coop.players.findIndex(p => p.userId === userId), x = crystalOf(coop)
  return {
    energy: (m.energy || {})[i] || 0, crystal: m.crystal, theme: x, shadow: m.shadow || null,
    warn: m.warn ? { n: m.warn.defs.length, need: m.warn.need, mine: m.warn.defs.includes(i) } : null,
    jail: m.jail ? { name: m.jail.name, hits: m.jail.hits, mine: m.jail.i === i } : null,
    last: !!(m.last && !m.last.healed), canRevive: i >= 0 && !(m.used || {})[i],
    fallen: coop.players.map((p, k) => ({ k, name: p.name, dead: p.finished })).filter(p => p.dead && p.k !== i),
    fx: m.fx
  }
}

module.exports = { CFG, CRYSTALS, fresh, damage, onHp, endRound, startRound, jailed, skip, action, view }
