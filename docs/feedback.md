# Player feedback

Every game's header has a **Feedback** button, and Settings has **Tell us about Kipu**.
Players can pick a rating (Loved it, It was OK, Not for me), write a note of up to
500 characters, and record their voice.

- The note and rating are sent to `POST /api/feedback` (`functions/api/feedback.ts`) and
  stored in a Cloudflare D1 database, along with the game and the page it came from.
- A copy of everything, including voice recordings, stays on the device and shows in
  Settings under **Game feedback**. Recordings never leave the device.
- Kipu is a kids' site, so no names, emails, IP addresses or device details are stored.
  The form asks players not to write personal details, and email addresses and phone
  numbers in a note are replaced with `[removed]` before it's saved.
- Spam guards: a hidden honeypot field, a 4 KB body cap, a 500-character note cap, and a
  site-wide limit of 30 notes a minute.
- If the database isn't connected, the form still saves on the device and says so.

## One-time setup in Cloudflare

1. **Create the database.** Dashboard: Storage & Databases → D1 SQL Database → Create,
   named `kipu-feedback`. Or from a terminal: `npx wrangler d1 create kipu-feedback`.
2. **Bind it to the Pages project.** Workers & Pages → the Kipu project → Settings →
   Bindings → Add → D1 database. Variable name `FEEDBACK_DB`, database `kipu-feedback`.
   Add it for both Production and Preview.
3. **Set the reader key.** Same project → Settings → Variables and Secrets → Add, type
   Secret, name `FEEDBACK_READ_TOKEN`, value a long random string (for example the
   output of `openssl rand -base64 32`). At least 16 characters, or the reader stays off.
4. **Redeploy** (Deployments → latest → Retry deployment) so the binding and secret apply.

The `feedback` table is created automatically by the first note. To create it by hand
instead: `npx wrangler d1 execute kipu-feedback --remote --file=migrations/0001_feedback.sql`.

## Reading feedback

- **In the browser:** open `/feedback-inbox` on the site (for example
  https://kipu.eight1fivedesign.com/feedback-inbox), paste the reader key, and press
  **Load feedback**. Nothing links to this page, it isn't cached on players' devices, and
  it shows nothing without the key.
- **From a terminal:**

  ```sh
  npx wrangler d1 execute kipu-feedback --remote --command "SELECT datetime(created_at/1000, 'unixepoch') AS sent, game_name, rating, message, page FROM feedback ORDER BY created_at DESC LIMIT 50"
  ```

- **In the dashboard:** Storage & Databases → D1 SQL Database → `kipu-feedback` →
  Explore Data (or Console) → `feedback` table.
- **As JSON:** `GET /api/feedback?limit=100&game=yarnPop` with the header
  `Authorization: Bearer <FEEDBACK_READ_TOKEN>`.

Ratings are stored as 3 (Loved it), 2 (It was OK) and 1 (Not for me).
