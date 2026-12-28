# Ariba's Atelier

A private fashion design studio for one person. React, TypeScript, Vite and Tailwind on the front; Supabase (Postgres, sign-in, file storage, live updates) behind it.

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
| Settings | Profile, theme and other preferences, the welcome questions, account, trash, backup and restore |

## Run it

```
npm install
npm run dev:local    # sample data on this computer only, nothing touches the real studio
npm run dev          # the real studio, using .env
```

`dev:local` prints the address and the test sign-in.

## First-time setup

The studio belongs to exactly one account. Create an account (or sign in), then enter the one-time setup code. After that, every other account is locked out. To replace a lost code before the studio is claimed, store the SHA-256 of a new one in `private.studio_setup`.

In Supabase, under Authentication, URL Configuration, set Site URL to the address of the live site and add the same address to Redirect URLs. Confirmation emails, password resets and Google all come back there.

### Sign in with Google

1. In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type "Web application". Under "Authorised redirect URIs" add `https://<project-ref>.supabase.co/auth/v1/callback`.
2. In Supabase, under Authentication, Sign In / Providers, Google, switch it on and paste in the client ID and secret.

Until then the button says that Google isn't switched on. Someone who signs in with Google using the email address of an existing, confirmed account gets that same account.

### Giving the studio to someone else

The owner opens Settings, Account, and enters the other person's email address. When that person signs in with it, by Google or password, they choose to open the studio. Everything moves to them and the old account is locked out. It can be called off until they accept.

### The welcome

The first time an owner opens the studio, nine questions set it up: name, level, favourite garments, colours, units and currency, best time of day, weekly goal, what to keep an eye on, theme, and a first collection. The answers live in `profiles.about`. They decide which garment types come first, the colours offered to new collections, the weekly goal and the first steps on the home page. They can be answered again from Settings.

## How data is protected

- Every table has row level security that allows only the studio owner. Signed-out visitors have no table access at all.
- Files sit in the private `studio` bucket and are shown through links that expire. Only pictures added to the portfolio are copied to the public `portfolio` bucket.
- Outsiders can call `get_public_portfolio`, which returns nothing until the portfolio is published.
- Deleted items go to the trash and can be restored until deleted for good.

## Database

Migrations are in `supabase/migrations`. The first one upgraded the original tables in place and copied them all to the `archive` schema, which the API can't reach.

Apply new migrations before or together with the code that needs them. They can be run twice without harm.

## Checks

```
npm run typecheck
npm run lint
npm test             # maths, dates, and the real migrations and access rules on an in-memory Postgres
npm run test:e2e     # every page in a real browser against the local studio
```
