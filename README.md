# Foundly

Foundly helps people recover lost belongings. Finders post a public listing with an approximate location, then compare private evidence and talk to claimants before arranging a return.

[Live demo](https://foundly-tau.vercel.app) · [Public source](https://github.com/tahaely/foundly)

![Foundly homepage with its search form and three labeled example listings](docs/foundly-home.webp)

## Languages

Foundly supports English, French, and Arabic. The language menu shows the active language, saves your preference, and is usable from the keyboard. Arabic mirrors the interface right-to-left. Visit the [French homepage](https://foundly-tau.vercel.app/fr/) or the [Arabic homepage](https://foundly-tau.vercel.app/ar/) to share a link with localized metadata.

Search recognizes English and French stems and language-neutral tokens for Arabic. Listings, claims, and messages remain in the language their authors used.

## Main features

- Search and filter the public catalog by keyword, category, location, and status.
- Publish listings with public photos and private verification notes.
- Submit ownership evidence, compare claims, and chat privately with the finder in Realtime.
- Accept a single claim, reject competing claims, and mark the item returned.
- Follow claim and message activity through persistent in-app notifications.
- Continue as a guest, or create an account and sign in. Guest access is tied to that browser session. You can update your display name. Browse-only demo listings include English, French, and Arabic examples with generated photos.

## Architecture

```mermaid
flowchart LR
    Browser["React and TypeScript in the browser"]
    Vercel["Vercel static frontend"]
    Auth["Supabase Auth"]
    DB["Supabase PostgreSQL and RLS"]
    Storage["Supabase Storage"]
    Realtime["Supabase Realtime"]
    AI["Supabase listing assistant Edge Function"]
    Provider["Optional vision model"]

    Vercel --> Browser
    Browser --> Auth
    Browser --> DB
    Browser --> Storage
    Browser --> Realtime
    Browser --> AI
    AI --> Provider
    DB --> Realtime
```

PostgreSQL stores profiles, categories, public item metadata, photos, private finder notes, claims, messages, and recipient-scoped notifications. Full-text search uses a GIN-indexed PostgreSQL search document built from the public fields and tags. Sensitive transitions run through transaction-scoped RPCs. Row Level Security separates the public catalog from claim evidence, finder notes, messages, and notifications. A listing image is public. Leave sensitive identifiers and exact personal addresses out of photos and public fields.

The optional authenticated listing assistant runs in an Edge Function. Its suggestions remain editable and are never used to decide ownership.

## Local development

```sh
npm ci
supabase start
supabase db reset
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` using the local stack's API URL and public key. Use only the publishable or legacy anon key in the frontend. The hosted demo enables immediate email/password sign-up. Email ownership is not verified on this demo.

Run `npm run typecheck`, `npm run lint`, and `npm run build`. Run the integration smoke test only against a disposable local or test stack with `node --env-file=.env.local scripts/smoke.mjs`. It creates test accounts, a public test listing, and claim history. The script also accepts `FOUNDLY_FINDER_EMAIL` and `FOUNDLY_FINDER_PASSWORD`, with equivalent values for `OWNER` and `STRANGER`, if you supply confirmed test accounts.

## Deployment

Link the intended Supabase project, then apply version-controlled database changes:

```sh
supabase link --project-ref <project-ref>
supabase db push
# Use --include-seed on a new demo project to add the four original browse-only listings.
supabase functions deploy listing-assistant --no-verify-jwt
```

The listing assistant validates the caller inside the function. Set the Supabase Edge Function secret `OPENAI_API_KEY` to enable suggestions. The default model is `gpt-4o-mini`. Optional `OPENAI_MODEL` and `OPENAI_BASE_URL` values override the default provider configuration. The manual workflow remains available when the function returns an unavailable response. In Vercel, set the two public app variables from `.env.example` for the environments you deploy to. The repository includes a Vite configuration and a Vercel rewrite for direct navigation to client routes.

```sh
vercel link
vercel deploy --prod
```

The current production release was deployed with the Vercel CLI. To enable deployment on GitHub pushes, grant the Vercel GitHub app access to `tahaely/foundly` and connect the repository in Vercel Project Settings.

## Verification

The hosted smoke test verified account registration and login, photo upload and Storage write restrictions, public search, private claim evidence, private Realtime chat and notifications, exclusive claim acceptance, finder-only return, and unrelated-account row isolation. The release tests used synthetic accounts and removed their data afterward. Set `FOUNDLY_GUEST_MODE=1` to exercise the same workflow with three guest identities.

## Known limitations

Text search uses public item fields. Claim evidence is text-only. Users arrange their own handoff. The production demo has no AI provider key configured, so image suggestions report unavailability and manual publishing remains available.
