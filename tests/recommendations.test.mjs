// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Load the browser scripts into a sandbox so we can test them without a page.
async function load(files, globals = {}) {
  const context = vm.createContext(globals);
  for (const file of files) {
    vm.runInContext(await fs.readFile(new URL(`../${file}`, import.meta.url), 'utf8'), context);
  }
  return context;
}

const context = await load(['hero-data.js', 'strategy-data.js', 'recommendations.js', 'lineup.js']);
const heroes = context.OW_HERO_DATA.heroes;
const engine = context.OW_ENGINE;
const lineup = context.OW_LINEUP;
const strategy = context.OW_STRATEGY;
const hero = key => heroes.find(h => h.key === key);

// Fake browser bits for testing the refresh button logic.
const fakeBrowser = (fetch, setItem = () => {}) => ({
  URL,
  AbortSignal,
  fetch,
  setTimeout: callback => callback(),
  localStorage: { getItem: () => null, setItem },
});

// ---- Data checks ----

test('every hero has complete data and strategy notes', () => {
  assert.ok(heroes.length >= 54);
  assert.equal(new Set(heroes.map(h => h.key)).size, heroes.length);

  for (const h of heroes) {
    assert.ok(['tank', 'damage', 'support'].includes(h.role));
    assert.ok(h.name);
    assert.ok(h.abilities.length);
    assert.ok(h.abilities.every(a => a.name && a.description));
    assert.equal(h.hitpoints.total, h.hitpoints.health + h.hitpoints.armor + h.hitpoints.shields);
    assert.ok(engine.profile(h).reviewed, `Missing strategy: ${h.key}`);
  }
});

test('pair rules use real heroes, have reasons, and are not duplicated', () => {
  for (const list of [strategy.synergies, strategy.counters]) {
    const seen = new Set();
    for (const [a, b, score, reason] of list) {
      assert.ok(hero(a), a);
      assert.ok(hero(b), b);
      assert.notEqual(a, b);
      assert.ok(score > 0);
      assert.ok(reason.length > 15);

      // Synergy goes both ways, counters only one way.
      const key = list === strategy.synergies ? [a, b].sort().join(':') : `${a}:${b}`;
      assert.ok(!seen.has(key), `Duplicate ${key}`);
      seen.add(key);
    }
  }
});

// ---- Recommendation engine ----

test('only shows your role and skips teammates, but allows enemy mirrors', () => {
  const ranked = engine.rank(heroes, { role: 'support', allies: [hero('ana')], enemies: [hero('kiriko')] });
  assert.ok(ranked.every(r => r.hero.role === 'support' && r.hero.key !== 'ana'));
  assert.ok(ranked.some(r => r.hero.key === 'kiriko'));
});

test('allies and enemies both change the score, with reasons', () => {
  const alone = engine.evaluate(hero('genji'), [], []);
  const withAna = engine.evaluate(hero('genji'), [hero('ana')], []);
  const vsWinston = engine.evaluate(hero('genji'), [], [hero('winston')]);

  assert.ok(withAna.score > alone.score);
  assert.ok(withAna.positive.some(r => r.name === 'Ana'));
  assert.ok(vsWinston.score < alone.score);
  assert.ok(vsWinston.cautions.some(r => r.name === 'Winston'));
});

test('anti-heal and cleanse counters go in the right direction', () => {
  assert.ok(engine.counter(hero('ana'), hero('roadhog')).score > 0);
  assert.ok(engine.counter(hero('kiriko'), hero('ana')).score > 0);

  const roadhog = engine.evaluate(hero('roadhog'), [], [hero('ana')]);
  assert.ok(roadhog.score < 0);
  assert.ok(roadhog.cautions.length);
});

test('hitscan beats close-range heroes into a flyer', () => {
  const soldier = engine.evaluate(hero('soldier-76'), [], [hero('pharah')]);
  const reaper = engine.evaluate(hero('reaper'), [], [hero('pharah')]);
  assert.ok(soldier.score > reaper.score);
  assert.ok(reaper.cautions.length);
});

