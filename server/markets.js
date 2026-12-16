// Market presets for Discover and Autopilot. Autopilot rotates through the selected cities, a few per day.
export const MARKET_PRESETS = {
  india_all: {
    label: 'All India (recommended)',
    cities: [
      'Pune, Maharashtra, India', 'Mumbai, Maharashtra, India', 'Thane, Maharashtra, India', 'Nashik, Maharashtra, India', 'Nagpur, Maharashtra, India',
      'Chhatrapati Sambhajinagar, Maharashtra, India', 'Kolhapur, Maharashtra, India', 'Ahilyanagar, Maharashtra, India',
      'Delhi, India', 'Gurugram, Haryana, India', 'Noida, Uttar Pradesh, India', 'Lucknow, Uttar Pradesh, India', 'Jaipur, Rajasthan, India', 'Chandigarh, India',
      'Ahmedabad, Gujarat, India', 'Surat, Gujarat, India', 'Vadodara, Gujarat, India', 'Rajkot, Gujarat, India', 'Indore, Madhya Pradesh, India', 'Bhopal, Madhya Pradesh, India',
      'Bengaluru, Karnataka, India', 'Hyderabad, Telangana, India', 'Chennai, Tamil Nadu, India', 'Coimbatore, Tamil Nadu, India', 'Kochi, Kerala, India',
      'Visakhapatnam, Andhra Pradesh, India', 'Kolkata, West Bengal, India', 'Patna, Bihar, India', 'Goa, India'
    ]
  },
  maharashtra: {
    label: 'Maharashtra',
    cities: [
      'Pune, Maharashtra, India', 'Mumbai, Maharashtra, India', 'Thane, Maharashtra, India', 'Nashik, Maharashtra, India', 'Nagpur, Maharashtra, India',
      'Chhatrapati Sambhajinagar, Maharashtra, India', 'Kolhapur, Maharashtra, India', 'Solapur, Maharashtra, India', 'Ahilyanagar, Maharashtra, India', 'Satara, Maharashtra, India'
    ]
  },
  india_metros: {
    label: 'India metros',
    cities: ['Mumbai, Maharashtra, India', 'Delhi, India', 'Bengaluru, Karnataka, India', 'Hyderabad, Telangana, India', 'Chennai, Tamil Nadu, India', 'Kolkata, West Bengal, India', 'Pune, Maharashtra, India', 'Ahmedabad, Gujarat, India']
  },
  india_tier2: {
    label: 'India tier-2 cities',
    cities: [
      'Jaipur, Rajasthan, India', 'Lucknow, Uttar Pradesh, India', 'Indore, Madhya Pradesh, India', 'Surat, Gujarat, India', 'Vadodara, Gujarat, India', 'Coimbatore, Tamil Nadu, India',
      'Kochi, Kerala, India', 'Chandigarh, India', 'Bhopal, Madhya Pradesh, India', 'Nagpur, Maharashtra, India', 'Visakhapatnam, Andhra Pradesh, India', 'Nashik, Maharashtra, India', 'Rajkot, Gujarat, India', 'Patna, Bihar, India'
    ]
  },
  gulf: {
    label: 'Gulf (WhatsApp-heavy)',
    cities: ['Dubai, United Arab Emirates', 'Abu Dhabi, United Arab Emirates', 'Sharjah, United Arab Emirates', 'Doha, Qatar', 'Riyadh, Saudi Arabia']
  }
};

// Autopilot used to ship with this exact list. A saved list equal to it was never customised, so it is upgraded.
export const OLD_DEFAULT_MARKETS = ['Pune, Maharashtra, India', 'Mumbai, Maharashtra, India', 'Bengaluru, Karnataka, India', 'London, United Kingdom', 'Dubai, United Arab Emirates', 'Singapore'];

export const presetList = () => Object.entries(MARKET_PRESETS).map(([id, p]) => ({ id, label: p.label, cities: p.cities }));
