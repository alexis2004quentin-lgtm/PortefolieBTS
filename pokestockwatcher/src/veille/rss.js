'use strict';

const Parser = require('rss-parser');

const parser = new Parser({
  timeout: 20000,
  headers: { 'User-Agent': 'PokeStockWatcher/0.1 (veille personnelle)' },
});

/**
 * Lit un flux RSS et normalise chaque item en
 * { source, titre, url, date, description }.
 */
async function fetchRssFeed({ nom, url }, logger) {
  const feed = await parser.parseURL(url);
  logger.debug(`${nom} : ${feed.items?.length ?? 0} item(s) dans le flux`);
  return (feed.items || []).map((item) => ({
    source: nom,
    titre: (item.title || 'Sans titre').trim(),
    url: item.link || item.guid || '',
    date: item.isoDate || item.pubDate || null,
    description: (item.contentSnippet || item.content || '').trim().slice(0, 400),
  }));
}

module.exports = { fetchRssFeed };
