const fs = require('node:fs');
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const {
  config,
  ensureTranscriptDirectory,
  getGuildConfig
} = require('./config');
const transcriptTemplate = require('./html-template');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toISOString();
}

function messageToTranscriptEntry(message) {
  const author = message.author;
  const attachments = [...(message.attachments?.values?.() || [])]
    .map((attachment) => {
      const url = safeUrl(attachment.url);
      if (!url) return null;

      return {
        name: attachment.name || 'Attachment',
        url,
        contentType: attachment.contentType || '',
        size: attachment.size || 0
      };
    })
    .filter(Boolean);

  const embeds = [...(message.embeds || [])]
    .map((embed) => ({
      title: embed.title || '',
      description: embed.description || '',
      url: safeUrl(embed.url) || '',
      footer: embed.footer?.text || ''
    }))
    .filter((embed) => embed.title || embed.description || embed.url || embed.footer);

  return {
    id: message.id,
    authorId: author?.id || '',
    authorName: author?.tag || author?.username || 'Unknown user',
    avatarUrl: safeUrl(author?.displayAvatarURL?.({ extension: 'png', size: 64 })) || '',
    content: message.content || '',
    createdAt: formatDate(message.createdAt || message.createdTimestamp),
    editedAt: message.editedAt ? formatDate(message.editedAt) : null,
    attachments,
    embeds,
    pinned: Boolean(message.pinned)
  };
}

async function fetchChannelHistory(channel, fetchLimit = 1000) {
  if (!channel?.messages?.fetch) {
    throw new TypeError('A Discord text channel with message history is required.');
  }

  const maximum = Math.max(1, Math.min(Number(fetchLimit) || 1000, 10000));
  const messages = [];
  let before;

  while (messages.length < maximum) {
    const limit = Math.min(100, maximum - messages.length);
    const page = await channel.messages.fetch({
      limit,
      ...(before ? { before } : {})
    });

    if (!page.size) break;

    messages.push(...page.values());

    const oldest = [...page.values()].reduce((current, message) => {
      if (!current) return message;
      return BigInt(message.id) < BigInt(current.id) ? message : current;
    }, null);

    if (!oldest || page.size < limit) break;
    before = oldest.id;
  }

  return messages
    .sort((a, b) => {
      const left = BigInt(a.id);
      const right = BigInt(b.id);
      return left < right ? -1 : left > right ? 1 : 0;
    })
    .slice(-maximum);
}

