const boxCap = require('./boxCap')
const Player = require('../models/Player')

const rewards = require('../data/coopRewards')

// =========================
// Helpers
// =========================

function random(min, max) {

    return Math.floor(
        Math.random() * (max - min + 1)
    ) + min

}

function chance(percent) {

    return Math.random() * 100 < percent

}
// 🪙 عملات الكو اوب حسب المركز: [آخر مركز بالفئة, A, SS, RAID]
const COIN_TABLE = [
    [1, 200, 400, 700],
    [2, 150, 300, 600],
    [3, 140, 250, 540],
    [5, 100, 190, 450],
    [10, 70, 180, 350],
    [20, 50, 150, 300]
]

function coinsFor(rank, place) {
    const row = COIN_TABLE.find(r => place <= r[0])
    const col = { A: 1, SS: 2, RAID: 3 }[rank]
    return row && col ? row[col] : 0
}

// =========================
// Give Rewards
// =========================

async function giveRewards(coop) {

    const table = rewards[
        coop.boss.rank
    ]

    if (!table) {

        return []

    }

    const result = []

    const leaderboard =

        [...coop.leaderboard]

        .sort(

            (a, b) =>

            b.damage - a.damage

        )

    for (let i = 0; i < leaderboard.length; i++) {

        const row = leaderboard[i]

        // 🛡️ فشل لاعب واحد (بياناته/حفظه) ما يوقف جوائز البقية ولا ينهي القتال بخطأ
        try {

        const player =

            await Player.findOne({

                userId: row.userId

            })

        if (!player) {

            continue

        }

        const reward = {

            gold: random(

                table.gold.min,

                table.gold.max

            ),

            exp: random(

                table.exp.min,

                table.exp.max

            ),

            coins: coinsFor(coop.boss.rank, i + 1),

            boxes: []

        }
              // =========================
        // Equipment Boxes
        // =========================

        for (const box of (table.boxes || [])) {

            if (

                chance(box.chance)

            ) {

                reward.boxes.push({

                    id: box.id,

                    amount: box.amount

                })

            }

        }

        // =========================
        // Top 3 Bonus
        // =========================

        if (i === 0) {

            reward.gold += 500000

            reward.boxes.push({

                id: "sssHigh",

                amount: 1

            })

        }

        else if (i === 1) {

            reward.gold += 300000

            reward.boxes.push({

                id: "sssChance",

                amount: 1

            })

        }

        else if (i === 2) {

            reward.gold += 150000

        }

        // =========================
        // Give Rewards
        // =========================

        // مفاتيح الصناديق عند اللاعب (player.boxes): sss_chance / sss_high
        const BOX_KEYS = {
            sssChance: "sss_chance",
            sssHigh: "sss_high"
        }

        player.money = (player.money || 0) + reward.gold

        // الخبرة: الحقل xp (والرفع التلقائي يتم عند save)
        player.xp = (player.xp || 0) + reward.exp

        player.coopCoins =
            (player.coopCoins || 0)
            + reward.coins

        if (!player.boxes) {
            player.boxes = {}
        }

        for (const box of reward.boxes) {

            const key = BOX_KEYS[box.id] || box.id

            boxCap.giveBoxes(player, key, box.amount)

        }

        if (player.markModified) player.markModified('boxes')

        await player.save()

        result.push({

            rank: i + 1,

            userId: row.userId,

            name: row.name,

            damage: row.damage,

            rewards: reward

        })

        } catch (err) {

            console.log('Co-Op reward error for', row.userId, err && err.message)

        }

    }

    return result

}
// =========================
// Exports
// =========================

module.exports = {

    giveRewards

}
