'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw new Error(`Fichier de config invalide : ${file} — ${err.message}`);
  }
}

function loadConfig() {
  const products = readJson(path.join(ROOT, 'config', 'products.json'), { produits: [] });
  const stores = readJson(path.join(ROOT, 'config', 'stores.json'), { zones: [], drives: [] });
  const veille = readJson(path.join(ROOT, 'config', 'veille.json'), {
    rssFeeds: [],
    pagesOfficielles: [],
    motsCles: [],
  });

  const scanIntervalMinutes = Math.max(1, parseInt(process.env.SCAN_INTERVAL_MINUTES || '10', 10) || 10);

  return {
    root: ROOT,
    produits: products.produits || [],
    stores,
    veille,
    scanIntervalMinutes,
    veilleCron: process.env.VEILLE_CRON || '0 9 * * *',
    headless: process.env.HEADLESS !== 'false',
    fnacStorePickup: process.env.FNAC_STORE_PICKUP === 'true',
    dbPath: process.env.DB_PATH
      ? path.resolve(ROOT, process.env.DB_PATH)
      : path.join(ROOT, 'data', 'pokestock.db'),
    logDir: path.join(ROOT, 'logs'),
    logLevel: process.env.LOG_LEVEL || 'info',
    discord: {
      token: process.env.DISCORD_TOKEN || '',
      clientId: process.env.DISCORD_CLIENT_ID || '',
      guildId: process.env.DISCORD_GUILD_ID || '',
      stockChannelId: process.env.STOCK_CHANNEL_ID || '',
      newsChannelId: process.env.NEWS_CHANNEL_ID || '',
    },
  };
}

module.exports = { loadConfig };
