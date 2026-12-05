const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const safeUrl = (value) => {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : new Intl.DateTimeFormat('en', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC'
    }).format(date);
};

const renderText = (value) => escapeHtml(value).replace(/\r?\n/g, '<br>');

function renderAttachment(attachment) {
  const url = safeUrl(attachment.url);
  if (!url) return '';

  const size = Number.isFinite(attachment.size) && attachment.size > 0
    ? ` · ${Math.ceil(attachment.size / 1024)} KB`
    : '';

  return `
    <li>
      <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
        ${escapeHtml(attachment.name || 'Attachment')}
      </a>
      <span class="muted">${escapeHtml(size)}</span>
    </li>
  `;
}

function renderEmbed(embed) {
  const url = safeUrl(embed.url);
  const title = embed.title
    ? (url
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(embed.title)}</a>`
      : escapeHtml(embed.title))
    : '';

  if (!title && !embed.description && !embed.footer) return '';

  return `
    <aside class="embed">
      ${title ? `<strong>${title}</strong>` : ''}
      ${embed.description ? `<div>${renderText(embed.description)}</div>` : ''}
      ${embed.footer ? `<small>${escapeHtml(embed.footer)}</small>` : ''}
    </aside>
  `;
}

function renderMessage(message) {
  const avatarUrl = safeUrl(message.avatarUrl);
  const authorName = message.authorName || 'Unknown user';
  const createdAt = message.createdAt || 'Unknown date';
  const attachments = Array.isArray(message.attachments)
    ? message.attachments.map(renderAttachment).join('')
    : '';
  const embeds = Array.isArray(message.embeds)
    ? message.embeds.map(renderEmbed).join('')
    : '';

  return `
    <article class="message" id="message-${escapeHtml(message.id || '')}">
      <header class="message-header">
        ${avatarUrl
          ? `<img class="avatar" src="${escapeHtml(avatarUrl)}" alt="" loading="lazy">`
          : '<div class="avatar avatar-fallback" aria-hidden="true">?</div>'}
        <div class="author">
          <strong>${escapeHtml(authorName)}</strong>
          <div class="metadata">
            <time datetime="${escapeHtml(message.createdAt || '')}">${escapeHtml(formatDate(createdAt))}</time>
            ${message.editedAt ? `<span title="${escapeHtml(message.editedAt)}">(edited)</span>` : ''}
            ${message.pinned ? '<span class="badge">Pinned</span>' : ''}
          </div>
        </div>
      </header>

      <div class="message-body">
        ${message.content
          ? `<div class="content">${renderText(message.content)}</div>`
          : '<div class="content empty">No text content</div>'}
        ${embeds}
        ${attachments ? `<ul class="attachments">${attachments}</ul>` : ''}
      </div>
    </article>
  `;
}

function renderTranscript(data = {}) {
  const guild = data.guild || {};
  const channel = data.channel || {};
  const messages = Array.isArray(data.messages) ? data.messages : [];
  const title = `Ticket transcript — ${channel.name || 'ticket'}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --background: #f2f4f7;
      --surface: #fff;
      --surface-muted: #f8fafc;
      --border: #d0d5dd;
      --text: #101828;
      --muted: #667085;
      --accent: #5865f2;
      --link: #175cd3;
      --shadow: 0 8px 30px rgb(16 24 40 / 8%);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-width: 320px;
      background: var(--background);
      color: var(--text);
      line-height: 1.5;
    }

    main {
      width: min(940px, calc(100% - 32px));
      margin: 32px auto;
      overflow: hidden;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      box-shadow: var(--shadow);
    }

    .transcript-header {
      padding: 28px 32px;
      background: linear-gradient(135deg, #eef2ff, var(--surface));
      border-bottom: 1px solid var(--border);
    }

    h1 {
      margin: 0 0 8px;
      font-size: clamp(1.5rem, 3vw, 2rem);
      line-height: 1.2;
    }

    .summary, .muted, .metadata, .empty {
      color: var(--muted);
    }

    .summary {
      margin: 0;
      overflow-wrap: anywhere;
      font-size: .95rem;
    }

    .messages {
      padding: 8px 32px 24px;
    }

    .message {
      padding: 22px 0;
      border-bottom: 1px solid var(--border);
    }

    .message:last-child { border-bottom: 0; }

    .message-header {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .avatar {
      width: 40px;
      height: 40px;
      flex: 0 0 40px;
      border-radius: 50%;
      object-fit: cover;
      background: #e4e7ec;
    }

    .avatar-fallback {
      display: grid;
      place-items: center;
      color: var(--muted);
      font-weight: 700;
    }

    .author {
      min-width: 0;
      display: grid;
      gap: 2px;
    }

    .author strong { overflow-wrap: anywhere; }

    .metadata {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
      font-size: .8rem;
    }

    .badge {
      padding: 1px 6px;
      border: 1px solid #c7d7fe;
      border-radius: 999px;
      color: var(--accent);
      font-size: .72rem;
    }

    .message-body {
      margin: 12px 0 0 52px;
      min-width: 0;
    }

    .content {
      overflow-wrap: anywhere;
      white-space: normal;
    }

    .empty { font-style: italic; }

    .attachments {
      margin: 12px 0 0;
      padding: 10px 12px 10px 30px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: 8px;
    }

    .attachments li { margin: 3px 0; }

    a {
      color: var(--link);
      text-decoration: none;
    }

    a:hover, a:focus-visible { text-decoration: underline; }

    .embed {
      display: grid;
      gap: 5px;
      margin-top: 12px;
      padding: 10px 13px;
      border-left: 4px solid var(--accent);
      background: var(--surface-muted);
      border-radius: 0 8px 8px 0;
      overflow-wrap: anywhere;
    }

    .embed small { color: var(--muted); }

    @media (max-width: 600px) {
      main { width: 100%; margin: 0; border-radius: 0; border-left: 0; border-right: 0; }
      .transcript-header, .messages { padding-left: 18px; padding-right: 18px; }
      .message-body { margin-left: 0; }
    }

    @media (prefers-color-scheme: dark) {
      :root {
        --background: #101828;
        --surface: #1d2939;
        --surface-muted: #182230;
        --border: #344054;
        --text: #f2f4f7;
        --muted: #98a2b3;
        --link: #84adff;
      }

      .transcript-header { background: linear-gradient(135deg, #202b5c, var(--surface)); }
      .avatar, .avatar-fallback { background: #344054; }
      .badge { border-color: #475467; }
    }
  </style>
</head>
<body>
  <main>
    <header class="transcript-header">
      <h1>Ticket transcript</h1>
      <p class="summary">
        <strong>#${escapeHtml(channel.name || 'ticket')}</strong>
        · ${escapeHtml(guild.name || 'Unknown server')}
        · ${escapeHtml(formatDate(data.generatedAt))}
        · ${messages.length} message${messages.length === 1 ? '' : 's'}
      </p>
    </header>

    <section class="messages" aria-label="Ticket messages">
      ${messages.length
        ? messages.map(renderMessage).join('')
        : '<p class="empty">No messages were found in this ticket.</p>'}
    </section>
  </main>
</body>
</html>`;
}

module.exports = renderTranscript;
module.exports.renderTranscript = renderTranscript;
