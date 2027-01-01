import React, { useState } from 'react';
import { ExternalLink, Loader2, MapPin, Plus, Radio, Star, Trash2 } from 'lucide-react';
import type { CityInfo, LiveHotspot, ProgramHotspot, SpotType } from '../types';

export const HOTSPOT_CATEGORIES: Array<{
  id: SpotType;
  label: string;
  querySuffix: string;
}> = [
  { id: 'park', label: 'Parks & Gardens', querySuffix: 'public park garden' },
  { id: 'hall', label: 'Community Halls', querySuffix: 'community hall dharamshala' },
  { id: 'school', label: 'Schools & Colleges', querySuffix: 'college school campus' },
  { id: 'auditorium', label: 'Auditoriums', querySuffix: 'auditorium cultural center' },
  { id: 'temple', label: 'Temples & Ashrams', querySuffix: 'temple ashram meditation hall' },
  { id: 'square', label: 'Public Grounds', querySuffix: 'maidan public square ground' },
];

interface HotspotsPanelProps {
  city: CityInfo | null;
  liveHotspots: LiveHotspot[];
  savedHotspots: ProgramHotspot[];
  loading: boolean;
  activeCategory: SpotType;
  isPickingHotspot: boolean;
  onPickHotspotOnMap: () => void;
  onClearLive: () => void;
  onSearchCategory: (cat: SpotType, customQuery?: string) => void;
  onSelectLive: (spot: LiveHotspot) => void;
  onSaveLive: (spot: LiveHotspot) => void;
  onSelectSaved: (spot: ProgramHotspot) => void;
  onDeleteSaved: (id: string) => void;
  currentUserId: string | null;
  isAdmin: boolean;
}

const STATUS_BADGE: Record<ProgramHotspot['status'], string> = {
  idea: 'bg-[#F3EEE7] text-[#5B5246]',
  checking: 'bg-[#FEF3C7] text-[#92400E]',
  confirmed: 'bg-[#DCFCE7] text-[#166534]',
  completed: 'bg-[#E0E7FF] text-[#3730A3]',
};

export function HotspotsPanel({
  city,
  liveHotspots,
  savedHotspots,
  loading,
  activeCategory,
  isPickingHotspot,
  onPickHotspotOnMap,
  onClearLive,
  onSearchCategory,
  onSelectLive,
  onSaveLive,
  onSelectSaved,
  onDeleteSaved,
  currentUserId,
  isAdmin,
}: HotspotsPanelProps) {
  const [customQuery, setCustomQuery] = useState('');

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customQuery.trim()) return;
    onSearchCategory(activeCategory, customQuery.trim());
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[#151821]">Program Hotspots</h2>
        <p className="mt-0.5 text-xs text-[#6B7280]">
          No default hotspots are added. Coordinators can pin a spot directly on{' '}
          <span className="font-semibold text-[#151821]">{city?.cityName ?? 'the city'}</span> or
          search Google Maps venues below.
        </p>
      </div>

      {/* Create custom hotspot directly on map */}
      <button
        type="button"
        onClick={onPickHotspotOnMap}
        className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold transition ${
          isPickingHotspot
            ? 'bg-[#D97706] text-white shadow-sm'
            : 'bg-[#1D4ED8] text-white shadow-xs hover:bg-[#1E40AF]'
        }`}
      >
        <MapPin className="h-4 w-4" />
        {isPickingHotspot ? 'Tap anywhere on the map...' : 'Create Hotspot on Map'}
      </button>

      {/* Saved Program Spots */}
      {savedHotspots.length > 0 ? (
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
            Saved Hotspots ({savedHotspots.length})
          </div>
          {savedHotspots.map((spot) => (
            <div
              key={spot.id}
              className="soft-card rounded-2xl p-3.5 transition hover:border-[#D97706]/40"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSaved(spot)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[spot.status]}`}
                    >
                      {spot.status}
                    </span>
                    <span className="text-[11px] text-[#6B7280]">{spot.targetRadiusKm} km reach</span>
                  </div>
                  <div className="mt-1 truncate text-sm font-bold text-[#151821]">
                    {spot.title}
                  </div>
                  <div className="truncate text-xs text-[#6B7280]">{spot.addressLabel}</div>
                </button>
                {(currentUserId === spot.ownerId || isAdmin) && (
                  <button
                    type="button"
                    onClick={() => onDeleteSaved(spot.id)}
                    className="rounded-xl bg-[#FDECEC] p-1.5 text-[#C2410C] hover:bg-[#FCD5D5]"
                    aria-label="Remove saved program spot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="soft-card rounded-2xl p-4 text-center text-xs text-[#6B7280]">
          No hotspots created for {city?.cityName ?? 'this city'} yet.
        </div>
      )}

      {/* Optional On-Demand Google Maps Venue Lookup */}
      <div className="space-y-3 border-t border-[#E6E0D6] pt-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
          Search Venues (Optional)
        </div>

        <div className="flex flex-wrap gap-1.5">
          {HOTSPOT_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id && liveHotspots.length > 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSearchCategory(cat.id)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-[#151821] text-white'
                    : 'border border-[#EAE4DA] bg-white text-[#374151] hover:bg-[#F4F0E8]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleCustomSubmit} className="flex gap-2">
          <input
            type="text"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder={`Search venues in ${city?.cityName ?? 'city'}...`}
            className="min-w-0 flex-1 rounded-2xl border border-[#EAE4DA] bg-white px-3 py-2 text-xs text-[#151821] focus:border-[#1D4ED8] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-2xl bg-[#151821] px-4 py-2 text-xs font-bold text-white hover:bg-[#232836]"
          >
            Find
          </button>
        </form>

        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
            Search Results ({liveHotspots.length})
          </span>
          <div className="flex items-center gap-2">
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1D4ED8]" />}
            {liveHotspots.length > 0 && (
              <button
                type="button"
                onClick={onClearLive}
                className="text-[11px] font-semibold text-[#6B7280] hover:text-[#151821]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {!loading && liveHotspots.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[#D8D1C5] bg-white/60 p-3.5 text-center text-xs text-[#6B7280]">
            Tap a category above to search Google Maps venues.
          </div>
        )}

        <div className="space-y-2">
          {liveHotspots.map((spot) => (
            <div
              key={spot.id}
              className="rounded-2xl border border-[#E5DDD1] bg-white p-3 transition hover:border-[#C26D3A]/50"
            >
              <button
                type="button"
                onClick={() => onSelectLive(spot)}
                className="w-full text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#1E242B]">{spot.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6B7280]">
                      <MapPin className="h-3 w-3 shrink-0 text-[#C26D3A]" />
                      <span className="truncate">{spot.address}</span>
                    </div>
                  </div>
                  {spot.rating && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
                      <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                      {spot.rating.toFixed(1)}
                    </span>
                  )}
                </div>
              </button>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectLive(spot)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F3EEE7] px-2.5 py-1 text-[11px] font-medium text-[#1E242B] hover:bg-[#E7DFD3]"
                >
                  <Radio className="h-3 w-3" /> Check reach
                </button>
                <button
                  type="button"
                  onClick={() => onSaveLive(spot)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#C26D3A] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#A6582B]"
                >
                  <Plus className="h-3 w-3" /> Save spot
                </button>
                {spot.googleMapsUri && (
                  <a
                    href={spot.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#2E5E72] hover:underline"
                  >
                    Maps <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
