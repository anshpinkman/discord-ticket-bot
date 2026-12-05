const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');

const {
  getGuildConfig,
  setGuildConfig,
  config
} = require('./config');
const permissions = require('./permissions');
const ticketService = require('./ticket-service');

const OPEN_BUTTON_ID = 'ticket-open';
const CLOSE_BUTTON_ID = 'ticket-close';

function isChatInputCommand(interaction) {
  return Boolean(interaction?.isChatInputCommand?.());
}

function isButtonInteraction(interaction) {
  return Boolean(interaction?.isButton?.());
}

function isAdministrator(member) {
  if (typeof permissions.isAdministrator === 'function') {
    return permissions.isAdministrator(member);
  }

  return Boolean(
    member?.permissions?.has?.(PermissionFlagsBits.Administrator)
  );
}

function isStaff(member, guild) {
  if (isAdministrator(member)) return true;

  if (typeof permissions.isStaff === 'function') {
    return permissions.isStaff(member, guild);
  }

  const staffRoleId = getGuildConfig(guild.id).staffRoleId;
  return Boolean(staffRoleId && member?.roles?.cache?.has(staffRoleId));
}

function requireGuild(interaction) {
  if (!interaction.guild) {
    throw new Error('This command can only be used inside a server.');
  }

  return interaction.guild;
}

function requireAdministrator(interaction) {
  if (!isAdministrator(interaction.member)) {
    throw new Error('Only server administrators can use this command.');
  }
}

function getOption(interaction, names) {
  for (const name of names) {
    const value = interaction.options?.getString?.(name)
      ?? interaction.options?.getChannel?.(name)
      ?? interaction.options?.getRole?.(name);

    if (value) return value;
  }

  return null;
}

function getOptionId(interaction, names) {
  for (const name of names) {
    const role = interaction.options?.getRole?.(name);
    if (role?.id) return role.id;

    const channel = interaction.options?.getChannel?.(name);
    if (channel?.id) return channel.id;

    const string = interaction.options?.getString?.(name);
    if (string) return string;
  }

  return null;
}

async function reply(interaction, payload) {
  if (interaction.replied || interaction.deferred) {
    return interaction.editReply(payload);
  }

  return interaction.reply(payload);
}

async function acknowledge(interaction, payload) {
  if (interaction.replied || interaction.deferred) {
    return interaction.editReply(payload);
  }

  return interaction.update(payload);
}

function panelPayload() {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('Contact support')
        .setDescription(
          'Need help? Click the button below to open a private support ticket. ' +
          'A member of the support team will be notified.'
        )
        .setFooter({ text: 'Support tickets' })
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(OPEN_BUTTON_ID)
          .setLabel('Open a ticket')
          .setEmoji('🎫')
          .setStyle(ButtonStyle.Primary)
      )
    ]
  };
}

async function handleSetup(interaction) {
  const guild = requireGuild(interaction);
  requireAdministrator(interaction);

  const staffRoleId = getOptionId(interaction, [
    'staff-role',
    'staff_role',
    'role'
  ]);
  const ticketCategoryId = getOptionId(interaction, [
    'category',
    'ticket-category',
    'ticket_category'
  ]);
  const transcriptChannelId = getOptionId(interaction, [
    'transcript-channel',
    'transcript_channel',
    'transcripts'
  ]);

  const updates = {};
  if (staffRoleId) updates.staffRoleId = staffRoleId;
  if (ticketCategoryId) updates.ticketCategoryId = ticketCategoryId;
  if (transcriptChannelId) updates.transcriptChannelId = transcriptChannelId;

  if (Object.keys(updates).length === 0) {
    throw new Error(
      'Provide at least one setting: staff role, ticket category, or transcript channel.'
    );
  }

  const role = staffRoleId
    ? await guild.roles.fetch(staffRoleId).catch(() => null)
    : null;

  if (staffRoleId && !role) {
    throw new Error('The selected staff role could not be found in this server.');
  }

  const category = ticketCategoryId
    ? await guild.channels.fetch(ticketCategoryId).catch(() => null)
    : null;

  if (ticketCategoryId && (!category || category.type !== ChannelType.GuildCategory)) {
    throw new Error('The ticket category must be a category channel in this server.');
  }

  const transcriptChannel = transcriptChannelId
    ? await guild.channels.fetch(transcriptChannelId).catch(() => null)
    : null;

  if (
    transcriptChannelId &&
    (!transcriptChannel || !transcriptChannel.isTextBased?.())
  ) {
    throw new Error('The transcript channel must be a text-based channel.');
  }

  const saved = setGuildConfig(guild.id, updates);
  const configured = [
    saved.staffRoleId ? `staff role <@&${saved.staffRoleId}>` : null,
    saved.ticketCategoryId ? `ticket category <#${saved.ticketCategoryId}>` : null,
    saved.transcriptChannelId
      ? `transcript channel <#${saved.transcriptChannelId}>`
      : null
  ].filter(Boolean);

  return reply(interaction, {
    content: `Ticket settings saved: ${configured.join(', ')}.`,
    ephemeral: true
  });
}

