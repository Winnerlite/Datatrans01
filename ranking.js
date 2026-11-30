// ranking.js — Central Search Weights, Boosts & Nigerian Transit Aliases
// Works in both Node.js (crawler.js) and Browser (index.html)

const RANKING_CONFIG = {
  // Base authority points assigned during crawl
  baseWeights: {
    sponsored_ad: 1000,   // Always evaluated first for matching routes/cities
    live_trip: 120,       // Real-time Supabase trips with live fares
    route_corridor: 100,  // Aggregated route fare comparisons from ngr.json
    operator: 85,         // Transport company profiles (GIGM, GUO, ABC, etc.)
    city_intel: 80,       // NCR.json city safety, connectivity & cost profiles
    terminal: 75,         // Specific park addresses & phone numbers
    blog_post: 70         // Road reviews, scam alerts & 2026 price guides
  },

  // Dynamic query scoring bonuses (used by frontend search engine)
  queryBoosts: {
    exactRouteMatch: 150,       // User searches "Lagos to Abuja" and doc is Lagos -> Abuja
    reverseRouteMatch: 65,      // User searches "Abuja to Lagos" and doc is Lagos -> Abuja
    fromCityMatch: 55,          // Origin city matches
    toCityMatch: 55,            // Destination city matches
    companyExactMatch: 90,      // User searches "GIGM" or "Peace Mass"
    titleKeywordHit: 25,        // Each query word found in result title
    aliasKeywordHit: 15,        // Each query word found in tags/terminals/aliases
    hasLiveSeatsBonus: 25,      // Boost live trips that still have open seats
    safetyIntentBlogBoost: 60,  // Boost blog_post & city_intel when user types "scam", "safe", "review", "night"
    terminalIntentBoost: 50     // Boost terminal records when user types "park", "address", "phone", "terminal"
  },

  // Nigerian city & state normalization + search synonyms
  cityAliases: {
    "Abuja": ["abuja", "fct", "abuja (fct)", "utako", "zuba", "mararaba", "kubwa", "gwagwalada", "jabi", "nyanya"],
    "Lagos": ["lagos", "jibowu", "ajah", "maza maza", "mazamaza", "iyana ipaja", "festac", "amuwo", "oshodi", "cele", "okota", "lekki", "berger"],
    "Port Harcourt": ["port harcourt", "ph", "phc", "rivers", "eliozu", "aba road", "waterlines", "oil mill"],
    "Benin City": ["benin", "benin city", "edo", "uselu", "akpakpava", "urubi", "ore"],
    "Onitsha": ["onitsha", "anambra", "upper iweka", "head bridge"],
    "Enugu": ["enugu", "042", "ogui", "holy ghost", "nsukka"],
    "Owerri": ["owerri", "imo", "egbu", "mcc", "uratta"],
    "Jos": ["jos", "plateau", "j-town", "terminus"],
    "Kaduna": ["kaduna", "kd", "kachia", "mando"],
    "Kano": ["kano", "sabo gari", "naibawa"],
    "Ibadan": ["ibadan", "oyo", "iwo road", "challenge", "new ife road"],
    "Warri": ["warri", "delta", "effurun", "pti"],
    "Asaba": ["asaba", "delta"],
    "Uyo": ["uyo", "akwa ibom", "itam"],
    "Calabar": ["calabar", "cross river"],
    "Abakaliki": ["abakaliki", "ebonyi"],
    "Umuahia": ["umuahia", "abia"],
    "Aba": ["aba", "abia"],
    "Makurdi": ["makurdi", "benue", "wurukum"],
    "Lokoja": ["lokoja", "kogi", "okene"]
  },

  // Common operator shorthand aliases
  companyAliases: {
    "god-is-good-motors": ["gigm", "gig", "god is good"],
    "peace-mass-transit": ["pmt", "peace mass", "peace transit"],
    "guo-transport": ["guo"],
    "abc-transport": ["abc", "abc transport"],
    "iyare-motors": ["iyare"],
    "benue-links": ["benue links", "benue link"],
    "plateau-riders": ["plateau riders", "plateau rider"],
    "chisco-transport": ["chisco"],
    "young-shall-grow": ["ysg", "young shall grow"],
    "libra-motors": ["libra"],
    "libmot": ["libmot", "libmot express"]
  },

  // Canonicalize any messy city/state string (e.g. "Abuja (FCT)" -> "Abuja")
  normalizeCity(raw) {
    if (!raw || typeof raw !== "string") return "";
    const cleaned = raw.trim().toLowerCase();
    for (const [canonical, variants] of Object.entries(this.cityAliases)) {
      if (canonical.toLowerCase() === cleaned || variants.includes(cleaned)) {
        return canonical;
      }
    }
    // Strip "(FCT)" or "State" suffixes if not in dictionary
    return raw
      .replace(/\(fct\)/gi, "")
      .replace(/\bstate\b/gi, "")
      .trim()
      .replace(/\b\w/g, c => c.toUpperCase());
  },

  // Get all search keywords for a canonical city
  getCityKeywords(canonicalCity) {
    return this.cityAliases[canonicalCity] || [canonicalCity.toLowerCase()];
  }
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = RANKING_CONFIG;
} else if (typeof window !== "undefined") {
  window.RANKING_CONFIG = RANKING_CONFIG;
}
