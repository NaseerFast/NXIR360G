export type LngLatTuple = [number, number];

const EARTH_RADIUS_M = 6371008.8;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance between two [lng, lat] coordinates in meters.
 */
export function haversineDistanceMeters(a: LngLatTuple, b: LngLatTuple): number {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLat = lat2 - lat1;
  const dLng = toRad(b[0] - a[0]);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h = sinHalfLat * sinHalfLat + Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Cumulative length along an ordered sequence of [lng, lat] points in meters.
 */
export function computePolylineDistanceMeters(coords: LngLatTuple[]): number {
  if (coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineDistanceMeters(coords[i - 1], coords[i]);
  }
  return total;
}

/**
 * Segment midpoints and distances for displaying inline ruler labels.
 */
export function computeSegmentLabels(
  coords: LngLatTuple[]
): { id: string; midpoint: LngLatTuple; distanceM: number; label: string }[] {
  if (coords.length < 2) return [];
  const segments: { id: string; midpoint: LngLatTuple; distanceM: number; label: string }[] = [];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const d = haversineDistanceMeters(a, b);
    segments.push({
      id: `seg-${i}`,
      midpoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      distanceM: d,
      label: formatDistance(d),
    });
  }
  return segments;
}

/**
 * Computes spherical polygon area in square meters using the ring excess formula
 * (accurate across construction parcels up to regional corridors).
 */
export function computePolygonAreaSqm(coords: LngLatTuple[]): number {
  if (coords.length < 3) return 0;
  const ring = coords.slice();
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push(first);
  }
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[i + 1];
    sum += (toRad(lng2) - toRad(lng1)) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return Math.abs((sum * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

/**
 * Perimeter length of a closed polygon in meters.
 */
export function computePolygonPerimeterMeters(coords: LngLatTuple[]): number {
  if (coords.length < 2) return 0;
  let total = computePolylineDistanceMeters(coords);
  if (coords.length >= 3) {
    total += haversineDistanceMeters(coords[coords.length - 1], coords[0]);
  }
  return total;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) {
    return `${meters < 100 ? meters.toFixed(1) : Math.round(meters).toLocaleString()} m`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatArea(sqm: number): string {
  if (!Number.isFinite(sqm) || sqm <= 0) return '0 m²';
  if (sqm < 10000) {
    return `${Math.round(sqm).toLocaleString()} m²`;
  }
  const hectares = sqm / 10000;
  return `${hectares.toFixed(hectares < 100 ? 2 : 1)} ha (${Math.round(sqm).toLocaleString()} m²)`;
}

export function formatCoord6(value: number): string {
  return Number.isFinite(value) ? value.toFixed(6) : '—';
}

export function formatLatLngPair(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '—';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(6)}° ${ns}, ${Math.abs(lng).toFixed(6)}° ${ew}`;
}
