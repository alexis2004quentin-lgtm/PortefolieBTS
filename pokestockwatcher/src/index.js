'use strict';

const cron = require('node-cron');
const { loadConfig } = require('./config');
const { createLogger } = require('./utils/logger');
const { initDb } = require('./db');
const { startBot } = require('./discord/bot');
const { runStockScan } = require('./scan');
const { runVeille } = require('./veille');

async function main() {
  const config = loadConfig();
  const logger = createLogger({ logDir: config.logDir, level: config.logLevel });
  logger.info('── PokeStockWatcher — démarrage ──');

  const db = initDb(config.dbPath);
  db.syncProductsFromConfig(config.produits);
  logger.info(`${db.getActiveProducts().length} produit(s) suivi(s) en base`);

  const ctx = { config, db, logger };
  const notifier = await startBot(ctx);
  ctx.notifier = notifier;

  // ── Cron stock : toutes les N minutes ──────────────────────────────────
  const stockCron = `*/${config.scanIntervalMinutes} * * * *`;
  cron.schedule(stockCron, () => runStockScan(ctx).catch((e) => logger.error('Scan stock :', e)), {
    timezone: 'Europe/Paris',
  });
  logger.info(`Scan de stock planifié : toutes les ${config.scanIntervalMinutes} min (${stockCron})`);

  // ── Cron veille : fréquence basse (défaut 1×/jour à 9h) ────────────────
  if (!cron.validate(config.veilleCron)) {
    throw new Error(`VEILLE_CRON invalide : "${config.veilleCron}"`);
  }
  cron.schedule(config.veilleCron, () => runVeille(ctx).catch((e) => logger.error('Veille :', e)), {
    timezone: 'Europe/Paris',
  });
  logger.info(`Veille actus planifiée : cron "${config.veilleCron}" (Europe/Paris)`);

  // ── Premier passage immédiat au démarrage ──────────────────────────────
  await runStockScan(ctx).catch((e) => logger.error('Scan stock initial :', e));
  if (db.countAnnonces() === 0) {
    // Première exécution : constitue la baseline de la veille sans attendre demain
    await runVeille(ctx).catch((e) => logger.error('Veille initiale :', e));
  }

  logger.info('PokeStockWatcher opérationnel. En attente des prochains cycles…');

  process.on('SIGINT', () => {
    logger.info('Arrêt demandé (SIGINT)');
    notifier.destroy();
    db.close();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Échec du démarrage :', err.message);
  process.exit(1);
});
