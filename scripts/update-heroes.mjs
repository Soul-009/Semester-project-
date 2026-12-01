// Downloads the latest hero data from OverFast and rewrites hero-data.js.
// Run from the project folder:  node scripts/update-heroes.mjs
// If anything fails, the old hero-data.js is left alone.
import fs from 'node:fs/promises';
import vm from 'node:vm';

const API = 'https://overfast-api.tekrop.fr';
const root = new URL('../', import.meta.url);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// One hero per line: much smaller than pretty-printed JSON, but diffs still show which hero changed.
function toFile({ heroes, ...meta }) {
  const head = JSON.stringify(meta).slice(0, -1);
  const body = heroes.map(h => '  ' + JSON.stringify(h)).join(',\n');
  return `/* Retrieved from OverFast API. See README for details. */\nglobalThis.OW_HERO_DATA = ${head},"heroes":[\n${body}\n]};\n`;
}

async function getJson(path) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(API + path, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${path}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      await wait(1000 * (attempt + 1));
    }
  }
  throw lastError;
}

function looksComplete(h) {
  return ['tank', 'damage', 'support'].includes(h.role)
    && h.abilities?.length > 0
    && h.abilities.every(a => typeof a.name === 'string' && typeof a.description === 'string')
    && ['health', 'armor', 'shields', 'total'].every(k => Number.isFinite(h.hitpoints?.[k]) && h.hitpoints[k] >= 0);
}

const roster = await getJson('/heroes');
if (!Array.isArray(roster) || roster.length < 40) throw new Error('Incomplete roster; existing data kept.');

const heroes = [];
for (const [index, { key }] of roster.entries()) {
  if (!/^[a-z0-9-]+$/.test(key)) throw new Error('Invalid hero key from source.');

  const h = await getJson(`/heroes/${key}`);
  if (!looksComplete(h)) throw new Error(`Incomplete profile: ${key}; existing data kept.`);

  heroes.push({
    key,
    name: h.name,
    role: h.role,
    subrole: h.subrole,
    portrait: h.portrait,
    description: h.description,
    hitpoints: h.hitpoints,
    // Only keep the fields the site shows, so hero-data.js stays small.
    abilities: h.abilities.map(a => ({
      name: a.name,
      description: a.description,
      icon: a.icon,
      ...(a.video?.link?.mp4 ? { video: { link: { mp4: a.video.link.mp4 } } } : {}),
    })),
    perks: Object.fromEntries(Object.entries(h.perks || {}).map(([tier, list]) => [
      tier,
      (list || []).map(p => ({ name: p.name, description: p.description })),
    ])),
    source: `https://overwatch.blizzard.com/en-us/heroes/${key}/`,
  });
  console.log(`${index + 1}/${roster.length} ${h.name}`);
  await wait(350);
}

if (new Set(heroes.map(h => h.key)).size !== heroes.length) throw new Error('Duplicate hero keys; existing data kept.');

// Write to a temp file first, then rename, so a crash can't leave a half-written file.
const payload = { fetchedAt: new Date().toISOString(), source: API, heroes };
const pending = new URL('hero-data.js.pending', root);
await fs.writeFile(pending, toFile(payload));
await fs.rename(pending, new URL('hero-data.js', root));

// Let me know if any new heroes still need strategy notes.
const context = vm.createContext({});
vm.runInContext(await fs.readFile(new URL('strategy-data.js', root), 'utf8'), context);
const missing = heroes.filter(h => !context.OW_STRATEGY.profiles[h.key]);

console.log(`Updated ${heroes.length} heroes.`);
console.log(missing.length
  ? `Need strategy notes for: ${missing.map(h => h.name).join(', ')}`
  : 'Every hero has strategy notes.');
