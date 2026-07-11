'use strict';

const { EmbedBuilder } = require('discord.js');

const COULEUR_STOCK = 0x2ecc71; // vert
const COULEUR_ACTUS = 0x3498db; // bleu

function formatPrix(prix) {
  return prix != null ? `${prix.toFixed(2).replace('.', ',')} €` : 'Prix inconnu';
}

/** Embed d'alerte restock (salon stock). */
function buildStockEmbed(result) {
  return new EmbedBuilder()
    .setColor(COULEUR_STOCK)
    .setTitle(`🟢 RESTOCK — ${result.produit}`)
    .setURL(result.url || null)
    .addFields(
      { name: 'Enseigne', value: result.enseigne, inline: true },
      { name: 'Région', value: result.region || 'En ligne', inline: true },
      { name: 'Magasin', value: result.magasin === 'en ligne' ? '🌐 Stock en ligne' : result.magasin, inline: true },
      { name: 'Prix', value: formatPrix(result.prix), inline: true },
      { name: 'Lien', value: result.url ? `[Voir le produit](${result.url})` : 'Non disponible', inline: true }
    )
    .setTimestamp(result.timestamp instanceof Date ? result.timestamp : new Date())
    .setFooter({ text: 'PokeStockWatcher • détection de restock' });
}

/** Embed d'annonce actus/sorties/événements (salon #actus-pokemon). */
function buildNewsEmbed(item) {
  const embed = new EmbedBuilder()
    .setColor(COULEUR_ACTUS)
    .setTitle(`📰 ${item.titre}`.slice(0, 256))
    .setURL(item.url || null)
    .addFields({ name: 'Source', value: item.source, inline: true })
    .setTimestamp(new Date())
    .setFooter({ text: 'PokeStockWatcher • veille Pokémon' });

  if (item.description) embed.setDescription(item.description.slice(0, 500));
  if (item.date) {
    const d = new Date(item.date);
    if (!Number.isNaN(d.getTime())) {
      embed.addFields({
        name: 'Publié le',
        value: d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }),
        inline: true,
      });
    }
  }
  return embed;
}

module.exports = { buildStockEmbed, buildNewsEmbed };
