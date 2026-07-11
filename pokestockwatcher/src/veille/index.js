'use strict';

const { fetchRssFeed } = require('./rss');
const { fetchPokemonFrNews } = require('./pokemon-fr');
const { withRetry, randomDelay, closeBrowser } = require('../scrapers/base');

const MAX_ALERTES_PREMIER_SCAN = 3; // par source, pour ne pas inonder le salon au 1er run

function matchesKeywords(item, motsCles) {
  if (!motsCles || motsCles.length === 0) return true;
  const haystack = `${item.titre} ${item.description}`.toLowerCase();
  return motsCles.some((kw) => haystack.includes(kw.toLowerCase()));
}

/**
 * Un cycle de veille actus/sorties/événements :
 *  1. collecte les items de chaque source (RSS + pages scrappées),
 *  2. filtre par mots-clés (configurable, vide = tout passe),
 *  3. ne garde que les URLs jamais vues (table annonces),
 *  4. alerte le salon #actus-pokemon et stocke en base.
 *
 * Au tout premier scan (table vide), tout l'historique du flux est inséré en
 * base mais seuls les 3 items les plus récents par source sont annoncés.
 */
async function runVeille({ config, db, logger, notifier }) {
  const log = logger.child('veille');
  const scanId = db.startScan('veille');
  const premierScan = db.countAnnonces() === 0;
  const details = {};
  let okCount = 0;
  let errorCount = 0;
  let annoncesEnvoyees = 0;

  const sources = [
    ...(config.veille.rssFeeds || []).map((feed) => ({
      nom: feed.nom,
      fetch: () => fetchRssFeed(feed, log),
    })),
    ...(config.veille.pagesOfficielles || []).map((pageSource) => ({
      nom: pageSource.nom,
      fetch: () => fetchPokemonFrNews(pageSource, { config, logger: log }),
    })),
  ];

  try {
    log.info(`Démarrage de la veille — ${sources.length} source(s)${premierScan ? ' (premier scan : baseline)' : ''}`);

    for (const source of sources) {
      try {
        const items = await withRetry(source.fetch, { logger: log, label: source.nom });
        let nouveaux = items.filter(
          (it) => it.url && matchesKeywords(it, config.veille.motsCles) && !db.annonceExists(it.url)
        );

        // Premier scan : on mémorise tout, on n'annonce que le plus récent
        const aAnnoncer = premierScan ? nouveaux.slice(0, MAX_ALERTES_PREMIER_SCAN) : nouveaux;

        for (const item of nouveaux) db.insertAnnonce(item);
        for (const item of aAnnoncer) {
          annoncesEnvoyees++;
          log.info(`📰 Nouvelle annonce [${source.nom}] : ${item.titre}`);
          try {
            await notifier.sendNewsAlert(item);
          } catch (err) {
            log.error(`Envoi de l'annonce Discord échoué : ${err.message}`);
          }
        }

        okCount++;
        details[source.nom] = { statut: 'ok', nouveaux: nouveaux.length };
      } catch (err) {
        errorCount++;
        details[source.nom] = { statut: 'erreur', message: err.message };
        log.error(`${source.nom} : veille en échec — ${err.message}`);
      }
      await randomDelay(1500, 4000);
    }
  } finally {
    details.annonces = annoncesEnvoyees;
    db.finishScan(scanId, okCount, errorCount, JSON.stringify(details));
    await closeBrowser();
    log.info(`Veille terminée — ${okCount} source(s) OK, ${errorCount} en erreur, ${annoncesEnvoyees} annonce(s)`);
  }
}

module.exports = { runVeille };