test('synergy is the same in both directions', () => {
  assert.equal(
    engine.synergy(hero('lucio'), hero('reinhardt')).score,
    engine.synergy(hero('reinhardt'), hero('lucio')).score,
  );
});

test('a brand new hero without notes still works', () => {
  const newHero = { ...hero('tracer'), key: 'future-hero', name: 'Future Hero' };
  const result = engine.evaluate(newHero, [hero('ana')], [hero('reaper')]);
  assert.equal(result.reviewed, false);
  assert.ok(Number.isFinite(result.score));
  assert.equal(engine.profile(newHero).styles.length, 0);
});

test('empty teams give everyone a score of 0, sorted alphabetically', () => {
  const ranked = engine.rank(heroes, { role: 'all' });
  assert.ok(ranked.every(r => r.score === 0));
  assert.equal(ranked[0].hero.name, 'Ana');
});

test('every hero can be scored against every other hero', () => {
  for (const h of heroes) {
    const result = engine.evaluate(h, heroes.filter(x => x.key !== h.key), heroes);
    assert.ok(Number.isFinite(result.score));
    assert.ok(result.positive.every(v => v.reason && v.name));
    assert.ok(result.cautions.every(v => v.reason && v.name));
  }
});

// ---- Lineup rules ----

test('partly filled lineups survive a format change', () => {
  const raw = { format: '5-role', role: 'damage', allies: [], enemies: [] };
  raw.allies[2] = 'ana';
  raw.enemies[1] = 'pharah';

  const next = lineup.remap(raw, '6-role', 'damage', heroes);
  assert.equal(next.allies.length, 5);
  assert.equal(next.enemies.length, 6);
  assert.ok(next.allies.includes('ana'));
  assert.ok(next.enemies.includes('pharah'));

  const reset = lineup.clean(null, heroes);
  assert.equal(reset.allies.length, 4);
  assert.equal(reset.enemies.length, 5);
});

test('saved or shared lineups cannot sneak in duplicates or wrong roles', () => {
  const result = lineup.clean({
    format: '5-role',
    role: 'support',
    current: 'ana',
    allies: ['ana', 'genji', 'genji', 'ana'],
    enemies: ['winston', 'pharah', 'pharah', 'nonexistent', 'ana'],
  }, heroes);

  assert.equal(result.allies[0], '');
  assert.equal(result.allies[2], '');
  assert.equal(result.current, '');
  assert.equal(result.enemies[2], '');
  assert.equal(result.enemies[3], '');
});

test('"any role" only works in open queue', () => {
  for (const format of ['5-role', '6-role', '5-open']) {
    for (const role of ['tank', 'damage', 'support', 'all']) {
      const state = lineup.clean({ format, role }, heroes);
      const slots = lineup.slots(state);
      assert.equal(slots.enemies.length, format === '6-role' ? 6 : 5);
      assert.equal(slots.allies.length, slots.enemies.length - 1);
      if (format !== '5-open') assert.notEqual(state.role, 'all');
    }
  }
});

// ---- Refresh button ----

test('a failed refresh keeps the bundled data', async () => {
  const local = await load(['hero-data.js', 'hero-store.js'], fakeBrowser(async () => ({ ok: false, status: 503 })));
  const before = local.OW_STORE.heroes;

  await assert.rejects(local.OW_STORE.refresh(() => {}), /503/);
  assert.equal(local.OW_STORE.heroes, before);
  assert.equal(local.OW_STORE.heroes.length, heroes.length);
});

test('a half-finished refresh never replaces the data', async () => {
  let requests = 0;
  const fetch = async () => ({
    ok: true,
    json: async () => {
      requests++;
      if (requests === 1) return heroes;      // roster
      if (requests === 2) return hero('ana'); // first hero is fine
      return { name: 'Incomplete Hero' };     // second hero is broken
    },
  });
  const local = await load(['hero-data.js', 'hero-store.js'], fakeBrowser(fetch, () => {
    throw Error('should not save a partial update');
  }));
  const before = local.OW_STORE.heroes;

  await assert.rejects(local.OW_STORE.refresh(() => {}), /Incomplete profile/);
  assert.equal(local.OW_STORE.heroes, before);
});
