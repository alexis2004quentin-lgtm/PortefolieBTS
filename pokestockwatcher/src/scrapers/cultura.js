'use strict';

const { BaseScraper, withRetry, randomDelay, parsePrice } = require('./base');

/**
 * Scraper Cultura.com — stock en ligne. Le stock magasin Cultura passe par un
 * widget de géolocalisation plus lourd : à implémenter dans une itération
 * suivante si le besoin se confirme.
 */
class CulturaScraper extends BaseScraper {
  constructor(opts) {
    super({ enseigne: 'Cultura', cle: 'cultura', ...opts });
  }

  async scrape(products) {
    const results = [];
    for (const product of products) {
      const url = product.urls?.[this.cle];
      if (!url || typeof url !== 'string') continue;
      try {
        const r = await withRetry(() => this.scrapeProduct(product, url), {
          logger: this.logger,
          label: product.nom,
        });
        results.push(r);
        this.logger.info(`${product.nom} : ${r.disponible ? 'DISPONIBLE' : 'indisponible'} (${r.prix ?? '?'} €)`);
      } catch (err) {
        this.logger.error(`${product.nom} : échec — ${err.message}`);
      }
      await randomDelay();
    }
    return results;
  }

  async scrapeProduct(product, url) {
    const { page, context } = await this.newPage();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.assertNotBlocked(page);

      const priceText = await this.firstText(page, [
        '[data-testid="price"]',
        '.product-price',
        '[class*="ProductPrice"]',
        '[class*="price"]',
      ]);
      const prix = parsePrice(priceText);

      const bodyText = ((await page.locator('main, body').first().textContent()) || '').slice(0, 8000);
      const hasAddToCart =
        (await page.locator('button:has-text("Ajouter au panier"), [data-testid="add-to-cart"]').count()) > 0;
      const unavailable = /indisponible|épuisé|rupture|victime de son succès/i.test(bodyText);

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

module.exports = { CulturaScraper };
