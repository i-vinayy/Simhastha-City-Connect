import type { LatLng } from '../types';

export function slugifyCity(cityName: string, stateName = ''): string {
  const raw = [cityName, stateName]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return raw || 'india-city';
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km)) return '—';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function formatDurationSeconds(durationStr?: string): string {
  if (!durationStr) return '—';
  const secs = Number(String(durationStr).replace(/s$/, ''));
  if (!Number.isFinite(secs) || secs <= 0) return '—';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export function extractCityAndState(
  components?: Array<{ longText?: string; shortText?: string; types?: string[] }>,
  fallbackName = 'Ujjain'
): { cityName: string; stateName: string } {
  if (!Array.isArray(components)) {
    return { cityName: fallbackName, stateName: '' };
  }
  const city =
    components.find((c) => c.types?.includes('locality'))?.longText ||
    components.find((c) => c.types?.includes('administrative_area_level_3'))?.longText ||
    components.find((c) => c.types?.includes('administrative_area_level_2'))?.longText ||
    fallbackName;
  const state =
    components.find((c) => c.types?.includes('administrative_area_level_1'))?.longText || '';
  return { cityName: city, stateName: state };
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${str.replace(/"/g, '""')}"`;
}
