'use strict';

const { BaseScraper, withRetry, randomDelay, parsePrice } = require('./base');

/**
 * Base commune Auchan Drive / Leclerc Drive.
 *
 * Les drives lient le stock à UN magasin choisi : il n'existe pas d'URL
 * "nationale". Le contrat est donc : dans products.json, la clé de l'enseigne
 * contient un TABLEAU d'entrées { url, magasin, region }, où chaque url est
 * la fiche produit déjà scopée sur le drive voulu (obtenue en choisissant le
 * magasin une fois dans un navigateur, puis en copiant l'URL du produit).
 *
 * ⚠️ Leclerc Drive est derrière Datadome, Auchan bloque aussi en headless :
 * best effort assumé, les blocages sont loggés sans casser le reste du scan.
 */
class DriveScraper extends BaseScraper {
  async scrape(products) {
    const results = [];
    for (const product of products) {
      let entries = product.urls?.[this.cle];
      if (!entries) continue;
      if (!Array.isArray(entries)) entries = [entries];

      for (const entry of entries) {
        const url = typeof entry === 'string' ? entry : entry.url;
        const magasin = typeof entry === 'string' ? this.enseigne : entry.magasin || this.enseigne;
        const region = typeof entry === 'string' ? null : entry.region || null;
        if (!url) continue;
        try {
          const r = await withRetry(() => this.scrapeProduct(product, { url, magasin, region }), {
            retries: 2,
            logger: this.logger,
            label: `${product.nom} @ ${magasin}`,
          });
          results.push(r);
          this.logger.info(
            `${product.nom} @ ${magasin} : ${r.disponible ? 'DISPONIBLE' : 'indisponible'} (${r.prix ?? '?'} €)`
          );
        } catch (err) {
          this.logger.error(`${product.nom} @ ${magasin} : échec — ${err.message}`);
        }
        await randomDelay(3000, 7000);
      }
    }
    return results;
  }

  async scrapeProduct(product, { url, magasin, region }) {
    const { page, context } = await this.newPage();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.assertNotBlocked(page);

      const priceText = await this.firstText(page, this.priceSelectors);
      const prix = parsePrice(priceText);

      const bodyText = ((await page.locator('main, body').first().textContent()) || '').slice(0, 8000);
      const hasAddToCart = (await page.locator(this.addToCartSelector).count()) > 0;
      const unavailable = /indisponible|épuisé|rupture|produit momentanément/i.test(bodyText);

      return this.buildResult({
        produit: product.nom,
        region: region ?? 'Non renseignée',
        magasin,
        disponible: hasAddToCart && !unavailable,
        prix,
        url,
      });
    } finally {
      await context.close();
    }
  }
}

class AuchanDriveScraper extends DriveScraper {
  constructor(opts) {
    super({ enseigne: 'Auchan Drive', cle: 'auchan-drive', ...opts });
    this.priceSelectors = ['.product-price', '[class*="product-price"]', '[data-testid*="price"]'];
    this.addToCartSelector = 'button:has-text("Ajouter au panier"), button:has-text("Ajouter")';
  }
}

class LeclercDriveScraper extends DriveScraper {
  constructor(opts) {
    super({ enseigne: 'Leclerc Drive', cle: 'leclerc-drive', ...opts });
    this.priceSelectors = ['[class*="prix"]', '[class*="price"]'];
    this.addToCartSelector = 'button:has-text("Ajouter au panier"), button[class*="ajouter" i]';
  }
}

module.exports = { AuchanDriveScraper, LeclercDriveScraper };
