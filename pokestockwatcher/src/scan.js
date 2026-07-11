'use strict';

const { SCRAPERS } = require('./scrapers');
const { randomDelay, closeBrowser } = require('./scrapers/base');

let running = false;

/**
 * Un cycle complet de scan de stock : chaque enseigne est scannée dans son
 * propre try/catch (une enseigne qui plante ne bloque pas les autres), puis
 * chaque résultat est comparé au dernier état en base.
 *
 * Règle d'alerte : uniquement sur transition indisponible → disponible.
 * Un produit vu disponible dès son premier relevé ne déclenche PAS d'alerte
 * (baseline), pour éviter le spam au premier lancement.
 *
 * @param {object} deps { config, db, logger, notifier }
 *   notifier : { sendStockAlert(result) } — Discord en prod, console en test.
 */
async function runStockScan({ config, db, logger, notifier }) {
  if (running) {
    logger.warn('Scan de stock déjà en cours, cycle ignoré');
    return;
  }
  running = true;

  const log = logger.child('scan');
  const scanId = db.startScan('stock');
  const details = {};
  let okCount = 0;
  let errorCount = 0;
  let alertes = 0;

  try {
    const products = db.getActiveProducts();
    log.info(`Démarrage du scan — ${products.length} produit(s) suivi(s)`);

    for (const [cle, ScraperClass] of Object.entries(SCRAPERS)) {
      const relevant = products.filter((p) => p.urls[cle]);
      if (relevant.length === 0) continue;

      const scraper = new ScraperClass({ logger, config });
      try {
        const results = await scraper.scrape(relevant, config.stores);
        for (const result of results) {
          const last = db.getLastState(result.enseigne, result.produit, result.magasin);
          db.insertState(result);

          if (result.disponible && last && !last.disponible) {
            alertes++;
            log.info(`🔔 RESTOCK : ${result.produit} @ ${result.enseigne} (${result.magasin})`);
            try {
              await notifier.sendStockAlert(result);
            } catch (err) {
              log.error(`Envoi de l'alerte Discord échoué : ${err.message}`);
            }
          } else if (result.disponible && !last) {
            log.info(`${result.produit} @ ${result.enseigne} : premier relevé, disponible — baseline, pas d'alerte`);
          }
        }
        okCount++;
        details[cle] = { statut: 'ok', resultats: results.length };
      } catch (err) {
        errorCount++;
        details[cle] = { statut: 'erreur', message: err.message };
        log.error(`${scraper.enseigne} : scan en échec — ${err.message}`);
      }
      await randomDelay(2000, 5000);
    }
  } finally {
    details.alertes = alertes;
    db.finishScan(scanId, okCount, errorCount, JSON.stringify(details));
    // Ferme le navigateur entre deux cycles : libère la RAM et repart sur
    // des contextes propres (cookies, fingerprint) au prochain scan.
    await closeBrowser();
    running = false;
    log.info(`Scan terminé — ${okCount} enseigne(s) OK, ${errorCount} en erreur, ${alertes} alerte(s)`);
  }
}

module.exports = { runStockScan };
