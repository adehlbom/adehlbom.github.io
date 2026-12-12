/*
 * Glitterdalen – Meta Conversions API (server-side) via Cloudflare Worker
 *
 * Lyssningssidorna (/lyssna/...) skickar Lead och StreamingClick hit, med
 * samma event_id som pixeln använde. Workern:
 *   1. Släpper bara in anrop från glitterdalen.se (CORS + Origin-kontroll).
 *   2. Gör en enkel botkontroll (user agent, språkhuvud, datacenter-nätverk,
 *      max antal event per IP).
 *   3. Skickar eventet vidare till Metas Conversions API med IP-adress
 *      (CF-Connecting-IP), user agent, fbp och fbc.
 *
 * Inställningar (Cloudflare → Workers → glitterdalen-capi → Settings →
 * Variables and Secrets):
 *   META_ACCESS_TOKEN  (Secret, krävs)  Token från Events Manager.
 *   META_PIXEL_ID      (Text)           Standard: 2354277181586934
 *   ALLOWED_ORIGINS    (Text)           Kommaseparerat. Standard:
 *                                       https://glitterdalen.se,https://www.glitterdalen.se
 *                                       Lägg till http://localhost:8000 när du testar lokalt.
 *   TEST_EVENT_CODE    (Text, valfri)   T.ex. TEST12345 från Test Events.
 *                                       Ta bort när du testat klart.
 *   GRAPH_VERSION      (Text, valfri)   Standard: v26.0
 *
 * Ingen hemlighet finns i den här filen. Token läggs bara in i Cloudflare.
 */

const DEFAULT_PIXEL_ID = "2354277181586934";
const DEFAULT_ORIGINS = "https://glitterdalen.se,https://www.glitterdalen.se";
const DEFAULT_GRAPH_VERSION = "v26.0";

// Bara de här eventen tas emot
const ALLOWED_EVENTS = new Set(["Lead", "StreamingClick"]);

const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|facebot|adsbot|mediapartners|apis-google|google-inspectiontool|googleother|feedfetcher|bingpreview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|prerender|python|curl|wget|httpclient|okhttp|go-http|java\/|axios|node-fetch|undici|phantom|selenium|puppeteer|playwright|scrapy|embedly|pinterest|quora link|whatsapp|telegrambot|discordbot|slackbot|skypeuripreview|vkshare|redditbot|applebot|yandex|baidu|petalbot|semrush|ahrefs|mj12|dotbot|bytespider|gptbot|claudebot|ccbot|perplexity|postman|insomnia/i;

// Nätverk som tillhör molnleverantörer och Meta själv. Riktiga föräldrar
// som lyssnar på vaggvisor sitter nästan aldrig i ett datacenter.
const DATACENTER_ASN = new Set([
  16509, 14618, 8987, // Amazon AWS
  15169, 396982, 19527, // Google / Google Cloud
  8075, 8068, // Microsoft Azure
  32934, 63293, // Meta (deras egna crawlers)
  14061, // DigitalOcean
  24940, 213230, // Hetzner
  16276, // OVH
  63949, // Linode / Akamai
  20473, // Vultr
  45102, 37963, // Alibaba Cloud
  132203, // Tencent Cloud
  31898, // Oracle Cloud
  9009, // M247
  60068, // CDN77 / Datacamp
  212238, // Datacamp
  51167, // Contabo
  36352, // ColoCrossing
  396356, // Latitude.sh
]);

// Enkel spärr: högst så här många event per IP och minut (per Worker-instans)
const MAX_PER_MINUTE = 12;
const recent = new Map(); // ip -> [tidpunkter]
const seenIds = new Map(); // event_id -> tidpunkt (stoppar dubbletter)

function originsFrom(env) {
  return (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS)
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...(origin ? corsHeaders(origin) : {}) },
  });
}

function botReason(request) {
  const ua = request.headers.get("User-Agent") || "";
  if (ua.length < 20 || BOT_UA.test(ua)) return "user-agent";
  if (!/Mozilla\/5\.0/.test(ua)) return "user-agent";
  if (!request.headers.get("Accept-Language")) return "no-language";
  const cf = request.cf || {};
  if (cf.botManagement && cf.botManagement.verifiedBot) return "verified-bot";
  if (cf.asn && DATACENTER_ASN.has(Number(cf.asn))) return "datacenter";
  return null;
}

