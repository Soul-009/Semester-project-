// Recommendation engine. Scores each hero against the known allies and enemies
// using the rules in strategy-data.js. Doesn't touch the page, so it can be tested.
(function (root) {
  'use strict';

  const data = root.OW_STRATEGY;

  function profile(hero) {
    const raw = data.profiles[hero.key];
    if (!raw) {
      return {
        styles: [],
        tags: [],
        tip: "I haven't written notes for this hero yet. Check their abilities and play with your team.",
        reviewed: false,
      };
    }
    const [styles, tags, tip] = raw;
    return { styles: styles.split(' '), tags: tags.split(' '), tip, reviewed: true };
  }

  const has = (p, tag) => p.tags.includes(tag);

  // How well two heroes play on the same team.
  function synergy(a, b) {
    if (a.key === b.key) return { score: 0, reasons: [] };

    // A hand-written pair rule wins over the general tag rules.
    const pair = data.synergies.find(([x, y]) => (x === a.key && y === b.key) || (x === b.key && y === a.key));
    if (pair) return { score: pair[2], reasons: [pair[3]] };

    const pa = profile(a);
    const pb = profile(b);
    const reasons = [];
    let score = 0;

    const shared = pa.styles.filter(s => pb.styles.includes(s));
    if (shared.length) {
      score += 0.7;
      reasons.push(`Both like ${shared.join(' / ')} fights, so it's easier to time things together.`);
    }

    if ((has(pa, 'speed') && has(pb, 'close')) || (has(pb, 'speed') && has(pa, 'close'))) {
      score += 1;
      reasons.push('Speed boost helps a close-range hero actually reach the fight.');
    }

    const peels = (x, y, py) => has(x, 'peel') && y.role === 'support' && !has(py, 'mobile');
    if (peels(pa, b, pb) || peels(pb, a, pa)) {
      score += 1;
      reasons.push('Protects a support who has a hard time escaping on their own.');
    }

    const noBigHeals = [pa, pb].every(p => !has(p, 'burst-heal') && !has(p, 'area-heal'));
    if (a.role === 'support' && b.role === 'support' && noBigHeals) {
      score -= 0.7;
      reasons.push('Neither support has big burst or area healing, so heavy pressure can be rough.');
    }

    return { score, reasons };
  }

  // How well hero A does against enemy B (one direction only).
  function counter(a, b) {
    const pair = data.counters.find(([x, y]) => x === a.key && y === b.key);
    if (pair) return { score: pair[2], reasons: [pair[3]] };

    const pa = profile(a);
    const pb = profile(b);
    const reasons = [];
    let score = 0;

    if (has(pb, 'air') && has(pa, 'hitscan')) {
      score += 1.5;
      reasons.push('Hitscan can shoot flyers out of the sky. You still need cover and good aim.');
    }
    if (has(pb, 'air') && has(pa, 'close') && !has(pa, 'air')) {
      score -= 0.8;
      reasons.push("Hard to hit someone in the air when you're a close-range hero.");
    }
    if (has(pb, 'self-heal') && has(pa, 'antiheal')) {
      score += 1.5;
      reasons.push('Anti-heal shuts down self-healing if they have no cleanse.');
    }
    if (has(pb, 'antiheal') && has(pa, 'cleanse')) {
      score += 1.5;
      reasons.push('A well-timed cleanse can remove anti-heal from a teammate.');
    }
    if (has(pb, 'sniper') && has(pa, 'mobile') && pa.styles.includes('dive')) {
      score += 1;
      reasons.push('Mobile divers can jump a sniper and push them off their spot.');
    }

    return { score, reasons };
  }

  function evaluate(hero, allies, enemies) {
    const positive = [];
    const cautions = [];
    let score = 0;

    for (const ally of allies) {
      const result = synergy(hero, ally);
      score += result.score;
      const list = result.score < 0 ? cautions : positive;
      result.reasons.forEach(reason => list.push({ kind: 'Ally', name: ally.name, reason }));
    }

    for (const enemy of enemies) {
      const good = counter(hero, enemy);
      const bad = counter(enemy, hero);
      score += good.score - bad.score;

      const list = good.score < 0 ? cautions : positive;
      good.reasons.forEach(reason => list.push({ kind: 'Enemy', name: enemy.name, reason }));

      if (bad.score > 0) {
        bad.reasons.forEach(reason => cautions.push({ kind: 'Threat', name: enemy.name, reason: `${enemy.name}: ${reason}` }));
      }
    }

    return { hero, score: Math.round(score * 10) / 10, positive, cautions, reviewed: profile(hero).reviewed };
  }

  // Best picks first. Ties go alphabetical. Heroes already on your team are skipped.
  function rank(heroes, { role, allies = [], enemies = [] }) {
    const taken = new Set(allies.map(h => h.key));
    return heroes
      .filter(h => (role === 'all' || h.role === role) && !taken.has(h.key))
      .map(h => evaluate(h, allies, enemies))
      .sort((a, b) => b.score - a.score || a.hero.name.localeCompare(b.hero.name));
  }

  root.OW_ENGINE = { profile, synergy, counter, evaluate, rank };
})(globalThis);
