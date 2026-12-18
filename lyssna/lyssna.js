/*
 * Glitterdalen – lyssningssidor (ersätter ToneDen fan links)
 *
 * Varje sida har ett <script type="application/json" id="lyssna-config"> med
 * pixlar och event. Den här filen:
 *   1. Filtrerar bort uppenbara botar (user agent, webdriver, headless).
 *   2. Väntar på en mänsklig signal (tryck, scroll, tangent, musrörelse)
 *      eller att sidan varit synlig en stund, innan pixlarna laddas.
 *   3. Om sidan har "requireConsent": true visas hela sajtens cookieruta
 *      (/glitterdalen-consent.js, Silktide). Statistik styr Google,
 *      Marknadsföring styr Meta och TikTok. Med false laddas allt direkt
 *      för människor, och besökaren kan neka via en "Hantera integritet"-länk
 *      (data-lyssna-privacy) som öppnar en liten panel.
 *   5. "mode": "redirect" gör sidan till en bryggsida: kontrollerna körs i
 *      ungefär en sekund, människor får PageView + Lead, och alla (även botar)
 *      skickas vidare till samma Spotify-länk. Botar får bara ingen pixel.
 *   4. Skickar klick-event (t.ex. Lead) när en riktig människa trycker på
 *      en streamingknapp, och skickar sedan vidare till tjänsten.
 */
