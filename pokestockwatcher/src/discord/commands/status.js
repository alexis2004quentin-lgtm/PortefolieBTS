'use strict';

const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

function formatDate(sqliteUtc) {
  if (!sqliteUtc) return 'jamais';
  // SQLite datetime('now') est en UTC sans suffixe : on le précise avant parsing
  const d = new Date(sqliteUtc.replace(' ', 'T') + 'Z');
  return d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
}

function describeScan(scan) {
  if (!scan) return '_Aucun scan effectué pour le moment._';
  let details = {};
  try {
    details = JSON.parse(scan.details || '{}');
  } catch {
    /* details illisibles : on affiche juste les compteurs */
  }
  const lignes = Object.entries(details)
    .filter(([k]) => k !== 'alertes' && k !== 'annonces')
    .map(([source, d]) =>
      d.statut === 'ok'
        ? `✅ ${source} — ${d.resultats ?? d.nouveaux ?? 0} résultat(s)`
        : `❌ ${source} — ${d.message}`
    );
  return [
    `**Terminé le :** ${formatDate(scan.finished_at)}`,
    `**Bilan :** ${scan.ok_count} OK / ${scan.error_count} erreur(s)` +
      (details.alertes != null ? ` / ${details.alertes} alerte(s)` : '') +
      (details.annonces != null ? ` / ${details.annonces} annonce(s)` : ''),
    ...lignes,
  ]
    .join('\n')
    .slice(0, 1024);
}

module.exports = {
  data: new SlashCommandBuilder().setName('status').setDescription("État du dernier scan de stock et de la dernière veille"),

  async execute(interaction, { db }) {
    const stockScan = db.getLastScan('stock');
    const veilleScan = db.getLastScan('veille');

    const embed = new EmbedBuilder()
      .setColor(0xf1c40f)
      .setTitle('📊 Statut PokeStockWatcher')
      .addFields(
        { name: '📦 Dernier scan de stock', value: describeScan(stockScan) },
        { name: '📰 Dernière veille actus', value: describeScan(veilleScan) }
      )
      .setTimestamp(new Date())
      .setFooter({ text: 'PokeStockWatcher' });

    await interaction.reply({ embeds: [embed] });
  },
};
