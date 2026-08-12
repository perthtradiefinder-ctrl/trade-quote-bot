# Trade Quote Bot

Telegram intake bot for paving quote jobs. The current build handles:

- Telegram `/start` and quote intake flow
- client picker using a Google Sheet `Clients` tab
- new client folder creation in Google Drive
- dated job folders under each client
- `Receipts` subfolder creation per job
- photo and voice-note uploads to the active job folder
- voice transcription for job notes
- paving photo observation for estimator review
- deterministic quote draft rows using the Sheet `RateCard` tab
- contractor-review quote draft text saved back to the job folder
- receipt photo OCR rows in the Sheet `ReceiptOCR` tab

AI assists with transcription, observation, extraction, and draft wording. Pricing
is calculated from Sheet rates and parsed/confirmed quantities, not decided by AI.

## Required Services

- Netlify site with Functions enabled
- Telegram bot from BotFather
- Google Cloud service account with Drive API and Sheets API enabled
- Google Drive folder structure for clients and business expenses
- Google Sheet with a `Clients` tab containing `Name`, `FolderId`, and `CreatedAt`
- OpenAI API key for voice transcription, photo observation, quote drafting, and receipt OCR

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
| `OPENAI_API_KEY` | OpenAI API key used for transcription, vision, quote drafting, and OCR |
| `TELEGRAM_ALLOWED_CHAT_ID` | Optional Telegram chat ID allowlist after first `/start` test |

After changing environment variables, trigger a fresh Netlify deploy.

## Telegram Webhook

After deployment, visit this URL once in a browser:

```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-site>.netlify.app/telegram-webhook
```

Replace `<TOKEN>` with the Telegram bot token. Telegram should return an `ok`
response.

## Google Sheet Tabs

The bot creates these tabs automatically if they do not already exist:

| Tab | Purpose |
|---|---|
| `Clients` | Client names and Drive folder IDs |
| `RateCard` | Paving line items, units, rates ex GST, optional default quantities |
| `QuoteDrafts` | Audit log of deterministic quote lines and totals |
| `ReceiptOCR` | Receipt extraction results for bookkeeping review |

Replace the starter `RateCard` rows with approved paving rates before using the
bot for real customer quotes.

## Test Flow

1. Send `/start` to the bot.
2. Choose `New Job Quote`.
3. Pick an existing client or add a new client.
4. Type a job label.
5. Send one or more photos or voice notes.
6. Tap `Done`.
7. Confirm the dated job folder, uploaded files, `Receipts` subfolder, and
   `quote-draft-*.txt` file appear in Google Drive.
8. Confirm the Sheet has `QuoteDrafts` rows for the draft.

For receipts, choose `Add Receipt`, send the receipt photo, tap `Done`, and
confirm the `ReceiptOCR` tab receives a review row.
