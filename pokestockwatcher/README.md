# PokeStockWatcher 🔔

Bot Discord de surveillance de stock de produits Pokémon TCG (boosters, coffrets ETB, displays…) sur les enseignes françaises, avec veille des sorties et actualités Pokémon.

**Usage personnel / veille uniquement** — pas de revente automatisée. Respecte les sites scrappés : fréquences raisonnables, délais aléatoires, abandon propre en cas de protection anti-bot.

## Fonctionnalités

- **Scan de stock** toutes les 10 min (configurable) sur Fnac, Cultura, Amazon, Carrefour, Auchan Drive, Leclerc Drive
- **Alerte Discord** (embed) uniquement au passage *indisponible → disponible* : enseigne, région, magasin (ou « Stock en ligne »), prix, lien, horodatage
- **Veille actus/sorties** 1×/jour (configurable) : nouvelles extensions TCC, coffrets/ETB, événements Pokémon en France — dans un salon dédié `#actus-pokemon`
- **Slash commands** : `/magasins`, `/ajouter-produit`, `/status`
- **Historique SQLite** de tous les relevés de stock et annonces

## Installation

```bash
cd pokestockwatcher
npm install
npx playwright install chromium   # navigateur utilisé par les scrapers
cp .env.example .env              # puis remplis .env (voir ci-dessous)
```

## Créer le bot Discord (pas à pas)

1. Va sur https://discord.com/developers/applications → **New Application** → nomme-la `PokeStockWatcher`.
2. Onglet **Bot** → **Reset Token** → copie le token dans `DISCORD_TOKEN` (`.env`). *Ne partage jamais ce token.*
3. Onglet **General Information** → copie l'**Application ID** dans `DISCORD_CLIENT_ID`.
4. Onglet **OAuth2 → URL Generator** : coche `bot` + `applications.commands` ; permissions : `Send Messages`, `Embed Links`, `Read Message History`. Ouvre l'URL générée et invite le bot sur ton serveur.
5. Dans Discord : **Paramètres utilisateur → Avancés → Mode développeur** (activer). Puis clic droit sur ton serveur → *Copier l'identifiant* → `DISCORD_GUILD_ID` ; idem sur le salon stock → `STOCK_CHANNEL_ID` et sur `#actus-pokemon` → `NEWS_CHANNEL_ID`.

> **Pourquoi un bot et pas un webhook ?** Un webhook ne peut qu'*envoyer* des messages. Les commandes `/magasins`, `/ajouter-produit` et `/status` exigent de *recevoir* des interactions, ce que seul un bot peut faire — et il envoie les embeds tout aussi bien.

## Lancer

```bash
npm start            # bot + crons (stock toutes les 10 min, veille 1×/jour)
npm run scan:once    # 1 cycle de scan stock SANS Discord (test des scrapers)
npm run veille:once  # 1 cycle de veille SANS Discord (test des sources)
```

## Configuration

| Fichier | Rôle |
|---|---|
| `.env` | Token/IDs Discord, fréquences, options scraping |
| `config/products.json` | Produits suivis : nom + URL par enseigne |
| `config/stores.json` | Codes postaux/zones (IDF, Oise… extensible) |
| `config/veille.json` | Sources RSS + pages scrappées + mots-clés |

- Ajouter un produit : éditer `products.json` **ou** utiliser `/ajouter-produit` dans Discord (stocké en base).
- Pour **Auchan/Leclerc Drive**, le stock dépend d'un magasin : choisis ton drive une fois dans un navigateur, copie l'URL de la fiche produit et déclare-la avec `magasin` + `region` (tableau dans `products.json`, ou options de `/ajouter-produit`).

## Fiabilité du scraping par enseigne (état honnête)

| Enseigne | Fiabilité | Notes |
|---|---|---|
| Fnac (en ligne) | ✅ Bonne | Sélecteurs stables ; stock magasin par code postal en best effort (`FNAC_STORE_PICKUP=true`) |
| Cultura | ✅ Correcte | Stock en ligne ; stock magasin non implémenté (v2) |
| Amazon.fr | ⚠️ Fragile | Captcha « Robot Check » fréquent. Le scraper abandonne proprement le cycle dès détection. Alternative fiable : API Product Advertising (compte partenaire requis) |
| Carrefour.fr | ⚠️ Fragile | Protégé par Datadome, blocages fréquents en headless |
| Auchan Drive | ⚠️ Fragile | Blocages headless possibles + stock lié au magasin |
| Leclerc Drive | ⚠️ Très fragile | Datadome agressif. Si systématiquement bloqué, envisager de le retirer |

En cas de blocage, le scraper le **logge clairement** (`AntiBotError`) et n'insiste pas : les autres enseignes continuent normalement.

## Sources de veille recommandées

- **Pokébip** (RSS `https://www.pokebip.com/news-10.rss`) — fiable et simple à parser ✅ *(préconfiguré)*
- **pokemon.com/fr/actualites** — officiel, scrappé via Playwright ✅ *(préconfiguré)*
- **Pokékalos, Pokékalos agenda, Poketournois** — ajoutables dans `veille.json` si un flux RSS existe
- **Twitter/X** ❌ : non retenu, l'API est payante et le scraping y est activement bloqué

## Structure

```
src/
├── index.js              # entrée : bot + crons (node-cron, TZ Europe/Paris)
├── scan.js               # cycle stock : scrape → compare → alerte
├── config/               # .env + JSON
├── db/                   # better-sqlite3 (products, stock_history, annonces, scans)
├── scrapers/             # base.js (retry, UA, anti-bot) + 1 fichier/enseigne
├── veille/               # RSS + pokemon.com/fr, cycle quotidien
├── discord/              # bot, embeds, commands/
└── utils/logger.js       # logs console + fichier logs/pokestock-YYYY-MM-DD.log
```

## Limites connues

- Les sélecteurs CSS des sites marchands changent régulièrement : si un scraper renvoie toujours « indisponible », vérifier la fiche produit avec `HEADLESS=false`.
- Premier relevé d'un produit = baseline silencieuse (pas d'alerte), même s'il est en stock — c'est voulu, pour éviter le spam au premier lancement.
- Les URLs préconfigurées dans `products.json` peuvent expirer si la Fnac réorganise son catalogue.
