// Team builder page: pick your role, fill in both teams, and see the best picks.
(function () {
  'use strict';

  const store = OW_STORE;
  const engine = OW_ENGINE;
  const esc = store.esc;
  const $ = id => document.getElementById(id);

  const SAVE_KEY = 'counter-swap-lineup-v1';
  const ROLES = ['tank', 'damage', 'support'];
  const SIDES = { allies: 'ally-slots', enemies: 'enemy-slots' };

  const clean = raw => OW_LINEUP.clean(raw, store.heroes);
  const say = text => { $('message').textContent = text; };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const formatScore = n => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
  const capitalize = s => s[0].toUpperCase() + s.slice(1);

  // ---- Load the lineup (shared link > saved lineup > defaults) ----

  let state = clean(OW_LINEUP.defaults());
  try {
    state = clean(JSON.parse(localStorage.getItem(SAVE_KEY)));
  } catch {
    // nothing saved yet
  }

  if (location.hash.startsWith('#lineup=')) {
    try {
      state = clean(JSON.parse(decodeURIComponent(location.hash.slice(8))));
    } catch {
      say("Couldn't read that lineup link. Your saved lineup is still here.");
    }
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch {
      // storage blocked, that's fine
    }
    // Drop the share link from the address bar once it's been loaded.
    if (location.hash.startsWith('#lineup=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  // ---- Rendering ----

  // Builds the <option> list for a dropdown, grouped by role.
  function heroOptions(role, value, taken = []) {
    let html = '<option value="">Unknown / not selected</option>';
    for (const r of ROLES) {
      if (role !== 'all' && role !== r) continue;
      html += `<optgroup label="${capitalize(r)}">`;
      for (const hero of store.heroes.filter(h => h.role === r)) {
        const selected = value === hero.key ? ' selected' : '';
        const disabled = taken.includes(hero.key) && hero.key !== value ? ' disabled' : '';
        html += `<option value="${esc(hero.key)}"${selected}${disabled}>${esc(hero.name)}</option>`;
      }
      html += '</optgroup>';
    }
    return html;
  }

  function renderSlots() {
    $('format').value = state.format;
    $('player-role').value = state.role;
    $('player-role').querySelector('[value="all"]').disabled = state.format !== '5-open';
    $('current-hero').innerHTML = heroOptions(state.role, state.current, state.allies);

    const slots = OW_LINEUP.slots(state);

    for (const [side, containerId] of Object.entries(SIDES)) {
      // Heroes already on this side can't be picked twice.
      const taken = state[side].filter(Boolean);
      if (side === 'allies' && state.current) taken.push(state.current);

      $(containerId).innerHTML = slots[side].map((role, i) => {
        const hero = store.get(state[side][i]);
        const label = `${side === 'allies' ? 'Teammate' : 'Enemy'} ${i + 1}`;
        const picture = hero
          ? store.portrait(hero, 'slot-portrait')
          : '<span class="empty-portrait" aria-hidden="true">+</span>';

        return `
          <div class="slot">
            ${picture}
            <label for="${side}-${i}">
              <span>${label} <small>${role === 'all' ? 'Any role' : role}</small></span>
              <select id="${side}-${i}" data-side="${side}" data-index="${i}">${heroOptions(role, hero?.key || '', taken)}</select>
            </label>
          </div>`;
      }).join('');
    }

    $('ally-count').textContent = `${state.allies.filter(Boolean).length} / ${slots.allies.length} teammates`;
    $('enemy-count').textContent = `${state.enemies.filter(Boolean).length} / ${slots.enemies.length} known`;
  }

  function reasonItems(items, limit = 3) {
    return items.slice(0, limit)
      .map(item => `<li><strong>${esc(item.kind)} · ${esc(item.name)}</strong><span>${esc(item.reason)}</span></li>`)
      .join('');
  }

  // Warnings about the whole team, like "they have Pharah and you have no hitscan".
  function renderTeamNotes(own, enemies) {
    const enemyHas = tag => enemies.some(h => engine.profile(h).tags.includes(tag));
    const weHave = tag => own.some(h => engine.profile(h).tags.includes(tag));
    const notes = [];

    if (enemyHas('air') && !weHave('hitscan')) {
      notes.push("They have a flyer and nobody on your team has hitscan yet. Think about who's going to shoot them down.");
    }
    if (enemyHas('antiheal') && !weHave('cleanse')) {
      notes.push("They have anti-heal and you don't have a cleanse. Play around cover and don't take bad fights.");
    }

    $('composition-notes').innerHTML = notes.length
      ? `<aside class="notice">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</aside>`
      : '';
  }

  // Compares the hero you're on right now to the top pick.
  function renderCurrentPick(allies, enemies, best) {
    const current = store.get(state.current);
    if (!current) {
      $('current-comparison').innerHTML = '';
      return;
    }

    const result = engine.evaluate(current, allies, enemies);
    const gap = Math.round((best.score - result.score) * 10) / 10;
    const verdict = gap > 0
      ? `${esc(best.hero.name)} scores ${gap} ${gap === 1 ? 'point' : 'points'} higher here.`
      : "You're already on one of the best picks.";
    const cautions = result.cautions.length ? `<ul class="reason-list warnings">${reasonItems(result.cautions, 2)}</ul>` : '';

    $('current-comparison').innerHTML = `
      <div class="current-comparison">
        <div>
          <h3>Current pick: ${esc(current.name)} <span class="fit-inline">${formatScore(result.score)} fit</span></h3>
          <p>${verdict} Before you swap, remember you'll lose your ultimate charge, and only switch to a hero you're comfortable playing.</p>
        </div>
        <a href="heroes.html#${esc(current.key)}">View kit ↗</a>
        ${cautions}
      </div>`;
  }

  function recommendationCard(result, index) {
    const { hero } = result;
    const p = engine.profile(hero);
    const tags = p.styles.map(s => `<span class="tag">${esc(s)}</span>`).join('')
      + (p.reviewed ? '' : '<span class="tag">No notes yet</span>');

    const why = result.positive.length
      ? `<ul class="reason-list">${reasonItems(result.positive)}</ul>`
      : '<p class="muted">Nothing specific stands out with these picks. Check the warnings and go with what you\'re comfortable on.</p>';

    const warnings = result.cautions.length
      ? `<details class="caution">
           <summary>Watch out · ${plural(result.cautions.length, 'thing')} to know</summary>
           <ul class="reason-list warnings">${reasonItems(result.cautions, 20)}</ul>
         </details>`
      : '<p class="fine">No big risks flagged. Still not a free win though.</p>';

    return `
      <article class="recommendation panel">
        <div class="rec-header">
          <span class="rank">${String(index + 1).padStart(2, '0')}</span>
          ${store.portrait(hero, 'rec-portrait')}
          <div>
            <h3><a href="heroes.html#${esc(hero.key)}">${esc(hero.name)}</a></h3>
            <span class="meta">${esc(hero.role)}${state.current === hero.key ? ' / CURRENT PICK' : ''}</span>
          </div>
          <div class="fit-score"><strong>${formatScore(result.score)}</strong><span>FIT SCORE</span></div>
        </div>
        <div class="rec-body">
          <div>
            <div class="tags">${tags}</div>
            <p>${esc(p.tip)}</p>
            <a class="text-link" href="heroes.html#${esc(hero.key)}">Stats & abilities ↗</a>
          </div>
          <div>
            <h4>Why this pick</h4>
            ${why}
            ${warnings}
          </div>
        </div>
      </article>`;
  }

  function renderResults() {
    const pickedHeroes = side => state[side].map(key => store.get(key)).filter(Boolean);
    const allies = pickedHeroes('allies');
    const enemies = pickedHeroes('enemies');

    if (!allies.length && !enemies.length) {
      $('composition-notes').innerHTML = '';
      $('current-comparison').innerHTML = '';
      $('recommendation-note').textContent = 'Add at least one teammate or enemy to get picks. You can leave the rest empty.';
      $('recommendations').innerHTML = `
        <div class="empty-state">
          <span class="empty-icon" aria-hidden="true">↗</span>
          <h3>Start with a few heroes.</h3>
          <p>Pick some heroes above and your best options will show up here, along with why.</p>
        </div>`;
      return;
    }

    const results = engine.rank(store.heroes, { role: state.role, allies, enemies });

    $('recommendation-note').textContent =
      `Based on ${plural(allies.length, 'teammate')} and ${plural(enemies.length, 'opponent')}. ` +
      'Empty slots don\'t count. Higher score = more things working in your favor.';

    const ownTeam = [...allies, store.get(state.current)].filter(Boolean);
    renderTeamNotes(ownTeam, enemies);
    renderCurrentPick(allies, enemies, results[0]);
    $('recommendations').innerHTML = results.slice(0, 5).map(recommendationCard).join('');
  }

  function render() {
    renderSlots();
    renderResults();
    save();
  }

  function changeFormat(format, role) {
    state = OW_LINEUP.remap(state, format, role, store.heroes);
    render();
  }

  // ---- Events ----

  $('format').addEventListener('change', () => {
    const format = $('format').value;
    // "Any role" only works in open queue.
    const role = state.role === 'all' && format !== '5-open' ? 'damage' : state.role;
    changeFormat(format, role);
    say('Format changed. Kept the picks that still fit.');
  });

  $('player-role').addEventListener('change', () => {
    changeFormat(state.format, $('player-role').value);
    say('Role changed. Kept the teammates that still fit.');
  });

  $('current-hero').addEventListener('change', () => {
    state.current = $('current-hero').value;
    render();
  });

  for (const [side, containerId] of Object.entries(SIDES)) {
    $(containerId).addEventListener('change', event => {
      const select = event.target;
      if (!select.matches('select[data-side]')) return;

      state[side][Number(select.dataset.index)] = select.value;
      render();
      // Re-rendering replaces the dropdowns, so put focus back where it was.
      document.getElementById(select.id)?.focus();
      say('');
    });
  }

  $('reset').addEventListener('click', () => {
    state = clean({ ...state, current: '', allies: [], enemies: [] });
    render();
    say('Lineup cleared.');
  });

  $('share').addEventListener('click', async () => {
    if (location.protocol === 'file:') {
      say("You're opening this as a local file, so the link won't work for anyone else. Host the site first.");
      return;
    }

    const url = new URL(location.href);
    url.hash = `lineup=${encodeURIComponent(JSON.stringify(state))}`;

    try {
      await navigator.clipboard.writeText(url.href);
      say('Link copied!');
    } catch {
      // Clipboard blocked, so show the link in a box they can copy from.
      const label = document.createElement('label');
      label.textContent = 'Copy this link: ';
      const input = document.createElement('input');
      input.type = 'text';
      input.readOnly = true;
      input.value = url.href;
      label.append(input);
      $('message').replaceChildren(label);
      input.select();
    }
  });

  store.bindRefresh(() => {
    state = clean(state);
    render();
  });

  render();
})();
