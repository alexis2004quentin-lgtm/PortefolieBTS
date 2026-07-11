'use strict';

const { Client, GatewayIntentBits, REST, Routes, MessageFlags } = require('discord.js');
const { buildStockEmbed, buildNewsEmbed } = require('./embeds');

const commands = [
  require('./commands/magasins'),
  require('./commands/ajouter-produit'),
  require('./commands/status'),
];

/**
 * Démarre le bot Discord (choix "bot classique" plutôt que webhook : un
 * webhook ne peut qu'envoyer des messages, or les slash commands /magasins,
 * /ajouter-produit et /status exigent de RECEVOIR des interactions).
 *
 * Retourne un notifier { sendStockAlert, sendNewsAlert, destroy }.
 */
async function startBot(ctx) {
  const { config, logger } = ctx;
  const log = logger.child('discord');
  const { token, clientId, guildId, stockChannelId, newsChannelId } = config.discord;

  if (!token || !clientId) {
    throw new Error('DISCORD_TOKEN et DISCORD_CLIENT_ID sont requis (voir .env.example)');
  }

  // Enregistrement des slash commands. Scope "guild" si DISCORD_GUILD_ID est
  // fourni (mise à jour instantanée), sinon global (propagation ~1h).
  const rest = new REST({ version: '10' }).setToken(token);
  const body = commands.map((c) => c.data.toJSON());
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    log.info(`${body.length} slash commands enregistrées sur le serveur ${guildId}`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    log.info(`${body.length} slash commands enregistrées globalement (propagation ≤ 1h)`);
  }

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const commandMap = new Map(commands.map((c) => [c.data.name, c]));

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    const command = commandMap.get(interaction.commandName);
    if (!command) return;
    try {
      await command.execute(interaction, ctx);
    } catch (err) {
      log.error(`Commande /${interaction.commandName} en erreur : ${err.stack || err.message}`);
      const payload = { content: '❌ Une erreur est survenue, regarde les logs du bot.', flags: MessageFlags.Ephemeral };
      if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    }
  });

  await client.login(token);
  await new Promise((resolve) => client.once('ready', resolve));
  log.info(`Connecté en tant que ${client.user.tag}`);

  async function sendToChannel(channelId, embed, label) {
    if (!channelId) {
      log.warn(`Pas de salon configuré pour ${label} — alerte non envoyée`);
      return;
    }
    const channel = await client.channels.fetch(channelId);
    await channel.send({ embeds: [embed] });
  }

  return {
    client,
    sendStockAlert: (result) => sendToChannel(stockChannelId, buildStockEmbed(result), 'le stock (STOCK_CHANNEL_ID)'),
    sendNewsAlert: (item) => sendToChannel(newsChannelId, buildNewsEmbed(item), 'les actus (NEWS_CHANNEL_ID)'),
    destroy: () => client.destroy(),
  };
}

module.exports = { startBot };
