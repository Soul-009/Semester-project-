# Overwatch Counter Swap

My semester project: a fan-made Overwatch site that helps you pick a hero. You put in your team and the enemy team, and it suggests heroes for your role and explains why.

## Pages

- **Home** (`index.html`): intro page.
- **Team builder** (`character-select.html`): pick a format (5v5, 6v6, or open queue) and your role, then fill in the heroes you know. It shows the top 5 picks with reasons and warnings. Your lineup saves automatically, and you can copy a link to share it.
- **Hero guide** (`heroes.html`): search all 54 heroes and see their health, abilities, perks, tips, and who they're good or bad against.

## Running it

Just open `index.html` in a browser. No install or build step needed.

Share links only work if the site is hosted somewhere (GitHub Pages, or VS Code's Live Server extension for testing).

## How the picks work

The picks come from rules I wrote in `strategy-data.js`, **not** real win rates. Each hero has playstyle tags (like `dive`, `hitscan`, `antiheal`), and there are specific rules for well-known combos (like Ana + Genji or Winston into Widowmaker). The score is just a total:

- **+** for playing well with your teammates
- **+** for having tools against the enemy
- **−** for enemies that are good against you

The logic is in `recommendations.js`. Maps, rank, perks, and player skill aren't part of it.

## Hero data

Hero stats, abilities, and portraits come from the [OverFast API](https://overfast-api.tekrop.fr/), which pulls them from [Blizzard's hero pages](https://overwatch.blizzard.com/en-us/heroes/). A copy is saved in `hero-data.js` so the site works offline.

To update it (needs Node.js 20+):

```
node scripts/update-heroes.mjs
```

It will tell you if a new hero needs strategy notes added to `strategy-data.js`. The "Refresh hero data" button on the site also works, but only updates your own browser.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `character-select.html`, `heroes.html` | The three pages |
| `styles.css` | All the styling |
| `character-select.js` | Team builder page |
| `heroes.js` | Hero guide page |
| `hero-store.js` | Loads hero data and handles the refresh button |
| `lineup.js` | Team slot rules and cleaning up saved lineups |
| `recommendations.js` | Scores and ranks heroes |
| `strategy-data.js` | My playstyle notes and matchup rules |
| `hero-data.js` | Saved hero data (generated, don't edit by hand) |
| `scripts/update-heroes.mjs` | Updates `hero-data.js` |
| `tests/` | Tests, run with `node --test tests/` |

---

Overwatch and all hero names and art belong to Blizzard Entertainment. This project isn't affiliated with Blizzard.
