import type { CityInfo, LatLng, LiveHotspot, RoutePreview, SpotType } from '../types';
import { extractCityAndState, formatDurationSeconds, slugifyCity } from '../utils/geo';

function parseViewport(vp?: {
  low?: { latitude: number; longitude: number };
  high?: { latitude: number; longitude: number };
}) {
  if (!vp?.low || !vp?.high) return undefined;
  return {
    south: vp.low.latitude,
    west: vp.low.longitude,
    north: vp.high.latitude,
    east: vp.high.longitude,
  };
}

export async function geocodeCity(query: string): Promise<CityInfo> {
  const resp = await fetch(`/api/geocode?address=${encodeURIComponent(query)}`);
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Geocoding failed (${resp.status})`);
  }
  const result = data?.results?.[0];
  if (!result?.location) {
    throw new Error(`Could not locate "${query}" on Google Maps.`);
  }
  const { cityName, stateName } = extractCityAndState(
    result.addressComponents,
    query.split(',')[0].trim()
  );
  return {
    cityKey: slugifyCity(cityName, stateName),
    cityName,
    stateName,
    formattedAddress: result.formattedAddress || `${cityName}${stateName ? `, ${stateName}` : ''}`,
    center: {
      lat: result.location.latitude,
      lng: result.location.longitude,
    },
    viewport: parseViewport(result.viewport),
  };
}

export async function reverseGeocode(coords: LatLng): Promise<{
  formattedAddress: string;
  cityName: string;
  stateName: string;
  cityKey: string;
}> {
  const resp = await fetch(
    `/api/geocode/reverse?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
  );
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Reverse geocoding failed (${resp.status})`);
  }
  const result = data?.results?.[0];
  if (!result) {
    throw new Error('Could not determine address for this map location.');
  }
  const { cityName, stateName } = extractCityAndState(result.addressComponents, 'India');
  return {
    formattedAddress: result.formattedAddress || `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
    cityName,
    stateName,
    cityKey: slugifyCity(cityName, stateName),
  };
}

export interface AutocompleteSuggestion {
  placeId: string;
  text: string;
  mainText: string;
  secondaryText: string;
}

export async function fetchAutocomplete(
  input: string,
  sessionToken: string,
  options?: { cityOnly?: boolean; center?: LatLng }
): Promise<AutocompleteSuggestion[]> {
  const resp = await fetch('/api/places/autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input,
      sessionToken,
      ...(options?.cityOnly ? { includedPrimaryTypes: ['locality'] } : {}),
      ...(options?.center ? { center: options.center, radiusMeters: 30000 } : {}),
    }),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Autocomplete error (${resp.status})`);
  }
  return (data?.suggestions ?? [])
    .map((s: {
      placePrediction?: {
        placeId?: string;
        text?: { text?: string };
        structuredFormat?: {
          mainText?: { text?: string };
          secondaryText?: { text?: string };
        };
      };
    }) => {
      const pred = s.placePrediction;
      if (!pred?.placeId || !pred?.text?.text) return null;
      return {
        placeId: pred.placeId,
        text: pred.text.text,
        mainText: pred.structuredFormat?.mainText?.text || pred.text.text,
        secondaryText: pred.structuredFormat?.secondaryText?.text || '',
      };
    })
    .filter(Boolean) as AutocompleteSuggestion[];
}

export async function fetchPlaceDetails(placeId: string, sessionToken?: string): Promise<CityInfo> {
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : '';
  const resp = await fetch(`/api/places/${encodeURIComponent(placeId)}${qs}`);
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Place details error (${resp.status})`);
  }
  if (!data?.location) {
    throw new Error('Selected place is missing coordinates.');
  }
  const fallback = data.displayName?.text || 'City';
  const { cityName, stateName } = extractCityAndState(data.addressComponents, fallback);
  return {
    cityKey: slugifyCity(cityName, stateName),
    cityName,
    stateName,
    formattedAddress: data.formattedAddress || fallback,
    center: {
      lat: data.location.latitude,
      lng: data.location.longitude,
    },
    viewport: parseViewport(data.viewport),
  };
}

export async function searchHotspotsText(
  query: string,
  center: LatLng,
  spotType: SpotType,
  radiusMeters = 12000
): Promise<LiveHotspot[]> {
  const resp = await fetch('/api/places/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, center, radiusMeters, pageSize: 15 }),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Places search error (${resp.status})`);
  }
  return (data?.places ?? []).flatMap(
    (p: {
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
      primaryTypeDisplayName?: { text?: string };
      rating?: number;
      userRatingCount?: number;
      googleMapsUri?: string;
    }) =>
      p.location
        ? [
            {
              id: p.id,
              name: p.displayName?.text ?? 'Venue',
              address: p.formattedAddress ?? '',
              position: { lat: p.location.latitude, lng: p.location.longitude },
              categoryLabel: p.primaryTypeDisplayName?.text,
              rating: p.rating,
              userRatingCount: p.userRatingCount,
              googleMapsUri: p.googleMapsUri,
              spotType,
            },
          ]
        : []
  );
}

export async function computeRoadRoute(params: {
  origin: LatLng;
  destination: LatLng;
  originLabel: string;
  destinationLabel: string;
  travelMode?: 'DRIVE' | 'TWO_WHEELER' | 'WALK' | 'TRANSIT';
}): Promise<RoutePreview> {
  const travelMode = params.travelMode || 'DRIVE';
  const resp = await fetch('/api/routes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      origin: params.origin,
      destination: params.destination,
      travelMode,
    }),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || `Routes error (${resp.status})`);
  }
  const route = data?.routes?.[0];
  if (!route?.polyline?.encodedPolyline) {
    throw new Error('No road route found between these two points.');
  }
  return {
    originLabel: params.originLabel,
    destinationLabel: params.destinationLabel,
    origin: params.origin,
    destination: params.destination,
    travelMode,
    distanceMeters: Number(route.distanceMeters) || 0,
    durationText: formatDurationSeconds(route.duration),
    encodedPolyline: route.polyline.encodedPolyline,
  };
}
