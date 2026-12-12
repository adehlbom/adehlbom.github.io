# Meta Conversions API via Cloudflare Worker

När någon trycker på "Lyssna på Spotify" på en lyssningssida skickas Lead och
StreamingClick till Meta på två sätt:

1. **Webbläsaren** (Meta-pixeln), som förut.
2. **Servern**: `lyssna.js` skickar samma event, med samma `event_id`, till
   den här Workern. Workern gör en botkontroll och skickar vidare till Metas
   Conversions API. Meta ser att det är samma event och räknar det bara en gång.

Allt detta händer bara om besökaren godkänt **Marknadsföring** i cookierutan.

Workern tar bara emot anrop från glitterdalen.se, bara eventen Lead och
StreamingClick, och stoppar botar (bot-user-agents, anrop utan språk,
datacenter som AWS/Google/Meta, fler än 12 event per minut från samma IP).

Token ligger **bara** i Cloudflare som en hemlighet, aldrig i repot.

---

## Steg 1. Ta fram en token i Meta (5 min)

1. Gå till [Events Manager](https://business.facebook.com/events_manager2).
2. Välj pixeln **2354277181586934** i listan till vänster.
3. Klicka på fliken **Inställningar** (Settings).
4. Scrolla till **Conversions API** och klicka på **Generera åtkomsttoken**
   (Generate access token).
5. Kopiera token och spara den tillfälligt i t.ex. Anteckningar. Dela den inte
   med någon och klistra inte in den i chatten.

## Steg 2. Skapa ett gratis Cloudflare-konto (3 min)

1. Gå till <https://dash.cloudflare.com/sign-up> och skapa konto.
2. Bekräfta e-postadressen.

Du behöver inte flytta domänen till Cloudflare. Sidan ligger kvar på GitHub Pages.

## Steg 3. Skapa Workern (5 min, inget att installera)

1. I Cloudflare: välj **Compute (Workers)** → **Workers & Pages** i menyn.
2. Klicka **Create** → **Start with Hello World**.
3. Döp den till `glitterdalen-capi` och klicka **Deploy**.
4. Klicka **Edit code**. Markera all kod i editorn och ta bort den.
5. Öppna [`worker.js`](worker.js), kopiera hela innehållet och klistra in.
6. Klicka **Deploy** uppe till höger.
7. Notera adressen, t.ex. `https://glitterdalen-capi.DITTNAMN.workers.dev`.

## Steg 4. Lägg in token och inställningar

I Workern: **Settings** → **Variables and Secrets** → **Add**.

| Typ    | Namn                | Värde |
|--------|---------------------|-------|
| Secret | `META_ACCESS_TOKEN` | token från steg 1 |
| Text   | `ALLOWED_ORIGINS`   | `https://glitterdalen.se,https://www.glitterdalen.se,http://localhost:8000` |

Klicka **Deploy** efter varje ändring. `http://localhost:8000` behövs bara medan
du testar lokalt. Ta bort den efteråt.

Kontroll: öppna `https://glitterdalen-capi.DITTNAMN.workers.dev` i webbläsaren.
Där ska det stå **Glitterdalen CAPI ok**.

## Steg 5. Testa lokalt med Test Events

1. Events Manager → pixeln → fliken **Testa händelser** (Test events).
   Kopiera koden som börjar med `TEST`, t.ex. `TEST12345`.
2. Kör sidan lokalt i repots rot:

   ```
   git fetch origin
   git checkout claude/project-thread-4purdd
   python3 -m http.server 8000
   ```

3. Öppna (byt DITTNAMN och TEST-koden):

   ```
   http://localhost:8000/lyssna/vaggvisor/?lyssna_debug=1&meta_test=TEST12345&capi=https://glitterdalen-capi.DITTNAMN.workers.dev/event
   ```

4. Öppna webbläsarens konsol (Cmd+Option+J i Chrome på Mac).
5. Tryck **Godkänn alla** i cookierutan.
6. Håll **Cmd** (Mac) eller **Ctrl** (Windows) och klicka på **Lyssna på
   Spotify**, så öppnas Spotify i ny flik och konsolen ligger kvar.
7. I konsolen ska det stå `CAPI-svar Lead {ok: true, sent: true, ...}` och
   samma för StreamingClick. Under `meta` ser du `events_received: 1`.
8. I **Testa händelser** ska Lead och StreamingClick dyka upp med källan
   **Server** (och **Webbläsare** om pixeln också kom fram). När båda finns
   visas de som **Deduplicerad**.

Står det `sent: false` visar `reason` varför, t.ex. `bot:datacenter` om du
sitter på VPN.

`meta_test` och `capi` i adressen påverkar bara ditt eget besök. `capi` i
adressen fungerar bara på localhost.

## Steg 6. Slå på det på riktigt

1. Lägg in adressen i `lyssna/vaggvisor/index.html`:
   `"capiEndpoint": "https://glitterdalen-capi.DITTNAMN.workers.dev/event"`
2. Ta bort `http://localhost:8000` från `ALLOWED_ORIGINS` i Cloudflare.
3. När sidan är live kan du testa likadant på
   `https://glitterdalen.se/lyssna/vaggvisor/?lyssna_debug=1&meta_test=TEST12345`.

Utan `capiEndpoint` gör ändringen ingenting, så koden kan ligga live innan
Workern finns.

---

## Valfritt: med wrangler i terminalen

Kräver Node.js. I den här mappen:

```
npx wrangler login
npx wrangler deploy
npx wrangler secret put META_ACCESS_TOKEN
```

Lokal Worker: kopiera `.dev.vars.example` till `.dev.vars`, fyll i token och
kör `npx wrangler dev`. Workern svarar då på `http://localhost:8787/event`.
`.dev.vars` laddas aldrig upp (står i `.gitignore`).

## Gratisnivån

Cloudflare Workers gratis: 100 000 anrop per dag. Två anrop per klick på
Lyssna-knappen, så det räcker gott.
