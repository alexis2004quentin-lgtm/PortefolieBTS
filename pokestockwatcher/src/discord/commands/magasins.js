'use strict';

const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('magasins')
    .setDescription('Liste les magasins et zones actuellement surveillés'),

  async execute(interaction, { config, db }) {
    const { zones = [], drives = [] } = config.stores;

    const enseignesEnLigne = new Set();
    const drivesProduits = new Map(); // magasin -> region, tirés des produits suivis
    for (const product of db.getActiveProducts()) {
      for (const [cle, entries] of Object.entries(product.urls)) {
        if (Array.isArray(entries)) {
          for (const e of entries) {
            if (e && e.magasin) drivesProduits.set(e.magasin, e.region || 'Non renseignée');
          }
        } else if (entries) {
          enseignesEnLigne.add(cle);
        }
      }
    }

    const embed = new EmbedBuilder()
      .setColor(0x9b59b6)
      .setTitle('🏪 Magasins et zones surveillés')
      .setFooter({ text: 'PokeStockWatcher' });

    embed.addFields({
      name: '🌐 Stock en ligne',
      value: enseignesEnLigne.size
        ? [...enseignesEnLigne].map((k) => `• ${k}`).join('\n')
        : 'Aucune enseigne en ligne suivie',
    });

    if (zones.length) {
      embed.addFields({
        name: '📍 Zones (retrait magasin)',
        value: zones.map((z) => `• ${z.codePostal} ${z.ville} — ${z.region}`).join('\n').slice(0, 1024),
      });
    }

    const tousDrives = [
      ...drives.map((d) => `• ${d.nom} — ${d.region}`),
      ...[...drivesProduits.entries()].map(([nom, region]) => `• ${nom} — ${region}`),
    ];
    if (tousDrives.length) {
      embed.addFields({
        name: '🚗 Drives suivis',
        value: [...new Set(tousDrives)].join('\n').slice(0, 1024),
      });
    }

    await interaction.reply({ embeds: [embed] });
  },
};
