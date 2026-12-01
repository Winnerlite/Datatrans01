// crawler.js — Unified Search Index Builder for IntercityPrices
// Run manually via `node crawler.js` or automatically via GitHub Actions

const fs = require("fs");
const path = require("path");
const RANKING = require("./ranking.js");

const SOURCES = {
  NGR_URL: "https://raw.githubusercontent.com/Winnerlite/Datatrans01/refs/heads/main/ngr.json",
  NCR_URL: "https://raw.githubusercontent.com/Winnerlite/Datatrans01/refs/heads/main/NCR.json",
  POSTS_URL: "https://raw.githubusercontent.com/Winnerlite/Datatrans01/refs/heads/main/post.json",
  SUPABASE_URL: process.env.SUPABASE_URL || "https://squbdamovqaglvakktue.supabase.co",
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || "sb_publishable_G1NySX2e4weo3SuKS57a-g_4aEjHddj"
};

const OUTPUT_FILE = path.join(__dirname, "search-index.json");
const ADS_FILE = path.join(__dirname, "advertisers.json");

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRoutePair(routeStr) {
  if (!routeStr || typeof routeStr !== "string") return { from: "", to: "" };
  const cleaned = routeStr.replace(/_/g, " ").trim();
  const parts = cleaned.split(/\s*(?:->|→|–|—|-|\bto\b)\s*/i).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return { from: RANKING.normalizeCity(cleaned), to: "" };
  return {
    from: RANKING.normalizeCity(parts[0]),
    to: RANKING.normalizeCity(parts[parts.length - 1])
  };
}

function uniqueTokens(arr) {
  const set = new Set();
  arr.forEach(item => {
    if (!item) return;
    String(item)
      .toLowerCase()
      .split(/[\s,;|/()\-]+/)
      .forEach(tok => {
        if (tok.length >= 2) set.add(tok);
      });
  });
  return [...set];
}

async function fetchJsonSafe(url, headers = {}, label = url) {
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) {
      console.warn(`[WARN] Failed to fetch ${label}: HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[WARN] Error fetching ${label}: ${err.message}`);
    return null;
  }
}

