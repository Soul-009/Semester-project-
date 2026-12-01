// Shared hero data + helpers used by both the team builder and the hero guide.
// Starts with the bundled snapshot (hero-data.js). The "Refresh" button can pull
// fresh data from OverFast, but only swaps it in if the whole download is valid.
(function (root) {
  'use strict';

  const API = 'https://overfast-api.tekrop.fr';
  const CACHE_KEY = 'counter-swap-heroes-v1';
  const ROLES = ['tank', 'damage', 'support'];
  const HP_KEYS = ['health', 'armor', 'shields', 'total'];

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  function validHero(h) {
    return Boolean(h)
      && /^[a-z0-9-]+$/.test(h.key)
      && typeof h.name === 'string'
      && ROLES.includes(h.role)
      && Boolean(h.hitpoints)
      && HP_KEYS.every(k => Number.isFinite(h.hitpoints[k]) && h.hitpoints[k] >= 0)
      && Array.isArray(h.abilities)
      && h.abilities.length > 0
      && h.abilities.every(a => typeof a.name === 'string' && typeof a.description === 'string');
  }

  function validPayload(p) {
    return Boolean(p)
      && Number.isFinite(Date.parse(p.fetchedAt))
      && Array.isArray(p.heroes)
      && p.heroes.length >= 40
      && new Set(p.heroes.map(h => h.key)).size === p.heroes.length
      && p.heroes.every(validHero);
  }

  // Escape text before putting it into HTML.
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

  // Only allow https links (blocks things like javascript: URLs).
  function safeUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }

  // Use the browser's cached copy if it's newer than the bundled one.
  let payload = root.OW_HERO_DATA;
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (validPayload(cached) && Date.parse(cached.fetchedAt) > Date.parse(payload.fetchedAt)) payload = cached;
  } catch {
    // No storage or bad cache. Just use the bundled data.
  }

  // Fetch from the API, retrying a couple of times if it fails.
  async function getJson(path) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(API + path, { signal: AbortSignal.timeout(20000), cache: 'no-store' });
        if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
        return await response.json();
      } catch (error) {
        lastError = error;
        if (attempt < 2) await wait(1200 * (attempt + 1));
      }
    }
    throw lastError;
  }

  const store = {
    esc,
    safeUrl,

    get heroes() {
      return payload.heroes;
    },

    get(key) {
      return payload.heroes.find(h => h.key === key);
    },

    portrait(hero, className = '') {
      return `<img class="${esc(className)}" src="${esc(safeUrl(hero.portrait))}" alt="" loading="lazy" onerror="this.hidden=true">`;
    },

    status() {
      const date = new Date(payload.fetchedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      return `${payload.heroes.length} heroes · Data from ${date} · OverFast / Blizzard`;
    },

    // Downloads every hero. Returns false if it worked but couldn't be saved to the browser.
    async refresh(onProgress) {
      const roster = await getJson('/heroes');
      if (!Array.isArray(roster) || roster.length < 40) throw new Error('The source returned an incomplete roster.');

      const heroes = [];
      for (const [i, h] of roster.entries()) {
        if (!/^[a-z0-9-]+$/.test(h.key)) throw new Error('Invalid hero key from source.');
        onProgress(`Refreshing ${i + 1}/${roster.length}: ${h.name}…`);

        const detail = await getJson(`/heroes/${h.key}`);
        const hero = { ...detail, key: h.key, source: `https://overwatch.blizzard.com/en-us/heroes/${h.key}/` };
        if (!validHero(hero)) throw new Error(`Incomplete profile for ${h.name}.`);
        heroes.push(hero);

        await wait(350); // go easy on the free API
      }

      const updated = { fetchedAt: new Date().toISOString(), source: API, heroes };
      if (!validPayload(updated)) throw new Error('The new dataset failed validation.');
      payload = updated;

      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    },

    // Hooks up the "Refresh hero data" button and status text on a page.
    bindRefresh(onChange) {
      const status = document.querySelector('#data-status');
      const button = document.querySelector('#refresh-data');
      status.textContent = store.status();

      button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Refreshing…';
        try {
          const saved = await store.refresh(text => { status.textContent = text; });
          onChange();
          status.textContent = store.status() + (saved ? '' : " · Couldn't save to this browser, so it only applies to this page.");
        } catch {
          status.textContent = `Couldn't refresh right now. Still using the ${payload.heroes.length}-hero snapshot.`;
        } finally {
          button.disabled = false;
          button.textContent = 'Refresh hero data';
        }
      });
    },
  };

  root.OW_STORE = store;
})(globalThis);
