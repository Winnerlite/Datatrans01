// generate-city-pages.js
const fs = require("fs");
const path = require("path");

const NCR_URL = "https://raw.githubusercontent.com/Winnerlite/Datatrans01/refs/heads/main/NCR.json";
const NGR_URL = "https://raw.githubusercontent.com/Winnerlite/Datatrans01/refs/heads/main/ngr.json";
const SITE_URL = "https://intercityprices.com.ng";
const OUT_DIR = path.join(process.cwd(), "cities");

const REGION_NAMES = {
  SW: "South-West",
  NC: "North-Central",
  SS: "South-South",
  SE: "South-East",
  NW: "North-West",
  NE: "North-East"
};

const RANKING_VIEWS = [
  {
    file: "index.html",
    pill: "All 36 Cities",
    title: "Nigeria City Index (2026): Safety, Jobs, Cost of Living & Bus Access",
    h1: "Nigeria City Index: All 36 Cities Ranked (2026)",
    description: "Compare all 36 Nigerian cities by safety, crime rate, entrepreneurship, remote work, internet speed, power, daily commute cost, and intercity bus access.",
    sortFn: (a, b) => a.rank - b.rank
  },
  {
    file: "safest-cities-in-nigeria.html",
    pill: "Safest Cities",
    title: "Safest Cities in Nigeria (2026 Crime & Safety Index) | Intercity Prices",
    h1: "Safest Cities in Nigeria (2026 Index)",
    description: "2026 ranking of the safest cities in Nigeria sorted by lowest crime rate, low violence, women's safety, and road connectivity.",
    sortFn: (a, b) => (a.stats.crimeRate + a.stats.violence) - (b.stats.crimeRate + b.stats.violence)
  },
  {
    file: "best-cities-for-hustlers-in-nigeria.html",
    pill: "Best for Hustlers",
    title: "Best Cities for Hustlers & Entrepreneurs in Nigeria (2026) | Intercity Prices",
    h1: "Best Cities for Hustlers & Business in Nigeria (2026)",
    description: "Top Nigerian cities for street-level trade, startups, SMEs, and entrepreneurship ranked by economic energy and local jobs.",
    sortFn: (a, b) => (b.stats.hustlers + b.stats.entrepreneurship) - (a.stats.hustlers + a.stats.entrepreneurship)
  },
  {
    file: "best-cities-for-remote-workers-in-nigeria.html",
    pill: "Remote Work & Wi-Fi",
    title: "Best Cities for Remote Workers in Nigeria (2026 Wi-Fi & Power Index)",
    h1: "Best Cities for Remote Workers in Nigeria (2026)",
    description: "Compare Nigerian cities for freelancers and remote workers by internet speed, power reliability, safety, and coworking readiness.",
    sortFn: (a, b) => (b.stats.remoteWorkers + b.stats.power) - (a.stats.remoteWorkers + a.stats.power)
  },
  {
    file: "safe-cities-for-women-in-nigeria.html",
    pill: "Safe for Women",
    title: "Safest Cities for Women in Nigeria (2026 Safety & Travel Index)",
    h1: "Safest Cities for Women in Nigeria (2026)",
    description: "Nigerian cities rated highest for women's day and night safety, low crime index, and reliable public transport.",
    filterFn: (c) => c.stats.safeForWomen === "High" || c.stats.safeForWomen === "Moderate",
    sortFn: (a, b) => {
      const weight = { High: 2, Moderate: 1, Low: 0 };
      return (weight[b.stats.safeForWomen] - weight[a.stats.safeForWomen]) || (a.stats.crimeRate - b.stats.crimeRate);
    }
  },
  {
    file: "cheapest-cities-to-live-in-nigeria.html",
    pill: "Lowest Cost of Living",
    title: "Cheapest Cities to Live in Nigeria (2026 Rent & Commute Index)",
    h1: "Most Affordable Cities to Live in Nigeria (2026)",
    description: "Find affordable Nigerian cities ranked by housing affordability, low price of goods, and cheap daily commuting.",
    sortFn: (a, b) => {
      const hWeight = { High: 3, Moderate: 2, Low: 1 };
      const pWeight = { Low: 3, Moderate: 2, High: 1 };
      const scoreA = (hWeight[a.stats.housing] || 0) + (pWeight[a.stats.priceOfGoods] || 0);
      const scoreB = (hWeight[b.stats.housing] || 0) + (pWeight[b.stats.priceOfGoods] || 0);
      return scoreB - scoreA || parseNaira(a.stats.commutingPrice) - parseNaira(b.stats.commutingPrice);
    }
  },
  {
    file: "best-cities-for-jobs-in-nigeria.html",
    pill: "Local Jobs",
    title: "Best Cities for Jobs & Employment in Nigeria (2026) | Intercity Prices",
    h1: "Best Cities for Jobs & Career Growth in Nigeria (2026)",
    description: "Compare Nigerian cities with the strongest formal and informal job markets, business growth, and daily transport costs.",
    sortFn: (a, b) => b.stats.localJobs - a.stats.localJobs
  },
  {
    file: "cities-with-best-power-and-internet-in-nigeria.html",
    pill: "Best Power & Internet",
    title: "Nigerian Cities With the Best Power Supply & Internet Speed (2026)",
    h1: "Nigerian Cities With Best Power & Internet Speed (2026)",
    description: "Compare electricity grid reliability, average broadband/mobile speeds, and dominant ISPs (MTN vs Airtel) across 36 Nigerian cities.",
    sortFn: (a, b) => b.stats.power - a.stats.power || parseMbps(b.stats.internetSpeed) - parseMbps(a.stats.internetSpeed)
  }
];

