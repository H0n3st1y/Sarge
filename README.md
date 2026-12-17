# Sarge

> **Hackathon project.** This is the original money-back version of Sarge, kept as a hackathon project. The current Sarge (a study accountability app for the DECA pitch) lives at [H0n3st1y/Sarge-App](https://github.com/H0n3st1y/Sarge-App).

Sarge reads your order, flight and subscription emails, finds money you're owed, and writes the claim for you to send.

This is the MVP for the validation phase in the pitch deck: run real inboxes for about 20 households and track one number, dollars recovered.

## Desktop app (Windows installer)

Sarge ships as a normal Windows app: an installer, a Start menu entry, its own window. No local server, no hosting. The window talks to the app's logic directly over Electron IPC (`main.js`, `preload.cjs`). Emails and claims are saved in `%APPDATA%\Sarge`, and the API key is entered in **Settings** and encrypted with the user's Windows account.

```bash
npm run dist
```

That builds `dist/Sarge-Setup-0.1.0.exe`.

### It must be code-signed before people can run it

Windows 11 Smart App Control blocks every unsigned program, with no "run anyway" button. Most new Windows 11 PCs have it on. The installer is unsigned today, so it is blocked on any machine with Smart App Control on, including the dev machine it was built on.

Fix: **Azure Artifact Signing** (formerly Trusted Signing), about $10 a month. Follow [SIGNING.md](SIGNING.md) to set up the Azure side, fill in `.env.signing`, then:

```bash
npm run dist:signed
```

It signs every .exe and .dll, then checks them all. `npm run check-signatures` runs that check on its own.

Don't turn Smart App Control off to get around this. Once it's off, Windows can't turn it back on without a reset, and your customers won't turn it off either.

## Demo on an iPhone

Sarge runs on your Windows computer and your iPhone opens it over Wi-Fi. No App Store, no hosting. Your emails and API key stay on the computer.

1. Connect the computer and the iPhone to the same Wi-Fi. At school or an event, Wi-Fi often blocks devices from seeing each other, so use the iPhone's **Personal Hotspot** instead: turn it on, connect the computer to it, keep it on during the demo.
2. On the computer, in the `sarge` folder:

```bash
npm run phone
```

3. It prints a link like `http://10.0.0.252:8080/?code=294884`. Type it into Safari on the iPhone, code included. The first time, Windows may ask whether Node.js can use the network: allow it on Private networks.
4. Optional, looks like a real app: in Safari tap **Share → Add to Home Screen**. Sarge opens full screen from its icon.

The code changes every time you restart `npm run phone`, so add it to the Home Screen after your last restart before the demo (or open the new link once). Without the code, other devices on the network can't see your data. Keep the computer awake and the terminal open during the demo.

## Run it (dev web server)

You need Node 22.9 or newer.

```bash
npm install
```

```bash
copy .env.example .env
```

Put your Anthropic API key in `.env`, then:

```bash
npm start
```

Open http://localhost:8080. Click **Try the demo household** to see it work without a key.

```bash
npm test
```

## What it finds today

| Claim | How it decides |
|---|---|
| Return window closing | Return-by date stated in the email, or the retailer's typical policy (`lib/policies.js`), counted from delivery or purchase |
| Price drop | Retailer has a price adjustment policy and the window is open. You enter today's price, Sarge works out the difference |
| Late delivery | Delivered after the promised date and you paid for shipping. Claims the shipping fee |
| Flight compensation | EU261 and UK261: delay of 3+ hours or cancellation with under 14 days notice. Fixed amount by distance (250 / 400 / 600 EUR) |
| Flight refund | U.S. DOT rule: cancelled or significantly delayed and you didn't fly |
| Charged twice | Same subscription, same amount, within 3 days |
| Price went up | Subscription price increase, shown as cost per year |
| Free trial ending | Trial converts to paid soon |

Each claim comes with a draft message, filing steps, the reasons it was flagged and links to the source emails. Claims move through Found, Approved, Filed, then Paid or Denied.

## How it works

```
emails (.eml / .mbox / paste)
  -> lib/mime.js      parse headers, MIME parts, HTML to text
  -> keyword filter   non-receipts are skipped and never sent to the AI
  -> lib/extract.js   Claude reads the facts into a strict JSON schema
  -> lib/rules.js     plain code decides eligibility and amounts
  -> lib/drafts.js    fills a claim message template
  -> lib/store.js     saves to data/sarge.json, keeps your status and notes
```

Claude only extracts facts (dates, amounts, flight numbers). It never decides what you're owed. Every amount comes from `lib/rules.js`, which has tests.

If an email can't be read (API error, no key, bad response), it is marked "Couldn't read" and nothing is assumed about it. Sarge never invents a claim or a verdict.

## Before real users touch it

- **Verify `lib/policies.js`.** Return and price adjustment windows are typical values, not checked. Until they are, the app labels those deadlines "Check".
- **Storage is one JSON file on one machine.** Fine for hand-running 20 households. Real users need a database, accounts and encryption.
- **Sarge drafts claims, it doesn't file them.** The user copies the draft and sends it. Auto-filing forms is the next big build.
- **No live inbox connection.** Emails come from files or paste. Gmail OAuth needs Google's restricted-scope security review, so plan for it early.
- **No live prices or flight data.** Price drops need the user to enter today's price. Flight delays come from the airline's own emails.

## Files

```
main.js            desktop app (Electron main process, window, encrypted key storage)
preload.cjs        the only bridge between the window and main.js
server.js          dev web server (127.0.0.1 only), same API over HTTP
lib/api.js         all API routes and the email processing queue
lib/extract.js     Claude call, schema, keyword filter
lib/rules.js       claim finder
lib/policies.js    retailer policy table (unverified)
lib/airports.js    airport coordinates and EU/UK carrier lists
lib/mime.js        email parser
lib/drafts.js      claim message templates
lib/store.js       storage and claim reconciliation
lib/samples.js     demo household
public/            web app (plain HTML, CSS, JS)
test/              node:test suite
```

Set `SARGE_MODEL` in `.env` to use a different Claude model. The default is `claude-opus-5-5`.