function rateLimited(ip, now) {
  const list = (recent.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  recent.set(ip, list);
  if (recent.size > 5000) recent.clear(); // håll minnet litet
  return list.length > MAX_PER_MINUTE;
}

function duplicate(id, now) {
  if (seenIds.has(id)) return true;
  seenIds.set(id, now);
  if (seenIds.size > 5000) seenIds.clear();
  return false;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function str(v, max) {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = (request.headers.get("Origin") || "").replace(/\/+$/, "");
    const okOrigin = originsFrom(env).includes(origin) ? origin : null;

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("Glitterdalen CAPI ok\n", { headers: { "Content-Type": "text/plain" } });
    }
    if (url.pathname !== "/event") return new Response("Not found", { status: 404 });

    if (request.method === "OPTIONS") {
      if (!okOrigin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(okOrigin) });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!okOrigin) return json({ ok: false, error: "origin" }, 403);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 4000) return json({ ok: false, error: "too-large" }, 413, okOrigin);
      body = JSON.parse(raw);
    } catch (e) {
      return json({ ok: false, error: "bad-json" }, 400, okOrigin);
    }
    const debug = body.debug === true;
    const skip = (reason) => json(debug ? { ok: true, sent: false, reason } : { ok: true }, 200, okOrigin);

    const eventName = str(body.event_name, 40);
    const eventId = str(body.event_id, 80);
    const sourceUrl = str(body.event_source_url, 1000);
    if (!eventName || !ALLOWED_EVENTS.has(eventName)) return json({ ok: false, error: "event" }, 400, okOrigin);
    if (!eventId || !/^[A-Za-z0-9._-]+$/.test(eventId)) return json({ ok: false, error: "event_id" }, 400, okOrigin);
    if (!sourceUrl || !originsFrom(env).some((o) => sourceUrl === o || sourceUrl.startsWith(o + "/"))) {
      return json({ ok: false, error: "event_source_url" }, 400, okOrigin);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "";
    const ua = request.headers.get("User-Agent") || "";
    const now = Date.now();

    const bot = botReason(request);
    if (bot) return skip("bot:" + bot);
    if (ip && rateLimited(ip, now)) return skip("rate-limit");
    if (duplicate(eventId, now)) return skip("duplicate");

    if (!env.META_ACCESS_TOKEN) return json({ ok: false, error: "token-missing" }, 500, okOrigin);

    const userData = { client_ip_address: ip || undefined, client_user_agent: ua };
    const fbp = str(body.fbp, 200);
    const fbc = str(body.fbc, 500);
    if (fbp && /^fb\.\d\.\d+\.\d+/.test(fbp)) userData.fbp = fbp;
    if (fbc && /^fb\.\d\.\d+\./.test(fbc)) userData.fbc = fbc;
    const country = request.cf && request.cf.country;
    if (country && /^[A-Z]{2}$/.test(country)) userData.country = [await sha256(country.toLowerCase())];

    const custom = body.custom_data && typeof body.custom_data === "object" ? body.custom_data : {};
    const customData = {};
    if (str(custom.content_name, 200)) customData.content_name = custom.content_name;
    if (str(custom.content_category, 100)) customData.content_category = custom.content_category;

    const payload = {
      data: [
        {
          event_name: eventName,
          event_time: Math.floor(now / 1000),
          event_id: eventId,
          event_source_url: sourceUrl,
          action_source: "website",
          user_data: userData,
          custom_data: customData,
        },
      ],
      access_token: env.META_ACCESS_TOKEN,
    };
    const testCode = env.TEST_EVENT_CODE || str(body.test_event_code, 40);
    if (testCode && /^TEST\w{1,30}$/.test(testCode)) payload.test_event_code = testCode;

    const pixelId = env.META_PIXEL_ID || DEFAULT_PIXEL_ID;
    const version = env.GRAPH_VERSION || DEFAULT_GRAPH_VERSION;
    const send = fetch(`https://graph.facebook.com/${version}/${pixelId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (debug) {
      // Vid felsökning: vänta på Meta och visa svaret (aldrig token)
      const res = await send;
      const metaBody = await res.json().catch(() => ({}));
      return json({ ok: res.ok, sent: true, test_event_code: payload.test_event_code || null, meta: metaBody }, 200, okOrigin);
    }

    ctx.waitUntil(
      send
        .then(async (res) => {
          if (!res.ok) console.log("Meta svarade", res.status, await res.text());
        })
        .catch((e) => console.log("Meta-fel", String(e)))
    );
    return new Response(null, { status: 204, headers: corsHeaders(okOrigin) });
  },
};