function normalizeCityName(rawName) {
  if (!rawName) return "";
  return rawName.trim().toLowerCase() === "kastina" ? "Katsina" : rawName.trim();
}

function slugify(str) {
  return String(str || "")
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

function parseNaira(val) {
  return Number(String(val || "0").replace(/[^0-9.]/g, "")) || 999999;
}

function parseMbps(val) {
  return Number(String(val || "0").replace(/[^0-9.]/g, "")) || 0;
}

function pillBadgeHtml(val, inverted = false) {
  const v = String(val || "Moderate");
  const isGood = inverted ? v === "Low" : v === "High";
  const isBad = inverted ? v === "High" : v === "Low";
  const cls = isGood
    ? "bg-emerald-950 text-emerald-400 border-emerald-800/50"
    : isBad
      ? "bg-red-950/80 text-red-400 border-red-800/50"
      : "bg-amber-950/70 text-amber-300 border-amber-800/50";
  return `<span class="px-2 py-0.5 rounded text-[11px] font-semibold border ${cls}">${escapeHtml(v)}</span>`;
}

function scoreColor(val, inverted = false) {
  const n = Number(val) || 0;
  if (inverted) {
    if (n <= 35) return { bar: "bg-vyra-500", text: "text-vyra-400" };
    if (n <= 55) return { bar: "bg-amber-400", text: "text-amber-400" };
    return { bar: "bg-red-500", text: "text-red-400" };
  }
  if (n >= 70) return { bar: "bg-vyra-500", text: "text-vyra-400" };
  if (n >= 50) return { bar: "bg-amber-400", text: "text-amber-400" };
  return { bar: "bg-red-500", text: "text-red-400" };
}

function sharedHead({ title, description, canonicalUrl, jsonLd }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>

<script>(function(s){s.dataset.zone='12434914',s.src='https://nap5k.com/tag.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))</script>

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
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${canonicalUrl}">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Intercity Prices">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="https://i.ibb.co/ycsBvPZW/VyraLogo.png">
  <meta property="og:url" content="${canonicalUrl}">

  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
  <script>
    tailwind.config = {
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'sans-serif'],
            mono: ['JetBrains Mono', 'monospace']
          },
          colors: {
            vyra: { 400: '#34d399', 500: '#1acd81', 600: '#10b981', 900: '#064e3b' }
          }
        }
      }
    }
  </script>
  <style>
    html, body { overflow-x: hidden; max-width: 100%; }
    .no-scrollbar::-webkit-scrollbar { display: none; }
    .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  </style>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>`;
}

function sharedNavbar(vipHref = "/intercitypricesvip.html") {
  return `
  <nav class="border-b border-slate-800/90 bg-slate-950/95 backdrop-blur sticky top-0 z-50">
    <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
      <div class="flex items-center gap-4">
        <a href="/" class="flex items-center gap-2 text-white font-extrabold text-base sm:text-lg tracking-tight">
          <span class="w-2.5 h-2.5 rounded-full bg-vyra-500"></span>
          <span>Intercity<span class="text-vyra-500">Prices</span></span>
        </a>
        <a href="/cities/" class="hidden md:inline-block text-xs text-slate-400 hover:text-white border-l border-slate-800 pl-4">
          Nigeria City Index (36 Cities)
        </a>
      </div>
      <div class="flex items-center gap-2 text-xs">
        <a href="${vipHref}" class="px-3 py-1.5 rounded-lg bg-vyra-500 text-slate-950 font-extrabold hover:bg-vyra-400 transition-colors">
          VIP Park Alerts &rarr;
        </a>
        <a href="/" class="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 hover:border-slate-700 font-medium">
          Bus Fares
        </a>
      </div>
    </div>
  </nav>`;
}

function renderRankingMatrixPage(view, cities, meta) {
  const canonicalUrl = view.file === "index.html" ? `${SITE_URL}/cities/` : `${SITE_URL}/cities/${view.file}`;
  const filtered = view.filterFn ? cities.filter(view.filterFn) : [...cities];
  filtered.sort(view.sortFn);

  const pillNavHtml = RANKING_VIEWS.map(v => {
    const href = v.file === "index.html" ? "/cities/" : `/cities/${v.file}`;
    const active = v.file === view.file;
    const cls = active
      ? "bg-vyra-500 text-slate-950 font-extrabold"
      : "bg-slate-900 border border-slate-800 text-slate-300 hover:border-vyra-500/50 font-medium";
    return `<a href="${href}" class="px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${cls}">${escapeHtml(v.pill)}</a>`;
  }).join("");

  const rowsHtml = filtered.map((city, idx) => {
    const s = city.stats;
    const slug = slugify(city.cleanName);
    const regionFull = REGION_NAMES[city.region] || city.region;
    const crimeCol = scoreColor(s.crimeRate, true);
    const powerCol = scoreColor(s.power, false);

    return `
      <tr data-region="${escapeHtml(city.region)}" data-search="${escapeHtml(`${city.cleanName} ${regionFull} ${city.region} ${s.dominantProvider}`.toLowerCase())}" class="hover:bg-slate-900/80 transition-colors group">
        <td class="py-3 pl-4 pr-2 font-mono font-bold ${idx < 3 ? "text-vyra-400" : "text-slate-500"}">${String(idx + 1).padStart(2, "0")}</td>
        <td class="py-3 px-3">
          <a href="/cities/${slug}.html" class="font-bold text-white group-hover:text-vyra-400 block">${escapeHtml(city.cleanName)}</a>
          <span class="text-[11px] text-slate-500">${escapeHtml(regionFull)} &bull; NCR #${city.rank}</span>
        </td>
        <td class="py-3 px-3">
          <div class="flex items-center gap-2">
            <div class="w-14 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full ${crimeCol.bar}" style="width: ${s.crimeRate}%"></div>
            </div>
            <span class="font-mono text-xs ${crimeCol.text} font-bold">${s.crimeRate}</span>
          </div>
        </td>
        <td class="py-3 px-3">${pillBadgeHtml(s.safeForWomen, false)}</td>
        <td class="py-3 px-3 font-mono text-xs text-slate-200 font-semibold">${s.hustlers}/100</td>
        <td class="py-3 px-3 font-mono text-xs text-slate-200">${s.remoteWorkers}/100</td>
        <td class="py-3 px-3">
          <div class="flex items-center gap-1.5">
            <div class="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full ${powerCol.bar}" style="width: ${s.power}%"></div>
            </div>
            <span class="font-mono text-xs text-slate-300">${s.power}%</span>
          </div>
        </td>
        <td class="py-3 px-3 whitespace-nowrap">
          <span class="font-mono text-xs text-white font-semibold">${escapeHtml(s.internetSpeed)}</span>
          <span class="text-[10px] text-slate-500 block">${escapeHtml(s.dominantProvider)}</span>
        </td>
        <td class="py-3 px-3">${pillBadgeHtml(s.housing, false)}</td>
        <td class="py-3 px-3 font-mono text-xs text-slate-200 whitespace-nowrap">${escapeHtml(s.commutingPrice)}/day</td>
        <td class="py-3 pl-3 pr-4 text-right whitespace-nowrap">
          <a href="/cities/${slug}.html" class="text-xs font-bold text-vyra-400 hover:underline">Index &amp; Buses &rarr;</a>
        </td>
      </tr>`;
  }).join("");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: view.h1,
    description: view.description,
    itemListElement: filtered.slice(0, 15).map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: `${c.cleanName} (Crime: ${c.stats.crimeRate}/100, Hustlers: ${c.stats.hustlers}/100, Commute: ${c.stats.commutingPrice}/day)`,
      url: `${SITE_URL}/cities/${slugify(c.cleanName)}.html`
    }))
  };

  return `${sharedHead({ title: view.title, description: view.description, canonicalUrl, jsonLd })}