async function handlePanel(interaction) {
  const guild = requireGuild(interaction);
  requireAdministrator(interaction);

  const channel = interaction.channel;
  if (!channel?.isTextBased?.() || !channel.send) {
    throw new Error('This command must be used in a text-based channel.');
  }

  const message = await channel.send(panelPayload());

  setGuildConfig(guild.id, {
    panelChannelId: channel.id,
    panelMessageId: message.id
  });

  return reply(interaction, {
    content: `Ticket panel posted in <#${channel.id}>.`,
    ephemeral: true
  });
}

async function handleOpenButton(interaction) {
  const guild = requireGuild(interaction);

  await interaction.deferReply({ ephemeral: true });

  const result = await ticketService.createTicket(interaction, {
    guild,
    member: interaction.member,
    owner: interaction.user
  });

  if (result.duplicate) {
    return interaction.editReply({
      content: `You already have an open ticket: <#${result.channel.id}>.`
    });
  }

  return interaction.editReply({
    content: `Your ticket has been created: <#${result.channel.id}>.`
  });
}

async function handleCloseButton(interaction) {
  requireGuild(interaction);

  await interaction.deferReply({ ephemeral: true });

  const result = await ticketService.closeTicket(interaction, {
    channel: interaction.channel,
    member: interaction.member,
    user: interaction.user
  });

  return interaction.editReply({
    content: result?.transcript?.fileName
      ? `Ticket closed. Transcript saved as ${result.transcript.fileName}.`
      : 'Ticket closed and archived.'
  });
}

async function routeCommand(interaction) {
  switch (interaction.commandName) {
    case 'ticket-setup':
      return handleSetup(interaction);
    case 'ticket-panel':
      return handlePanel(interaction);
    default:
      throw new Error('Unknown command.');
  }
}

async function routeButton(interaction) {
  switch (interaction.customId) {
    case OPEN_BUTTON_ID:
      return handleOpenButton(interaction);
    case CLOSE_BUTTON_ID:
      return handleCloseButton(interaction);
    default:
      throw new Error('This button is no longer available.');
  }
}

async function handleInteraction(interaction) {
  if (!isChatInputCommand(interaction) && !isButtonInteraction(interaction)) {
    return false;
  }

  try {
    if (isChatInputCommand(interaction)) {
      await routeCommand(interaction);
    } else {
      await routeButton(interaction);
    }

    return true;
  } catch (error) {
    const message = error?.message || 'Something went wrong while handling that interaction.';

    try {
      if (isButtonInteraction(interaction) && !interaction.deferred && !interaction.replied) {
        await interaction.reply({ content: message, ephemeral: true });
      } else {
        await reply(interaction, { content: message, ephemeral: true });
      }
    } catch {
      // The interaction may have expired or already received a response.
    }

    return false;
  }
}

module.exports = {
  OPEN_BUTTON_ID,
  CLOSE_BUTTON_ID,
  panelPayload,
  handleInteraction,
  routeCommand,
  routeButton,
  handleSetup,
  handlePanel,
  handleOpenButton,
  handleCloseButton
};
