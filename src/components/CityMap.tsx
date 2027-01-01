import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Navigation, Plus, Radio, Star } from 'lucide-react';
import type {
  CityInfo,
  LatLng,
  LiveHotspot,
  MapPinSelection,
  MemberLocation,
  ProgramHotspot,
  RoutePreview,
} from '../types';
import { formatDistance, haversineKm } from '../utils/geo';

interface CityMapProps {
  city: CityInfo | null;
  members: MemberLocation[];
  savedHotspots: ProgramHotspot[];
  liveHotspots: LiveHotspot[];
  selectedPin: MapPinSelection;
  onSelectPin: (pin: MapPinSelection) => void;
  focusCenter: LatLng | null;
  focusRadiusKm: number;
  showMemberReach: boolean;
  pickMode: boolean;
  pickModeLabel?: string;
  draftCoords: LatLng | null;
  onPickCoords: (coords: LatLng) => void;
  routePreview: RoutePreview | null;
  onSetEventCenter: (coords: LatLng, label: string) => void;
  onSaveLiveHotspot: (spot: LiveHotspot) => void;
  onRouteFromMember: (member: MemberLocation) => void;
  onRouteToSpot: (coords: LatLng, label: string) => void;
  canRouteFromSelected: boolean;
  currentUserId: string | null;
  showMembers: boolean;
  showLiveHotspots: boolean;
  showSavedHotspots: boolean;
}

function MapOverlays({
  city,
  members,
  focusCenter,
  focusRadiusKm,
  showMemberReach,
  routePreview,
  pickMode,
  onPickCoords,
}: {
  city: CityInfo | null;
  members: MemberLocation[];
  focusCenter: LatLng | null;
  focusRadiusKm: number;
  showMemberReach: boolean;
  routePreview: RoutePreview | null;
  pickMode: boolean;
  onPickCoords: (coords: LatLng) => void;
}) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const lastCityKeyRef = useRef<string | null>(null);

  // Fit bounds when active city changes
  useEffect(() => {
    if (!map || !city) return;
    if (lastCityKeyRef.current === city.cityKey) return;
    lastCityKeyRef.current = city.cityKey;

    if (city.viewport) {
      map.fitBounds(city.viewport, 48);
    } else {
      map.panTo(city.center);
      map.setZoom(13);
    }
  }, [map, city]);

  // Handle map click while in pick-on-map mode
  useEffect(() => {
    if (!map || !pickMode) return;
    const listener = map.addListener('click', (ev: google.maps.MapMouseEvent) => {
      if (!ev.latLng) return;
      onPickCoords({ lat: ev.latLng.lat(), lng: ev.latLng.lng() });
    });
    return () => listener.remove();
  }, [map, pickMode, onPickCoords]);

  // Draw active event reach radius circle
  useEffect(() => {
    if (!map || !focusCenter || focusRadiusKm <= 0) return;
    const circle = new google.maps.Circle({
      map,
      center: focusCenter,
      radius: focusRadiusKm * 1000,
      fillColor: '#D97706',
      fillOpacity: 0.12,
      strokeColor: '#D97706',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      clickable: false,
    });
    return () => circle.setMap(null);
  }, [map, focusCenter, focusRadiusKm]);

  // Draw optional individual member reach circles
  useEffect(() => {
    if (!map || !showMemberReach || members.length === 0) return;
    const circles = members.map(
      (m) =>
        new google.maps.Circle({
          map,
          center: { lat: m.lat, lng: m.lng },
          radius: Math.min(Math.max(m.reachKm, 1), 100) * 1000,
          fillColor: '#1D4ED8',
          fillOpacity: 0.06,
          strokeColor: '#1D4ED8',
          strokeOpacity: 0.3,
          strokeWeight: 1,
          clickable: false,
        })
    );
    return () => circles.forEach((c) => c.setMap(null));
  }, [map, showMemberReach, members]);

  // Draw road route polyline via Routes API encoded polyline + geometry library
  useEffect(() => {
    if (!map || !geometryLib || !routePreview?.encodedPolyline) return;
    const path = geometryLib.encoding.decodePath(routePreview.encodedPolyline);
    const polyline = new google.maps.Polyline({
      map,
      path,
      strokeColor: '#1D4ED8',
      strokeOpacity: 0.94,
      strokeWeight: 5,
    });
    const bounds = new google.maps.LatLngBounds();
    path.forEach((pt) => bounds.extend(pt));
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 72);
    }
    return () => polyline.setMap(null);
  }, [map, geometryLib, routePreview]);

  return null;
}

const ROLE_LABELS: Record<MemberLocation['role'], string> = {
  sahaj_yogi: 'Sahaj Yogi',
  volunteer: 'Volunteer / Worker',
  coordinator: 'City Coordinator',
};

const TYPE_LABELS: Record<MemberLocation['locationType'], string> = {
  home: 'Home',
  center: 'Meditation Center',
  hub: 'Volunteer Hub',
};