<body class="bg-slate-950 text-slate-300 font-sans antialiased min-h-screen flex flex-col">
  ${sharedNavbar("/intercitypricesvip.html")}

  <header class="border-b border-slate-800/80 bg-slate-900/40">
    <div class="max-w-6xl mx-auto px-4 py-6 sm:py-8">
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div class="text-[11px] font-mono uppercase tracking-wider text-vyra-400 mb-1.5">
            ${filtered.length} Nigerian Cities Ranked &bull; ${escapeHtml(meta.source || "Intercity.Rank Index")}
          </div>
          <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">${escapeHtml(view.h1)}</h1>
          <p class="text-xs sm:text-sm text-slate-400 mt-1.5 max-w-2xl">${escapeHtml(view.description)}</p>
        </div>

        <div class="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
          <select id="regionFilter" class="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-vyra-500">
            <option value="ALL">All Regions (36 Cities)</option>
            <option value="SW">South-West (SW)</option>
            <option value="NC">North-Central (NC)</option>
            <option value="SS">South-South (SS)</option>
            <option value="SE">South-East (SE)</option>
            <option value="NW">North-West (NW)</option>
            <option value="NE">North-East (NE)</option>
          </select>
          <input id="cityFilter" type="text" placeholder="Filter city or ISP..."
                 class="w-full sm:w-52 px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-vyra-500">
        </div>
      </div>

      <!-- Keyword URL Switcher -->
      <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pt-5 mt-5 border-t border-slate-800/70 text-xs">
        ${pillNavHtml}
      </div>
    </div>
  </header>

  <main class="max-w-6xl mx-auto px-4 py-6 w-full flex-1 space-y-6">
    <div class="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/40">
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-800 bg-slate-900/90 text-[11px] font-mono uppercase tracking-wider text-slate-400">
              <th class="py-3 pl-4 pr-2 w-10">#</th>
              <th class="py-3 px-3">City</th>
              <th class="py-3 px-3" title="Lower is safer">Crime</th>
              <th class="py-3 px-3">Women Safety</th>
              <th class="py-3 px-3">Hustlers</th>
              <th class="py-3 px-3">Remote</th>
              <th class="py-3 px-3">Power</th>
              <th class="py-3 px-3">Internet</th>
              <th class="py-3 px-3">Housing</th>
              <th class="py-3 px-3">Commute</th>
              <th class="py-3 pl-3 pr-4 text-right">Details</th>
            </tr>
          </thead>
          <tbody id="matrixBody" class="divide-y divide-slate-800/70 text-xs sm:text-sm">
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>

    <div class="border border-vyra-500/30 bg-slate-900/80 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="text-xs sm:text-sm">
        <span class="text-vyra-400 font-bold">Travelling or relocating between cities?</span>
        <span class="text-slate-300 ml-1">Ask 82+ commuters in our VIP WhatsApp group about park safety, exact fares, and neighborhoods before leaving home.</span>
      </div>
      <a href="/intercitypricesvip.html" class="px-4 py-2 rounded-lg bg-vyra-500 hover:bg-vyra-400 text-slate-950 font-extrabold text-xs whitespace-nowrap text-center">
        Join VIP (₦1,000 Once) &rarr;
      </a>
    </div>
  </main>

  <footer class="mt-auto py-6 text-center text-slate-500 text-xs border-t border-slate-900">
    &copy; 2026 Intercity Prices by Vyra Technologies &middot;
    <a href="/" class="hover:text-vyra-400">Bus Fares</a> &middot;
    <a href="/cities/" class="hover:text-vyra-400">All 36 Cities</a> &middot;
    <a href="/intercitypricesvip.html" class="hover:text-vyra-400">VIP Group</a>
  </footer>

  <script>
    function filterMatrix() {
      const q = document.getElementById('cityFilter').value.toLowerCase().trim();
      const reg = document.getElementById('regionFilter').value;
      document.querySelectorAll('#matrixBody tr').forEach(row => {
        const hay = row.getAttribute('data-search') || '';
        const rowReg = row.getAttribute('data-region') || '';
        const matchText = !q || hay.includes(q);
        const matchReg = reg === 'ALL' || rowReg === reg;
        row.style.display = (matchText && matchReg) ? '' : 'none';
      });
    }
    document.getElementById('cityFilter').addEventListener('input', filterMatrix);
    document.getElementById('regionFilter').addEventListener('change', filterMatrix);
  </script>
