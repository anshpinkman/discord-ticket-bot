const {
  ChannelType,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  PermissionFlagsBits,
  OverwriteType
} = require('discord.js');

const {
  config,
  getGuildConfig,
  setGuildConfig
} = require('./config');

const permissions = require('./permissions');
const transcriptService = require('./transcript-service');

const OPEN_TICKET_TOPIC_PREFIX = 'ticket-owner:';
const TICKET_CHANNEL_PREFIX = 'ticket-';
const CLOSE_BUTTON_ID = 'ticket-close';
const MAX_CHANNEL_NAME_LENGTH = 100;

function getGuild(source) {
  return source?.guild ?? source?.channel?.guild ?? null;
}

function getMember(source) {
  return source?.member ?? source?.author ?? null;
}

function getUser(source) {
  return source?.user ?? source?.author ?? source?.member?.user ?? null;
}

function getChannel(source) {
  return source?.channel ?? source ?? null;
}

function getOwnerId(source) {
  return getUser(source)?.id ?? source?.ownerId ?? null;
}

function isTicketChannel(channel) {
  return Boolean(
    channel &&
    channel.type === ChannelType.GuildText &&
    typeof channel.topic === 'string' &&
    channel.topic.startsWith(OPEN_TICKET_TOPIC_PREFIX)
  );
}

function getTicketOwnerId(channel) {
  if (!isTicketChannel(channel)) return null;
  return channel.topic.slice(OPEN_TICKET_TOPIC_PREFIX.length).split(':')[0] || null;
}

function sanitizeChannelName(value) {
  const normalized = String(value || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  return normalized.slice(0, 40) || 'user';
}

function getStaffRoleId(guild) {
  return getGuildConfig(guild.id).staffRoleId;
}

function memberHasStaffAccess(member, guild) {
  if (!member) return false;

  if (typeof permissions.isAdministrator === 'function' && permissions.isAdministrator(member)) {
    return true;
  }

  if (typeof permissions.isStaff === 'function') {
    return permissions.isStaff(member, guild);
  }

  const staffRoleId = getStaffRoleId(guild);
  return Boolean(staffRoleId && member.roles?.cache?.has(staffRoleId));
}

function memberCanManageTicket(member, channel) {
  if (!member || !channel?.guild) return false;

  if (memberHasStaffAccess(member, channel.guild)) return true;

  const ownerId = getTicketOwnerId(channel);
  return Boolean(ownerId && member.id === ownerId);
}

async function findOpenTicket(guild, ownerId) {
  if (!guild || !ownerId) return null;

  const channels = guild.channels.cache.filter(
    channel => isTicketChannel(channel) && getTicketOwnerId(channel) === ownerId
  );

  if (channels.size === 0) return null;

  return channels.sort((a, b) => a.createdTimestamp - b.createdTimestamp).first();
}

async function nextTicketNumber(guildId) {
  const current = getGuildConfig(guildId);
  const ticketCounter = current.ticketCounter + 1;
  setGuildConfig(guildId, { ticketCounter });
  return ticketCounter;
}

function createControls() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(CLOSE_BUTTON_ID)
      .setLabel('Close ticket')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger)
  );
}

function createTicketEmbed(owner, staffRoleId) {
  const staffMention = staffRoleId ? `<@&${staffRoleId}>` : 'Support staff';

  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Support ticket')
    .setDescription(
      `Welcome ${owner}. ${staffMention} has been notified and will assist you shortly.\n\n` +
      'Please describe your issue with as much detail as possible. Use the button below when you are finished.'
    )
    .setFooter({ text: 'Ticket support' })
    .setTimestamp();
}

function resolveCreateArguments(source, options = {}) {
  const guild = options.guild ?? getGuild(source);
  const member = options.member ?? getMember(source);
  const owner = options.owner ?? getUser(source);
  return { guild, member, owner };
}

