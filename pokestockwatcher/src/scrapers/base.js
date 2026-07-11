'use strict';

const { chromium } = require('playwright');

// Pool de user-agents récents, tournés aléatoirement à chaque contexte
// pour limiter le fingerprinting basique.
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
];

// Marqueurs de pages de blocage anti-bot (Datadome, captchas, etc.)
const BLOCK_MARKERS = [
  'captcha',
  'datadome',
  'geo.captcha-delivery.com',
  'accès refusé',
  'access denied',
  'robot check',
  'êtes-vous un robot',
  'automated access',
];

function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

/** Délai aléatoire entre deux requêtes pour lisser le trafic. */
function randomDelay(minMs = 1500, maxMs = 4500) {
  return sleep(minMs + Math.floor(Math.random() * (maxMs - minMs)));
}

function randomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

/** Erreur spécifique quand un site nous sert une page de protection anti-bot. */
class AntiBotError extends Error {
  constructor(enseigne) {
    super(`${enseigne} : protection anti-bot détectée (captcha/Datadome), scraping impossible sur ce cycle`);
    this.name = 'AntiBotError';
  }
}

/**
 * Retry avec backoff exponentiel (2s, 4s, 8s). Ne réessaie PAS sur AntiBotError :
 * insister face à un captcha ne fait qu'aggraver le blocage.
 */
async function withRetry(fn, { retries = 3, baseDelayMs = 2000, logger, label = '' } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (err instanceof AntiBotError) throw err;
      if (attempt < retries) {
        const wait = baseDelayMs * 2 ** (attempt - 1);
        logger?.warn(`${label} tentative ${attempt}/${retries} échouée (${err.message}), retry dans ${wait / 1000}s`);
        await sleep(wait);
      }
    }
  }
  throw lastErr;
}

/** "49,99 €" ou "49€99" → 49.99 ; null si rien d'exploitable. */
function parsePrice(text) {
  if (!text) return null;
  const m = String(text).replace(/\s/g, '').match(/(\d+)[,.€](\d{2})/);
  if (m) return parseFloat(`${m[1]}.${m[2]}`);
  const whole = String(text).match(/(\d+)\s*€/);
  return whole ? parseFloat(whole[1]) : null;
}

// Navigateur partagé entre scrapers, fermé entre deux cycles de scan.
let sharedBrowser = null;

async function getBrowser(headless = true) {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    // CHROMIUM_PATH : pointe un Chromium déjà présent sur la machine quand la
    // révision téléchargée par `npx playwright install` n'est pas disponible.
    sharedBrowser = await chromium.launch({
      headless,
      executablePath: process.env.CHROMIUM_PATH || undefined,
    });
  }
  return sharedBrowser;
}

async function closeBrowser() {
  if (sharedBrowser) {
    await sharedBrowser.close().catch(() => {});
    sharedBrowser = null;
  }
}

class BaseScraper {
  /**
   * @param {object} opts
   * @param {string} opts.enseigne  Nom affiché (ex: "Fnac")
   * @param {string} opts.cle       Clé dans products.json (ex: "fnac")
   */
  constructor({ enseigne, cle, logger, config }) {
    this.enseigne = enseigne;
    this.cle = cle;
    this.config = config;
    this.logger = logger.child(enseigne);
  }

  /** Nouveau contexte isolé : UA aléatoire, locale FR, images/polices bloquées. */
  async newPage() {
    const browser = await getBrowser(this.config.headless);
    const context = await browser.newContext({
      userAgent: randomUserAgent(),
      locale: 'fr-FR',
      timezoneId: 'Europe/Paris',
      viewport: { width: 1366, height: 768 },
      extraHTTPHeaders: { 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.5' },
    });
    const page = await context.newPage();
    await page.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'font' || type === 'media') return route.abort();
      return route.continue();
    });
    page.setDefaultTimeout(20000);
    return { page, context };
  }

  async assertNotBlocked(page) {
    const title = (await page.title()).toLowerCase();
    const body = ((await page.locator('body').textContent().catch(() => '')) || '').toLowerCase().slice(0, 5000);
    if (BLOCK_MARKERS.some((m) => title.includes(m) || body.includes(m))) {
      throw new AntiBotError(this.enseigne);
    }
  }

  /** Premier texte non vide parmi une liste de sélecteurs candidats. */
  async firstText(page, selectors) {
    for (const sel of selectors) {
      try {
        const el = page.locator(sel).first();
        if ((await el.count()) > 0) {
          const text = (await el.textContent())?.trim();
          if (text) return text;
        }
      } catch {
        // sélecteur invalide ou détaché : on tente le suivant
      }
    }
    return null;
  }

  /** Fabrique l'objet résultat standardisé attendu par le reste de l'appli. */
  buildResult({ produit, region = 'En ligne', magasin = 'en ligne', disponible = false, prix = null, url }) {
    return {
      enseigne: this.enseigne,
      produit,
      region,
      magasin,
      disponible,
      prix,
      url,
      timestamp: new Date(),
    };
  }

  /**
   * Chaque scraper concret implémente scrape(products, stores) et retourne
   * un tableau de résultats standardisés (un par couple produit × magasin).
   */
  // eslint-disable-next-line no-unused-vars
  async scrape(products, stores) {
    throw new Error(`${this.enseigne} : scrape() non implémenté`);
  }
}

module.exports = {
  BaseScraper,
  AntiBotError,
  withRetry,
  randomDelay,
  parsePrice,
  getBrowser,
  closeBrowser,
  sleep,
};