</body>
</html>`;
}

function renderIndividualCityPage(city, allCities, ncrData, ngrData) {
  const name = city.cleanName;
  const slug = slugify(name);
  const s = city.stats;
  const regionFull = REGION_NAMES[city.region] || city.region;
  const canonicalUrl = `${SITE_URL}/cities/${slug}.html`;
  const vipUrl = `/intercitypricesvip.html?to=${encodeURIComponent(name)}`;

  const title = `${name} Safety, Cost of Living, Power & Bus Fares (2026) | Intercity Prices`;
  const description = `Is ${name} safe in 2026? Compare ${name} scores: Crime (${s.crimeRate}/100), Women Safety (${s.safeForWomen}), Power (${s.power}/100), Internet (${s.internetSpeed} via ${s.dominantProvider}), Daily Commute (${s.commutingPrice}), and bus parks.`;

  // Render all 4 sections & 26 metrics cleanly in compact tabular rows
  const sectionsHtml = (ncrData.sections || []).map(sec => {
    const statRows = sec.stats.map(key => {
      const def = ncrData.statDefinitions[key];
      const val = s[key];
      if (!def || val === undefined) return "";

      let rightControl = "";
      if (def.type === "bar") {
        const col = scoreColor(val, def.inverted);
        rightControl = `
          <div class="flex items-center gap-2.5 flex-shrink-0">
            <div class="w-24 sm:w-32 h-2 bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full ${col.bar}" style="width: ${val}%"></div>
            </div>
            <span class="font-mono text-xs font-bold ${col.text} w-12 text-right">${val}/100</span>
          </div>`;
      } else if (def.type === "pill") {
        rightControl = pillBadgeHtml(val, def.inverted);
      } else {
        rightControl = `<span class="font-mono text-xs sm:text-sm font-bold text-white">${escapeHtml(val)}${key === "commutingPrice" ? "/day" : ""}</span>`;
      }

      return `
        <div class="py-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold text-slate-100">${escapeHtml(def.label)}</div>
            <div class="text-[11px] text-slate-500 leading-snug">${escapeHtml(def.tooltip)}</div>
          </div>
          <div class="self-start sm:self-center">${rightControl}</div>
        </div>`;
    }).join("");

    return `
      <section class="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/40">
        <div class="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
          <h2 class="text-xs font-mono uppercase tracking-wider font-bold text-vyra-400">${escapeHtml(sec.title)}</h2>
          <span class="text-[11px] text-slate-500">${escapeHtml(name)}</span>
        </div>
        <div class="divide-y divide-slate-800/70">
          ${statRows}
        </div>
      </section>`;
  }).join("");

  // Match bus companies & terminals from ngr.json if available
  const matchingOperators = [];
  if (ngrData && ngrData.transportCompanies) {
    Object.entries(ngrData.transportCompanies).forEach(([opName, comp]) => {
      const states = Array.isArray(comp.states) ? comp.states.map(x => x.toLowerCase()) : [];
      if (states.some(st => st.includes(name.toLowerCase()) || name.toLowerCase().includes(st))) {
        matchingOperators.push(opName);
      }
    });
  }

  const operatorsStripHtml = matchingOperators.length
    ? matchingOperators.slice(0, 12).map(op => `
        <a href="/brand.html?name=${encodeURIComponent(op)}" class="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-vyra-500/50 text-xs font-semibold text-slate-200 hover:text-vyra-400 transition-colors">
          ${escapeHtml(op)} &rarr;
        </a>`).join("")
    : `<a href="/" class="text-xs text-vyra-400 underline">Search all 43+ transport operators serving ${escapeHtml(name)} &rarr;</a>`;

  // Popular bus route links into -by-road.html pages
  const hubs = ["Lagos", "Abuja", "Port Harcourt", "Enugu", "Kano", "Benin City", "Ibadan", "Jos"]
    .filter(h => h.toLowerCase() !== name.toLowerCase())
    .slice(0, 6);

  const routeLinksHtml = hubs.map(hub => `
    <a href="/trips/${slugify(hub)}-to-${slug}-by-road.html" class="flex items-center justify-between py-2.5 px-3.5 bg-slate-950/80 border border-slate-800 hover:border-vyra-500/40 rounded-lg text-xs">
      <span class="text-slate-200 font-medium">${escapeHtml(hub)} to ${escapeHtml(name)} by road</span>
      <span class="text-vyra-400 font-bold">Schedules &rarr;</span>
    </a>`).join("");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: "Nigeria City Index", item: `${SITE_URL}/cities/` },
          { "@type": "ListItem", position: 3, name: name, item: canonicalUrl }
        ]
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: `Is ${name} safe to live in or visit in 2026?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: `In the 2026 Nigeria City Index, ${name} records a Crime Rate index of ${s.crimeRate}/100, a Violence score of ${s.violence}/100, and a "${s.safeForWomen}" safety rating for women.`
            }
          },
          {
            "@type": "Question",
            name: `What is the average daily commuting cost and internet speed in ${name}?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: `Daily intra-city commuting in ${name} averages ${s.commutingPrice}, while mobile/broadband internet averages ${s.internetSpeed} with ${s.dominantProvider} rated as the dominant provider.`
            }
          }
        ]
      }
    ]
  };

  return `${sharedHead({ title, description, canonicalUrl, jsonLd })}
<body class="bg-slate-950 text-slate-300 font-sans antialiased min-h-screen flex flex-col">
  ${sharedNavbar(vipUrl)}

  <!-- Compact Header + Inline Key Metrics -->
  <header class="border-b border-slate-800/80 bg-slate-900/40">
    <div class="max-w-6xl mx-auto px-4 py-6">
      <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
        <a href="/" class="hover:text-slate-300">Home</a>
        <span>/</span>
        <a href="/cities/" class="hover:text-slate-300">City Index</a>
        <span>/</span>
        <span class="text-slate-200 font-semibold">${escapeHtml(name)}</span>
      </div>

      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">
            ${escapeHtml(name)} City Index: Safety, Cost of Living &amp; Bus Fares (2026)
          </h1>
          <p class="text-xs sm:text-sm text-slate-400 mt-1">
            Ranked <strong class="text-vyra-400">#${city.rank} of ${allCities.length}</strong> in Nigeria &bull; ${escapeHtml(regionFull)} (${escapeHtml(city.region)})
          </p>
        </div>
        <div class="flex items-center gap-2">
          <a href="/?to=${encodeURIComponent(name)}" class="px-4 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-vyra-500 text-xs font-bold text-white">
            Compare Bus Fares to ${escapeHtml(name)}
          </a>
          <a href="${vipUrl}" class="px-4 py-2 rounded-lg bg-vyra-500 hover:bg-vyra-400 text-slate-950 text-xs font-extrabold">
            VIP Park Alerts &rarr;
          </a>
        </div>
      </div>

      <!-- 6-Cell Compact Telemetry Bar -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-5 border-t border-slate-800/70 text-xs">
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Crime Index</div>
          <div class="font-mono font-bold text-sm text-white mt-0.5">${s.crimeRate} / 100</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Women Safety</div>
          <div class="font-bold text-sm text-vyra-400 mt-0.5">${escapeHtml(s.safeForWomen)}</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Hustlers</div>
          <div class="font-mono font-bold text-sm text-white mt-0.5">${s.hustlers} / 100</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Power Supply</div>
          <div class="font-mono font-bold text-sm text-white mt-0.5">${s.power} / 100</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Internet (${escapeHtml(s.dominantProvider)})</div>
          <div class="font-mono font-bold text-sm text-vyra-400 mt-0.5">${escapeHtml(s.internetSpeed)}</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
          <div class="text-[10px] font-mono uppercase text-slate-500">Daily Commute</div>
          <div class="font-mono font-bold text-sm text-white mt-0.5">${escapeHtml(s.commutingPrice)}/day</div>
        </div>
      </div>
    </div>
  </header>

  <main class="max-w-6xl mx-auto px-4 py-6 w-full flex-1 grid lg:grid-cols-3 gap-6">

    <!-- Left 2 Columns: Full 26-Metric Breakdown -->
    <div class="lg:col-span-2 space-y-5">
      ${sectionsHtml}
    </div>

    <!-- Right Column: Bus Operators, By-Road Schedules & VIP Funnel -->
    <div class="space-y-5">
      <div class="border border-vyra-500/40 bg-slate-900 rounded-xl p-4 space-y-3">
        <div class="text-[11px] font-mono font-bold text-vyra-400">82+ COMMUTERS IN VIP GROUP</div>
        <h3 class="text-base font-extrabold text-white">Travelling to ${escapeHtml(name)}?</h3>
        <p class="text-xs text-slate-300 leading-relaxed">
          Verify motor park agents, check morning counter prices, and ask locals inside our VIP WhatsApp group before transferring money.
        </p>
        <a href="${vipUrl}" class="block w-full py-2.5 px-4 rounded-lg bg-vyra-500 hover:bg-vyra-400 text-slate-950 font-extrabold text-xs text-center">
          Join VIP Group (₦1,000 Once) &rarr;
        </a>
      </div>

      <section class="border border-slate-800 rounded-xl p-4 bg-slate-900/40">
        <h3 class="text-xs font-mono uppercase tracking-wider font-bold text-white mb-3">
          By-Road Bus Schedules to ${escapeHtml(name)}
        </h3>
        <div class="space-y-2">
          ${routeLinksHtml}
        </div>
      </section>

      <section class="border border-slate-800 rounded-xl p-4 bg-slate-900/40">
        <h3 class="text-xs font-mono uppercase tracking-wider font-bold text-white mb-3">
          Interstate Bus Operators (${matchingOperators.length || "43+"})
        </h3>
        <div class="flex flex-wrap gap-2">
          ${operatorsStripHtml}
        </div>
      </section>
    </div>
  </main>

  <footer class="mt-auto py-6 text-center text-slate-500 text-xs border-t border-slate-900">
    &copy; 2026 Intercity Prices by Vyra Technologies &middot;
    <a href="/" class="hover:text-vyra-400">Bus Search</a> &middot;
    <a href="/cities/" class="hover:text-vyra-400">All 36 Cities</a> &middot;
    <a href="${vipUrl}" class="hover:text-vyra-400">VIP Group</a>
  </footer>
</body>
</html>`;
}

function updateSitemapAndLlms(cities, meta) {
  const lastMod = (meta && meta.lastUpdated) ? meta.lastUpdated : new Date().toISOString().split("T")[0];
  const cityUrls = [
    `${SITE_URL}/cities/`,
    ...RANKING_VIEWS.filter(v => v.file !== "index.html").map(v => `${SITE_URL}/cities/${v.file}`),
    ...cities.map(c => `${SITE_URL}/cities/${slugify(c.cleanName)}.html`)
  ];

  const cityXmlBlock = cityUrls.map(loc => `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`).join("\n");

  const sitemapPath = path.join(process.cwd(), "sitemap.xml");
  if (!fs.existsSync(sitemapPath)) {
    fs.writeFileSync(
      sitemapPath,
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${cityXmlBlock}\n</urlset>\n`,
      "utf8"
    );
  } else {
    let xml = fs.readFileSync(sitemapPath, "utf8");
    xml = xml.replace(/\s*<url>\s*<loc>https:\/\/intercityprices\.com\.ng\/cities\/[^<]*<\/loc>[\s\S]*?<\/url>/g, "");
    xml = xml.replace("</urlset>", `${cityXmlBlock}\n</urlset>`);
    fs.writeFileSync(sitemapPath, xml, "utf8");
  }

  // Preserve existing llms.txt content and only replace the auto-generated city block
  const llmsPath = path.join(process.cwd(), "llms.txt");
  const START_MARKER = "<!-- AUTO-GENERATED-CITY-INDEX:START -->";
  const END_MARKER = "<!-- AUTO-GENERATED-CITY-INDEX:END -->";

  const citySection = [
    START_MARKER,
    "## Nigeria City Rankings (2026)",
    ...RANKING_VIEWS.map(v => `- [${v.h1}](${SITE_URL}/cities/${v.file === "index.html" ? "" : v.file}): ${v.description}`),
    "",
    "## Individual City Safety, Cost of Living & Transport Guides (36 Cities)",
    ...cities.map(c => `- [${c.cleanName} Index (2026)](${SITE_URL}/cities/${slugify(c.cleanName)}.html): Rank #${c.rank}, Crime ${c.stats.crimeRate}/100, Women Safety ${c.stats.safeForWomen}, Power ${c.stats.power}/100, Internet ${c.stats.internetSpeed} (${c.stats.dominantProvider}), Commute ${c.stats.commutingPrice}/day.`),
    END_MARKER
  ].join("\n");

  let existingLlms = "";
  if (fs.existsSync(llmsPath)) {
    existingLlms = fs.readFileSync(llmsPath, "utf8");
    // Strip old auto-generated block if present
    const markerRegex = new RegExp(`\\s*${START_MARKER}[\\s\\S]*?${END_MARKER}`, "g");
    existingLlms = existingLlms.replace(markerRegex, "").trim();
  }

  if (!existingLlms) {
    existingLlms = [
      "# Intercity Prices Nigeria (2026)",
      "> Live 2026 Nigerian intercity bus fares, motor park terminals, operator contacts, and the 36-city Nigeria City Rank (NCR) Index.",
      "",
      "## Core Transport Tools & Pages",
      `- [Intercity Bus Fare Search](${SITE_URL}/): Compare live 2026 interstate bus ticket prices across 43+ Nigerian transport companies.`,
      `- [Intercity Prices VIP WhatsApp Group](${SITE_URL}/intercitypricesvip.html): Instant access to verified park contacts, terminal-to-terminal prices, and live road alerts (₦1,000 one-time).`,
      `- [Transport Operators Directory](${SITE_URL}/cities.html): Browse terminal addresses, phone numbers, and routes by state.`
    ].join("\n");
  }

  fs.writeFileSync(llmsPath, `${existingLlms}\n\n${citySection}\n`, "utf8");
}


