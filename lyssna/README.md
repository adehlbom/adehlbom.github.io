# Lyssningssidor (ersätter ToneDen)

En landningssida per låt eller spellista: `glitterdalen.se/lyssna/<namn>/`.
Använd den URL:en i annonsen.

## Hur det fungerar
- `lyssna.js` laddar inga pixlar för botar (user agent, `navigator.webdriver`,
  headless) eller innan besökaren gjort något mänskligt (tryck, scroll,
  musrörelse eller sidan synlig i `dwellMs`).
- Människor får PageView + ViewContent när sidan visas.
- Tryck på "Lyssna på Spotify" skickar **Lead** + StreamingClick till Meta
  (och `streaming_click` till GA4), sedan öppnas Spotify.
- `"requireConsent": true` visar hela sajtens cookieruta (`/glitterdalen-consent.js` + `.css`, byggd på Silktide i `/vendor/silktide/`, MIT). Kategorin Statistik styr Google (gtag), Marknadsföring styr Meta och TikTok. Google Consent Mode uppdateras automatiskt. Sidan laddar `vendor/silktide/silktide-consent-manager.js`, sedan `glitterdalen-consent.js`, sedan `lyssna.js`, alla med `defer`.
- `"requireConsent": false` betyder att ingen cookie-banner visas.

- `"capiEndpoint"` skickar Lead och StreamingClick även server-side (Meta
  Conversions API) via en Cloudflare Worker, med samma event_id. Bara efter
  samtycke till Marknadsföring. Tom = av. Se `/cloudflare/capi-worker/README.md`.

I Meta Ads: välj konverteringsmål Lead på pixeln.

## Ny sida
1. Kopiera mappen `vaggvisor/` till t.ex. `nya-listan/`.
2. Byt `cover.webp` (900×900) och `og.jpg` (1200×1200, visas när länken delas).
3. Ändra titel, texter, og-taggar, canonical och Spotify-länken.
4. Justera pixlar och event i `lyssna-config` vid behov.

## Testa lokalt
Kör `python3 -m http.server 8000` i repots rot och öppna
`http://localhost:8000/lyssna/vaggvisor/?lyssna_debug=1`. Konsolen visar
botkontroll och events. Lägg till `"mode": "redirect"` i config för en
bryggsida som skickar vidare automatiskt (inte i bruk just nu).
