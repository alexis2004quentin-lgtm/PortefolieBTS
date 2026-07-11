'use strict';

/**
 * Lance UN cycle de scan de stock sans Discord (alertes affichées en console).
 * Pratique pour tester les scrapers : npm run scan:once
 */
const { loadConfig } = require('../src/config');
const { createLogger } = require('../src/utils/logger');
const { initDb } = require('../src/db');
const { runStockScan } = require('../src/scan');

async function main() {
  const config = loadConfig();
  const logger = createLogger({ logDir: config.logDir, level: process.env.LOG_LEVEL || 'debug' });
  const db = initDb(config.dbPath);
  db.syncProductsFromConfig(config.produits);

  const notifier = {
    async sendStockAlert(r) {
      logger.info(
        `[ALERTE — mode console] 🟢 RESTOCK ${r.produit} @ ${r.enseigne} (${r.magasin}, ${r.region}) — ${r.prix ?? '?'} € — ${r.url}`
      );
    },
  };

  await runStockScan({ config, db, logger, notifier });
  db.close();
  process.exit(0); // les handles Playwright/réseau peuvent retenir l'event loop
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
