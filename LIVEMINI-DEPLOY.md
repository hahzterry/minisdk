# LiveMini.games — TikTok LIVE + 10% Fee + Supabase creator rankings

The original MIT SDK and your existing fork are preserved. This release adds a Vite frontend and a persistent Node connector using the unofficial `tiktok-live-connector` v2.6.0 library. The SDK runtime is used for Team Pulse, Knockout Club and Hype Meter; Orb Rush is an original local simulation.

## 1. Configure Supabase
Create or choose a project, open **SQL Editor**, and run `supabase/migrations/202612190001_livemini_gifts.sql`. It creates private gift events, an opt-in creator aggregate leaderboard, row-level security and a service-role-only atomic RPC. It adds the leaderboard table to the existing `supabase_realtime` publication (if absent, enable Realtime on the table through the dashboard). No raw viewer identities are stored in these database tables. Aggregates rank by gift coin value, gift units or completed events; they do not represent TikTok-wide lifetime statistics. No browser writes or simulated events are accepted by the backend recorder.
Get Project URL, publishable (or legacy anon) key, and server secret/service-role key. Keep the latter strictly server-side. Set LEADERBOARD_ENABLED=true only after the creator has consented to public aggregate gift statistics. All configured creators sharing this backend and database contribute to the same leaderboard.

## 2. Deploy the Node connector (Railway or another persistent server)
Import the same GitHub repository in Railway. Use root directory `/`; the included `railway.json` specifies `Dockerfile.connector` and health check `/health`. The connector starts with `pnpm --filter @livemini/connector start`. Generate a public HTTPS domain and use its secure WebSocket URL with `/live` (wss://…/live).
Set Railway Variables using `apps/connector/.env.example`:
- EULER_API_KEY — authorized Euler Stream provider API key from https://www.eulerstream.com/. Do not use a TikTok password. The connector is unofficial; verify platform/provider permissions for commercial usage.
- TIKTOK_USERNAME + LIVEMINI_BRIDGE_TOKEN — one creator's channel name and unique 32+ character random secret. Or use LIVEMINI_CREATORS_JSON as a JSON object mapping multiple authorized creator handles to distinct tokens. MAX_CREATOR_SESSIONS bounds concurrent provider connections (default 10). Use the same SUPABASE_URL and stable GIFT_ID_SECRET across replicas/services.
- ALLOWED_ORIGIN — exact frontend origin, e.g. https://livemini.games; use your actual Vercel URL until custom domain is connected. Preview deployments need their own allowed origin.
- GIFT_ID_SECRET — stable random server-side secret, independent of per-creator bridge tokens; do not rotate casually (stable provider event deduplication).
- SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LEADERBOARD_ENABLED=true — opt-in creator leaderboard.
- Optional STRIPE_SECRET_KEY and PUBLIC_APP_URL — enable separate creator-authorized USD checkout; use Stripe test mode initially.
- PORT is supplied by Railway.
The server authorizes the creator and origin, connects a persistent provider session, normalizes chat/likes/final gifts into the public SDK's LiveEventSchema, pseudonymizes actor IDs, skips initial replay, deduplicates final combo gifts, and records final gift events using the Supabase RPC. Missing/unknown gift values are not guessed. A bounded queue retries transient database errors; an unavailable database/connector crash can leave events missing, so reconcile before using analytics for settlement. Leaderboard events start when the connection is live, not before or after. The creator studio must stay connected; a production ingestion worker would decouple provider sessions from browser connections.

## 3. Deploy the homepage (Vercel)
Choose **Vite**, root `apps/web`, install `pnpm install --frozen-lockfile`, build `pnpm build`, output `dist`, Node.js 22.x or newer. Enable Vercel's inclusion of workspace source above project root. The root vercel.json alternative builds the same web app if you select root instead.
Set frontend variables VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY), VITE_TIKTOK_CONNECTOR_URL. These are public and require a redeploy after change. **Never include service-role / Stripe / bridge tokens or Euler keys in VITE_ env vars.**

## 4. Run a live session
1. In Creator Studio enter the allowlisted TikTok username, secure connector URL and private creator bridge token. Do not enter TikTok account credentials. Click Connect TikTok LIVE.
2. When the provider confirms the creator is on LIVE, select a game and click Start LIVE game. The gift ledger counts current session received gift units, completed events and gift coin value even if the current game is stopped. Gift statistics do not include simulator clicks.
3. Open the homepage leaderboard for real-time (plus polling fallback) aggregate ranks. Use the local broadcast overlay for same-browser preview; cross-device authoritative multiplayer and authenticated remote OBS transport remain future work.
4. Export the local gift summary if needed. The Supabase aggregate persists across connector restarts; the in-memory session summary resets with a new connection.

## 5. Fee logic
**10% rate, 90% creator share.** A provider-reported unit cost × final streak units is observed virtual gift value, not creator diamonds or real cash. The dashboard displays 10% coin-value equivalent for illustration only; no TikTok balance is accessed or deducted. TikTok calls its items Coins, Gifts and Diamonds, not Beans.
For an actual service fee, the creator reports their eligible cash reward from their LiveMini activity after TikTok deductions, confirms the figure and enters a unique payout reference. The connector calculates 10% in USD cents (nearest cent) and creates a Stripe-hosted payment-mode Checkout Session when configured. The creator explicitly opens and pays the separate Checkout page. Stripe is not a TikTok payout split API. No checkout is created unless the creator confirms; no payment is marked paid by this app. Review payout records, Stripe dashboard, permissions, refunds, and actual collections before commercial launch. A durable settlement/reconciliation ledger and signed Stripe webhooks are required before unattended billing; processor idempotency is not permanent. No automatic percentage deduction or subscription.

## Verification
```
pnpm install --frozen-lockfile
pnpm --filter @livemini/connector test
node apps/web/sdk-test.mjs
pnpm --filter @livemini/web build
```
Tests include a mock provider end-to-end WebSocket flow, streak deduplication, gift totals, the 10% fee, authenticated Stripe request construction, and a mocked Supabase RPC. The SQL migration was checked in a local PostgreSQL-compatible engine. No real TikTok account, Stripe account, or Supabase project was connected in this development environment. The production app is not a turnkey payment platform or a complete CrowdArc clone.
