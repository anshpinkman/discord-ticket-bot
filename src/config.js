const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config();

const CONFIG_PATH = path.resolve(process.env.CONFIG_PATH || path.join(process.cwd(), 'config.json'));
const DEFAULT_TRANSCRIPT_DIRECTORY = path.resolve(
  process.env.TRANSCRIPT_DIR || path.join(process.cwd(), 'transcripts')
);

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;

  const normalized = String(value).trim().toLowerCase();

  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;

  return fallback;
}

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function isSnowflake(value) {
  return typeof value === 'string' && /^\d{16,20}$/.test(value);
}

function normalizeOptionalSnowflake(value) {
  if (value === undefined || value === null || value === '') return null;
  return isSnowflake(String(value)) ? String(value) : null;
}

function createDefaultConfig() {
  return {
    version: 1,
    guilds: {}
  };
}

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return createDefaultConfig();

    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object') {
      return createDefaultConfig();
    }

    return {
      version: 1,
      ...parsed,
      guilds: parsed.guilds && typeof parsed.guilds === 'object' ? parsed.guilds : {}
    };
  } catch (error) {
    if (error.code === 'ENOENT') return createDefaultConfig();

    throw new Error(`Unable to read ${CONFIG_PATH}: ${error.message}`);
  }
}

function writeConfig(nextConfig) {
  const directory = path.dirname(CONFIG_PATH);
  const temporaryPath = `${CONFIG_PATH}.${process.pid}.tmp`;

  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(temporaryPath, `${JSON.stringify(nextConfig, null, 2)}\n`, 'utf8');
  fs.renameSync(temporaryPath, CONFIG_PATH);
}

function normalizeGuildConfig(guildId, value = {}) {
  if (!isSnowflake(String(guildId))) {
    throw new TypeError('guildId must be a valid Discord snowflake.');
  }

  return {
    staffRoleId: normalizeOptionalSnowflake(value.staffRoleId),
    ticketCategoryId: normalizeOptionalSnowflake(
      value.ticketCategoryId ?? value.categoryId
    ),
    transcriptChannelId: normalizeOptionalSnowflake(value.transcriptChannelId),
    panelChannelId: normalizeOptionalSnowflake(value.panelChannelId),
    panelMessageId: normalizeOptionalSnowflake(value.panelMessageId),
    ticketCounter: Number.isInteger(value.ticketCounter) && value.ticketCounter >= 0
      ? value.ticketCounter
      : 0,
    updatedAt: typeof value.updatedAt === 'string'
      ? value.updatedAt
      : new Date().toISOString()
  };
}

const persistedConfig = readConfig();

const config = {
  discord: {
    token: process.env.DISCORD_TOKEN || '',
    clientId: process.env.CLIENT_ID || '',
    guildId: normalizeOptionalSnowflake(process.env.GUILD_ID)
  },
  transcripts: {
    directory: DEFAULT_TRANSCRIPT_DIRECTORY,
    uploadToDiscord: parseBoolean(
      process.env.UPLOAD_TRANSCRIPTS ?? process.env.TRANSCRIPT_UPLOADS,
      false
    ),
    uploadChannelId: normalizeOptionalSnowflake(
      process.env.TRANSCRIPT_CHANNEL_ID
    ),
    fetchLimit: Math.min(
      parseInteger(process.env.TRANSCRIPT_FETCH_LIMIT, 1000) || 1000,
      10000
    )
  },
  configPath: CONFIG_PATH
};

function getGuildConfig(guildId) {
  const normalizedGuildId = String(guildId);

  if (!isSnowflake(normalizedGuildId)) {
    throw new TypeError('guildId must be a valid Discord snowflake.');
  }

  return normalizeGuildConfig(
    normalizedGuildId,
    persistedConfig.guilds[normalizedGuildId] || {}
  );
}

function setGuildConfig(guildId, updates) {
  const normalizedGuildId = String(guildId);
  const current = getGuildConfig(normalizedGuildId);

  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    throw new TypeError('Guild configuration updates must be an object.');
  }

  const next = normalizeGuildConfig(normalizedGuildId, {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString()
  });

  persistedConfig.guilds[normalizedGuildId] = next;
  writeConfig(persistedConfig);

  return { ...next };
}

function updateGuildConfig(guildId, updates) {
  return setGuildConfig(guildId, updates);
}

function deleteGuildConfig(guildId) {
  const normalizedGuildId = String(guildId);

  if (!isSnowflake(normalizedGuildId)) {
    throw new TypeError('guildId must be a valid Discord snowflake.');
  }

  if (!Object.prototype.hasOwnProperty.call(persistedConfig.guilds, normalizedGuildId)) {
    return false;
  }

  delete persistedConfig.guilds[normalizedGuildId];
  writeConfig(persistedConfig);

  return true;
}

function listGuildConfigs() {
  return Object.entries(persistedConfig.guilds).map(([guildId, value]) => ({
    guildId,
    ...normalizeGuildConfig(guildId, value)
  }));
}

function ensureTranscriptDirectory() {
  fs.mkdirSync(config.transcripts.directory, { recursive: true });
  return config.transcripts.directory;
}

module.exports = {
  config,
  CONFIG_PATH,
  getGuildConfig,
  setGuildConfig,
  updateGuildConfig,
  deleteGuildConfig,
  listGuildConfigs,
  ensureTranscriptDirectory,
  isSnowflake
};
