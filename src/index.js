require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
} = require('discord.js');

const config = require('./config');
const commandsModule = require('./commands');
const interactionRouter = require('./interaction-router');

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID || null;

if (!token) {
  throw new Error('DISCORD_TOKEN is required. Add it to your environment or .env file.');
}

if (!clientId) {
  throw new Error('CLIENT_ID is required. Add it to your environment or .env file.');
}

function getCommandData() {
  let commands;

  if (typeof commandsModule.getCommands === 'function') {
    commands = commandsModule.getCommands();
  } else if (Array.isArray(commandsModule.commands)) {
    commands = commandsModule.commands;
  } else if (Array.isArray(commandsModule)) {
    commands = commandsModule;
  } else {
    commands = Object.values(commandsModule).filter(
      (value) => value && typeof value === 'object' && typeof value.toJSON === 'function'
    );
  }

  if (!Array.isArray(commands) || commands.length === 0) {
    throw new Error('No slash commands were exported from src/commands.js.');
  }

  return commands.map((command) =>
    typeof command.toJSON === 'function' ? command.toJSON() : command
  );
}

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(token);
  const commandData = getCommandData();

  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);

  await rest.put(route, { body: commandData });

  console.log(
    `Registered ${commandData.length} application command(s) ${
      guildId ? `in guild ${guildId}` : 'globally'
    }.`
  );
}

function getInteractionHandler() {
  const handler =
    interactionRouter.handleInteraction ||
    interactionRouter.routeInteraction ||
    interactionRouter.handle;

  if (typeof handler !== 'function') {
    throw new Error(
      'src/interaction-router.js must export handleInteraction, routeInteraction, or handle.'
    );
  }

  return handler;
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.User],
});

client.once('ready', async (readyClient) => {
  try {
    if (typeof config.loadConfig === 'function') {
      await config.loadConfig();
    }

    await registerCommands();
    console.log(`Ticket support bot logged in as ${readyClient.user.tag}.`);
  } catch (error) {
    console.error('Bot startup failed:', error);
    process.exitCode = 1;
    readyClient.destroy();
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    const handler = getInteractionHandler();
    await handler(interaction, client, config);
  } catch (error) {
    console.error('Interaction handling failed:', error);

    const message = {
      content: 'Something went wrong while processing that request. Please try again.',
      ephemeral: true,
    };

    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(message);
      } else {
        await interaction.reply(message);
      }
    } catch (replyError) {
      console.error('Could not send interaction error response:', replyError);
    }
  }
});

client.on('error', (error) => {
  console.error('Discord client error:', error);
});

client.on('warn', (message) => {
  console.warn('Discord client warning:', message);
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled promise rejection:', error);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  process.exitCode = 1;
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  client.destroy();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

client.login(token).catch((error) => {
  console.error('Discord login failed:', error);
  process.exitCode = 1;
});
