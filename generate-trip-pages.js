// generate-trip-pages.js
const fs = require("fs");
const path = require("path");

const SUPABASE_URL = "https://squbdamovqaglvakktue.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_G1NySX2e4weo3SuKS57a-g_4aEjHddj";
const SITE_URL = "https://intercityprices.com.ng";
const OUTPUT_DIR = path.join(process.cwd(), "trips");

const PROVIDER_NAMES = {
  libmot: "Libra Motors",
  plateauriders: "Plateau Riders",
  benuelinks: "Benue Links",
  gigm: "GIGM",
  guo: "GUO Transport",
  abc: "ABC Transport",
  pmt: "Peace Mass Transit"
};

function formatProvider(raw) {
  const key = String(raw || "").trim().toLowerCase();
  if (PROVIDER_NAMES[key]) return PROVIDER_NAMES[key];
  return raw ? raw.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "Verified Operator";
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseRouteCities(routeStr) {
  const parts = String(routeStr || "").split(/\s+(?:to|-|→)\s+/i);
  const from = (parts[0] || "").trim();
  const to = (parts[1] || "").trim();
  return { from, to };
}

async function fetchSupabaseTrips() {
  const endpoint = `${SUPABASE_URL}/rest/v1/provider_trips?select=*&order=fare.asc`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`
    }
  });
  if (!res.ok) {
    throw new Error(`Supabase fetch failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

function buildTripPageHtml({ slug, from, to, trips, allRouteLinks }) {
  const canonicalUrl = `${SITE_URL}/trips/${slug}.html`;
  const vipUrl = `/intercitypricesvip.html?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const routeCompareUrl = `/route.html?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

  const validFares = trips.map(t => Number(t.fare)).filter(n => !isNaN(n) && n > 0);
  const minFare = validFares.length ? Math.min(...validFares) : null;
  const maxFare = validFares.length ? Math.max(...validFares) : null;
  const operators = [...new Set(trips.map(t => formatProvider(t.provider)))];
  const boardingParks = [...new Set(trips.map(t => t.boarding).filter(Boolean))];
  const departures = [...new Set(trips.map(t => t.departure).filter(Boolean))];

  const pageTitle = `${from} to ${to} by Road: Bus Fare & Live Schedules (2026)${minFare ? ` – From ₦${minFare.toLocaleString()}` : ""} | Intercity Prices`;
  const metaDesc = `Travelling from ${from} to ${to} by road? Compare live 2026 bus ticket prices${minFare ? ` starting at ₦${minFare.toLocaleString()}` : ""}, ${operators.slice(0, 3).join(", ")} departure times, and boarding parks.`;

  const scheduleRowsHtml = trips.map(trip => {
    const providerName = formatProvider(trip.provider);
    const fareText = trip.fare ? `₦${Number(trip.fare).toLocaleString()}` : "Check Park";
    const seats = typeof trip.available_seats === "number" ? trip.available_seats : null;
    const seatBadge = seats === null
      ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">Daily Trip</span>`
      : seats > 0
        ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800/50">${seats} seats left</span>`
        : `<span class="text-[11px] px-2.5 py-0.5 rounded-full bg-red-950 text-red-400 border border-red-800/50">Sold Out</span>`;

    const metaBits = [
      trip.date ? `Date: ${escapeHtml(trip.date)}` : "",
      trip.departure ? `Departure: ${escapeHtml(trip.departure)}` : "",
      trip.boarding ? `Park: ${escapeHtml(trip.boarding)}` : ""
    ].filter(Boolean);

    return `
      <div class="p-4 bg-slate-950/75 border border-slate-800 hover:border-vyra-500/40 rounded-xl transition-all">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <a href="/brand.html?name=${encodeURIComponent(providerName)}" class="text-white hover:text-vyra-400 font-bold text-sm sm:text-base transition-colors">
                ${escapeHtml(providerName)}
              </a>
              ${trip.coach ? `<span class="text-[10px] px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">${escapeHtml(trip.coach)}</span>` : ""}
            </div>
            ${metaBits.length ? `<p class="text-xs text-slate-400 mt-1.5">${metaBits.join(" &bull; ")}</p>` : ""}
          </div>
          <div class="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/80 flex-shrink-0">
            <span class="text-lg sm:text-xl font-black text-white">${fareText}</span>
            ${seatBadge}
          </div>
        </div>
      </div>
    `;
  }).join("");

  const relatedLinksHtml = allRouteLinks
    .filter(r => r.slug !== slug)
    .slice(0, 10)
    .map(r => `
      <a href="/trips/${r.slug}.html" class="flex items-center justify-between text-slate-300 hover:text-vyra-400 bg-slate-950/60 hover:bg-slate-800/70 border border-slate-800/70 p-2.5 rounded-xl transition-all">
        <span class="font-medium">${escapeHtml(r.from)} to ${escapeHtml(r.to)} by road</span>
        <span class="text-xs font-bold text-vyra-400">${r.minFare ? `From ₦${r.minFare.toLocaleString()}` : "View Fares →"}</span>
      </a>
    `).join("");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: `${from} to ${to} by Road`, item: canonicalUrl }
        ]
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: `How much is ${from} to ${to} by road in 2026?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: minFare
                ? `Tracked bus fares from ${from} to ${to} by road start from ₦${minFare.toLocaleString()}${maxFare && maxFare > minFare ? ` up to ₦${maxFare.toLocaleString()}` : ""} across ${operators.join(", ")}.`
                : `Fares from ${from} to ${to} by road vary by operator and vehicle class. Compare live schedules on Intercity Prices or ask in the VIP WhatsApp group.`
            }
          },
          {
            "@type": "Question",
            name: `Which transport companies travel from ${from} to ${to} by road?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: `Operators with tracked schedules on the ${from} to ${to} corridor include ${operators.join(", ")}.`
            }
          },
          {
            "@type": "Question",
            name: `Where do ${from} to ${to} buses board passengers?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: boardingParks.length
                ? `Verified boarding terminals in ${from} include ${boardingParks.join(", ")}.`
                : `Buses depart from official operator terminals in ${from}. Confirm exact park addresses via the VIP WhatsApp group before paying.`
            }
          }
        ]
      }
    ]
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>

<script>(function(s){s.dataset.zone='12434927',s.src='https://n6wxm.com/vignette.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))</script>


  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-PSC6DSRM"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
  </script>
  <script type="text/javascript">
    (function(c,l,a,r,i,t,y){
      c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
      t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
      y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "wd1uwi6qao");
  </script>

  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDesc)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${canonicalUrl}">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Intercity Prices">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(metaDesc)}">
  <meta property="og:image" content="https://i.ibb.co/ycsBvPZW/VyraLogo.png">
  <meta property="og:url" content="${canonicalUrl}">

  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <script>
    tailwind.config = {
      theme: {
        extend: {
          fontFamily: { sans: ['Inter', 'sans-serif'] },
          colors: {
            vyra: { 400: '#34d399', 500: '#1acd81', 600: '#10b981', 700: '#047857', 900: '#064e3b' }
          }
        }
      }
    }
  </script>
  <style>html, body { overflow-x: hidden; max-width: 100%; }</style>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body class="bg-slate-950 text-slate-300 font-sans antialiased min-h-screen flex flex-col selection:bg-vyra-500/20 selection:text-vyra-400">

  <!-- Navbar -->
  <nav class="border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md fixed w-full z-50 top-0">
    <div class="max-w-5xl mx-auto px-4 h-16 flex justify-between items-center gap-3">
      <a href="/" class="flex items-center gap-2 text-white font-extrabold text-lg sm:text-xl tracking-tight">
        <span class="w-2.5 h-2.5 rounded-full bg-vyra-500"></span>
        <span>Intercity<span class="text-vyra-500">Prices</span></span>
      </a>
      <div class="flex items-center gap-3 text-sm">
        <a href="${vipUrl}" class="inline-flex items-center gap-1.5 text-vyra-400 hover:text-vyra-300 font-semibold transition-colors">
          <span class="w-1.5 h-1.5 rounded-full bg-vyra-400 animate-pulse"></span>
          VIP Group
        </a>
        <a href="/" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 hover:border-vyra-500/50 hover:text-white transition-all">
          Search All Routes
        </a>
      </div>
    </div>
  </nav>

  <main class="pt-24 sm:pt-28 pb-20 px-4 max-w-5xl mx-auto w-full flex-1">
    <article class="space-y-8">

      <!-- Breadcrumb -->
      <nav aria-label="Breadcrumb" class="flex items-center justify-center gap-2 text-xs text-slate-500 flex-wrap">
        <a href="/" class="hover:text-slate-300 transition-colors">Home</a>
        <span>/</span>
        <a href="${routeCompareUrl}" class="hover:text-slate-300 transition-colors">Route Directory</a>
        <span>/</span>
        <span class="text-slate-300 font-medium">${escapeHtml(from)} to ${escapeHtml(to)} by Road</span>
      </nav>

      <!-- Hero Header -->
      <header class="bg-gradient-to-b from-slate-900 to-slate-900/40 border border-slate-800 rounded-3xl p-6 sm:p-10 text-center shadow-2xl">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-vyra-500/10 border border-vyra-500/20 text-vyra-400 text-xs font-bold mb-4">
          <span class="w-1.5 h-1.5 rounded-full bg-vyra-500"></span>
          <span>Live 2026 Corridor Schedule</span>
        </div>

        <h1 class="text-2xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight mb-3">
          ${escapeHtml(from)} to ${escapeHtml(to)} by Road: Bus Fare &amp; Schedules (2026)
        </h1>
        <p class="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto mb-6 leading-relaxed">
          Compare verified operator ticket prices, departure times, and motor park boarding points when travelling from <strong class="text-white">${escapeHtml(from)}</strong> to <strong class="text-white">${escapeHtml(to)}</strong> by road.
        </p>

        <!-- 3-Stat Quick Bar -->
        <div class="grid grid-cols-3 gap-3 max-w-xl mx-auto pt-5 border-t border-slate-800/80">
          <div class="bg-slate-950/60 rounded-2xl p-3 border border-slate-800/70">
            <div class="text-[11px] uppercase tracking-wider text-slate-500">Lowest Fare</div>
            <div class="text-base sm:text-xl font-extrabold text-vyra-400 mt-0.5">${minFare ? `₦${minFare.toLocaleString()}` : "Live"}</div>
          </div>
          <div class="bg-slate-950/60 rounded-2xl p-3 border border-slate-800/70">
            <div class="text-[11px] uppercase tracking-wider text-slate-500">Schedules</div>
            <div class="text-base sm:text-xl font-extrabold text-white mt-0.5">${trips.length} Trip${trips.length === 1 ? "" : "s"}</div>
          </div>
          <div class="bg-slate-950/60 rounded-2xl p-3 border border-slate-800/70">
            <div class="text-[11px] uppercase tracking-wider text-slate-500">Departure</div>
            <div class="text-base sm:text-xl font-extrabold text-slate-200 mt-0.5">${departures[0] ? escapeHtml(departures[0]) : "6:00 AM"}</div>
          </div>
        </div>
      </header>

      <div class="grid lg:grid-cols-3 gap-6 sm:gap-8">

        <!-- Left 2 Columns: Live Schedules + Route Guide + FAQs -->
        <div class="lg:col-span-2 space-y-6">

          <!-- Live Operator Schedules -->
          <section class="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
              <h2 class="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span class="bg-vyra-500 text-slate-950 text-xs px-2.5 py-0.5 rounded-full font-extrabold">${trips.length}</span>
                <span>Available ${escapeHtml(from)} &rarr; ${escapeHtml(to)} Buses</span>
              </h2>
              <a href="/" class="text-xs text-vyra-400 hover:underline font-medium">Search another route &rarr;</a>
            </div>

            <div class="space-y-3">
              ${scheduleRowsHtml}
            </div>

            <div class="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span class="text-slate-400">Need more companies on this corridor?</span>
              <div class="flex items-center gap-3">
                <a href="${routeCompareUrl}" class="text-vyra-400 hover:underline font-semibold">Full Route Directory</a>
                <a href="/" class="text-slate-300 hover:text-white underline">Home Search</a>
              </div>
            </div>
          </section>

          <!-- Route Travel Overview -->
          <section class="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 class="text-lg font-bold text-white">${escapeHtml(from)} to ${escapeHtml(to)} by Road Travel Guide</h2>
            <p class="text-sm sm:text-base text-slate-300 leading-relaxed">
              Travelling by road from <strong class="text-white">${escapeHtml(from)}</strong> to <strong class="text-white">${escapeHtml(to)}</strong>? Current verified bus fares start from
              <strong class="text-vyra-400">${minFare ? `₦${minFare.toLocaleString()}` : "competitive daily rates"}</strong> across
              <strong class="text-white">${escapeHtml(operators.join(", "))}</strong>.
              ${boardingParks.length ? `Passengers typically board at <strong class="text-white">${escapeHtml(boardingParks.join(", "))}</strong>.` : `Arrive at your chosen operator's terminal at least 45 minutes before departure to secure front-row or middle seats.`}
            </p>
            <p class="text-sm text-slate-400 leading-relaxed">
              Morning counter prices at Nigerian motor parks can shift based on passenger demand and weekend traffic. Always confirm live loading status before transferring money to any agent.
            </p>
          </section>

          <!-- Route FAQs -->
          <section class="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
            <h2 class="text-lg font-bold text-white mb-4">Frequently Asked Questions</h2>
            <div class="space-y-3.5 text-sm">
              <div class="border-b border-slate-800 pb-3.5">
                <h3 class="text-white font-semibold text-xs sm:text-sm mb-1">How much is ${escapeHtml(from)} to ${escapeHtml(to)} by road today?</h3>
                <p class="text-slate-400 text-xs leading-relaxed">
                  ${minFare
                    ? `Current tracked fares from ${escapeHtml(from)} to ${escapeHtml(to)} by road start at ₦${minFare.toLocaleString()}${maxFare && maxFare > minFare ? ` and go up to ₦${maxFare.toLocaleString()}` : ""} depending on bus type and operator.`
                    : `Prices vary by operator and departure park. Join the VIP WhatsApp group for real-time morning counter updates.`}
                </p>
              </div>
              <div>
                <h3 class="text-white font-semibold text-xs sm:text-sm mb-1">How can I confirm if ${escapeHtml(from)} to ${escapeHtml(to)} buses are currently loading?</h3>
                <p class="text-slate-400 text-xs leading-relaxed">
                  Ask active commuters and verified park contacts inside our <a href="${vipUrl}" class="text-vyra-400 underline">Intercity Prices VIP WhatsApp Group</a> for instant park updates before leaving home.
                </p>
              </div>
            </div>
          </section>
        </div>

        <!-- Right Column: VIP Lead Card + Related Routes -->
        <div class="space-y-6">

          <!-- High-Intent VIP Group Funnel Card -->
          <section class="bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/50 border border-vyra-500/40 rounded-2xl p-5 sm:p-6 shadow-xl">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-vyra-500/15 border border-vyra-500/30 text-vyra-400 text-[11px] font-bold mb-3">
              <span class="w-1.5 h-1.5 rounded-full bg-vyra-400 animate-ping"></span>
              82+ Smart Travellers Inside
            </div>

            <h3 class="text-lg font-extrabold text-white leading-snug mb-2">
              Taking ${escapeHtml(from)} to ${escapeHtml(to)} by road? Confirm live park prices first.
            </h3>
            <p class="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
              Avoid fake agents and surprise morning price hikes. Ask commuters and verified contacts in our VIP WhatsApp group before heading to the park.
            </p>

            <div class="space-y-1.5 text-xs text-slate-300 mb-5">
              <div class="flex items-center gap-2"><span class="text-vyra-400 font-bold">✓</span> Live ${escapeHtml(from)} &rarr; ${escapeHtml(to)} fare checks</div>
              <div class="flex items-center gap-2"><span class="text-vyra-400 font-bold">✓</span> Exact boarding park directions</div>
              <div class="flex items-center gap-2"><span class="text-vyra-400 font-bold">✓</span> Road &amp; checkpoint safety alerts</div>
            </div>

            <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-4 text-center">
              <div class="text-[11px] text-slate-400">One-time access &bull; Instant Paystack entry</div>
              <div class="text-2xl font-black text-white my-1">₦1,000 <span class="text-xs font-semibold text-vyra-400">one-time</span></div>
              <a href="${vipUrl}" class="mt-2 block w-full py-2.5 px-4 bg-vyra-500 hover:bg-vyra-400 text-slate-950 font-extrabold text-xs sm:text-sm rounded-xl transition-all active:scale-95">
                Join VIP Group Now &rarr;
              </a>
            </div>
          </section>

          <!-- More Tracked Routes -->
          <section class="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 sm:p-6">
            <h3 class="text-white font-bold mb-3">More Tracked Bus Routes</h3>
            <div class="flex flex-col gap-2 text-xs sm:text-sm">
              ${relatedLinksHtml}
            </div>
            <a href="/" class="mt-4 block text-center py-2.5 px-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-vyra-500/40 text-xs font-semibold text-slate-300 hover:text-white transition-colors">
              &larr; Back to Main Fare Search
            </a>
          </section>

        </div>
      </div>
    </article>
  </main>

  <footer class="mt-auto py-8 text-center text-slate-500 text-xs border-t border-slate-900">
    &copy; 2026 Intercity Prices by Vyra Technologies &middot;
    <a href="/" class="hover:text-vyra-400">Home Search</a> &middot;
    <a href="/cities.html" class="hover:text-vyra-400">Explore Cities</a> &middot;
    <a href="${vipUrl}" class="hover:text-vyra-400">VIP Group</a>
  </footer>
</body>
</html>`;
}

function updateSitemap(routeEntries) {
  const sitemapPath = path.join(process.cwd(), "sitemap.xml");
  const today = new Date().toISOString().split("T")[0];

  const tripUrlsXml = routeEntries.map(r => `  <url>
    <loc>${SITE_URL}/trips/${r.slug}.html</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`).join("\n");

  if (!fs.existsSync(sitemapPath)) {
    const freshSitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${tripUrlsXml}\n</urlset>\n`;
    fs.writeFileSync(sitemapPath, freshSitemap, "utf8");
    return;
  }

  let xml = fs.readFileSync(sitemapPath, "utf8");
  xml = xml.replace(/\s*<url>\s*<loc>https:\/\/intercityprices\.com\.ng\/trips\/[^<]+<\/loc>[\s\S]*?<\/url>/g, "");
  xml = xml.replace("</urlset>", `${tripUrlsXml}\n</urlset>`);
  fs.writeFileSync(sitemapPath, xml, "utf8");
}