async function main() {
  const [ncrRes, ngrRes] = await Promise.all([fetch(NCR_URL), fetch(NGR_URL)]);
  if (!ncrRes.ok) throw new Error(`Failed to fetch NCR.json: ${ncrRes.status}`);
  const ncrData = await ncrRes.json();
  const ngrData = ngrRes.ok ? await ngrRes.json() : null;

  const cities = (ncrData.cities || []).map(c => ({
    ...c,
    cleanName: normalizeCityName(c.name)
  }));

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Build ranking matrix pages (/cities/index.html + 7 keyword modifier URLs)
  for (const view of RANKING_VIEWS) {
    const html = renderRankingMatrixPage(view, cities, ncrData.meta || {});
    fs.writeFileSync(path.join(OUT_DIR, view.file), html, "utf8");
  }

  // 2. Build all 36 individual city index pages
  for (const city of cities) {
    const html = renderIndividualCityPage(city, cities, ncrData, ngrData);
    fs.writeFileSync(path.join(OUT_DIR, `${slugify(city.cleanName)}.html`), html, "utf8");
  }

  // 3. Update sitemap.xml and llms.txt
  updateSitemapAndLlms(cities, ncrData.meta);
  console.log(`Generated ${RANKING_VIEWS.length} ranking pages + ${cities.length} city index pages in /cities/, and updated sitemap.xml + llms.txt.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