(function () {
  "use strict";

  var cfgEl = document.getElementById("lyssna-config");
  var cfg = {};
  try {
    cfg = JSON.parse((cfgEl && cfgEl.textContent) || "{}");
  } catch (e) {
    console.warn("[lyssna] Ogiltig config", e);
  }
  var pixels = cfg.pixels || {};
  var ev = cfg.events || {};
  var dwellMs = typeof cfg.dwellMs === "number" ? cfg.dwellMs : 3000;
  var debug = /[?&]lyssna_debug=1/.test(location.search);
  // requireConsent: false = pixlar laddas utan cookie-samtycke (botfiltret gäller fortfarande)
  var requireConsent = cfg.requireConsent !== false;

  function log() {
    if (debug) console.log.apply(console, ["[lyssna]"].concat([].slice.call(arguments)));
  }

  /* ---------- 1. Botfilter ---------- */
  var BOT_UA = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|facebot|adsbot|mediapartners|apis-google|google-inspectiontool|googleother|feedfetcher|bingpreview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|prerender|python|curl|wget|httpclient|okhttp|go-http|java\/|axios|node-fetch|phantom|selenium|puppeteer|playwright|scrapy|embedly|pinterest|quora link|whatsapp|telegrambot|discordbot|slackbot|skypeuripreview|vkshare|redditbot|applebot|yandex|baidu|petalbot|semrush|ahrefs|mj12|dotbot|bytespider|gptbot|claudebot|ccbot|perplexity/i;

  function botReason() {
    var ua = navigator.userAgent || "";
    if (!ua || BOT_UA.test(ua)) return "user-agent";
    if (navigator.webdriver) return "webdriver";
    if (!navigator.languages || navigator.languages.length === 0) return "no-languages";
    if (window.outerWidth === 0 && window.outerHeight === 0) return "no-window";
    if (window._phantom || window.callPhantom || window.__nightmare) return "automation";
    return null;
  }
  var isBot = botReason();
  if (isBot) log("Bot misstänkt, inga pixlar:", isBot);

  /* ---------- 2. Mänsklig signal ---------- */
  var human = false;
  var humanCallbacks = [];
  function onHuman(fn) {
    if (human) fn();
    else humanCallbacks.push(fn);
  }
  function markHuman(reason) {
    if (human || isBot) return;
    human = true;
    log("Människa:", reason);
    HUMAN_EVENTS.forEach(function (t) {
      window.removeEventListener(t, humanListener, true);
    });
    humanCallbacks.splice(0).forEach(function (fn) {
      try { fn(); } catch (e) { console.warn(e); }
    });
  }
  var HUMAN_EVENTS = ["pointerdown", "touchstart", "keydown", "wheel", "scroll", "mousemove"];
  var moves = 0;
  function humanListener(e) {
    if (e.isTrusted === false) return; // syntetiska event från script räknas inte
    if (e.type === "mousemove" && ++moves < 3) return;
    markHuman(e.type);
  }
  if (!isBot) {
    HUMAN_EVENTS.forEach(function (t) {
      window.addEventListener(t, humanListener, { capture: true, passive: true });
    });
    // Synlig sida en stund räknas också (för den som bara läser och sen trycker)
    if (dwellMs > 0) {
      var visibleFor = 0;
      var tick = setInterval(function () {
        if (human) return clearInterval(tick);
        if (document.visibilityState === "visible" && document.hasFocus()) visibleFor += 250;
        if (visibleFor >= dwellMs) {
          clearInterval(tick);
          markHuman("dwell");
        }
      }, 250);
    }
  }

  /* ---------- 3. Samtycke + laddning av pixlar ---------- */
  /*
   * Samtycke per kategori (Silktide Consent Manager):
   *   statistik       -> Google Analytics / Google Ads (gtag)
   *   marknadsforing  -> Meta Pixel och TikTok
   * Med "requireConsent": false räknas båda som godkända.
   */
  // Utan cookieruta kan besökaren ändå neka via "Hantera integritet" (sparas i webbläsaren)
  // "consentButton": true = inget laddas förrän besökaren trycker på knappen med
  // data-consent ("Godkänn och lyssna"). Valet sparas och gäller nästa besök.
  var consentButton = !requireConsent && cfg.consentButton === true;
  var OPT_OUT_KEY = "glitterdalen-lyssna-sparning";
  function readChoice() {
    try { return localStorage.getItem(OPT_OUT_KEY); } catch (e) { return null; } // "granted" | "denied" | null
  }
  var choice = requireConsent ? null : readChoice();
  var optedOut = !requireConsent && (consentButton ? choice !== "granted" : choice === "denied");
  var allowed = { statistik: !requireConsent && !optedOut, marknadsforing: !requireConsent && !optedOut };
  var loaded = { meta: false, gtag: false, tiktok: false };
  var trackingReady = false; // minst en pixel laddad
  var fbLoaded = false;

  // Google Consent Mode: allt nekat tills besökaren valt (Silktide uppdaterar det)
  if ((pixels.gtag || []).length && !isBot) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {
      analytics_storage: allowed.statistik ? "granted" : "denied",
      ad_storage: allowed.marknadsforing ? "granted" : "denied",
      ad_user_data: allowed.marknadsforing ? "granted" : "denied",
      ad_personalization: allowed.marknadsforing ? "granted" : "denied"
    });
  }

  function loadMeta() {
    var meta = pixels.meta || [];
    if (loaded.meta || !meta.length) return false;
    loaded.meta = true;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    meta.forEach(function (id) { window.fbq("init", String(id)); });
    var fbs = document.querySelector('script[src*="fbevents.js"]');
    if (fbs) fbs.addEventListener("load", function () { fbLoaded = true; });
    return true;
  }

  function loadGtag() {
    var gtags = pixels.gtag || [];
    if (loaded.gtag || !gtags.length) return false;
    loaded.gtag = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gtags[0]);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    gtags.forEach(function (id) { window.gtag("config", id); });
    return true;
  }

  function loadTiktok() {
    var tiktok = pixels.tiktok || [];
    if (loaded.tiktok || !tiktok.length) return false;
    loaded.tiktok = true;
    /* eslint-disable */
    !function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript",o.async=!0,o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)}}(window,document,"ttq");
    /* eslint-enable */
    tiktok.forEach(function (id) { window.ttq.load(String(id)); });
    return true;
  }

  // Laddar det som besökaren godkänt, men bara för människor
  function loadPixels() {
    if (isBot || !human) return;
    var fresh = { meta: false, gtag: false, tiktok: false };
    if (allowed.marknadsforing) { fresh.meta = loadMeta(); fresh.tiktok = loadTiktok(); }
    if (allowed.statistik) fresh.gtag = loadGtag();
    if (!fresh.meta && !fresh.gtag && !fresh.tiktok) return;
    trackingReady = loaded.meta || loaded.gtag || loaded.tiktok;
    log("Pixlar laddade", loaded);
    track("pageView", { only: fresh });
  }

  function eventId() {
    return "lyssna-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  /*
   * Skickar ett event till alla laddade pixlar.
   * kind: "pageView" | "click"
   */
  function track(kind, data) {
    if (!trackingReady || optedOut) return;
    data = data || {};
    var release = cfg.release || document.title;
    var id = eventId(); // samma id i alla pixlar, för dedupe mot Conversions API senare

    var only = data.only || loaded;
    if (loaded.meta && only.meta) {
      if (kind === "pageView") {
        window.fbq("track", "PageView", {}, { eventID: id });
        if (ev.metaView) window.fbq("track", ev.metaView, { content_name: release }, { eventID: id + "-v" });
      } else if (kind === "click") {
        var params = { content_name: release, content_category: data.service };
        if (ev.metaClick) window.fbq("track", ev.metaClick, params, { eventID: id });
        if (ev.metaClickCustom) window.fbq("trackCustom", ev.metaClickCustom, params, { eventID: id + "-c" });
      }
    }
    if (loaded.gtag && only.gtag) {
      if (kind === "click") {
        window.gtag("event", ev.gtagClick || "streaming_click", {
          release: release,
          service: data.service,
          transport_type: "beacon"
        });
        (pixels.googleAdsConversions || []).forEach(function (sendTo) {
          window.gtag("event", "conversion", { send_to: sendTo, transport_type: "beacon" });
        });
      }
    }
    if (loaded.tiktok && only.tiktok) {
      if (kind === "pageView") window.ttq.page();
      else if (kind === "click") window.ttq.track(ev.tiktokClick || "ClickButton", { content_name: release, description: data.service });
    }
    log("Event", kind, data);
  }

  onHuman(loadPixels);

  /* Tillåt bara vanliga webblänkar som mål (aldrig javascript: eller data:) */
  function safeUrl(href) {
    try {
      var u = new URL(href, location.href);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- 4. Cookieruta (Silktide) + streamingknappar ---------- */

  // Vänta tills Metas skript hunnit ladda (max 1,5 s) så att eventet hinner iväg
  function goWhenSent(href) {
    var done = false;
    function go() { if (!done) { done = true; var u = safeUrl(href); if (u) window.location.href = u; } }
    var fbScript = document.querySelector('script[src*="fbevents.js"]');
    if (!fbScript || fbLoaded) return setTimeout(go, 350);
    fbScript.addEventListener("load", function () { setTimeout(go, 300); });
    setTimeout(go, 1500);
  }

  // Valen kommer från den gemensamma cookierutan (/glitterdalen-consent.js)
  function setAllowed(id, value, byUser) {
    allowed[id] = value;
    if (!value) return;
    if (byUser) markHuman("consent"); // ett aktivt val i rutan är en människa
    loadPixels();
  }

  if (requireConsent && !isBot) {
    document.addEventListener("glitterdalen:consent", function (e) {
      var d = e.detail || {};
      if (d.id in allowed) setAllowed(d.id, !!d.granted, d.user);
    });
  } else {
    window.glitterdalenConsentDisabled = true; // botar och sidor utan samtycke får ingen ruta
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-service]");
    if (!a) return;
    if (!e.isTrusted) return;
    if (isBot) return; // botar: länken fungerar, inget spåras
    markHuman("click"); // ett riktigt klick är alltid en människa
    if (consentButton && a.hasAttribute("data-consent") && optedOut) {
      setTracking(true); // trycket på "Godkänn och lyssna" är samtycket: ladda pixlarna nu
    }
    if (!trackingReady || optedOut) return; // inget samtycke: länken fungerar som vanligt, inget spåras

    var service = a.getAttribute("data-service");
    track("click", { service: service });

    // Ny flik / mittenklick: låt webbläsaren sköta navigeringen
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || a.target === "_blank") return;
    e.preventDefault();
    goWhenSent(a.href);
  });
  /* ---------- 4b. "Hantera integritet" (sidor med requireConsent: false) ---------- */
  /*
   * Pixlarna laddas direkt, men besökaren kan neka i en liten panel som öppnas
   * från länkar med data-lyssna-privacy. Valet sparas i localStorage.
   */
  function clearTrackingCookies() {
    var host = location.hostname;
    var domains = ["", host, "." + host.replace(/^www\./, "")];
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!/^(_fbp|_fbc|_ga|_ga_.*|_gid|_gcl_.*|_ttp|_tt_.*)$/.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + "=; Max-Age=0; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  function setTracking(allow) {
    optedOut = !allow;
    choice = allow ? "granted" : "denied";
    try {
      localStorage.setItem(OPT_OUT_KEY, choice);
    } catch (e) { /* privat läge: gäller bara den här visningen */ }
    allowed.statistik = allow;
    allowed.marknadsforing = allow;
    var state = allow ? "granted" : "denied";
    if (window.fbq) window.fbq("consent", allow ? "grant" : "revoke");
    if (window.gtag) window.gtag("consent", "update", {
      analytics_storage: state, ad_storage: state, ad_user_data: state, ad_personalization: state
    });
    if (window.ttq) { try { allow ? window.ttq.grantConsent() : window.ttq.revokeConsent(); } catch (e) {} }
    if (allow) loadPixels();
    else clearTrackingCookies();
    log("Spårning", state);
  }

  var panel = null;
  var lastFocus = null;
  function renderPanelState() {
    if (!panel) return;
    var undecided = consentButton && !choice;
    panel.querySelector('[data-choice="allow"]').setAttribute("aria-pressed", String(!optedOut));
    panel.querySelector('[data-choice="deny"]').setAttribute("aria-pressed", String(optedOut && !undecided));
    panel.querySelector(".lyssna-privacy-status").textContent = undecided
      ? "Du har inte godkänt spårning, så ingen spårning sker."
      : optedOut
        ? "Spårning är avstängd på den här sidan."
        : "Spårning är på.";
  }
  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    document.documentElement.classList.remove("lyssna-privacy-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "lyssna-privacy";
    panel.hidden = true;
    panel.innerHTML =
      '<div class="lyssna-privacy-backdrop" data-close></div>' +
      '<aside class="lyssna-privacy-panel" role="dialog" aria-modal="true" aria-labelledby="lyssna-privacy-title">' +
        '<div class="lyssna-privacy-head">' +
          '<h2 id="lyssna-privacy-title">Integritet</h2>' +
          '<button type="button" class="lyssna-privacy-close" data-close aria-label="Stäng"><span aria-hidden="true">×</span></button>' +
        '</div>' +
        '<p>Den här sidan använder Google Analytics och Meta Pixel för att mäta hur våra annonser fungerar, till exempel hur många som går vidare till Spotify, och för att visa annonser för rätt personer.</p>' +
        '<h3>Tillåt spårning för statistik och marknadsföring</h3>' +
        '<div class="lyssna-privacy-choices">' +
          '<button type="button" data-choice="allow" aria-pressed="true">Tillåt</button>' +
          '<button type="button" data-choice="deny" aria-pressed="false">Neka</button>' +
        '</div>' +
        '<p class="lyssna-privacy-status" role="status"></p>' +
        '<p class="lyssna-privacy-small">Väljer du Neka sparas valet i din webbläsare och inga fler event skickas härifrån. Musiken fungerar likadant oavsett vad du väljer.</p>' +
        '<p class="lyssna-privacy-small">Läs mer i vår <a href="/integritetspolicy.html#cookies">integritetspolicy</a>.</p>' +
      '</aside>';
    panel.addEventListener("click", function (e) {
      var t = e.target.closest("[data-close],[data-choice]");
      if (!t) return;
      if (t.hasAttribute("data-close")) return closePanel();
      setTracking(t.getAttribute("data-choice") === "allow");
      renderPanelState();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closePanel();
    });
    document.body.appendChild(panel);
  }
  function openPanel() {
    if (!panel) buildPanel();
    lastFocus = document.activeElement;
    renderPanelState();
    panel.hidden = false;
    document.documentElement.classList.add("lyssna-privacy-open");
    panel.querySelector(".lyssna-privacy-close").focus();
  }
  if (!requireConsent) {
    document.addEventListener("click", function (e) {
      var nt = e.target.closest && e.target.closest("a[data-no-tracking]");
      if (nt && !isBot) setTracking(false); // länken fungerar som vanligt, utan pixlar
    });
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-lyssna-privacy]");
      if (!t) return;
      e.preventDefault();
      openPanel();
    });
  }

  /* ---------- 5. Bryggsida (mode: "redirect") ---------- */
  if (cfg.mode === "redirect") {
    var minMs = typeof cfg.redirectMinMs === "number" ? cfg.redirectMinMs : 900;
    var started = Date.now();

    var extraBot = function () {
      if (!window.screen || screen.width === 0 || screen.height === 0) return "no-screen";
      if (/HeadlessChrome/.test(navigator.userAgent)) return "headless";
      if (/Chrome/.test(navigator.userAgent) && !/Mobile|Android|CriOS|EdgiOS|FBAN|FBAV|Instagram/.test(navigator.userAgent) && !window.chrome) return "fake-chrome";
      return null;
    };

    var target = function () {
      var a = document.querySelector("a[data-service]");
      return { href: cfg.redirectTo || (a && a.href), service: (a && a.getAttribute("data-service")) || "spotify" };
    };

    var redirected = false;
    var redirect = function (href) {
      href = safeUrl(href);
      if (redirected || !href) return;
      redirected = true;
      log("Skickar vidare till", href);
      if (debug) return; // stanna kvar vid felsökning
      window.location.replace(href);
    };

    var runBridge = function () {
      var t = target();
      if (!t.href) return;
      var reason = isBot || extraBot();
      if (reason) {
        log("Bot (" + reason + "): ingen pixel, skickar vidare");
        return setTimeout(function () { redirect(t.href); }, 300);
      }

      var finish = function () {
        if (redirected) return;
        markHuman("bridge");
        loadPixels(); // gör inget om samtycke krävs och saknas
        if (trackingReady) {
          track("click", { service: t.service, auto: true });
          var done = function () { redirect(t.href); };
          var fbScript = document.querySelector('script[src*="fbevents.js"]');
          if (!fbScript || fbLoaded) return setTimeout(done, 300);
          fbScript.addEventListener("load", function () { setTimeout(done, 300); });
          setTimeout(done, 1500);
        } else {
          redirect(t.href);
        }
      };

      // Vänta tills sidan faktiskt syns (öppnad i bakgrundsflik eller förladdad)
      var check = setInterval(function () {
        var elapsed = Date.now() - started;
        var visible = document.visibilityState === "visible";
        if ((visible && elapsed >= minMs) || human) {
          clearInterval(check);
          finish();
        }
      }, 100);
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", runBridge);
    else runBridge();
  }
})();