async function main() {
  const trips = await fetchSupabaseTrips();
  if (!Array.isArray(trips) || trips.length === 0) {
    console.log("No trips found in Supabase provider_trips.");
    return;
  }

  const grouped = new Map();
  for (const trip of trips) {
    const { from, to } = parseRouteCities(trip.route);
    if (!from || !to) continue;
    const slug = `${slugify(from)}-to-${slugify(to)}-by-road`;
    if (!grouped.has(slug)) {
      grouped.set(slug, { slug, from, to, trips: [] });
    }
    grouped.get(slug).trips.push(trip);
  }

  const allRouteLinks = Array.from(grouped.values()).map(group => {
    const fares = group.trips.map(t => Number(t.fare)).filter(n => !isNaN(n) && n > 0);
    return {
      slug: group.slug,
      from: group.from,
      to: group.to,
      minFare: fares.length ? Math.min(...fares) : null
    };
  });

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  for (const group of grouped.values()) {
    const html = buildTripPageHtml({ ...group, allRouteLinks });
    fs.writeFileSync(path.join(OUTPUT_DIR, `${group.slug}.html`), html, "utf8");
  }

  updateSitemap(allRouteLinks);
  console.log(`Generated ${grouped.size} SEO trip pages in /trips/ and updated sitemap.xml.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
