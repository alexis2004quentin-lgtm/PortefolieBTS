'use strict';

const { BaseScraper, withRetry, randomDelay, parsePrice, AntiBotError } = require('./base');

/**
 * Scraper Amazon.fr — stock en ligne uniquement.
 *
 * ⚠️ Amazon a les protections anti-bot les plus agressives du lot (captcha
 * "Robot Check", bannissement d'IP). Ce scraper est en best effort : dès
 * qu'un captcha est détecté, il abandonne le cycle proprement (AntiBotError)
 * au lieu d'insister. Si les blocages deviennent systématiques, la seule
 * option fiable est l'API officielle Amazon Product Advertising (sur compte
 * partenaire) — voir README.
 */
class AmazonScraper extends BaseScraper {
  constructor(opts) {
    super({ enseigne: 'Amazon', cle: 'amazon', ...opts });
  }

  async scrape(products) {
    const results = [];
    for (const product of products) {
      const url = product.urls?.[this.cle];
      if (!url || typeof url !== 'string') continue;
      try {
        const r = await withRetry(() => this.scrapeProduct(product, url), {
          retries: 2, // insister sur Amazon augmente le risque de ban IP
          logger: this.logger,
          label: product.nom,
        });
        results.push(r);
        this.logger.info(`${product.nom} : ${r.disponible ? 'DISPONIBLE' : 'indisponible'} (${r.prix ?? '?'} €)`);
      } catch (err) {
        if (err instanceof AntiBotError) {
          this.logger.warn(err.message + ' — cycle Amazon abandonné');
          break; // inutile de tenter les autres produits ce cycle-ci
        }
        this.logger.error(`${product.nom} : échec — ${err.message}`);
      }
      await randomDelay(4000, 9000); // délais plus longs sur Amazon
    }
    return results;
  }

  async scrapeProduct(product, url) {
    const { page, context } = await this.newPage();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });

      if ((await page.locator('form[action*="validateCaptcha"]').count()) > 0) {
        throw new AntiBotError(this.enseigne);
      }
      await this.assertNotBlocked(page);

      const priceText = await this.firstText(page, [
        '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
        '#corePrice_feature_div .a-price .a-offscreen',
        'span.a-price span.a-offscreen',
      ]);
      const prix = parsePrice(priceText);

      const availText = (await this.firstText(page, ['#availability span', '#availability'])) || '';
      const hasAddToCart = (await page.locator('#add-to-cart-button').count()) > 0;
      const unavailable = /indisponible|non disponible|actuellement indisponible/i.test(availText);
      const available = /en stock|il ne reste plus que/i.test(availText);

      return this.buildResult({
        produit: product.nom,
        disponible: !unavailable && (available || hasAddToCart),
        prix,
        url,
      });
    } finally {
      await context.close();
    }
  }
}

module.exports = { AmazonScraper };