function fallbackTemplate(data) {
  const messages = data.messages.map((message) => {
    const content = escapeHtml(message.content).replace(/\r?\n/g, '<br>');
    const attachments = message.attachments.length
      ? `<ul class="attachments">${message.attachments.map((attachment) => (
        `<li><a href="${escapeHtml(attachment.url)}" rel="noopener noreferrer">${escapeHtml(attachment.name)}</a></li>`
      )).join('')}</ul>`
      : '';

    return `
      <article class="message">
        <header>
          ${message.avatarUrl ? `<img src="${escapeHtml(message.avatarUrl)}" alt="">` : ''}
          <div>
            <strong>${escapeHtml(message.authorName)}</strong>
            <time datetime="${escapeHtml(message.createdAt)}">${escapeHtml(message.createdAt)}</time>
          </div>
        </header>
        <div class="content">${content || '<em>No text content</em>'}</div>
        ${attachments}
      </article>
    `;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transcript — ${escapeHtml(data.channel.name)}</title>
<style>
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { max-width: 900px; margin: 0 auto; padding: 2rem 1rem; background: #f5f7fb; color: #172033; }
main { background: white; border-radius: 12px; padding: 1.5rem; box-shadow: 0 4px 20px #0001; }
h1 { margin-top: 0; } .meta, time { color: #667085; font-size: .875rem; }
.message { border-top: 1px solid #e4e7ec; padding: 1rem 0; }
.message header { display: flex; gap: .75rem; align-items: center; }
.message header img { width: 36px; height: 36px; border-radius: 50%; }
.message header div { display: grid; gap: .15rem; }
.content { margin: .75rem 0 0 3rem; white-space: normal; overflow-wrap: anywhere; }
.attachments { margin-left: 2rem; }
a { color: #175cd3; }
@media (prefers-color-scheme: dark) {
  body { background: #101828; color: #f2f4f7; } main { background: #1d2939; }
  .message { border-color: #344054; } .meta, time { color: #98a2b3; }
}
</style>
</head>
<body><main>
<h1>Ticket transcript</h1>
<p class="meta">#${escapeHtml(data.channel.name)} · ${escapeHtml(data.guild.name)} · ${escapeHtml(data.generatedAt)}</p>
${messages || '<p>No messages were found.</p>'}
</main></body></html>`;
}

function renderTranscript(data) {
  if (typeof transcriptTemplate === 'function') {
    return transcriptTemplate(data);
  }

  if (typeof transcriptTemplate?.renderTranscript === 'function') {
    return transcriptTemplate.renderTranscript(data);
  }

  if (typeof transcriptTemplate?.render === 'function') {
    return transcriptTemplate.render(data);
  }

  return fallbackTemplate(data);
}

function createFileName(channel) {
  const name = String(channel?.name || 'ticket')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0,  sixtyFour = 64) || 'ticket';

  return `${name}-${channel.id}-${Date.now()}.html`;
}

async function writeTranscript(channel, messages, options = {}) {
  const guild = channel.guild;
  const data = {
    generatedAt: new Date().toISOString(),
    guild: {
      id: guild?.id || '',
      name: guild?.name || 'Unknown guild'
    },
    channel: {
      id: channel.id,
      name: channel.name || 'ticket'
    },
    messages: messages.map(messageToTranscriptEntry)
  };

  const html = renderTranscript(data);
  const directory = options.directory
    ? path.resolve(options.directory)
    : ensureTranscriptDirectory();
  const filePath = path.join(directory, createFileName(channel));

  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(filePath, html, 'utf8');

  return {
    filePath,
    fileName: path.basename(filePath),
    html,
    messageCount: messages.length,
    data
  };
}

async function uploadTranscript(client, guildId, transcript, options = {}) {
  const guildConfig = getGuildConfig(guildId);
  const shouldUpload = options.uploadToDiscord ?? config.transcripts.uploadToDiscord;

  if (!shouldUpload) return null;

  const channelId = options.uploadChannelId
    || guildConfig.transcriptChannelId
    || config.transcripts.uploadChannelId;

  if (!channelId) {
    throw new Error('Transcript uploads are enabled, but no transcript channel is configured.');
  }

  const uploadChannel = await client.channels.fetch(channelId);
  if (!uploadChannel?.isTextBased?.() || !uploadChannel.send) {
    throw new Error('The configured transcript channel is not a writable text channel.');
  }

  const attachment = new AttachmentBuilder(transcript.filePath, {
    name: transcript.fileName
  });

  const message = await uploadChannel.send({
    content: `Transcript for <#${transcript.data.channel.id}>`,
    files: [attachment]
  });

  return {
    channelId: uploadChannel.id,
    messageId: message.id,
    url: message.url
  };
}

async function createTranscript(channel, options = {}) {
  const client = channel?.client;
  if (!channel?.guild?.id) {
    throw new TypeError('Cannot create a transcript for a channel without a guild.');
  }

  const messages = await fetchChannelHistory(
    channel,
    options.fetchLimit ?? config.transcripts.fetchLimit
  );
  const transcript = await writeTranscript(channel, messages, options);

  if (options.upload !== false && (options.uploadToDiscord ?? config.transcripts.uploadToDiscord)) {
    if (!client) {
      throw new Error('A Discord client is required to upload a transcript.');
    }

    transcript.upload = await uploadTranscript(client, channel.guild.id, transcript, options);
  }

  return transcript;
}

module.exports = {
  escapeHtml,
  fetchChannelHistory,
  messageToTranscriptEntry,
  renderTranscript,
  writeTranscript,
  uploadTranscript,
  createTranscript,
  generateTranscript: createTranscript,
  saveTranscript: writeTranscript
};
