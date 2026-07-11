'use strict';

const { getBrowser } = require('../scrapers/base');

/**
 * Scrape la page actualités du site officiel pokemon.com/fr.
 * Le site est en JS lourd, d'où Playwright. On collecte les liens d'articles
 * de façon volontairement générique (le markup change souvent) : tout lien
 * pointant vers /fr/actualites/… avec un texte substantiel.
 */
async function fetchPokemonFrNews({ nom, url }, { config, logger }) {
  const browser = await getBrowser(config.headless);
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3000); // laisse le rendu JS se poser

    const items = await page.$$eval('a[href*="/fr/actualites/"]', (links) =>
      links
        .map((a) => ({
          titre: (a.textContent || '').trim().replace(/\s+/g, ' '),
          url: a.href,
        }))
        .filter((it) => it.titre.length > 15 && !it.url.endsWith('/actualites/'))
    );

    // Dédoublonne par URL (une carte d'article contient souvent plusieurs liens)
    const seen = new Set();
    const unique = items.filter((it) => {
      if (seen.has(it.url)) return false;
      seen.add(it.url);
      return true;
    });

    logger.debug(`${nom} : ${unique.length} article(s) détecté(s)`);
    return unique.slice(0, 30).map((it) => ({
      source: nom,
      titre: it.titre.slice(0, 200),
      url: it.url,
      date: null,
      description: '',
    }));
  } finally {
    await context.close();
  }
}

module.exports = { fetchPokemonFrNews };
