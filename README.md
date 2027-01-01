# Ariba's Atelier

A private studio for fashion designers. Anyone can sign up, and each person gets a studio of their own that nobody else can see. React, TypeScript, Vite and Tailwind on the front; Supabase (Postgres, sign-in, file storage, live updates) behind it.

## What's inside

| Page | For |
| --- | --- |
| Studio | What matters today, with collections hanging on the rail |
| Collections | Line-up of looks, linked work, plan, materials and budget, tech pack and lookbook PDFs |
| Planner | Task board, calendar with .ics export, time log |
| Sketchbook | Layered drawing with croquis, mirror, measurements and PNG export |
| Mood boards | Free-form boards and an inspiration library with colour picking |
| Notes | Rich text with checklists, tables and templates |
| Patterns | Pieces, grading charts, PDFs, and a check against real measurements |
| Fit book | Body and dress form measurements, compared side by side |
| Materials | Shopping list and budget |
| Calculators | Circle skirts, pleats, fabric length, pricing, conversions, buttons |
| Portfolio | Curated pieces with an optional public page at `/p/<name>` |
| Settings | Profile, light or dark and seven colour themes, other preferences, the welcome questions, account, trash, backup and restore |

## Run it

```
npm install
npm run dev:local    # sample data on this computer only, nothing touches the real site
npm run dev          # the real site, using .env
```

`dev:local` prints the address and the test sign-in.

## On a phone

The site installs like an app: in Chrome on Android, menu, Add to Home screen; in Safari on an iPhone, Share, Add to Home Screen. Settings, Preferences says the same. The name, icons and shortcuts are in `public/manifest.webmanifest`. There is no offline copy, so it needs a connection and is always the latest version.

In the styles, `touch:` is for fingers and `short:` is a phone held sideways. The sizes of the bars are the `--bar`, `--stick`, `--dock` and `--side` variables in `src/index.css`.

## First-time setup

There is nothing to claim and no code to enter. Whoever signs in gets a studio of their own, made the first time they open it.

In Supabase, under Authentication, URL Configuration, set Site URL to the address of the live site and add the same address to Redirect URLs. Confirmation emails, password resets and Google all come back there.

### Sign in with Google

1. In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type "Web application". Under "Authorised redirect URIs" add `https://<project-ref>.supabase.co/auth/v1/callback`.
2. In Google Cloud, under Google Auth Platform, Audience, publish the app. While it is in testing, only the test users listed there can sign in.
3. In Supabase, under Authentication, Sign In / Providers, Google, switch it on and paste in the client ID and secret.

Until then the button says that Google isn't switched on. Someone who signs in with Google using the email address of an existing, confirmed account gets that same account.

### Sign up with an email address

Supabase's built-in email service only writes to members of the Supabase project, and only a few times an hour. For anyone else to sign up with an email address and password, or reset one, connect an email provider under Authentication, Emails, SMTP Settings. Until then the app points people to Google, which needs no email.

### Moving work to another account

In the old account, open Settings, Backup, and download a backup with pictures. Sign in to the other account and restore the file there. Everything is added as a copy, and restoring the same file twice adds nothing twice. A switch brings the profile and preferences too: words only where there are none yet, while units, currency and week start are replaced. The page is never published by it, and a portfolio address that is still in use is left out.

### The welcome

The first time someone opens their studio, nine questions set it up: name, level, favourite garments, colours, units and currency, best time of day, weekly goal, what to keep an eye on, theme, and a first collection. The answers live in `profiles.about`. They decide which garment types come first, the colours offered to new collections, the weekly goal and the first steps on the home page. They can be answered again from Settings.

## How data is protected

- Every row belongs to an account, and row level security shows it to that account alone. Signed-out visitors have no table access at all.
- Files belong to whoever uploaded them. They sit in the private `studio` bucket and are shown through links that expire. Only pictures added to the portfolio are copied to the public `portfolio` bucket.
- Outsiders can call `get_public_portfolio`, which returns nothing until that person publishes their portfolio.
- Deleting an account in Supabase deletes everything in its studio. Its files stay in storage until they are removed there.
- Deleted items go to the trash and can be restored until deleted for good. A portfolio piece leaves the public page as soon as it is in the trash, but its public pictures can still be opened by their direct address until it is deleted for good.

## Database

Migrations are in `supabase/migrations`. The first one upgraded the original tables in place and copied them all to the `archive` schema, which the API can't reach.

Apply new migrations before the code that needs them. `a_studio_each` gives everything made before it to the account that owned the studio then. It can be run twice without harm; the ones before it can't be run again after it, because they would bring back the single owner. If you do run it again, run `portfolio_trash` after it, or pieces in the trash show on public pages again.

## Checks

```
npm run typecheck
npm run lint
npm test             # maths, dates, and the real migrations and access rules on an in-memory Postgres
npm run test:e2e     # every page in a real browser against the local studio
```

GitHub runs all of these, and the build, on every push (`.github/workflows/check.yml`).
