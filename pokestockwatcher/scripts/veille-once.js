'use strict';

/**
 * Lance UN cycle de veille actus/sorties sans Discord (annonces en console).
 * Pratique pour tester les sources : npm run veille:once
 */
const { loadConfig } = require('../src/config');
const { createLogger } = require('../src/utils/logger');
const { initDb } = require('../src/db');
const { runVeille } = require('../src/veille');

async function main() {
  const config = loadConfig();
  const logger = createLogger({ logDir: config.logDir, level: process.env.LOG_LEVEL || 'debug' });
  const db = initDb(config.dbPath);

  const notifier = {
    async sendNewsAlert(item) {
      logger.info(`[ANNONCE — mode console] 📰 [${item.source}] ${item.titre} — ${item.url}`);
    },
  };

  await runVeille({ config, db, logger, notifier });
  db.close();
  process.exit(0); // les handles Playwright/réseau peuvent retenir l'event loop
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
