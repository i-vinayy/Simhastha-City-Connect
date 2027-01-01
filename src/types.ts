export type MemberRole = 'sahaj_yogi' | 'volunteer' | 'coordinator';
export type LocationType = 'home' | 'center' | 'hub';
export type Availability = 'weekdays' | 'weekends' | 'both';
export type SpotType = 'park' | 'hall' | 'school' | 'auditorium' | 'temple' | 'square' | 'other';
export type ProgramStatus = 'idea' | 'checking' | 'confirmed' | 'completed';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface CityInfo {
  cityKey: string;
  cityName: string;
  stateName: string;
  formattedAddress: string;
  center: LatLng;
  viewport?: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
}

export interface MemberLocation {
  id: string;
  ownerId: string;
  displayName: string;
  role: MemberRole;
  locationType: LocationType;
  cityKey: string;
  cityName: string;
  stateName?: string;
  areaLabel: string;
  lat: number;
  lng: number;
  reachKm: number;
  availability: Availability;
  notes?: string;
  isShared: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MemberContact {
  id: string;
  ownerId: string;
  cityKey: string;
  contactPhone?: string;
  contactEmail?: string;
  updatedAt: string;
}

export interface ProgramHotspot {
  id: string;
  ownerId: string;
  organizerName: string;
  cityKey: string;
  cityName: string;
  title: string;
  spotType: SpotType;
  addressLabel: string;
  placeId?: string;
  lat: number;
  lng: number;
  targetRadiusKm: number;
  capacityEstimate?: number;
  status: ProgramStatus;
  scheduledDate?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LiveHotspot {
  id: string;
  name: string;
  address: string;
  position: LatLng;
  categoryLabel?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  spotType: SpotType;
}

export interface RoutePreview {
  originLabel: string;
  destinationLabel: string;
  origin: LatLng;
  destination: LatLng;
  travelMode: 'DRIVE' | 'TWO_WHEELER' | 'WALK' | 'TRANSIT';
  distanceMeters: number;
  durationText: string;
  encodedPolyline: string;
}

export type ActiveTab = 'map' | 'hotspots' | 'upload' | 'pins' | 'admin';

export type MapPinSelection =
  | { kind: 'member'; data: MemberLocation }
  | { kind: 'program'; data: ProgramHotspot }
  | { kind: 'live'; data: LiveHotspot }
  | null;
