// Phone parsing and WhatsApp-readiness. No network, no API: numbers are classified by their country numbering plan.
//
// What this can and cannot know:
//   confirmed  the business's own website links to wa.me / api.whatsapp.com with this number, so it is on WhatsApp.
//   likely     a mobile number. Most mobiles in India and the Gulf have WhatsApp, but nobody can verify that without messaging it.
//   unknown    a country or number type this module cannot tell apart (for example US/Canada numbers).
//   unlikely   a landline or toll-free number. These rarely have WhatsApp.
//   none       no phone number at all.
//   invalid    the owner tried it and it was not on WhatsApp (set by hand in the outreach tracker).

const COUNTRIES = {
  IN: { code: '91', name: 'India', national: 10 },
  AE: { code: '971', name: 'UAE', national: 9, min: 8 },
  GB: { code: '44', name: 'United Kingdom', national: 10, min: 9 },
  SG: { code: '65', name: 'Singapore', national: 8 },
  QA: { code: '974', name: 'Qatar', national: 8 },
  SA: { code: '966', name: 'Saudi Arabia', national: 9, min: 8 },
  US: { code: '1', name: 'US/Canada', national: 10 }
};
// Longest calling code first, so +971 is never read as +9.
const BY_CODE = Object.values(COUNTRIES).map((c, i) => ({ ...c, iso: Object.keys(COUNTRIES)[i] })).sort((a, b) => b.code.length - a.code.length);

const MARKET_HINTS = [
  ['AE', /dubai|abu dhabi|sharjah|ajman|united arab emirates|\buae\b/i],
  ['GB', /london|manchester|birmingham|united kingdom|england|scotland|\buk\b/i],
  ['SG', /singapore/i],
  ['QA', /doha|qatar/i],
  ['SA', /riyadh|jeddah|dammam|saudi/i],
  ['US', /united states|\busa\b|new york|california|texas|canada|toronto/i]
];
// Which country's numbering plan to assume for numbers written without a +country code. India unless the market says otherwise.
export const countryOfMarket = text => MARKET_HINTS.find(([, re]) => re.test(String(text || '')))?.[0] || 'IN';

export const COUNTRY_NAME = iso => COUNTRIES[iso]?.name || iso;

function classify(iso, n, original) {
  switch (iso) {
    case 'IN': {
      if (n.length !== 10) return 'unknown';
      if (/^(79|80)[2-6]/.test(n)) return 'landline'; // Ahmedabad and Bengaluru landlines look like 8-series mobiles; their subscriber part starts 2-6
      return /^[6-9]/.test(n) ? 'mobile' : 'landline';
    }
    case 'AE': return /^800/.test(n) ? 'tollfree' : /^5[024568]/.test(n) ? 'mobile' : /^[2-4679]/.test(n) ? 'landline' : 'unknown';
    case 'GB': return /^7[06]/.test(n) ? 'unknown' : /^7/.test(n) ? 'mobile' : /^[123]/.test(n) ? 'landline' : /^80/.test(n) ? 'tollfree' : 'unknown';
    case 'SG': return /^[89]/.test(n) ? 'mobile' : /^6/.test(n) ? 'landline' : /^800/.test(n) ? 'tollfree' : 'unknown';
    case 'QA': return /^[3567]/.test(n) ? 'mobile' : /^4/.test(n) ? 'landline' : 'unknown';
    case 'SA': return /^5/.test(n) ? 'mobile' : /^1/.test(n) ? 'landline' : 'unknown';
    default: return 'unknown'; // US/Canada and everything else: mobile and landline share one numbering plan
  }
}

