# Lyssningssidor (ersätter ToneDen)

En sida per låt eller spellista: `glitterdalen.se/lyssna/<låt>/`.

## Ny sida
1. Kopiera mappen `vaggvisor/` till t.ex. `nya-sidan/`.
2. Byt `cover.webp` (800×800) och `og.jpg` (1200×1200, visas när länken delas).
3. Ändra titel, meta-taggar, canonical/og:url och de tre länkarna i `index.html`.
4. Justera `lyssna-config` (pixlar och event) om sidan ska ha andra pixlar.

## Hur botar filtreras
`lyssna.js` laddar inga pixlar alls om:
- user agent ser ut som en bot/crawler/headless-webbläsare,
- `navigator.webdriver` är satt (Selenium, Puppeteer, Playwright),
- besökaren inte gjort något mänskligt (tryck, scroll, tangent, musrörelse)
  eller haft sidan synlig i `dwellMs` millisekunder.

Med `"requireConsent": true` i config laddas pixlar först efter cookie-samtycke
(och sidan behöver cookie-bannern + `/cookie-consent.js`). Vaggvisor-sidan kör `false`.
Klick-event (`Lead` + `StreamingClick`) skickas bara vid riktiga klick.

Testa med `?lyssna_debug=1` i adressen och titta i webbläsarens konsol.

## Bryggsida (direkt till Spotify)
`vaggvisor/spotify/` har `"mode": "redirect"`. Den visar omslaget och en snurra
i ca en sekund, kör botkontrollerna, skickar PageView + Lead för människor och
går sedan vidare till Spotify med `location.replace`. Botar (och besökare utan
JavaScript) skickas till samma länk men utan pixel, så att det inte räknas som
cloaking. Använd den URL:en i annonsen om du vill hoppa över landningssidan.
Testa med `?lyssna_debug=1`: då stannar sidan kvar och loggar i konsolen.
