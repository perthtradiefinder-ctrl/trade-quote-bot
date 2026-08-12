# Trade Quote Bot

Telegram intake bot for trade quote jobs. The Day 1 build handles:

- Telegram `/start` and quote intake flow
- client picker using a Google Sheet `Clients` tab
- new client folder creation in Google Drive
- dated job folders under each client
- `Receipts` subfolder creation per job
- photo and voice-note uploads to the active job folder

Quote generation and receipt OCR are planned follow-up modules that can plug into
this same intake and folder-routing skeleton.

## Required Services

- Netlify site with Functions enabled
- Telegram bot from BotFather
- Google Cloud service account with Drive API and Sheets API enabled
- Google Drive folder structure for clients and business expenses
- Google Sheet with a `Clients` tab containing `Name`, `FolderId`, and `CreatedAt`

## Environment Variables

Set these in Netlify before deploying:

| Key | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Telegram bot token from BotFather |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from the service account JSON key |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | `private_key` from the service account JSON key |
| `GOOGLE_DRIVE_CLIENTS_ROOT_ID` | Google Drive folder ID for client folders |
| `GOOGLE_DRIVE_EXPENSES_ROOT_ID` | Google Drive folder ID for business expense receipts |
| `GOOGLE_SHEET_ID` | Google Sheet ID containing the `Clients` tab |
| `TELEGRAM_ALLOWED_CHAT_ID` | Optional Telegram chat ID allowlist after first `/start` test |

After changing environment variables, trigger a fresh Netlify deploy.

## Telegram Webhook

After deployment, visit this URL once in a browser:

```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-site>.netlify.app/telegram-webhook
```

Replace `<TOKEN>` with the Telegram bot token. Telegram should return an `ok`
response.

## Test Flow

1. Send `/start` to the bot.
2. Choose `New Job Quote`.
3. Pick an existing client or add a new client.
4. Type a job label.
5. Send one or more photos or voice notes.
6. Tap `Done`.
7. Confirm the dated job folder, uploaded files, and `Receipts` subfolder appear
   in Google Drive.
