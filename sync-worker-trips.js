// sync-worker-trips.js
const WORKER_API_KEY = process.env.WORKER_API_KEY || "vyra_live_demo_key_12345";
const SUPABASE_URL = process.env.SUPABASE_URL || "https://squbdamovqaglvakktue.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_G1NySX2e4weo3SuKS57a-g_4aEjHddj";

// Add more Cloudflare Worker endpoints here anytime
const WORKER_ENDPOINTS = [
  "https://intercitypricesbookings.cybercatclientcreator.workers.dev/api/plateauriders",
    "https://intercitypricesbookings.cybercatclientcreator.workers.dev/api/benuelinks",
    "https://intercitypricesbookings.cybercatclientcreator.workers.dev/api/libmot"
];

function cleanTripRow(item) {
  let parsedSeats = item.seats_json;
  if (typeof item.seats_json === "string") {
    try {
      parsedSeats = JSON.parse(item.seats_json);
    } catch {
      parsedSeats = null;
    }
  }

  return {
    source_id: item.id ?? null,
    provider: item.provider || "unknown",
    trip_id: String(item.trip_id),
    route: item.route || "",
    date: item.date || "",
    fare: item.fare ? Number(item.fare) : null,
    seat_map_text: item.seat_map_text || "",
    seats_json: parsedSeats,
    source_created_at: item.created_at || "",
    departure: item.departure || "",
    duration: item.duration || "",
    boarding: item.boarding || "",
    capacity: item.capacity ?? null,
    available_seats: item.available_seats ?? null,
    coach: item.coach || "",
    type: item.type || "",
    booking_tokens: item.booking_tokens ?? null
  };
}

async function fetchWorkerTrips(url) {
  console.log(`Fetching from: ${url}`);
  const res = await fetch(url, {
    method: "GET",
    headers: { "x-api-key": WORKER_API_KEY }
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Worker HTTP ${res.status} (${url}): ${errText}`);
  }

  const data = await res.json();
  return Array.isArray(data) ? data : [data];
}

async function upsertToSupabase(rows) {
  // Deduplicate by (provider, trip_id, date) so Postgres ON CONFLICT never hits duplicate keys in one batch
  const dedupedMap = new Map();
  for (const row of rows) {
    const key = `${row.provider}|${row.trip_id}|${row.date}`;
    dedupedMap.set(key, row);
  }
  const uniqueRows = Array.from(dedupedMap.values());

  if (uniqueRows.length === 0) {
    console.log("No trips to upsert.");
    return;
  }

  const endpoint = `${SUPABASE_URL}/rest/v1/provider_trips?on_conflict=provider,trip_id,date`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "resolution=merge-duplicates,return=representation"
    },
    body: JSON.stringify(uniqueRows)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase Upsert HTTP ${res.status}: ${errText}`);
  }

  const saved = await res.json();
  console.log(`Saved/updated ${saved.length} trip(s) in Supabase.`);
}

async function main() {
  const allCleaned = [];

  for (const url of WORKER_ENDPOINTS) {
    const rawTrips = await fetchWorkerTrips(url);
    console.log(`Fetched ${rawTrips.length} raw trip(s) from ${url}`);
    allCleaned.push(...rawTrips.map(cleanTripRow));
  }

  await upsertToSupabase(allCleaned);
}

main().catch((err) => {
  console.error("Sync failed:", err.message);
  process.exit(1);
});
