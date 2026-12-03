# Schedulur

A shared calendar built around the Cambridge term. Type entries the way you'd say them, see everything in term weeks, attach Google Drive links to papers and entries, and get reminders on your phone.

Built for law students juggling supervisions, lectures and essay deadlines, but nothing in it is law-specific.

## Features

- **Natural-language entry.** `Contract supervision Thu 2–3pm @ Howard Building` or `Tort essay due week 3 Tue 9am` becomes a calendar entry.
- **Term-week view.** Weeks run Monday to Sunday and are labelled W1 or W2 for the supervision fortnight.
- **Repeats.** `weekly`, `every 2 weeks`, or `week 2s` repeat until the end of term.
- **Papers and Drive links.** Group entries by paper and link a Google Drive folder to each.
- **Per-person calendars with sharing.** Everyone has their own calendar. You choose who can view it, read-only. Entries marked **Just me** stay hidden from everyone else, enforced by the database rather than just the page.
- **Phone reminders.** Each person gets a private calendar-subscription link that works with Apple, Google and Outlook calendars.
- **Demo mode.** With no setup it runs entirely in your browser so you can try it first.

## Tech

Vite and plain JavaScript on the front end, Supabase (Postgres and auth) for storage and login, and a small Vercel serverless function for the calendar feed.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:5173. Without Supabase configured this is the browser-only demo.

## Set up your own copy

You need a free [Supabase](https://supabase.com) project and a free [Vercel](https://vercel.com) account.

1. **Database.** In the Supabase SQL Editor, run `supabase/setup.sql` (or `supabase/schema.sql` plus the other files in `supabase/` as needed). Under **Authentication → Sign In / Providers**, turn off "Allow new users to sign up" so only people you add can get in.
2. **Add yourself.** Under **Authentication → Users**, create a user with *Auto confirm* ticked, then run:
   ```sql
   insert into public.members (user_id, display_name)
   select id, 'Your name' from auth.users where email = 'you@example.com';
   ```
3. **Deploy.** Import the repo into Vercel (it detects Vite) and add these environment variables from Supabase → Project Settings → API:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | `anon` / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | `service_role` / secret key (server only, never expose) |

4. Set **Authentication → URL Configuration → Site URL** to your Vercel address so password-reset links return to the right place.

For local development against a real database, copy `.env.example` to `.env.local` and fill it in.

To add more people, repeat step 2 for each of them. They sign in, pick a display name, and can share their calendar from **Edit profile**.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page structure: sign-in, app and dialogs |
| `src/main.js` | The app: agenda, month view, editor, papers, reminders |
| `src/core.js` | Term dates, date maths and the entry parser |
| `src/store.js` | Login and saving (Supabase, or browser-only demo) |
| `src/ics.js` | Builds calendar files with reminders |
| `src/style.css` | Styles and light/dark palette |
| `api/feed.js` | Private calendar feed your phone subscribes to |
| `supabase/` | Database schema and optional add-on migrations |

## Each new academic year

Add the new term dates to `TERMS` at the top of `src/core.js`. Dates for future terms are estimates, so check them against the University calendar.

## Privacy note

Calendar-feed links are private to each person but anyone holding a link can read that calendar, so don't share it.
