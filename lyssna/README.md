# Lyssningssidor (ersätter ToneDen)

En bryggsida per låt eller spellista: `glitterdalen.se/lyssna/<namn>/`.
Använd den URL:en i annonsen. Besökaren ser omslaget och "Öppnar Spotify…"
i ungefär en sekund och skickas sedan vidare.

## Hur det fungerar
- Sidan har `"mode": "redirect"` i `lyssna-config`.
- `lyssna.js` kör botkontroller: user agent, `navigator.webdriver`, headless,
  saknad skärm och att sidan faktiskt syns.
- Människor: PageView + ViewContent + Lead (+ StreamingClick) skickas, sedan
  `location.replace` till Spotify.
- Botar och besökare utan JavaScript skickas till **samma** länk men utan pixel,
  så att det inte räknas som cloaking hos Meta.
- `"requireConsent": false` betyder att ingen cookie-banner visas.

## Ny sida
1. Kopiera mappen `vaggvisor/` till t.ex. `nya-listan/`.
2. Byt `cover.webp` (900×900) och `og.jpg` (1200×1200, visas när länken delas).
3. Ändra titel, og-taggar, canonical och Spotify-länken (finns på tre ställen:
   `noscript`, länken "Händer inget?" och den används som mål).
4. Justera pixlar och event i `lyssna-config` vid behov.

## Felsöka
Lägg till `?lyssna_debug=1` i adressen. Då stannar sidan kvar och loggar
botkontroller och events i webbläsarens konsol.
