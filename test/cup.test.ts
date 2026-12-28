import assert from 'node:assert/strict'
import test from 'node:test'
import { drawGames, pointsFor, rankBy, validPicks } from '../shared/cup.ts'
import { fairTime, parse } from '../shared/protocol.ts'

test('ניקוד: 4, 2, 1, 0 לפי מקום, ותיקו מקבל אותו ניקוד', () => {
  assert.deepEqual(pointsFor([['a'], ['b'], ['c'], ['d']]), { a: 4, b: 2, c: 1, d: 0 })
  assert.deepEqual(pointsFor([['a', 'b'], ['c'], ['d']]), { a: 4, b: 4, c: 1, d: 0 })
  assert.deepEqual(pointsFor([['a'], ['b', 'c', 'd']]), { a: 4, b: 2, c: 2, d: 2 })
  assert.deepEqual(pointsFor([['a'], ['b']]), { a: 4, b: 2 })
})

test('דירוג: שווים נמצאים באותה קבוצה, והמדד השני שובר שוויון', () => {
  const s: Record<string, number[]> = { a: [1, 5], b: [3, 0], c: [1, 5], d: [1, 9] }
  assert.deepEqual(rankBy(['a', 'b', 'c', 'd'], id => s[id]), [['b'], ['d'], ['a', 'c']])
  // Two survivors have an infinite time of death; that is a tie and not NaN.
  assert.deepEqual(rankBy(['a', 'b'], () => [Infinity]), [['a', 'b']])
})

test('הגרלה: בלי חזרות כשיש מספיק משחקים', () => {
  const all = Array.from({ length: 50 }, (_, i) => i + 1)
  for (let i = 0; i < 300; i++) {
    const g = drawGames(all, 7, Math.random)
    assert.equal(g.length, 7)
    assert.equal(new Set(g).size, 7)
  }
})

test('הגרלה: כשיש מעט משחקים יש חזרות, אבל לא פעמיים ברצף', () => {
  for (let i = 0; i < 300; i++) {
    const g = drawGames([1, 6, 28], 7, Math.random)
    assert.equal(g.length, 7)
    assert.equal(new Set(g.slice(0, 3)).size, 3)
    g.forEach((id, k) => assert.notEqual(id, g[k + 1]))
  }
})

test('בחירת המארח', () => {
  assert.ok(validPicks([1, 6], 3, [1, 6, 28]))
  assert.ok(!validPicks([1, 1], 3, [1, 6, 28]), 'יש מספיק משחקים, אז אין חזרות')
  assert.ok(validPicks([1, 1, 6, 1, 1], 5, [1, 6, 28]), 'אין מספיק משחקים, אז מותר לחזור')
  assert.ok(!validPicks([1, 6, 28, 1], 3, [1, 6, 28]), 'יותר משחקים מסיבובים')
  assert.ok(!validPicks([2], 3, [1, 6, 28]), 'משחק שעוד לא קיים')
})

test('הודעות לא תקינות נזרקות', () => {
  const look = { name: 'דנה', char: 1, color: 2 }
  assert.ok(parse(JSON.stringify({ t: 'create', look })))
  for (const bad of ['', '{', 'null', '5', '{"t":"x"}', '{"t":"in","d":1,"at":5,"v":5}', '{"t":"in","d":true,"at":"5","v":5}', '{"t":"join","code":"12a4"}',
    JSON.stringify({ t: 'create', look: { ...look, char: 99 } }), JSON.stringify({ t: 'set', rounds: 4, mode: 'pick', picks: [] }),
    JSON.stringify({ t: 'set', rounds: 3, mode: 'pick', picks: [1.5] })]) assert.equal(parse(bad), null, bad)
  const long = parse(JSON.stringify({ t: 'create', look: { ...look, name: '\u202E' + 'א'.repeat(50) } }))
  assert.equal(long?.t === 'create' && long.look.name, 'א'.repeat(12))
})

test('זמן לחיצה: מתקבל רק אם החיבור של השחקן מאפשר אותו', () => {
  assert.equal(fairTime(900, 1000, 150), 900)
  assert.equal(fairTime(100, 1000, 150), 1000, 'מוקדם מדי, אז נספר זמן ההגעה')
  assert.equal(fairTime(1500, 1000, 150), 1000, 'מהעתיד')
  assert.equal(fairTime(300, 1000, 99999), 1000, 'גם חיבור איטי מאוד לא נותן חלון בלי סוף')
})
