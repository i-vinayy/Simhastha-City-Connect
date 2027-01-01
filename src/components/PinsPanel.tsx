import React, { useMemo, useState } from 'react';
import { MapPin, Navigation, Plus, Search, Users } from 'lucide-react';
import type { CityInfo, LatLng, MemberLocation, MemberRole } from '../types';
import { formatDistance, haversineKm } from '../utils/geo';

interface PinsPanelProps {
  city: CityInfo | null;
  members: MemberLocation[];
  focusCenter: LatLng | null;
  focusRadiusKm: number;
  onSelectMember: (m: MemberLocation) => void;
  onRouteMember: (m: MemberLocation) => void;
  onAddPin: () => void;
}

const ROLE_LABELS: Record<MemberRole, string> = {
  sahaj_yogi: 'Sahaj Yogi',
  volunteer: 'Volunteer',
  coordinator: 'Coordinator',
};

export function PinsPanel({
  city,
  members,
  focusCenter,
  focusRadiusKm,
  onSelectMember,
  onRouteMember,
  onAddPin,
}: PinsPanelProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | MemberRole>('all');

  const items = useMemo(() => {
    const center = focusCenter ?? city?.center ?? null;
    const q = search.trim().toLowerCase();
    return members
      .map((m) => ({
        member: m,
        distKm: center ? haversineKm(center, { lat: m.lat, lng: m.lng }) : 0,
        inRadius: focusCenter ? haversineKm(focusCenter, { lat: m.lat, lng: m.lng }) <= focusRadiusKm : false,
      }))
      .filter(({ member }) => (roleFilter === 'all' ? true : member.role === roleFilter))
      .filter(({ member }) =>
        q
          ? member.displayName.toLowerCase().includes(q) ||
            member.areaLabel.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => a.distKm - b.distKm);
  }, [members, city, focusCenter, focusRadiusKm, roleFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#151821]">
            Volunteers in {city?.cityName ?? 'City'}
          </h2>
          <p className="text-xs text-[#6B7280]">
            {members.length} shared location{members.length === 1 ? '' : 's'} visible on the map
          </p>
        </div>
        <button
          type="button"
          onClick={onAddPin}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E40AF]"
        >
          <Plus className="h-3.5 w-3.5" /> Add Pin
        </button>
      </div>

      {/* Search + Role Filter */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 rounded-2xl border border-[#EAE4DA] bg-white px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name or area..."
            className="w-full bg-transparent text-xs text-[#151821] placeholder:text-[#9CA3AF] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['all', 'sahaj_yogi', 'volunteer', 'coordinator'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                roleFilter === r
                  ? 'bg-[#151821] text-white'
                  : 'border border-[#EAE4DA] bg-white text-[#4B5563] hover:bg-[#F4F0E8]'
              }`}
            >
              {r === 'all' ? 'All' : ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Clean Card List */}
      {items.length === 0 ? (
        <div className="soft-card rounded-3xl p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF0FD] text-[#1D4ED8]">
            <Users className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#151821]">No matching locations yet</p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Be the first to share a volunteer or center location in {city?.cityName ?? 'this city'}.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map(({ member, distKm, inRadius }) => {
            const isCenter = member.locationType === 'center';
            return (
              <div
                key={member.id}
                className={`soft-card rounded-2xl p-3.5 transition ${
                  focusCenter && inRadius ? 'ring-2 ring-[#10B981]/50' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectMember(member)}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white ${
                      isCenter ? 'bg-[#0F766E]' : 'bg-[#1D4ED8]'
                    }`}
                  >
                    {member.displayName.slice(0, 1).toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectMember(member)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[#151821]">
                        {member.displayName}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isCenter
                            ? 'bg-[#E6F7F4] text-[#0F766E]'
                            : 'bg-[#EAF0FD] text-[#1D4ED8]'
                        }`}
                      >
                        {ROLE_LABELS[member.role]}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-[#6B7280]">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{member.areaLabel}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#6B7280]">
                      <span>{member.reachKm} km reach</span>
                      <span>•</span>
                      <span className="capitalize">{member.availability}</span>
                      {focusCenter && (
                        <>
                          <span>•</span>
                          <span className="font-semibold text-[#15803D]">
                            {formatDistance(distKm)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                  {focusCenter && (
                    <button
                      type="button"
                      onClick={() => onRouteMember(member)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FD] text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
                      title="Show road route"
                      aria-label={`Route from ${member.displayName}`}
                    >
                      <Navigation className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
