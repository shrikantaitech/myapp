// Business discovery via SerpApi Google Maps. One uncached call = one search credit.
const cache = new Map();

export async function serpBusinesses({ query, point, start }) {
  const cacheKey = `${query}|${point.lat},${point.lon}|${start}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < 6 * 60 * 60 * 1000) return { items: hit.items.slice(), cached: true };
  const url = new URL('https://serpapi.com/search.json');
  for (const [k, v] of Object.entries({ engine: 'google_maps', type: 'search', q: query, ll: `@${point.lat},${point.lon},13z`, start, hl: 'en', api_key: process.env.SERPAPI_KEY })) url.searchParams.set(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || `SerpApi HTTP ${res.status}`);
  const items = (data.local_results || []).filter(r => r.title).map(r => ({
    name: String(r.title).slice(0, 160), category: r.type || 'Business', website: String(r.website || '').slice(0, 500),
    email: '', phone: r.phone || '', address: r.address || '', tags: {},
    sourceUrl: r.place_id ? `https://www.google.com/maps/place/?q=place_id:${r.place_id}` : 'https://www.google.com/maps'
  }));
  cache.set(cacheKey, { at: Date.now(), items });
  return { items: items.slice(), cached: false };
}
