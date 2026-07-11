'use strict';

const { BaseScraper, withRetry, randomDelay, parsePrice } = require('./base');

/**
 * Scraper Fnac.com — stock en ligne fiable, stock magasin en best effort
 * (activable via FNAC_STORE_PICKUP=true).
 *
 * Sélecteurs vérifiés sur les fiches produit Fnac classiques ; la Fnac fait
 * évoluer son front régulièrement, d'où les listes de sélecteurs de repli
 * et les heuristiques textuelles.
 */
class FnacScraper extends BaseScraper {
  constructor(opts) {
    super({ enseigne: 'Fnac', cle: 'fnac', ...opts });
  }

  async scrape(products, stores) {
    const results = [];
    for (const product of products) {
      const url = product.urls?.[this.cle];
      if (!url || typeof url !== 'string') continue;
      try {
        const r = await withRetry(() => this.scrapeProduct(product, url, stores), {
          logger: this.logger,
          label: product.nom,
        });
        results.push(...r);
        this.logger.info(`${product.nom} : ${r[0].disponible ? 'DISPONIBLE' : 'indisponible'} (${r[0].prix ?? '?'} €)`);
      } catch (err) {
        this.logger.error(`${product.nom} : échec — ${err.message}`);
      }
      await randomDelay();
    }
    return results;
  }

  async scrapeProduct(product, url, stores) {
    const { page, context } = await this.newPage();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.assertNotBlocked(page);

      const priceText = await this.firstText(page, [
        '.f-priceBox-price.checked',
        '.f-priceBox-price',
        '[class*="priceBox"] [class*="price"]',
        '.userPrice',
      ]);
      const prix = parsePrice(priceText);

      const availText =
        (await this.firstText(page, [
          '.f-buyBox-availabilityStatus',
          '[class*="availabilityStatus"]',
          '[class*="availability"]',
        ])) || '';

      const hasAddToCart =
        (await page
          .locator('button:has-text("Ajouter au panier"), [data-automation-id="add-to-basket"]')
          .count()) > 0;

      const unavailable = /indisponible|épuisé|rupture|plus disponible/i.test(availText);
      const available = /en stock|exp[ée]di[ée] sous|exp[ée]dition sous/i.test(availText);
      const disponible = !unavailable && (available || hasAddToCart);

      const results = [this.buildResult({ produit: product.nom, disponible, prix, url })];

      if (this.config.fnacStorePickup && stores?.zones?.length) {
        results.push(...(await this.scrapeStorePickup(page, product, url, stores.zones, prix)));
      }
      return results;
    } finally {
      await context.close();
    }
  }

  /**
   * Best effort : ouvre le panneau "Retrait en magasin" et interroge chaque
   * code postal configuré. Tout échec est loggé puis ignoré — le stock en
   * ligne reste la donnée fiable.
   */
  async scrapeStorePickup(page, product, url, zones, prix) {
    const results = [];
    for (const zone of zones) {
      try {
        const trigger = page
          .locator('button:has-text("Retirer en magasin"), a:has-text("Retirer en magasin"), [class*="storePickup"]')
          .first();
        if ((await trigger.count()) === 0) {
          this.logger.debug(`${product.nom} : pas de retrait magasin proposé sur cette fiche`);
          return results;
        }
        await trigger.click();

        const input = page
          .locator('input[placeholder*="postal" i], input[name*="postal" i], input[placeholder*="ville" i]')
          .first();
        await input.waitFor({ timeout: 8000 });
        await input.fill(zone.codePostal);
        await input.press('Enter');
        await page.waitForTimeout(2500);

        const items = page.locator('[class*="shopList"] li, [class*="storeList"] li');
        const count = Math.min(await items.count(), 5);
        for (let i = 0; i < count; i++) {
          const text = ((await items.nth(i).textContent()) || '').trim();
          if (!text) continue;
          const magasin = text.split('\n')[0].trim().slice(0, 80) || `Fnac ${zone.ville}`;
          results.push(
            this.buildResult({
              produit: product.nom,
              region: zone.region,
              magasin,
              disponible: /disponible|en stock|retrait/i.test(text) && !/indisponible/i.test(text),
              prix,
              url,
            })
          );
        }
      } catch (err) {
        this.logger.warn(`${product.nom} : stock magasin ${zone.codePostal} illisible (${err.message})`);
      }
      await randomDelay(1000, 2500);
    }
    return results;
  }
}

module.exports = { FnacScraper };
