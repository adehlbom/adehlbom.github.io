/*
 * Glitterdalen – lyssningssidor (ersätter ToneDen fan links)
 *
 * Varje sida har ett <script type="application/json" id="lyssna-config"> med
 * pixlar och event. Den här filen:
 *   1. Filtrerar bort uppenbara botar (user agent, webdriver, headless).
 *   2. Väntar på en mänsklig signal (tryck, scroll, tangent, musrörelse)
 *      eller att sidan varit synlig en stund, innan pixlarna laddas.
 *   3. Laddar pixlar först när besökaren godkänt cookies (samma val som
 *      resten av glitterdalen.se, nyckeln "cookie-consent" i localStorage).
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
  function hasConsent() {
    try {
      return localStorage.getItem("cookie-consent") === "accepted";
    } catch (e) {
      return false;
    }
  }

  var trackingReady = false;
  function loadPixels() {
    if (trackingReady || isBot) return;
    trackingReady = true;

    var meta = pixels.meta || [];
    if (meta.length) {
      /* eslint-disable */
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
      n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
      document,'script','https://connect.facebook.net/en_US/fbevents.js');
      /* eslint-enable */
      meta.forEach(function (id) { window.fbq("init", String(id)); });
    }

    var gtags = pixels.gtag || [];
    if (gtags.length) {
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gtags[0]);
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      gtags.forEach(function (id) { window.gtag("config", id); });
    }

    var tiktok = pixels.tiktok || [];
    if (tiktok.length) {
      /* eslint-disable */
      !function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript",o.async=!0,o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)}}(window,document,"ttq");
      /* eslint-enable */
      tiktok.forEach(function (id) { window.ttq.load(String(id)); });
    }

    log("Pixlar laddade", pixels);
    track("pageView");
  }

  function eventId() {
    return "lyssna-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  /*
   * Skickar ett event till alla laddade pixlar.
   * kind: "pageView" | "click"
   */
  function track(kind, data) {
    if (!trackingReady) return;
    data = data || {};
    var release = cfg.release || document.title;
    var id = eventId(); // samma id i alla pixlar, för dedupe mot Conversions API senare

    if (window.fbq) {
      if (kind === "pageView") {
        window.fbq("track", "PageView", {}, { eventID: id });
        if (ev.metaView) window.fbq("track", ev.metaView, { content_name: release }, { eventID: id + "-v" });
      } else if (kind === "click") {
        var params = { content_name: release, content_category: data.service };
        if (ev.metaClick) window.fbq("track", ev.metaClick, params, { eventID: id });
        if (ev.metaClickCustom) window.fbq("trackCustom", ev.metaClickCustom, params, { eventID: id + "-c" });
      }
    }
    if (window.gtag) {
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
    if (window.ttq) {
      if (kind === "pageView") window.ttq.page();
      else if (kind === "click") window.ttq.track(ev.tiktokClick || "ClickButton", { content_name: release, description: data.service });
    }
    log("Event", kind, data);
  }

  function maybeStart() {
    if (isBot) return;
    if (hasConsent()) onHuman(loadPixels);
  }

  // cookie-consent.js anropar dessa när besökaren trycker "Acceptera"
  window.initializeFacebookPixel = maybeStart;
  window.initializeGoogleAnalytics = maybeStart;

  document.addEventListener("DOMContentLoaded", maybeStart);

  /* ---------- 4. Streamingknappar ---------- */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-service]");
    if (!a) return;
    if (!e.isTrusted) return;
    markHuman("click"); // ett riktigt klick är alltid en människa
    if (!trackingReady) return; // inget samtycke: låt länken bara fungera

    var service = a.getAttribute("data-service");
    track("click", { service: service });

    // Ny flik / mittenklick: låt webbläsaren sköta det
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || a.target === "_blank") return;

    e.preventDefault();
    var href = a.href;
    setTimeout(function () { window.location.href = href; }, 350);
  });
})();
