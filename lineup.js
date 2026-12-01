// Lineup rules: how many slots each team gets, and cleaning up saved/shared lineups
// so they never contain duplicates, wrong-role heroes, or heroes that don't exist.
(function (root) {
  'use strict';

  const FORMATS = ['5-role', '6-role', '5-open'];
  const ROLES = ['tank', 'damage', 'support'];

  function defaults() {
    return { format: '5-role', role: 'damage', current: '', allies: [], enemies: [] };
  }

  // Returns the role for each slot. Your own spot is taken out of the ally list.
  function slots(state) {
    if (state.format === '5-open') {
      return { allies: Array(4).fill('all'), enemies: Array(5).fill('all') };
    }

    const enemies = state.format === '6-role'
      ? ['tank', 'tank', 'damage', 'damage', 'support', 'support']
      : ['tank', 'damage', 'damage', 'support', 'support'];

    const allies = [...enemies];
    allies.splice(allies.indexOf(state.role), 1);
    return { allies, enemies };
  }

  function clean(raw, heroes) {
    const next = defaults();
    const find = key => heroes.find(h => h.key === key);
    if (!raw || typeof raw !== 'object') raw = {};

    if (FORMATS.includes(raw.format)) next.format = raw.format;
    if (ROLES.includes(raw.role) || (next.format === '5-open' && raw.role === 'all')) next.role = raw.role;

    const shape = slots(next);
    for (const side of ['allies', 'enemies']) {
      const seen = new Set();
      next[side] = shape[side].map((role, i) => {
        const hero = find(Array.isArray(raw[side]) ? raw[side][i] : '');
        if (!hero || seen.has(hero.key)) return '';
        if (role !== 'all' && hero.role !== role) return '';
        seen.add(hero.key);
        return hero.key;
      });
    }

    const current = find(raw.current);
    const rightRole = current && (next.role === 'all' || current.role === next.role);
    if (rightRole && !next.allies.includes(current.key)) next.current = current.key;

    return next;
  }

  // When the format or role changes, keep as many of the old picks as still fit.
  function remap(old, format, role, heroes) {
    const next = { ...old, format, role };
    const shape = slots(next);

    for (const side of ['allies', 'enemies']) {
      const pool = Array.from(old[side] || [], key => heroes.find(h => h.key === key)).filter(Boolean);
      next[side] = shape[side].map(slotRole => {
        const index = pool.findIndex(h => slotRole === 'all' || h.role === slotRole);
        return index < 0 ? '' : pool.splice(index, 1)[0].key;
      });
    }

    return clean(next, heroes);
  }

  root.OW_LINEUP = { defaults, slots, clean, remap };
})(globalThis);
