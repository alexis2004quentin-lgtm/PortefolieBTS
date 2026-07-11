# CLAUDE.md — Contexte du dépôt

## Contenu du dépôt

Ce dépôt contient DEUX choses indépendantes :

1. **Portfolio BTS SIO SISR** (racine) — site statique HTML/CSS/JS (index.html, e4.html, e5.html, veille.html…). Ne pas le casser lors des travaux sur le bot.
2. **PokeStockWatcher** (`pokestockwatcher/`) — bot Discord Node.js de surveillance de stock Pokémon TCG + veille actus. C'est le projet actif.

## PokeStockWatcher — l'essentiel

- **Stack** : Node.js ≥ 18, Discord.js v14 (bot classique, PAS webhook — nécessaire pour les slash commands), Playwright/Chromium (scraping avec rendu JS), better-sqlite3, node-cron, rss-parser.
- **Entrée** : `pokestockwatcher/src/index.js` (bot + cron stock toutes les N min + cron veille quotidien, TZ Europe/Paris).
- **Contrat scraper** : chaque scraper étend `BaseScraper` (`src/scrapers/base.js`) et retourne des objets `{ enseigne, produit, region, magasin, disponible, prix, url, timestamp }`. Registre dans `src/scrapers/index.js` — pour ajouter une enseigne : créer le fichier + l'ajouter au registre, rien d'autre.
- **Règle d'alerte** : uniquement sur transition indisponible → disponible (comparaison avec le dernier état en base par (enseigne, produit, magasin)). Premier relevé = baseline silencieuse.
- **Drives (Auchan/Leclerc)** : le stock est lié à UN magasin ; dans `products.json` la valeur de l'enseigne est un tableau `[{ url, magasin, region }]` avec l'URL déjà scopée sur le drive.
- **Anti-bot** : `AntiBotError` levée sur détection captcha/Datadome, PAS de retry dessus (insister aggrave le blocage). Amazon/Carrefour/Leclerc Drive sont fragiles par nature — c'est documenté et assumé, ne pas « forcer » de contournement.
- **Base SQLite** (`data/pokestock.db`, gitignorée) : tables `products` (source de vérité des produits, seedée depuis `config/products.json` au démarrage), `stock_history`, `annonces` (dédoublonnage veille par URL unique), `scans` (pour `/status`).
- **Tests manuels sans Discord** : `npm run scan:once` et `npm run veille:once` (alertes en console).

## État d'avancement (mise à jour : 2026-07-11)

- ✅ Socle complet : config (.env + JSON), DB, logger (console + fichier), crons
- ✅ Scraper Fnac (stock en ligne fiable ; stock magasin par code postal en best effort derrière `FNAC_STORE_PICKUP`)
- ✅ Scrapers Cultura, Amazon, Carrefour, Auchan Drive, Leclerc Drive (best effort, sélecteurs à valider en conditions réelles)
- ✅ Bot Discord : embeds stock/actus + `/magasins`, `/ajouter-produit`, `/status`
- ✅ Module veille : RSS Pokébip + scraping pokemon.com/fr/actualites, filtre mots-clés, anti-doublons
- ⬜ Validation des sélecteurs en conditions réelles (à faire par l'utilisateur en local : `npm run scan:once`, `HEADLESS=false` pour debug)
- ⬜ Stock magasin Cultura (v2)
- ⬜ Sources de veille supplémentaires (Pokékalos, Poketournois) si flux RSS disponibles

## Conventions

- Code et commentaires en **français** (cohérent avec l'existant).
- Logs via `logger.child('Scope')`, jamais `console.log` direct dans src/.
- Aucun secret en dur : tout passe par `.env` (gitignoré, modèle dans `.env.example`).
- Les scrapers ne doivent JAMAIS faire planter le cycle global : try/catch par enseigne dans `src/scan.js`.
