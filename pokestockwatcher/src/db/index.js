'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nom        TEXT NOT NULL UNIQUE,
  -- JSON : { "fnac": "https://…", "auchan-drive": [{ "url", "magasin", "region" }] }
  urls       TEXT NOT NULL DEFAULT '{}',
  actif      INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  enseigne   TEXT NOT NULL,
  produit    TEXT NOT NULL,
  region     TEXT,
  magasin    TEXT NOT NULL,
  disponible INTEGER NOT NULL,
  prix       REAL,
  url        TEXT,
  timestamp  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_key
  ON stock_history (enseigne, produit, magasin, id);

CREATE TABLE IF NOT EXISTS annonces (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source      TEXT NOT NULL,
  titre       TEXT NOT NULL,
  url         TEXT NOT NULL UNIQUE,
  date_info   TEXT,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scans (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL, -- 'stock' | 'veille'
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  ok_count    INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  details     TEXT
);
`;

function initDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);

  const stmts = {
    upsertProduct: db.prepare(
      `INSERT INTO products (nom, urls) VALUES (?, ?)
       ON CONFLICT(nom) DO UPDATE SET urls = excluded.urls`
    ),
    getProduct: db.prepare(`SELECT * FROM products WHERE nom = ?`),
    getActiveProducts: db.prepare(`SELECT * FROM products WHERE actif = 1 ORDER BY nom`),
    setProductUrls: db.prepare(`UPDATE products SET urls = ? WHERE nom = ?`),
    getLastState: db.prepare(
      `SELECT * FROM stock_history
       WHERE enseigne = ? AND produit = ? AND magasin = ?
       ORDER BY id DESC LIMIT 1`
    ),
    insertState: db.prepare(
      `INSERT INTO stock_history (enseigne, produit, region, magasin, disponible, prix, url, timestamp)
       VALUES (@enseigne, @produit, @region, @magasin, @disponible, @prix, @url, @timestamp)`
    ),
    annonceExists: db.prepare(`SELECT 1 FROM annonces WHERE url = ?`),
    countAnnonces: db.prepare(`SELECT COUNT(*) AS n FROM annonces`),
    insertAnnonce: db.prepare(
      `INSERT OR IGNORE INTO annonces (source, titre, url, date_info, description)
       VALUES (@source, @titre, @url, @date_info, @description)`
    ),
    startScan: db.prepare(`INSERT INTO scans (type, started_at) VALUES (?, datetime('now'))`),
    finishScan: db.prepare(
      `UPDATE scans SET finished_at = datetime('now'), ok_count = ?, error_count = ?, details = ?
       WHERE id = ?`
    ),
    getLastScan: db.prepare(
      `SELECT * FROM scans WHERE type = ? AND finished_at IS NOT NULL ORDER BY id DESC LIMIT 1`
    ),
  };

  function parseProduct(row) {
    return { id: row.id, nom: row.nom, urls: JSON.parse(row.urls || '{}'), actif: !!row.actif };
  }

  return {
    raw: db,

    /** Insère/actualise les produits déclarés dans config/products.json. */
    syncProductsFromConfig(produits) {
      const tx = db.transaction((list) => {
        for (const p of list) stmts.upsertProduct.run(p.nom, JSON.stringify(p.urls || {}));
      });
      tx(produits);
    },

    getActiveProducts() {
      return stmts.getActiveProducts.all().map(parseProduct);
    },

    getProduct(nom) {
      const row = stmts.getProduct.get(nom);
      return row ? parseProduct(row) : null;
    },

    /**
     * Ajoute une URL de suivi à un produit (créé au besoin).
     * Pour les drives, `entry` est { url, magasin, region } et s'ajoute à un tableau.
     */
    addProductUrl(nom, enseigne, entry) {
      const existing = this.getProduct(nom);
      const urls = existing ? existing.urls : {};
      if (typeof entry === 'object' && entry !== null) {
        if (!Array.isArray(urls[enseigne])) urls[enseigne] = urls[enseigne] ? [urls[enseigne]] : [];
        urls[enseigne].push(entry);
      } else {
        urls[enseigne] = entry;
      }
      stmts.upsertProduct.run(nom, JSON.stringify(urls));
      return this.getProduct(nom);
    },

    getLastState(enseigne, produit, magasin) {
      return stmts.getLastState.get(enseigne, produit, magasin) || null;
    },

    insertState(r) {
      stmts.insertState.run({
        enseigne: r.enseigne,
        produit: r.produit,
        region: r.region ?? null,
        magasin: r.magasin,
        disponible: r.disponible ? 1 : 0,
        prix: r.prix ?? null,
        url: r.url ?? null,
        timestamp: (r.timestamp instanceof Date ? r.timestamp : new Date()).toISOString(),
      });
    },

    annonceExists(url) {
      return !!stmts.annonceExists.get(url);
    },

    countAnnonces() {
      return stmts.countAnnonces.get().n;
    },

    insertAnnonce(a) {
      stmts.insertAnnonce.run({
        source: a.source,
        titre: a.titre,
        url: a.url,
        date_info: a.date ?? null,
        description: a.description ?? null,
      });
    },

    startScan(type) {
      return stmts.startScan.run(type).lastInsertRowid;
    },

    finishScan(id, okCount, errorCount, details) {
      stmts.finishScan.run(okCount, errorCount, details ?? null, id);
    },

    getLastScan(type) {
      return stmts.getLastScan.get(type) || null;
    },

    close() {
      db.close();
    },
  };
}

module.exports = { initDb };
