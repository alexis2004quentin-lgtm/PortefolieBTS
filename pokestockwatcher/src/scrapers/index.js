'use strict';

const { FnacScraper } = require('./fnac');
const { CulturaScraper } = require('./cultura');
const { AmazonScraper } = require('./amazon');
const { CarrefourScraper } = require('./carrefour');
const { AuchanDriveScraper, LeclercDriveScraper } = require('./drive');

/**
 * Registre des scrapers, indexés par leur clé dans products.json.
 * Pour ajouter une enseigne : créer le fichier, l'ajouter ici — rien d'autre.
 */
const SCRAPERS = {
  fnac: FnacScraper,
  cultura: CulturaScraper,
  amazon: AmazonScraper,
  carrefour: CarrefourScraper,
  'auchan-drive': AuchanDriveScraper,
  'leclerc-drive': LeclercDriveScraper,
};

module.exports = { SCRAPERS };
