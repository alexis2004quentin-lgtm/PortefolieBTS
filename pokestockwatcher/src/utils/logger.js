'use strict';

const fs = require('fs');
const path = require('path');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function timestamp() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' });
}

/**
 * Logger minimaliste : console + fichier journalier logs/pokestock-YYYY-MM-DD.log.
 * Format : [2026-07-11 18:00:00] [INFO] [Fnac] message
 */
function createLogger({ logDir, level = 'info' } = {}) {
  const minLevel = LEVELS[level] ?? LEVELS.info;
  if (logDir) fs.mkdirSync(logDir, { recursive: true });

  function write(lvl, scope, args) {
    if (LEVELS[lvl] < minLevel) return;
    const prefix = scope ? `[${scope}] ` : '';
    const line = `[${timestamp()}] [${lvl.toUpperCase()}] ${prefix}${args
      .map((a) => (a instanceof Error ? a.stack : typeof a === 'object' ? JSON.stringify(a) : String(a)))
      .join(' ')}`;
    const fn = lvl === 'error' ? console.error : lvl === 'warn' ? console.warn : console.log;
    fn(line);
    if (logDir) {
      const day = new Date().toISOString().slice(0, 10);
      try {
        fs.appendFileSync(path.join(logDir, `pokestock-${day}.log`), line + '\n');
      } catch {
        // le log fichier ne doit jamais faire planter le bot
      }
    }
  }

  function make(scope) {
    return {
      debug: (...a) => write('debug', scope, a),
      info: (...a) => write('info', scope, a),
      warn: (...a) => write('warn', scope, a),
      error: (...a) => write('error', scope, a),
      child: (childScope) => make(scope ? `${scope}:${childScope}` : childScope),
    };
  }

  return make(null);
}

module.exports = { createLogger };
