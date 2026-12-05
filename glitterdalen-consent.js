/*
 * Glitterdalen – gemensam cookieruta för hela glitterdalen.se
 * Bygger på Silktide Consent Manager (/vendor/silktide/, MIT).
 *
 * Kategorier:
 *   statistik       -> Google Analytics (gtag analytics_storage)
 *   marknadsforing  -> Meta Pixel och TikTok (gtag ad_*)
 *
 * Andra skript lyssnar på valen så här:
 *   document.addEventListener("glitterdalen:consent", function (e) {
 *     e.detail.id       // "statistik" | "marknadsforing"
 *     e.detail.granted  // true | false
 *     e.detail.user     // true = besökaren valde nu, false = sparat val vid sidladdning
 *   });
 * Aktuellt läge finns i window.glitterdalenConsent.state.
 *
 * Ladda efter silktide-consent-manager.js, båda med defer.
 * Sidor som inte ska visa rutan (t.ex. requireConsent: false) sätter
 * window.glitterdalenConsentDisabled = true innan DOMContentLoaded.
 */
(function () {
  "use strict";

  var api = (window.glitterdalenConsent = window.glitterdalenConsent || {});
  api.state = { statistik: null, marknadsforing: null };
  var ready = false;

  function emit(id, granted) {
    api.state[id] = granted;
    try {
      document.dispatchEvent(new CustomEvent("glitterdalen:consent", { detail: { id: id, granted: granted, user: ready } }));
    } catch (e) { /* mycket gamla webbläsare */ }
  }

  // Gamla bannerns val ("cookie-consent") förs över så att ingen behöver svara igen
  function migrateOldChoice() {
    try {
      var old = localStorage.getItem("cookie-consent");
      if (!old || localStorage.getItem("stcm.glitterdalen.hasConsented")) return;
      var v = old === "accepted" ? "true" : "false";
      localStorage.setItem("stcm.glitterdalen.consent.nodvandiga", "true");
      localStorage.setItem("stcm.glitterdalen.consent.statistik", v);
      localStorage.setItem("stcm.glitterdalen.consent.marknadsforing", v);
      localStorage.setItem("stcm.glitterdalen.hasConsented", "1");
    } catch (e) { /* privat läge */ }
  }

  api.openPreferences = function () {
    var stcm = window.silktideConsentManager;
    var inst = stcm && stcm.getInstance && stcm.getInstance();
    if (inst && inst.toggleModal) inst.toggleModal(true);
  };

  var started = false;
  function init() {
    if (started) return;
    started = true;
    if (window.glitterdalenConsentDisabled) return;
    var stcm = window.silktideConsentManager;
    if (!stcm || !stcm.init) return console.warn("[glitterdalen] Silktide saknas");
    migrateOldChoice();

    stcm.init({
      consentTypes: [
        {
          id: "nodvandiga",
          label: "Nödvändiga",
          description: "<p>Behövs för att sidan ska fungera, till exempel för att komma ihåg dina cookieval. Kan inte stängas av.</p>",
          required: true
        },
        {
          id: "statistik",
          label: "Statistik",
          description: "<p>Hjälper oss förstå hur besökare hittar hit och använder sidan (Google Analytics).</p>",
          defaultValue: false,
          gtag: "analytics_storage",
          onAccept: function () { emit("statistik", true); },
          onReject: function () { emit("statistik", false); }
        },
        {
          id: "marknadsforing",
          label: "Marknadsföring",
          description: "<p>Används för att mäta hur våra annonser fungerar och visa mer relevanta annonser (Meta och TikTok).</p>",
          defaultValue: false,
          gtag: ["ad_storage", "ad_user_data", "ad_personalization"],
          onAccept: function () { emit("marknadsforing", true); },
          onReject: function () { emit("marknadsforing", false); }
        }
      ],
      text: {
        prompt: {
          description:
            '<p class="gd-consent-text"><svg class="gd-consent-icon" viewBox="0 0 32 32" aria-hidden="true">' +
            '<path d="M16 3a13 13 0 1 0 13 13 4 4 0 0 1-4.6-4.4A4 4 0 0 1 19.6 7 4 4 0 0 1 16 3z" fill="#ffd166" stroke="#0f2f3b" stroke-width="1.6" stroke-linejoin="round"/>' +
            '<circle cx="11" cy="12" r="1.8" fill="#8a5a2b"/><circle cx="10" cy="20" r="1.8" fill="#8a5a2b"/>' +
            '<circle cx="17" cy="17" r="1.6" fill="#8a5a2b"/><circle cx="21" cy="23" r="1.8" fill="#8a5a2b"/></svg>' +
            "<span>Vi använder cookies för att analysera trafik och förbättra din upplevelse. " +
            'Läs mer i vår <a href="/integritetspolicy.html" rel="nofollow">integritetspolicy</a>. ' +
            "Du kan alltid ändra ditt val.</span></p>",
          acceptAllButtonText: "Godkänn alla",
          acceptAllButtonAccessibleLabel: "Godkänn alla cookies",
          rejectNonEssentialButtonText: "Avvisa icke nödvändiga",
          rejectNonEssentialButtonAccessibleLabel: "Avvisa alla cookies som inte är nödvändiga",
          preferencesButtonText: "Inställningar",
          preferencesButtonAccessibleLabel: "Välj vilka cookies du godkänner"
        },
        preferences: {
          title: "Anpassa dina cookieval",
          description:
            "<p>Vi respekterar din rätt till integritet. Du kan välja att inte tillåta vissa typer av cookies. " +
            "Dina val gäller på hela webbplatsen.</p>",
          saveButtonText: "Spara och stäng",
          saveButtonAccessibleLabel: "Spara dina cookieval",
          creditLinkText: "",
          creditLinkAccessibleLabel: ""
        }
      },
      prompt: { position: "center" },
      icon: { position: "bottomLeft" },
      namespace: "glitterdalen",
      debug: /[?&](lyssna_debug|consent_debug)=1/.test(location.search)
    });
    ready = true;

    var manage = document.getElementById("manage-cookies");
    if (manage) manage.addEventListener("click", function (e) {
      e.preventDefault();
      api.openPreferences();
    });
  }

  // Vänta till DOMContentLoaded så att alla defer-skript (t.ex. lyssna.js) hunnit lyssna
  if (document.readyState === "complete") init();
  else {
    document.addEventListener("DOMContentLoaded", init);
    window.addEventListener("load", init);
  }
})();
