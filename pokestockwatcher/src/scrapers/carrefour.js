'use strict';

const { BaseScraper, withRetry, randomDelay, parsePrice } = require('./base');

/**
 * Scraper Carrefour.fr — stock en ligne.
 *
 * ⚠️ Carrefour est protégé par Datadome : les blocages sont fréquents en
 * headless. Best effort — l'AntiBotError est remontée proprement et loggée
 * sans bloquer les autres enseignes.
 */
class CarrefourScraper extends BaseScraper {
  constructor(opts) {
    super({ enseigne: 'Carrefour', cle: 'carrefour', ...opts });
  }

  async scrape(products) {
    const results = [];
    for (const product of products) {
      const url = product.urls?.[this.cle];
      if (!url || typeof url !== 'string') continue;
      try {
        const r = await withRetry(() => this.scrapeProduct(product, url), {
          retries: 2,
          logger: this.logger,
          label: product.nom,
        });
        results.push(r);
        this.logger.info(`${product.nom} : ${r.disponible ? 'DISPONIBLE' : 'indisponible'} (${r.prix ?? '?'} €)`);
      } catch (err) {
        this.logger.error(`${product.nom} : échec — ${err.message}`);
      }
      await randomDelay(3000, 7000);
    }
    return results;
  }

  async scrapeProduct(product, url) {
    const { page, context } = await this.newPage();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.assertNotBlocked(page);

      const priceText = await this.firstText(page, [
        '[data-testid="product-price"]',
        '.product-price__amount',
        '[class*="product-price"]',
      ]);
      const prix = parsePrice(priceText);

      const bodyText = ((await page.locator('main, body').first().textContent()) || '').slice(0, 8000);
      const hasAddToCart =
        (await page.locator('button:has-text("Ajouter au panier"), [data-testid="add-to-cart"]').count()) > 0;
      const unavailable = /indisponible|épuisé|rupture/i.test(bodyText);

      return this.buildResult({
        produit: product.nom,
        disponible: hasAddToCart && !unavailable,
        prix,
        url,
      });
    } finally {
      await context.close();
    }
  }
}

module.exports = { CarrefourScraper };