async function createTicket(source, options = {}) {
  const { guild, member, owner } = resolveCreateArguments(source, options);

  if (!guild) throw new Error('Tickets can only be created inside a server.');
  if (!owner?.id) throw new Error('Unable to identify the ticket owner.');

  const existing = await findOpenTicket(guild, owner.id);
  if (existing) {
    return {
      created: false,
      duplicate: true,
      channel: existing
    };
  }

  const guildConfig = getGuildConfig(guild.id);
  const ticketNumber = await nextTicketNumber(guild.id);
  const ownerName = sanitizeChannelName(owner.username || owner.displayName || owner.id);
  const channelName = `${TICKET_CHANNEL_PREFIX}${ticketNumber}-${ownerName}`.slice(
    0,
    MAX_CHANNEL_NAME_LENGTH
  );

  const permissionOverwrites = [
    {
      id: guild.roles.everyone.id,
      type: OverwriteType.Role,
      deny: [PermissionFlagsBits.ViewChannel]
    },
    {
      id: owner.id,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    },
    {
      id: guild.members.me?.id ?? guild.client.user.id,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    }
  ];

  if (guildConfig.staffRoleId) {
    permissionOverwrites.push({
      id: guildConfig.staffRoleId,
      type: OverwriteType.Role,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    });
  }

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: guildConfig.ticketCategoryId || undefined,
    topic: `${OPEN_TICKET_TOPIC_PREFIX}${owner.id}:created:${new Date().toISOString()}`,
    permissionOverwrites,
    reason: `Support ticket created for ${owner.tag || owner.username || owner.id}`
  });

  try {
    await channel.send({
      content: guildConfig.staffRoleId ? `<@&${guildConfig.staffRoleId}>` : undefined,
      embeds: [createTicketEmbed(owner, guildConfig.staffRoleId)],
      components: [createControls()],
      allowedMentions: {
        roles: guildConfig.staffRoleId ? [guildConfig.staffRoleId] : []
      }
    });
  } catch (error) {
    await channel.delete('Unable to post ticket controls').catch(() => {});
    throw error;
  }

  return {
    created: true,
    duplicate: false,
    channel,
    ticketNumber
  };
}

async function createTranscript(channel, options = {}) {
  const methods = [
    transcriptService.createTranscript,
    transcriptService.generateTranscript,
    transcriptService.exportTranscript
  ].filter(method => typeof method === 'function');

  if (methods.length === 0) return null;

  return methods[0](channel, {
    ...options,
    guild: channel.guild,
    channelId: channel.id
  });
}

async function uploadTranscript(channel, transcriptResult) {
  if (!transcriptResult || !config.transcripts.uploadToDiscord) return null;

  const uploadMethods = [
    transcriptService.uploadTranscript,
    transcriptService.sendTranscript
  ].filter(method => typeof method === 'function');

  if (uploadMethods.length > 0) {
    return uploadMethods[0](channel, transcriptResult);
  }

  const targetId = getGuildConfig(channel.guild.id).transcriptChannelId ||
    config.transcripts.uploadChannelId;

  if (!targetId) return null;

  const target = await channel.guild.channels.fetch(targetId).catch(() => null);
  if (!target?.isTextBased()) return null;

  const file = transcriptResult.file || transcriptResult.path || transcriptResult;
  return target.send({
    content: `Transcript for ${channel.name}`,
    files: [file]
  });
}

async function closeTicket(source, options = {}) {
  const channel = options.channel ?? getChannel(source);
  const actor = options.member ?? getMember(source);

  if (!channel || !isTicketChannel(channel)) {
    throw new Error('This channel is not an open ticket.');
  }

  if (!memberCanManageTicket(actor, channel)) {
    throw new Error('Only the ticket owner or support staff can close this ticket.');
  }

  const ownerId = getTicketOwnerId(channel);
  const transcript = await createTranscript(channel, options);
  await uploadTranscript(channel, transcript);

  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle('Ticket closed')
        .setDescription('This ticket is being archived. Thank you for contacting support.')
        .setTimestamp()
    ],
    components: []
  }).catch(() => {});

  await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
    ViewChannel: false
  }).catch(() => {});

  if (ownerId) {
    await channel.permissionOverwrites.edit(ownerId, {
      ViewChannel: false,
      SendMessages: false
    }).catch(() => {});
  }

  const closedName = channel.name.startsWith('closed-')
    ? channel.name
    : `closed-${channel.name}`.slice(0, MAX_CHANNEL_NAME_LENGTH);

  await channel.setName(closedName).catch(() => {});
  await channel.setTopic(
    `ticket-closed:${ownerId || 'unknown'}:${new Date().toISOString()}`
  ).catch(() => {});

  const deleteAfter = options.deleteAfterMs ?? 5000;
  if (deleteAfter >= 0) {
    setTimeout(() => {
      channel.delete('Ticket closed').catch(() => {});
    }, deleteAfter).unref?.();
  }

  return {
    closed: true,
    channelId: channel.id,
    ownerId,
    transcript
  };
}

module.exports = {
  CLOSE_BUTTON_ID,
  OPEN_TICKET_TOPIC_PREFIX,
  createControls,
  createTicket,
  closeTicket,
  findOpenTicket,
  getTicketOwnerId,
  isTicketChannel,
  memberCanManageTicket
};
