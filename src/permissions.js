const { PermissionFlagsBits } = require('discord.js');
const { getGuildConfig } = require('./config');

const TICKET_OWNER_PREFIX = 'ticket-owner:';

function getMemberId(member) {
  return member?.id ?? member?.user?.id ?? null;
}

function getGuild(member, guild) {
  return guild ?? member?.guild ?? member?.user?.guild ?? null;
}

function hasPermission(member, permission) {
  if (!member?.permissions) return false;

  try {
    return typeof member.permissions.has === 'function'
      ? member.permissions.has(permission)
      : Boolean(member.permissions & permission);
  } catch {
    return false;
  }
}

function isAdministrator(member) {
  const guild = member?.guild;

  return Boolean(
    member &&
    (
      (guild?.ownerId && getMemberId(member) === guild.ownerId) ||
      hasPermission(member, PermissionFlagsBits.Administrator)
    )
  );
}

function isStaff(member, guild = getGuild(member)) {
  if (!member) return false;
  if (isAdministrator(member)) return true;

  const resolvedGuild = guild ?? member.guild;
  if (!resolvedGuild?.id) return false;

  let staffRoleId = null;

  try {
    staffRoleId = getGuildConfig(resolvedGuild.id).staffRoleId;
  } catch {
    return false;
  }

  if (!staffRoleId) return false;

  if (member.roles?.cache?.has(staffRoleId)) return true;

  if (Array.isArray(member.roles)) {
    return member.roles.some(role => role?.id === staffRoleId || role === staffRoleId);
  }

  return member.roles?.includes?.(staffRoleId) ?? false;
}

function getTicketOwnerId(channel) {
  const topic = channel?.topic;

  if (typeof topic !== 'string' || !topic.startsWith(TICKET_OWNER_PREFIX)) {
    return null;
  }

  return topic
    .slice(TICKET_OWNER_PREFIX.length)
    .split(':')[0]
    .trim() || null;
}

function isTicketOwner(member, channelOrOwnerId) {
  const memberId = getMemberId(member);
  if (!memberId) return false;

  const ownerId = typeof channelOrOwnerId === 'string'
    ? channelOrOwnerId
    : getTicketOwnerId(channelOrOwnerId);

  return Boolean(ownerId && ownerId === memberId);
}

function hasChannelPermission(member, channel, permission = PermissionFlagsBits.ViewChannel) {
  if (!member || !channel) return false;

  try {
    const permissions = channel.permissionsFor?.(member);
    return Boolean(permissions?.has?.(permission));
  } catch {
    return false;
  }
}

function canAccessChannel(member, channel) {
  if (!member || !channel) return false;
  if (isAdministrator(member)) return true;
  if (isStaff(member, channel.guild)) return true;
  if (isTicketOwner(member, channel)) return true;

  return hasChannelPermission(member, channel, PermissionFlagsBits.ViewChannel);
}

function canAccessTicket(member, channel) {
  if (!channel || !getTicketOwnerId(channel)) return false;
  return canAccessChannel(member, channel);
}

function canManageTicket(member, channel) {
  if (!member || !channel || !getTicketOwnerId(channel)) return false;

  return isAdministrator(member) ||
    isStaff(member, channel.guild) ||
    isTicketOwner(member, channel);
}

function canCloseTicket(member, channel) {
  return canManageTicket(member, channel);
}

function canManageTickets(member, guild = getGuild(member)) {
  return Boolean(member && (isAdministrator(member) || isStaff(member, guild)));
}

function isChannelAccessible(member, channel) {
  return canAccessChannel(member, channel);
}

module.exports = {
  isAdministrator,
  isAdmin: isAdministrator,
  isStaff,
  isStaffMember: isStaff,
  getTicketOwnerId,
  isTicketOwner,
  hasChannelPermission,
  canAccessChannel,
  canAccessTicket,
  canManageTicket,
  canCloseTicket,
  canManageTickets,
  isChannelAccessible
};
