// Small airport table for flight compensation math. [lat, lon, country ISO code]
// Unknown airports are not guessed: the claim is flagged "needs review" instead.

export const AIRPORTS = {
  // United States
  BOS: [42.36, -71.01, "US"], MHT: [42.93, -71.44, "US"], PVD: [41.72, -71.43, "US"],
  JFK: [40.64, -73.78, "US"], EWR: [40.69, -74.17, "US"], LGA: [40.78, -73.87, "US"],
  PHL: [39.87, -75.24, "US"], IAD: [38.94, -77.46, "US"], DCA: [38.85, -77.04, "US"],
  ATL: [33.64, -84.43, "US"], CLT: [35.21, -80.94, "US"], MIA: [25.8, -80.29, "US"],
  MCO: [28.43, -81.31, "US"], ORD: [41.98, -87.9, "US"], DTW: [42.21, -83.35, "US"],
  MSP: [44.88, -93.22, "US"], DFW: [32.9, -97.04, "US"], IAH: [29.98, -95.34, "US"],
  DEN: [39.86, -104.67, "US"], PHX: [33.43, -112.01, "US"], LAS: [36.08, -115.15, "US"],
  LAX: [33.94, -118.41, "US"], SFO: [37.62, -122.38, "US"], SEA: [47.45, -122.31, "US"],
  // Canada and Mexico
  YYZ: [43.68, -79.63, "CA"], YUL: [45.47, -73.74, "CA"], YVR: [49.19, -123.18, "CA"],
  CUN: [21.04, -86.87, "MX"], MEX: [19.44, -99.07, "MX"],
  // United Kingdom
  LHR: [51.47, -0.45, "GB"], LGW: [51.15, -0.19, "GB"], STN: [51.89, 0.24, "GB"],
  MAN: [53.35, -2.27, "GB"], EDI: [55.95, -3.37, "GB"],
  // EU, EEA and Switzerland
  DUB: [53.42, -6.27, "IE"], CDG: [49.01, 2.55, "FR"], ORY: [48.72, 2.38, "FR"],
  NCE: [43.66, 7.22, "FR"], AMS: [52.31, 4.76, "NL"], BRU: [50.9, 4.48, "BE"],
  FRA: [50.03, 8.57, "DE"], MUC: [48.35, 11.79, "DE"], BER: [52.36, 13.5, "DE"],
  DUS: [51.29, 6.77, "DE"], HAM: [53.63, 9.99, "DE"], MAD: [40.47, -3.56, "ES"],
  BCN: [41.3, 2.08, "ES"], PMI: [39.55, 2.74, "ES"], AGP: [36.67, -4.5, "ES"],
  LIS: [38.78, -9.13, "PT"], OPO: [41.24, -8.68, "PT"], FCO: [41.8, 12.25, "IT"],
  MXP: [45.63, 8.72, "IT"], VCE: [45.51, 12.35, "IT"], ZRH: [47.46, 8.55, "CH"],
  GVA: [46.24, 6.11, "CH"], VIE: [48.11, 16.57, "AT"], CPH: [55.62, 12.65, "DK"],
  ARN: [59.65, 17.92, "SE"], OSL: [60.19, 11.1, "NO"], HEL: [60.32, 24.96, "FI"],
  KEF: [63.99, -22.61, "IS"], WAW: [52.17, 20.97, "PL"], PRG: [50.1, 14.26, "CZ"],
  BUD: [47.44, 19.26, "HU"], ATH: [37.94, 23.94, "GR"],
  // Elsewhere
  IST: [41.28, 28.75, "TR"], DXB: [25.25, 55.36, "AE"], DOH: [25.27, 51.61, "QA"],
  DEL: [28.56, 77.1, "IN"], BOM: [19.09, 72.87, "IN"], SIN: [1.36, 103.99, "SG"],
  HKG: [22.31, 113.91, "HK"], NRT: [35.77, 140.39, "JP"], HND: [35.55, 139.78, "JP"],
  ICN: [37.46, 126.44, "KR"], SYD: [-33.95, 151.18, "AU"], GRU: [-23.43, -46.47, "BR"],
};

// Countries where EU261 applies to departures (EU member states, EEA and Switzerland).
export const EU261_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "CH",
]);

// Airlines licensed in the EU/EEA/CH (IATA codes). Used for flights arriving into the EU.
export const EU_CARRIERS = new Set([
  "LH", "AF", "KL", "IB", "FR", "VY", "SK", "AY", "EI", "AZ", "TP", "LX", "OS", "SN",
  "LO", "W6", "A3", "DY", "D8", "EW", "DE", "X3", "UX", "HV", "TO", "EC", "EN", "FI",
]);

// Airlines licensed in the UK. UK261 covers arrivals into the UK on UK or EU carriers.
export const UK_CARRIERS = new Set(["BA", "VS", "U2", "LS", "BY"]);

export function airport(code) {
  const a = AIRPORTS[String(code || "").toUpperCase()];
  return a ? { lat: a[0], lon: a[1], country: a[2] } : null;
}

// Great-circle distance in km.
export function distanceKm(fromCode, toCode) {
  const a = airport(fromCode);
  const b = airport(toCode);
  if (!a || !b) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}
