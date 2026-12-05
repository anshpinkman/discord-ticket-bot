const {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder
} = require('discord.js');
const {
  getGuildConfig,
  setGuildConfig,
  isSnowflake
} = require('./config');

function isAdministrator(memberOrPermissions) {
  const permissions = memberOrPermissions?.permissions || memberOrPermissions;

  return Boolean(
    permissions &&
    typeof permissions.has === 'function' &&
    permissions.has(PermissionFlagsBits.Administrator)
  );
}

function assertGuildInteraction(interaction) {
  if (!interaction.guild || !interaction.guildId) {
    throw new Error('This command can only be used inside a Discord server.');
  }
}

function assertAdministrator(interaction) {
  assertGuildInteraction(interaction);

  if (!isAdministrator(interaction.member)) {
    throw new Error('Only server administrators can use this command.');
  }
}

function getConfiguredChannel(guild, channelId) {
  if (!channelId) return null;

  return guild.channels.cache.get(channelId) ||
    guild.channels.resolve(channelId) ||
    null;
}

function buildSetupCommand() {
  return new SlashCommandBuilder()
    .setName('ticket-setup')
    .setDescription('Configure ticket channels, categories, and staff permissions.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator.toString())
    .addRoleOption(option =>
      option
        .setName('staff-role')
        .setDescription('Role allowed to view and manage tickets.')
        .setRequired(true)
    )
    .addChannelOption(option =>
      option
        .setName('category')
        .setDescription('Category where new ticket channels will be created.')
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(false)
    )
    .addChannelOption(option =>
      option
        .setName('transcript-channel')
        .setDescription('Channel where closed-ticket transcripts are uploaded.')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    )
    .addChannelOption(option =>
      option
        .setName('panel-channel')
        .setDescription('Channel where the ticket panel will be published.')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    );
}

async function executeSetup(interaction) {
  assertAdministrator(interaction);

  const staffRole = interaction.options.getRole('staff-role', true);
  const category = interaction.options.getChannel('category');
  const transcriptChannel = interaction.options.getChannel('transcript-channel');
  const panelChannel = interaction.options.getChannel('panel-channel');

  if (!staffRole || !isSnowflake(staffRole.id)) {
    throw new Error('The selected staff role is invalid.');
  }

  if (category && category.guildId !== interaction.guildId) {
    throw new Error('The ticket category must belong to this server.');
  }

  if (transcriptChannel && transcriptChannel.guildId !== interaction.guildId) {
    throw new Error('The transcript channel must belong to this server.');
  }

  if (panelChannel && panelChannel.guildId !== interaction.guildId) {
    throw new Error('The panel channel must belong to this server.');
  }

  const previous = getGuildConfig(interaction.guildId);
  const updated = setGuildConfig(interaction.guildId, {
    staffRoleId: staffRole.id,
    ticketCategoryId: category?.id || previous.ticketCategoryId,
    transcriptChannelId: transcriptChannel?.id || previous.transcriptChannelId,
    panelChannelId: panelChannel?.id || previous.panelChannelId
  });

  const details = [
    `Staff role: <@&${updated.staffRoleId}>`,
    `Ticket category: ${updated.ticketCategoryId ? `<#${updated.ticketCategoryId}>` : 'not set'}`,
    `Transcript channel: ${updated.transcriptChannelId ? `<#${updated.transcriptChannelId}>` : 'not set'}`,
    `Panel channel: ${updated.panelChannelId ? `<#${updated.panelChannelId}>` : 'not set'}`
  ];

  return interaction.reply({
    content: `Ticket settings saved.\n${details.join('\n')}`,
    ephemeral: true
  });
}

function buildPanelCommand() {
  return new SlashCommandBuilder()
    .setName('ticket-panel')
    .setDescription('Post the button-triggered ticket panel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator.toString())
    .addChannelOption(option =>
      option
        .setName('channel')
        .setDescription('Text channel where the panel should be posted.')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    );
}

async function executePanel(interaction) {
  assertAdministrator(interaction);

  const guildConfig = getGuildConfig(interaction.guildId);
  const configuredStaffRole = guildConfig.staffRoleId
    ? interaction.guild.roles.cache.get(guildConfig.staffRoleId)
    : null;

  if (!configuredStaffRole) {
    throw new Error('Run /ticket-setup first and configure a valid staff role.');
  }

  const requestedChannel = interaction.options.getChannel('channel');
  const channel = requestedChannel ||
    getConfiguredChannel(interaction.guild, guildConfig.panelChannelId) ||
    interaction.channel;

  if (!channel || !channel.isTextBased() || !channel.isSendable()) {
    throw new Error('Choose a text channel where the bot can send messages.');
  }

  if (channel.guildId !== interaction.guildId) {
    throw new Error('The panel channel must belong to this server.');
  }

  const ticketService = require('./ticket-service');
  const postPanel =
    ticketService.postTicketPanel ||
    ticketService.sendTicketPanel ||
    ticketService.createTicketPanel;

  if (typeof postPanel !== 'function') {
    throw new Error('Ticket panel service is unavailable.');
  }

  const panelMessage = await postPanel({
    guild: interaction.guild,
    channel,
    interaction,
    config: guildConfig
  });

  const panelMessageId = panelMessage?.id || null;
  setGuildConfig(interaction.guildId, {
    panelChannelId: channel.id,
    ...(panelMessageId && isSnowflake(panelMessageId)
      ? { panelMessageId }
      : {})
  });

  return interaction.reply({
    content: `Ticket panel posted in <#${channel.id}>.`,
    ephemeral: true
  });
}

const ticketSetupCommand = {
  data: buildSetupCommand(),
  execute: executeSetup
};

const ticketPanelCommand = {
  data: buildPanelCommand(),
  execute: executePanel
};

const commands = [ticketSetupCommand, ticketPanelCommand];

module.exports = {
  commands,
  ticketSetupCommand,
  ticketPanelCommand,
  isAdministrator,
  assertAdministrator
};
