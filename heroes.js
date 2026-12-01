// Hero guide page: searchable roster on the left, selected hero's details on the right.
(function () {
  'use strict';

  const store = OW_STORE;
  const engine = OW_ENGINE;
  const esc = store.esc;
  const $ = id => document.getElementById(id);

  const PATCH_NOTES = 'https://overwatch.blizzard.com/en-us/news/patch-notes/';
  const external = (href, text, className = '') =>
    `<a${className ? ` class="${className}"` : ''} href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

  // Open the hero from the URL (heroes.html#ana), otherwise the first one.
  let selected = store.get(location.hash.slice(1))?.key || store.heroes[0].key;

  function renderRoster() {
    const search = $('hero-search').value.trim().toLowerCase();
    const role = $('role-filter').value;

    const heroes = store.heroes.filter(h => {
      if (role !== 'all' && h.role !== role) return false;
      const p = engine.profile(h);
      const searchable = [h.name, h.role, ...p.styles, ...p.tags, ...h.abilities.map(a => a.name)].join(' ').toLowerCase();
      return searchable.includes(search);
    });

    $('result-count').textContent = `${heroes.length} of ${store.heroes.length} heroes`;

    if (!heroes.length) {
      $('hero-roster').innerHTML = '<p class="notice">No heroes match that. Try a different name, ability, or role.</p>';
      return;
    }

    $('hero-roster').innerHTML = heroes.map(h => {
      const isSelected = selected === h.key;
      return `
        <button class="hero-tile${isSelected ? ' selected' : ''}" type="button" data-hero="${esc(h.key)}" aria-pressed="${isSelected}">
          ${store.portrait(h, 'tile-portrait')}
          <span><strong>${esc(h.name)}</strong><small>${esc(h.role)}</small></span>
        </button>`;
    }).join('');
  }

  // Top 5 heroes for "play with", "good against", or "watch out for".
  function relationList(hero, kind) {
    const scoreAgainst = other => {
      if (kind === 'synergy') return engine.synergy(hero, other);
      if (kind === 'strong') return engine.counter(hero, other);
      return engine.counter(other, hero);
    };

    const top = store.heroes
      .filter(other => other.key !== hero.key)
      .map(other => ({ other, ...scoreAgainst(other) }))
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score || a.other.name.localeCompare(b.other.name))
      .slice(0, 5);

    if (!top.length) return '<p class="muted">Nothing specific here yet.</p>';

    const items = top.map(r => `
      <li>
        <a href="#${esc(r.other.key)}">${esc(r.other.name)} ↗</a>
        <p>${esc(r.reasons.join(' '))}</p>
      </li>`).join('');
    return `<ul class="matchup-list">${items}</ul>`;
  }

  function perkSection(hero) {
    const groups = Object.entries(hero.perks || {}).filter(([, perks]) => Array.isArray(perks) && perks.length);
    if (!groups.length) return '<p class="muted">No perk info for this hero.</p>';

    return groups.map(([tier, perks]) => `
      <h4>${esc(tier)} perks</h4>
      <div class="perk-grid">
        ${perks.map(perk => `<article><strong>${esc(perk.name)}</strong><p>${esc(perk.description)}</p></article>`).join('')}
      </div>`).join('');
  }

  function abilityList(hero) {
    return hero.abilities.map(a => {
      const icon = a.icon ? `<img src="${esc(store.safeUrl(a.icon))}" alt="" loading="lazy" onerror="this.hidden=true">` : '';
      const video = store.safeUrl(a.video?.link?.mp4);
      return `
        <article class="ability">
          ${icon}
          <div>
            <h4>${esc(a.name)}</h4>
            <p>${esc(a.description)}</p>
            ${video ? `<button class="text-link video-button" type="button" data-video="${esc(video)}" data-title="${esc(a.name)}">▶ Watch video</button>` : ''}
          </div>
        </article>`;
    }).join('');
  }

  function renderDetail() {
    const h = store.get(selected);
    if (!h) return;
    const p = engine.profile(h);
    const hp = h.hitpoints;
    const stat = (value, label) => `<div><strong>${esc(value)}</strong><span>${label}</span></div>`;

    $('hero-detail').innerHTML = `
      <div class="profile-heading">
        ${store.portrait(h, 'profile-portrait')}
        <div>
          <h2>${esc(h.name)}</h2>
          <p class="meta">${esc(h.role)}${h.subrole ? ` / ${esc(h.subrole)}` : ''}</p>
          <div class="tags">${p.styles.map(s => `<span class="tag">${esc(s)}</span>`).join('')}</div>
        </div>
      </div>

      <p class="hero-description">${esc(h.description)}</p>

      <div class="stats" aria-label="Health">
        ${stat(hp.total, 'Total HP')}
        ${stat(hp.health, 'Health')}
        ${stat(hp.armor, 'Armor')}
        ${stat(hp.shields, 'Shields')}
      </div>
      <p class="fine">Base values. Total HP includes armor and shields. Perks and patches can change these.</p>

      <section class="profile-section">
        <h3>How to play</h3>
        <p>${esc(p.tip)}</p>
        ${p.reviewed ? '' : '<p class="notice">I haven\'t written notes for this hero yet, so their picks might be off.</p>'}
      </section>

      <section class="profile-section">
        <div class="section-top"><h3>Abilities</h3><span class="tag">${h.abilities.length} abilities</span></div>
        <div class="abilities">${abilityList(h)}</div>
        <p class="fine">Exact damage and cooldown numbers aren't included. Check in-game or the patch notes for those.</p>
      </section>

      <details class="profile-section">
        <summary>Hero perks</summary>
        ${perkSection(h)}
      </details>

      <section class="profile-section">
        <h3>Who to play with</h3>
        ${relationList(h, 'synergy')}
      </section>

      <section class="profile-section">
        <h3>Good against</h3>
        ${relationList(h, 'strong')}
      </section>

      <section class="profile-section">
        <h3>Watch out for</h3>
        ${relationList(h, 'weak')}
      </section>

      <div class="profile-links">
        <a class="button primary" href="character-select.html">Build a lineup ↗</a>
        ${external(store.safeUrl(h.source), 'Official hero page ↗')}
        ${external(PATCH_NOTES, 'Patch notes ↗')}
      </div>`;
  }

  function showHero(key) {
    selected = key;
    renderRoster();
    renderDetail();
  }

  $('hero-search').addEventListener('input', renderRoster);
  $('role-filter').addEventListener('change', renderRoster);

  $('hero-roster').addEventListener('click', event => {
    const button = event.target.closest('button[data-hero]');
    if (!button) return;
    location.hash = button.dataset.hero; // triggers hashchange below
    showHero(button.dataset.hero);
    document.querySelector(`[data-hero="${selected}"]`)?.focus();
  });

  // ---- Ability video popup ----

  const player = $('video-player');
  const video = player.querySelector('video');

  $('hero-detail').addEventListener('click', event => {
    const button = event.target.closest('button[data-video]');
    if (!button) return;
    $('video-title').textContent = button.dataset.title;
    video.src = button.dataset.video;
    player.showModal();
    video.play().catch(() => {}); // autoplay can be blocked, they can still press play
  });

  // Stops the video and closes the popup. Safe to call more than once.
  function closePlayer() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (player.open) player.close();
  }

  $('video-close').addEventListener('click', closePlayer);
  player.addEventListener('cancel', closePlayer); // Esc key
  player.addEventListener('close', closePlayer);  // backup, in case it closes some other way

  // Clicking the dark area outside the video closes it.
  player.addEventListener('click', event => {
    if (event.target === player) closePlayer();
  });

  // Handles the back button and the matchup links (#hero-key).
  window.addEventListener('hashchange', () => {
    const hero = store.get(location.hash.slice(1));
    if (hero && hero.key !== selected) showHero(hero.key);
  });

  store.bindRefresh(() => {
    if (!store.get(selected)) selected = store.heroes[0].key;
    showHero(selected);
  });

  showHero(selected);
})();