async function runCrawler() {
  console.log("🚀 Starting IntercityPrices Search Crawler...");

  const [ngrData, ncrData, postsData, supabaseTrips] = await Promise.all([
    fetchJsonSafe(SOURCES.NGR_URL, {}, "ngr.json"),
    fetchJsonSafe(SOURCES.NCR_URL, {}, "NCR.json"),
    fetchJsonSafe(SOURCES.POSTS_URL, {}, "post.json"),
    fetchJsonSafe(
      `${SOURCES.SUPABASE_URL}/rest/v1/provider_trips?select=*`,
      {
        apikey: SOURCES.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SOURCES.SUPABASE_ANON_KEY}`
      },
      "Supabase provider_trips"
    )
  ]);

  let adsData = [];
  if (fs.existsSync(ADS_FILE)) {
    try {
      adsData = JSON.parse(fs.readFileSync(ADS_FILE, "utf8"));
    } catch (e) {
      console.warn("[WARN] Could not parse advertisers.json:", e.message);
    }
  }

  const documents = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  /* ---------------------------------------------------------
     1. INDEX SPONSORED ADVERTISERS (advertisers.json)
  --------------------------------------------------------- */
  if (Array.isArray(adsData)) {
    adsData.forEach(ad => {
      if (!ad || ad.active === false) return;
      if (ad.expiresAt && ad.expiresAt < todayIso) return;

      const targetRoutes = Array.isArray(ad.targetRoutes)
        ? ad.targetRoutes.map(r => ({
            from: RANKING.normalizeCity(r.from),
            to: RANKING.normalizeCity(r.to)
          }))
        : [];

      const targetCities = Array.isArray(ad.targetCities)
        ? ad.targetCities.map(c => RANKING.normalizeCity(c))
        : [];

      documents.push({
        id: ad.id || `ad-${slugify(ad.sponsorName)}`,
        type: "sponsored_ad",
        isSponsored: true,
        title: ad.headline || ad.sponsorName,
        subtitle: ad.sponsorName,
        snippet: ad.description || "",
        badge: ad.badge || "Sponsored",
        priceMin: Number(ad.promoFare) || null,
        url: ad.ctaUrl || "/intercitypricesvip.html",
        ctaLabel: ad.ctaLabel || "Book Now",
        targetRoutes,
        targetCities,
        keywords: uniqueTokens([
          ad.sponsorName,
          ad.headline,
          ...targetCities,
          ...targetRoutes.flatMap(r => [r.from, r.to])
        ]),
        baseWeight: RANKING.baseWeights.sponsored_ad + (Number(ad.priority) || 0)
      });
    });
  }

  /* ---------------------------------------------------------
     2. INDEX LIVE TRIPS FROM SUPABASE (provider_trips)
  --------------------------------------------------------- */
  const seenLiveKeys = new Set();
  if (Array.isArray(supabaseTrips)) {
    supabaseTrips.forEach((trip, idx) => {
      if (!trip) return;
      const providerRaw = trip.provider || trip.company || "Verified Operator";
      const { from, to } = parseRoutePair(trip.route || "");
      const fare = Number(String(trip.fare || "0").replace(/[^0-9.]/g, "")) || 0;
      const dedupeKey = `${providerRaw.toLowerCase()}|${from}|${to}|${trip.date || ""}|${trip.departure || ""}`;
      if (seenLiveKeys.has(dedupeKey)) return;
      seenLiveKeys.add(dedupeKey);

      const openSeats = trip.available_seats !== undefined && trip.available_seats !== null
        ? Number(trip.available_seats)
        : null;

      documents.push({
        id: `live-${slugify(providerRaw)}-${slugify(from)}-${slugify(to)}-${idx}`,
        type: "live_trip",
        title: from && to ? `${from} to ${to} — ${providerRaw}` : `${trip.route || providerRaw} (${providerRaw})`,
        subtitle: `${trip.date || "Today"} • ${trip.departure || "Morning"} • ${trip.coach || "Standard Coach"}`,
        snippet: trip.boarding
          ? `Boarding at ${trip.boarding}${openSeats !== null ? ` • ${openSeats} seat(s) open` : ""}`
          : `Live online schedule from ${providerRaw}`,
        badge: fare > 0 ? `₦${fare.toLocaleString()} • Live` : "Live Schedule",
        from,
        to,
        company: providerRaw,
        priceMin: fare || null,
        openSeats,
        url: `/booking.html?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&operator=${encodeURIComponent(slugify(providerRaw))}`,
        keywords: uniqueTokens([
          from,
          to,
          providerRaw,
          trip.boarding,
          trip.coach,
          ...(RANKING.getCityKeywords(from)),
          ...(RANKING.getCityKeywords(to))
        ]),
        baseWeight: RANKING.baseWeights.live_trip
      });
    });
  }

  /* ---------------------------------------------------------
     3. INDEX NGR.JSON (Companies, Terminals & Route Prices)
  --------------------------------------------------------- */
  const corridorMap = new Map(); // Aggregates multi-operator fares per corridor

  if (ngrData && typeof ngrData === "object") {
    const companies = ngrData.transportCompanies || {};

    Object.entries(companies).forEach(([companyKey, comp]) => {
      if (!comp || typeof comp !== "object") return;
      const compId = comp.id || slugify(companyKey);
      const compName = comp.name || companyKey;
      const shortName = companyKey;
      const aliases = RANKING.companyAliases[compId] || [shortName.toLowerCase()];
      const normalizedStates = Array.isArray(comp.states)
        ? [...new Set(comp.states.map(s => RANKING.normalizeCity(s)).filter(Boolean))]
        : [];
      const basePrice = Number(comp.basePrice) || null;
      const attrs = Array.isArray(comp.serviceAttributes) ? comp.serviceAttributes : [];

      // 3A. Operator Profile Document
      documents.push({
        id: `op-${compId}`,
        type: "operator",
        title: `${compName} — Price List, Terminals & Contacts (2026)`,
        subtitle: `Operates across ${normalizedStates.length} states: ${normalizedStates.slice(0, 6).join(", ")}${normalizedStates.length > 6 ? "..." : ""}`,
        snippet: `${attrs.length ? attrs.join(" • ") + ". " : ""}View ${shortName} terminal addresses, phone numbers, and interstate routes.`,
        badge: basePrice ? `From ₦${basePrice.toLocaleString()}` : `${normalizedStates.length} States`,
        company: shortName,
        states: normalizedStates,
        image: comp.image || "",
        priceMin: basePrice,
        url: `/brand.html?name=${encodeURIComponent(shortName)}`,
        keywords: uniqueTokens([
          shortName,
          compName,
          ...aliases,
          ...normalizedStates,
          ...attrs
        ]),
        baseWeight: RANKING.baseWeights.operator
      });

      // 3B. Individual Terminal Documents (for "GIGM Utako phone" or "Jibowu park")
      if (comp.terminals && typeof comp.terminals === "object") {
        Object.entries(comp.terminals).forEach(([rawState, termList]) => {
          if (!Array.isArray(termList)) return;
          const city = RANKING.normalizeCity(rawState);

          termList.forEach((term, tIdx) => {
            if (!term || !term.name) return;
            documents.push({
              id: `term-${compId}-${slugify(city)}-${tIdx}`,
              type: "terminal",
              title: `${shortName} — ${term.name} (${city})`,
              subtitle: term.address || city,
              snippet: term.phone
                ? `Terminal Phone: ${term.phone} • Address: ${term.address || city}`
                : `Verified ${shortName} boarding terminal in ${city}.`,
              badge: `Park & Phone • ${city}`,
              company: shortName,
              from: city,
              phone: term.phone || "",
              url: `/brand.html?name=${encodeURIComponent(shortName)}`,
              keywords: uniqueTokens([
                shortName,
                compName,
                ...aliases,
                city,
                term.name,
                term.address,
                "park",
                "terminal",
                "address",
                "phone",
                ...(RANKING.getCityKeywords(city))
              ]),
              baseWeight: RANKING.baseWeights.terminal
            });
          });
        });
      }
    });

    // 3C. Route Prices from ngr.json (if present in ngrData.routePrices)
    if (ngrData.routePrices && typeof ngrData.routePrices === "object") {
      Object.entries(ngrData.routePrices).forEach(([routeKey, opsObj]) => {
        const { from, to } = parseRoutePair(routeKey);
        if (!from || !to || !opsObj || typeof opsObj !== "object") return;

        const offers = [];
        Object.entries(opsObj).forEach(([opName, val]) => {
          const fare = typeof val === "object"
            ? Number(val.price || val.fare || val.minPrice || 0)
            : Number(String(val).replace(/[^0-9.]/g, ""));
          if (fare > 0) offers.push({ company: opName, fare });
        });

        if (offers.length > 0) {
          offers.sort((a, b) => a.fare - b.fare);
          corridorMap.set(`${from}->${to}`, { from, to, offers });
        }
      });
    }
  }

  // Convert aggregated corridors into master route comparison documents
  corridorMap.forEach(({ from, to, offers }) => {
    const minFare = offers[0].fare;
    const maxFare = offers[offers.length - 1].fare;
    const opNames = offers.map(o => o.company);

    documents.push({
      id: `route-${slugify(from)}-to-${slugify(to)}`,
      type: "route_corridor",
      title: `${from} to ${to} Bus Fares & Operators (2026)`,
      subtitle: `Compare ${offers.length} operator${offers.length > 1 ? "s" : ""}: ${opNames.slice(0, 4).join(", ")}`,
      snippet: `Current ${from} to ${to} bus prices range from ₦${minFare.toLocaleString()} to ₦${maxFare.toLocaleString()}. Compare terminals & departure parks.`,
      badge: `From ₦${minFare.toLocaleString()}`,
      from,
      to,
      priceMin: minFare,
      priceMax: maxFare,
      operators: offers,
      url: `/route.html?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      keywords: uniqueTokens([
        from,
        to,
        `${from} to ${to}`,
        ...opNames,
        ...(RANKING.getCityKeywords(from)),
        ...(RANKING.getCityKeywords(to))
      ]),
      baseWeight: RANKING.baseWeights.route_corridor
    });
  });

  /* ---------------------------------------------------------
     4. INDEX NCR.JSON (City Safety, Connectivity & Living Intel)
  --------------------------------------------------------- */
  if (ncrData && Array.isArray(ncrData.cities)) {
    ncrData.cities.forEach(c => {
      if (!c || !c.name) return;
      const city = RANKING.normalizeCity(c.name);
      const st = c.stats || {};

      documents.push({
        id: `city-${slugify(city)}`,
        type: "city_intel",
        title: `${city} Travel, Safety & Transport Guide (Rank #${c.rank || "-"})`,
        subtitle: `Intercity Connectivity: ${st.intercityConnect || "-"}/100 • Safe for Women: ${st.safeForWomen || "-"} • Local Commute: ${st.commutingPrice || "-"}`,
        snippet: `Explore ${city} terminals, bus operators, road connectivity (${st.roadConnectivity || "-"}/100), internet (${st.internetSpeed || "-"}), and cost of living.`,
        badge: `City Index #${c.rank || "-"}`,
        from: city,
        region: c.region || "",
        stats: {
          safeForWomen: st.safeForWomen || null,
          intercityConnect: st.intercityConnect || null,
          roadConnectivity: st.roadConnectivity || null,
          commutingPrice: st.commutingPrice || null
        },
        url: `/location.html?name=${encodeURIComponent(city)}`,
        keywords: uniqueTokens([
          city,
          c.name,
          c.region,
          "safety",
          "safe",
          "terminals",
          "commuting",
          ...(RANKING.getCityKeywords(city))
        ]),
        baseWeight: RANKING.baseWeights.city_intel
      });
    });
  }

  /* ---------------------------------------------------------
     5. INDEX BLOG POSTS (post.json)
  --------------------------------------------------------- */
  if (Array.isArray(postsData)) {
    const knownCities = Object.keys(RANKING.cityAliases);

    postsData.forEach(post => {
      if (!post || !post.slug || !post.title) return;
      const plainText = stripHtml(post.content);
      const searchBlob = `${post.title} ${post.excerpt || ""} ${plainText.slice(0, 1200)}`.toLowerCase();

      // Auto-detect mentioned cities in the blog post
      const mentionedCities = knownCities.filter(city =>
        RANKING.getCityKeywords(city).some(alias => searchBlob.includes(alias))
      );

      documents.push({
        id: `blog-${post.slug}`,
        type: "blog_post",
        title: post.title,
        subtitle: `Travel Review & Guide • ${post.date || "2026"}`,
        snippet: post.excerpt || plainText.slice(0, 160) + "...",
        badge: "Road Review & Guide",
        image: post.image || "",
        mentionedCities,
        url: `/blog/read.html?post=${encodeURIComponent(post.slug)}`,
        keywords: uniqueTokens([
          post.title,
          post.excerpt,
          ...mentionedCities
        ]),
        baseWeight: RANKING.baseWeights.blog_post
      });
    });
  }

  /* ---------------------------------------------------------
     6. WRITE COMPACT SEARCH INDEX
  --------------------------------------------------------- */
  const payload = {
    meta: {
      generatedAt: new Date().toISOString(),
      totalDocuments: documents.length,
      counts: {
        sponsored_ad: documents.filter(d => d.type === "sponsored_ad").length,
        live_trip: documents.filter(d => d.type === "live_trip").length,
        route_corridor: documents.filter(d => d.type === "route_corridor").length,
        operator: documents.filter(d => d.type === "operator").length,
        terminal: documents.filter(d => d.type === "terminal").length,
        city_intel: documents.filter(d => d.type === "city_intel").length,
        blog_post: documents.filter(d => d.type === "blog_post").length
      }
    },
    ranking: RANKING,
    documents
  };

  // Minified JSON keeps download size tiny on Nigerian 3G/4G networks
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(payload), "utf8");
  const sizeKb = (Buffer.byteLength(JSON.stringify(payload), "utf8") / 1024).toFixed(1);

  console.log(`✅ Built ${OUTPUT_FILE} (${sizeKb} KB) with ${documents.length} searchable records:`);
  console.table(payload.meta.counts);
}

runCrawler();
