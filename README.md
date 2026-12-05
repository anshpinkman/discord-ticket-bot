# Discord Ticket Support Bot

A production-ready Discord.js ticket support bot with:

- Button-triggered ticket creation
- Private ticket channels
- Staff-role permissions
- Duplicate-ticket prevention
- Close-ticket controls
- HTML transcript exports
- Optional transcript uploads to Discord
- Persistent per-guild configuration

## Requirements

- Node.js 18.17.0 or newer
- A Discord application and bot
- Permission to manage the target Discord server

## Installation

```bash
git clone <repository-url>
cd discord-ticket-support-bot
npm install
```

Copy the environment template:

```bash
cp .env.example .env
```

Edit `.env` and provide your Discord bot credentials.

## Discord Application Setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications).
2. Create or select an application.
3. Open the **Bot** page and copy the bot token.
4. Enable the **Server Members Intent** if required by your server configuration.
5. Open **OAuth2 → URL Generator**.
6. Select these scopes:
   - `bot`
   - `applications.commands`
7. Grant these bot permissions:
   - View Channels
   - Send Messages
   - Send Messages in Threads
   - Manage Channels
   - Read Message History
   - Attach Files
   - Embed Links
8. Invite the bot to your server.

The bot must be able to create and manage channels in the configured ticket category and send transcript files to the configured transcript channel.

## Configuration

Create `.env` from `.env.example`:

```env
DISCORD_TOKEN=your-discord-bot-token
CLIENT_ID=your-discord-application-client-id
GUILD_ID=optional-development-server-id

TRANSCRIPT_DIR=transcripts
UPLOAD_TRANSCRIPTS=true
```

### Environment variables

| Variable | Required | Description |
|---|---:|---|
| `DISCORD_TOKEN` | Yes | Discord bot token |
| `CLIENT_ID` | Yes | Discord application/client ID |
| `GUILD_ID` | No | Development guild ID for faster command registration |
| `TRANSCRIPT_DIR` | No | Directory used for generated HTML transcripts. Defaults to `transcripts` |
| `UPLOAD_TRANSCRIPTS` | No | Set to `false` to save transcripts locally without uploading them to Discord. Defaults to `true` |

Do not commit `.env`, `config.json`, or generated transcript files.

## Starting the Bot

Start the bot in production mode:

```bash
npm start
```

Start the bot with Node’s watch mode during development:

```bash
npm run dev
```

The bot logs in to Discord, registers its slash commands, and loads persisted guild configuration from `config.json`.

## Bot Commands

### `/ticket-setup`

Configures ticket behavior for the current server.

The command requires administrator permissions. It configures the ticket category, staff role, and transcript channel used by the bot.

### `/ticket-panel`

Posts a ticket panel in the current channel.

The panel contains a button that members can press to create a private support ticket. The command requires administrator permissions.

## Ticket Workflow

1. An administrator runs `/ticket-setup`.
2. An administrator runs `/ticket-panel` in the desired support channel.
3. A member presses the ticket button.
4. The bot checks whether the member already has an open ticket.
5. If no open ticket exists, the bot creates a private text channel.
6. The channel is visible to:
   - The ticket owner
   - The configured staff role
   - The bot
7. The bot posts ticket controls in the new channel.
8. Staff or the ticket owner can close the ticket.
9. The bot fetches the channel history, generates a readable HTML transcript, and optionally uploads it to the configured transcript channel.
10. The ticket channel is deleted after the transcript is generated.

## Persistent Configuration

Guild settings are stored in `config.json` at the project root. This file is created automatically when the bot saves its first setup configuration.

Configuration includes the guild’s:

- Ticket category
- Staff role
- Transcript channel
- Ticket naming and ownership metadata

Keep `config.json` backed up if the bot is run on a persistent server. The file should not be committed to source control.

## Transcript Exports

Transcripts are generated as standalone HTML documents containing:

- Guild and channel details
- Ticket owner information
- Creation and closure timestamps
- Message authors
- Message timestamps
- Message content
- Attachment links
- Readable responsive styling

Transcript files are written to the directory configured by `TRANSCRIPT_DIR`. When `UPLOAD_TRANSCRIPTS=true`, the generated file is also attached to the configured transcript channel.

Discord message content is escaped before being placed into the HTML document to prevent markup from being interpreted as executable HTML.

## Recommended Discord Permissions

For reliable operation, give the bot these permissions in the relevant server or category:

- View Channel
- Send Messages
- Manage Channels
- Read Message History
- Attach Files
- Embed Links

The configured staff role should have access to the ticket category and ticket channels. The bot’s role must be high enough to apply channel permission overwrites and manage channels.

## Troubleshooting

### Slash commands do not appear

Verify that:

- `DISCORD_TOKEN` is correct.
- `CLIENT_ID` matches the Discord application.
- The bot was invited with the `applications.commands` scope.
- `GUILD_ID` is set to the intended development server ID when testing.
- The bot was restarted after changing environment variables.

### Ticket creation fails

Verify that:

- The bot can manage channels.
- The configured ticket category exists.
- The configured staff role still exists.
- The bot’s role is high enough to manage the relevant channels.
- The server has not reached Discord’s channel limit.

### Transcripts are not uploaded

Verify that:

- `UPLOAD_TRANSCRIPTS` is not set to `false`.
- A transcript channel was configured during `/ticket-setup`.
- The bot can view the transcript channel and attach files there.
- The transcript channel still exists.

### Configuration needs to be reset

Stop the bot, back up `config.json`, remove the relevant guild configuration, and restart the bot. Run `/ticket-setup` again.

## Project Structure

```text
.
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── src
    ├── commands.js
    ├── config.js
    ├── html-template.js
    ├── index.js
    ├── interaction-router.js
    ├── permissions.js
    ├── ticket-service.js
    └── transcript-service.js
```

## License

Use and modify this project according to the license provided by the repository owner.