const group = (iso, n) => iso === 'IN' ? `${n.slice(0, 5)} ${n.slice(5)}` : iso === 'SG' || iso === 'QA' ? `${n.slice(0, 4)} ${n.slice(4)}` : `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;

// Returns null when the text is not a plausible phone number.
export function parsePhone(raw, defaultCountry = 'IN') {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const international = /^(\+|00)/.test(text);
  let digits = text.replace(/\D/g, '');
  if (international && digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 7 || digits.length > 15) return null;

  let country = null, national = '';
  if (international) {
    country = BY_CODE.find(c => digits.startsWith(c.code)) || null;
    if (!country) return digits.length >= 8 ? { digits, iso: '', country: '', type: 'unknown', display: `+${digits}` } : null;
    national = digits.slice(country.code.length);
  } else {
    country = BY_CODE.find(c => c.iso === defaultCountry) || COUNTRIES.IN;
    national = digits;
    // 91 98765 43210 written without the plus, or a leading trunk 0 (Google Maps writes Indian mobiles as 098765 43210).
    if (national.startsWith(country.code) && national.length === country.national + country.code.length) national = national.slice(country.code.length);
    else if (national.startsWith('0')) national = national.replace(/^0+/, '');
  }
  if (country.iso === 'GB' || country.iso === 'AE' || country.iso === 'SA') national = national.replace(/^0+/, '');
  if (country.iso === 'IN' && /^1(800|860)\d{6,7}$/.test(national)) return { digits: `91${national}`, iso: 'IN', country: country.name, type: 'tollfree', display: `1${national.slice(1, 4)} ${national.slice(4, 7)} ${national.slice(7)}`.trim() };
  if (national.length < (country.min || country.national) || national.length > country.national) return null;
  const type = classify(country.iso, national, text);
  return { digits: `${country.code}${national}`, iso: country.iso, country: country.name, type, display: `+${country.code} ${group(country.iso, national)}` };
}

// Phone numbers written inside page text. Anything that is not a valid number for the market is thrown away (dates, prices, pin codes).
export function phonesFromText(text, defaultCountry = 'IN') {
  const found = new Map();
  for (const m of String(text || '').matchAll(/(?:\+|00)?\d[\d\s().-]{6,17}\d/g)) {
    const p = parsePhone(m[0], defaultCountry);
    if (p && !found.has(p.digits)) found.set(p.digits, p);
  }
  return [...found.values()];
}

// Numbers a business website itself links to WhatsApp with. These are the only numbers we can call "confirmed".
export function whatsappLinks(html) {
  const out = new Set();
  const re = /(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:[^"'\s>]*?&(?:amp;)?)?phone=|web\.whatsapp\.com\/send\/?\?(?:[^"'\s>]*?&(?:amp;)?)?phone=|whatsapp:\/\/send\?(?:[^"'\s>]*?&(?:amp;)?)?phone=)\+?(\d{8,15})/gi;
  for (const m of String(html || '').matchAll(re)) out.add(m[1]);
  return [...out];
}

const RANK = { confirmed: 5, likely: 4, unknown: 3, unlikely: 2, none: 0 };

// candidates: [{ raw, confirmed? }] in any order. Returns the best number and how WhatsApp-ready it is.
export function bestWhatsapp(candidates, defaultCountry = 'IN') {
  let best = null;
  for (const c of candidates) {
    const p = c.parsed || parsePhone(c.raw, defaultCountry);
    if (!p) continue;
    const status = c.confirmed ? 'confirmed' : p.type === 'mobile' ? 'likely' : p.type === 'unknown' ? 'unknown' : 'unlikely';
    if (!best || RANK[status] > RANK[best.status]) best = { ...p, status, source: c.confirmed ? 'Linked to WhatsApp on their website' : p.type === 'mobile' ? (c.source || 'Mobile number') : p.type === 'landline' ? 'Landline number' : p.type === 'tollfree' ? 'Toll-free number' : 'Number type unknown' };
  }
  if (!best) return { status: 'none', number: '', display: '', type: '', country: '', source: 'No phone number found' };
  return { status: best.status, number: best.digits, display: best.display, type: best.type, country: best.country, source: best.source };
}

export const isWhatsappReady = wa => wa?.status === 'confirmed' || wa?.status === 'likely';

export const waLink = (digits, text) => digits ? `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}` : '';
