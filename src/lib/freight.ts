// Mock freight quote calculator.
// Real implementation would call uShip/FreightQuote/Echo Global APIs.
// Heuristic: $85/pallet base + $0.40/mi, 4 panels per pallet.

const ZIP_LATLNG: Record<string, [number, number]> = {
  "97201": [45.52, -122.68], // Portland
  "97401": [44.05, -123.09], // Eugene
  "98101": [47.61, -122.33], // Seattle
  "98402": [47.25, -122.44], // Tacoma
  "98660": [45.63, -122.66], // Vancouver WA
  "99201": [47.66, -117.43], // Spokane
  "94538": [37.55, -121.99], // Fremont
  "94601": [37.78, -122.22], // Oakland
  "95101": [37.34, -121.89], // San Jose
  "97701": [44.06, -121.31], // Bend
};

function haversineMiles(a: [number, number], b: [number, number]) {
  const R = 3958.8;
  const [lat1, lon1] = a;
  const [lat2, lon2] = b;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

export function getFreightQuote(opts: {
  quantity: number;
  originZip?: string | null;
  destZip?: string | null;
}) {
  const origin = (opts.originZip && ZIP_LATLNG[opts.originZip]) || ZIP_LATLNG["97201"];
  const dest = (opts.destZip && ZIP_LATLNG[opts.destZip]) || ZIP_LATLNG["97701"];
  const miles = haversineMiles(origin, dest) || 250;
  const pallets = Math.max(1, Math.ceil(opts.quantity / 4));
  const base = pallets * 85;
  const distance = miles * 0.4 * pallets;
  const cost = Math.round((base + distance) * 100) / 100;
  return {
    cost,
    pallets,
    miles,
    carrier: "Freight Pro LTL",
    transitDays: Math.max(2, Math.ceil(miles / 400)),
  };
}
