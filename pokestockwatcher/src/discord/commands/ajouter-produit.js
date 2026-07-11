'use strict';

const { SlashCommandBuilder, MessageFlags } = require('discord.js');

const ENSEIGNES = [
  { name: 'Fnac', value: 'fnac' },
  { name: 'Cultura', value: 'cultura' },
  { name: 'Amazon', value: 'amazon' },
  { name: 'Carrefour', value: 'carrefour' },
  { name: 'Auchan Drive', value: 'auchan-drive' },
  { name: 'Leclerc Drive', value: 'leclerc-drive' },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ajouter-produit')
    .setDescription('Ajoute un produit à surveiller (ou une URL à un produit existant)')
    .addStringOption((o) =>
      o.setName('nom').setDescription('Nom du produit (ex: Coffret ETB Rivalités Destinées)').setRequired(true)
    )
    .addStringOption((o) =>
      o.setName('enseigne').setDescription('Enseigne concernée').setRequired(true).addChoices(...ENSEIGNES)
    )
    .addStringOption((o) => o.setName('url').setDescription('URL de la fiche produit').setRequired(true))
    .addStringOption((o) =>
      o.setName('magasin').setDescription('Nom du magasin (drives uniquement, ex: Auchan Drive Cergy)')
    )
    .addStringOption((o) => o.setName('region').setDescription('Région (drives uniquement, ex: Île-de-France)')),

  async execute(interaction, { db, logger }) {
    const nom = interaction.options.getString('nom').trim();
    const enseigne = interaction.options.getString('enseigne');
    const url = interaction.options.getString('url').trim();
    const magasin = interaction.options.getString('magasin')?.trim();
    const region = interaction.options.getString('region')?.trim();

    if (!/^https?:\/\//i.test(url)) {
      await interaction.reply({ content: '❌ URL invalide : elle doit commencer par http(s)://', flags: MessageFlags.Ephemeral });
      return;
    }

    const isDrive = enseigne.endsWith('-drive');
    if (isDrive && !magasin) {
      await interaction.reply({
        content: '❌ Pour un drive, précise le magasin (option `magasin`), le stock y est lié à un point de retrait.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const entry = isDrive ? { url, magasin, region: region || 'Non renseignée' } : url;
    db.addProductUrl(nom, enseigne, entry);
    logger.info(`Produit ajouté via /ajouter-produit : ${nom} [${enseigne}] ${url}`);

    await interaction.reply({
      content: `✅ **${nom}** est maintenant surveillé sur **${enseigne}**${magasin ? ` (${magasin})` : ''}.\nIl sera inclus au prochain cycle de scan.`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
