# PRISM · ГРАНИ

Live: https://itpnews.github.io/prism/

A card-based reflection app at the intersection of three things that don't usually meet:

- **Format** — swipe-style microlearning cards (the Duolingo/Headway mechanic), applied to questions that don't have a single right answer instead of facts to memorize.
- **Content** — comparative philosophy and religion (Stoicism, Buddhism, Confucianism, Existentialism, Ubuntu, Sufism) plus psychology, held to an academic citation bar: every FACT card carries an honest evidence-status label (robustly replicated / real but smaller than sold / contested), every MIRROR card's voice traces to a primary source.
- **Memory** — unlike a one-time personality quiz, MIRROR-card answers accumulate on-device over time: a drift portrait surfaces when you've genuinely changed your mind, and a differing voice is raised and framed as disagreement with your specific choice rather than left in a flat list.

120 cards across 8 decks. No account system, no server — everything (theme, language, answer history) lives in `localStorage` on your device; a "reset" button clears it all, including the answer history.

## Running it locally

No build step. Open `index.html` in a browser, or serve the folder with any static file server:

```bash
python3 -m http.server 8000
```

## Structure

```
index.html       markup shell
css/styles.css   all styling (light theme default, dark via a toggle)
js/data.js       card content, UI copy, lens/deck metadata — no logic
js/app.js        rendering, state, event handling
img/             app icon
```

## Status

Prototype. Built and iterated in collaboration with Claude (Anthropic). Content sourcing and citation notes live in the project's internal build log, not in this repo.

## License

Copyright (c) 2026 itpnews. All rights reserved — see [LICENSE](LICENSE). Source is visible for review; no permission is granted to use, copy, or redistribute it.