const STATUS_STYLES: Record<ProgramHotspot['status'], string> = {
  idea: 'bg-[#F3EEE7] text-[#5B5246]',
  checking: 'bg-[#FEF3C7] text-[#92400E]',
  confirmed: 'bg-[#DCFCE7] text-[#166534]',
  completed: 'bg-[#E0E7FF] text-[#3730A3]',
};

export function CityMap(props: CityMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
      setAuthError(
        'Google Maps authentication failed. Please check that the API key restrictions allow this domain and Maps JavaScript API is enabled.'
      );
    };
  }, []);

  if (!apiKey || authError) {
    return (
      <div
        role="alert"
        className="flex h-full w-full items-center justify-center bg-[#F6F1EA] p-6 text-center"
      >
        <div className="max-w-md rounded-2xl border border-[#E5C9B6] bg-white p-6 shadow-sm">
          <h3 className="font-serif text-lg font-medium text-[#1E242B]">Map Unavailable</h3>
          <p className="mt-2 text-sm text-[#5B6470]">
            {authError ?? 'Google Maps API key is not configured for this preview.'}
          </p>
        </div>
      </div>
    );
  }

  const defaultCenter: LatLng = props.city?.center ?? { lat: 23.1765, lng: 75.7885 };

  return (
    <APIProvider apiKey={apiKey} language="en" region="IN">
      <div className={`relative h-full w-full ${props.pickMode ? 'cursor-crosshair' : ''}`}>
        {props.pickMode && (
          <div className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-[#1E242B] px-4 py-2 text-xs font-medium text-white shadow-lg">
            {props.pickModeLabel || 'Tap anywhere on the map to place your location pin'}
          </div>
        )}

        <GoogleMap
          defaultCenter={defaultCenter}
          defaultZoom={12}
          mapId={mapId}
          internalUsageAttributionIds={['gmp_git_agentskills_v1']}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          zoomControl={false}
          style={{ width: '100%', height: '100%' }}
        >
          <MapOverlays
            city={props.city}
            members={props.members}
            focusCenter={props.focusCenter}
            focusRadiusKm={props.focusRadiusKm}
            showMemberReach={props.showMemberReach}
            routePreview={props.routePreview}
            pickMode={props.pickMode}
            onPickCoords={props.onPickCoords}
          />

          {/* Live Google Maps venue search results */}
          {props.showLiveHotspots &&
            props.liveHotspots.map((spot) => (
              <AdvancedMarker
                key={`live-${spot.id}`}
                position={spot.position}
                title={spot.name}
                onClick={() => props.onSelectPin({ kind: 'live', data: spot })}
              >
                <Pin background="#4338CA" borderColor="#312E81" glyphColor="#FFFFFF" scale={0.92} />
              </AdvancedMarker>
            ))}

          {/* Saved community program hotspots */}
          {props.showSavedHotspots &&
            props.savedHotspots.map((spot) => (
              <AdvancedMarker
                key={`prog-${spot.id}`}
                position={{ lat: spot.lat, lng: spot.lng }}
                title={spot.title}
                onClick={() => props.onSelectPin({ kind: 'program', data: spot })}
              >
                <Pin background="#D97706" borderColor="#92400E" glyphColor="#FFFFFF" scale={1.12} />
              </AdvancedMarker>
            ))}

          {/* Shared Sahaj Yogi / Volunteer / Center locations */}
          {props.showMembers &&
            props.members.map((m) => {
              const isMine = props.currentUserId === m.ownerId;
              const bg = m.locationType === 'center' ? '#0F766E' : '#1D4ED8';
              const border = isMine ? '#F59E0B' : m.locationType === 'center' ? '#115E59' : '#1E3A8A';
              return (
                <AdvancedMarker
                  key={`mem-${m.id}`}
                  position={{ lat: m.lat, lng: m.lng }}
                  title={`${m.displayName} (${ROLE_LABELS[m.role]})`}
                  onClick={() => props.onSelectPin({ kind: 'member', data: m })}
                >
                  <Pin
                    background={bg}
                    borderColor={border}
                    glyphColor="#FFFFFF"
                    glyphText={m.displayName.slice(0, 1).toUpperCase()}
                    scale={isMine ? 1.15 : 1.0}
                  />
                </AdvancedMarker>
              );
            })}

          {/* Draft pin while placing a new location */}
          {props.draftCoords && (
            <AdvancedMarker position={props.draftCoords} title="Draft Location">
              <Pin background="#E11D48" borderColor="#881337" glyphColor="#FFFFFF" scale={1.2} />
            </AdvancedMarker>
          )}

          {/* Active InfoWindow */}
          {(() => {
            if (!props.selectedPin) return null;
            if (props.selectedPin.kind === 'member') {
              const member = props.selectedPin.data;
              return (
                <InfoWindow
                  position={{ lat: member.lat, lng: member.lng }}
                  onCloseClick={() => props.onSelectPin(null)}
                >
                  <div className="max-w-[240px] p-1 font-sans text-[#1E242B]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#E6EFF3] px-2 py-0.5 text-[10px] font-semibold text-[#2E5E72]">
                        {ROLE_LABELS[member.role]}
                      </span>
                      <span className="text-[11px] text-[#6B7280]">
                        {TYPE_LABELS[member.locationType]}
                      </span>
                    </div>
                    <h4 className="mt-1.5 text-sm font-semibold">{member.displayName}</h4>
                    <p className="mt-0.5 text-xs text-[#4B5563]">{member.areaLabel}</p>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#5B6470]">
                      <span>Reach: {member.reachKm} km</span>
                      <span className="capitalize">Available: {member.availability}</span>
                    </div>
                    {props.focusCenter && (
                      <div className="mt-1.5 text-[11px] font-medium text-[#3D7A5E]">
                        {formatDistance(
                          haversineKm(props.focusCenter, { lat: member.lat, lng: member.lng })
                        )}{' '}
                        from selected event center
                      </div>
                    )}
                    {member.notes && (
                      <p className="mt-1.5 rounded-lg bg-[#F7F3ED] p-1.5 text-[11px] text-[#4B5563]">
                        {member.notes}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          props.onSetEventCenter(
                            { lat: member.lat, lng: member.lng },
                            member.displayName
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#F3EEE7] px-2.5 py-1 text-[11px] font-medium text-[#1E242B] hover:bg-[#E7DFD3]"
                      >
                        <Radio className="h-3 w-3" /> Reach center
                      </button>
                      {props.focusCenter && (
                        <button
                          type="button"
                          onClick={() => props.onRouteFromMember(member)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#2E5E72] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#244B5C]"
                        >
                          <Navigation className="h-3 w-3" /> Road route
                        </button>
                      )}
                    </div>
                  </div>
                </InfoWindow>
              );
            }
            if (props.selectedPin.kind === 'live') {
              const spot = props.selectedPin.data;
              return (
                <InfoWindow
                  position={spot.position}
                  onCloseClick={() => props.onSelectPin(null)}
                >
                  <div className="max-w-[250px] p-1 font-sans text-[#1E242B]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#F9EAE1] px-2 py-0.5 text-[10px] font-semibold text-[#9A4E24]">
                        {spot.categoryLabel || 'Public Spot'}
                      </span>
                      {spot.rating && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#92400E]">
                          <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                          {spot.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1.5 text-sm font-semibold">{spot.name}</h4>
                    <p className="mt-0.5 text-xs text-[#4B5563]">{spot.address}</p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => props.onSetEventCenter(spot.position, spot.name)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F3EEE7] px-2.5 py-1 text-[11px] font-medium text-[#1E242B] hover:bg-[#E7DFD3]"
                      >
                        <Radio className="h-3 w-3" /> Check reach
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onSaveLiveHotspot(spot)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#C26D3A] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#A6582B]"
                      >
                        <Plus className="h-3 w-3" /> Save spot
                      </button>
                      {props.canRouteFromSelected && (
                        <button
                          type="button"
                          onClick={() => props.onRouteToSpot(spot.position, spot.name)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#2E5E72] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#244B5C]"
                        >
                          <Navigation className="h-3 w-3" /> Route
                        </button>
                      )}
                      {spot.googleMapsUri && (
                        <a
                          href={spot.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-[#DFD7CB] px-2.5 py-1 text-[11px] font-medium text-[#374151] hover:bg-[#F7F3ED]"
                        >
                          Maps <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </InfoWindow>
              );
            }
            const prog = props.selectedPin.data;
            return (
              <InfoWindow
                position={{ lat: prog.lat, lng: prog.lng }}
                onCloseClick={() => props.onSelectPin(null)}
              >
                <div className="max-w-[250px] p-1 font-sans text-[#1E242B]">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        STATUS_STYLES[prog.status]
                      }`}
                    >
                      {prog.status}
                    </span>
                    <span className="text-[11px] text-[#6B7280]">
                      {prog.targetRadiusKm} km reach
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-sm font-semibold">{prog.title}</h4>
                  <p className="mt-0.5 text-xs text-[#4B5563]">{prog.addressLabel}</p>
                  {prog.scheduledDate && (
                    <p className="mt-1 text-[11px] font-medium text-[#7A4E6E]">
                      Planned date: {prog.scheduledDate}
                    </p>
                  )}
                  {prog.notes && (
                    <p className="mt-1.5 rounded-lg bg-[#F7F3ED] p-1.5 text-[11px] text-[#4B5563]">
                      {prog.notes}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        props.onSetEventCenter({ lat: prog.lat, lng: prog.lng }, prog.title)
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-[#7A4E6E] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#613B57]"
                    >
                      <Radio className="h-3 w-3" /> Check reach
                    </button>
                    {props.canRouteFromSelected && (
                      <button
                        type="button"
                        onClick={() =>
                          props.onRouteToSpot({ lat: prog.lat, lng: prog.lng }, prog.title)
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#2E5E72] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#244B5C]"
                      >
                        <Navigation className="h-3 w-3" /> Route
                      </button>
                    )}
                  </div>
                </div>
              </InfoWindow>
            );
          })()}
        </GoogleMap>
      </div>
    </APIProvider>
  );
}
