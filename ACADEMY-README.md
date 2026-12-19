# LiveMini Creator Academy and Help Center
This ZIP is a full upgrade of the existing **LiveMini-games-TikTok-Supabase.zip**, not a replacement for the SDK or connector. Existing setup, games, Supabase migration, connector, fee and leaderboard implementation are preserved.

## Vercel
Use the same repository and existing environment variables. Recommended:
- Framework: Vite
- Root directory: `apps/web` (enable including workspace files outside root)
- Install: `pnpm install --frozen-lockfile`
- Build: `pnpm build`
- Output: `dist`
- Node: 22.x or newer supported by Vercel
Alternatively use repository root and the root vercel.json. The build copies Academy static HTML into the output directory, including sitemap.xml and robots.txt. Both Vercel configs include clean route rewrites. No new database or environment keys are needed for Academy. Existing LIVE connector and Supabase configuration remains in LIVEMINI-DEPLOY.md.

## User routes
- /academy/ — progressive onboarding checklist, capabilities, curriculum
- /academy/levels/ — four sequential three-question quizzes (must get 100%)
- /academy/practice/ — independent mock game, gifts, sales, refunds, free-action leaderboard and sample JSON report
- /help/ — searchable FAQ and 8 indexable guides
- /help/first-live/, /help/tiktok-live/, /help/obs-setup/, /help/gift-policy/, /help/tiktok-shop/, /help/leaderboards/, /help/troubleshooting/, /help/operator-setup/

## Credentials and commerce
The username identifies a local self-assessed learner, not a verified TikTok identity. Progress is browser localStorage, not a production account. Each passed level unlocks a 1080×1920 PNG with the learner's handle and 100% quiz score. A visible disclosure indicates it is not an independently verified credential. Download the image and share manually to TikTok; no posting API is used. To offer brand-verifiable badges, add authenticated account ownership, server-side quiz scoring, immutable issuance records, public verification links/QR codes, expiration/revocation and privacy controls. Do not use mock or local scores to make hiring or commercial decisions.

The Academy practice sandbox never reads/writes the real gift storage or invokes the connector. Fictional gifts and orders do not affect free chat scores; refunds correctly subtract the original simulated order price. A real Shop integration and native browser/mobile broadcasting remain proposed features. The original preview studio still requires review of gift-driven gameplay effects for policy compliance. LiveMini must secure permission to use the connector and comply with platform/provider policies before commercialization.

## Maintenance
Static tutorial pages are generated from apps/web/scripts/build-academy.py (Python standard library only). After content edits run:
```sh
python3 apps/web/scripts/build-academy.py
pnpm --filter @livemini/web build
```
CSS and JS for the Academy live in apps/web/public/academy-assets. Public pages are prerendered static HTML with titles, descriptions, canonical URLs and Open Graph metadata. Review official policy sources regularly; policies and availability vary by country and account.

## Validation performed
- Frozen-lockfile install with available pnpm 11.25.0 (package-manager auto-switch disabled); Vite 8.4.0 production build succeeded.
- Existing SDK preview test and all 5 connector mock tests passed.
- Production static output tested in Chromium at 390×844: all 13 pages load without horizontal overflow; searchable Help Center, persisted checklist, sequential pass/fail quizzes, handle-isolated progress, four 1080×1920 badge PNG exports, practice events, pause/resume, sample refund and JSON report.
- Actual Vercel deployment, live TikTok accounts, real Shop orders, iOS Safari and server-verifiable badges have not been tested.
- Optional repeat: serve apps/web/dist with `python3 -m http.server 8766`, install Python Playwright and Chromium, then run `python3 apps/web/tests/academy-browser-test.py`. Override CHROMIUM_PATH to point to a compatible browser executable.
