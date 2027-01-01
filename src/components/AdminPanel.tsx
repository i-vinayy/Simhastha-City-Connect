import React, { useMemo, useState } from 'react';
import {
  Building2,
  Compass,
  Download,
  Lock,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  Radio,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CityInfo,
  LatLng,
  MemberContact,
  MemberLocation,
  MemberRole,
  ProgramHotspot,
} from '../types';
import { escapeCsvCell, formatDistance, haversineKm } from '../utils/geo';

interface AdminPanelProps {
  city: CityInfo | null;
  members: MemberLocation[];
  contacts: Record<string, MemberContact>;
  savedHotspots: ProgramHotspot[];
  focusCenter: LatLng | null;
  focusLabel: string;
  focusRadiusKm: number;
  onFocusRadiusChange: (km: number) => void;
  showMemberReach: boolean;
  onToggleMemberReach: (show: boolean) => void;
  onSelectMember: (m: MemberLocation) => void;
  onSelectProgram: (p: ProgramHotspot) => void;
  onRouteMember: (m: MemberLocation) => void;
  onDeleteMember: (id: string) => void;
  onUpdateProgramStatus: (id: string, status: ProgramHotspot['status']) => void;
  onAddPin: () => void;
  onCreateHotspot: () => void;
  onOpenHotspots: () => void;
  currentUserId: string | null;
  isAdmin: boolean;
  isSignedIn: boolean;
  onPromptSignIn: () => void;
  onSignOut: () => void;
}

const ROLE_LABELS: Record<MemberRole, string> = {
  sahaj_yogi: 'Sahaj Yogi',
  volunteer: 'Volunteer',
  coordinator: 'Coordinator',
};

export function AdminPanel({
  city,
  members,
  contacts,
  savedHotspots,
  focusCenter,
  focusLabel,
  focusRadiusKm,
  onFocusRadiusChange,
  showMemberReach,
  onToggleMemberReach,
  onSelectMember,
  onSelectProgram,
  onRouteMember,
  onDeleteMember,
  onUpdateProgramStatus,
  onAddPin,
  onCreateHotspot,
  onOpenHotspots,
  currentUserId,
  isAdmin,
  isSignedIn,
  onPromptSignIn,
  onSignOut,
}: AdminPanelProps) {
  const [onlyInRadius, setOnlyInRadius] = useState(false);

  const inRadiusMembers = useMemo(() => {
    if (!focusCenter) return members;
    return members.filter(
      (m) => haversineKm(focusCenter, { lat: m.lat, lng: m.lng }) <= focusRadiusKm
    );
  }, [members, focusCenter, focusRadiusKm]);

  const enrichedMembers = useMemo(() => {
    const center = focusCenter ?? city?.center ?? null;
    return members
      .map((m) => {
        const distKm = center ? haversineKm(center, { lat: m.lat, lng: m.lng }) : 0;
        const inRadius = focusCenter ? distKm <= focusRadiusKm : false;
        return { member: m, distKm, inRadius };
      })
      .filter((item) => (onlyInRadius && focusCenter ? item.inRadius : true))
      .sort((a, b) => a.distKm - b.distKm);
  }, [members, focusCenter, city, focusRadiusKm, onlyInRadius]);

  const avgReachKm = useMemo(() => {
    if (members.length === 0) return 0;
    return Math.round(members.reduce((sum, m) => sum + m.reachKm, 0) / members.length);
  }, [members]);

  const centersCount = members.filter((m) => m.locationType === 'center').length;
  const confirmedCount = savedHotspots.filter((h) => h.status === 'confirmed').length;
  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
    .format(new Date())
    .toUpperCase();

  function handleExportCsv() {
    const header = [
      'Name',
      'Role',
      'Type',
      'City',
      'Area',
      'Reach (km)',
      'Availability',
      'Distance to Event (km)',
      'Latitude',
      'Longitude',
      'Notes',
    ];
    const rows = enrichedMembers.map(({ member, distKm }) =>
      [
        member.displayName,
        ROLE_LABELS[member.role],
        member.locationType,
        member.cityName,
        member.areaLabel,
        member.reachKm,
        member.availability,
        focusCenter ? distKm.toFixed(2) : '',
        member.lat,
        member.lng,
        member.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header.map(escapeCsvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${city?.cityKey || 'city'}-sahaj-coordination.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Signature Royal Cobalt Hero Card (inspired by reference UI) */}
      <div className="cobalt-hero rounded-3xl p-4 text-white">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wider text-white/80">
          <span>
            {todayLabel} · {(city?.cityName ?? 'CITY').toUpperCase()}
          </span>
          {isSignedIn && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white transition hover:bg-white/25"
            >
              <LogOut className="h-3 w-3" /> Sign out
            </button>
          )}
        </div>

        <div className="mt-2 flex items-baseline gap-2.5">
          <span className="text-4xl font-extrabold tracking-tight">{members.length}</span>
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
            {members.length === 1 ? 'Active Volunteer' : 'Active Volunteers'}
          </span>
        </div>

        <p className="mt-1.5 text-xs text-white/85">
          {focusCenter
            ? `${inRadiusMembers.length} within ${focusRadiusKm} km of ${focusLabel}`
            : `Centers: ${centersCount} · Avg reach: ${avgReachKm} km · Hotspots: ${savedHotspots.length}`}
        </p>

        {/* 3 Quick Action Tiles */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onAddPin}
            className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white/18 px-2 py-3 text-center text-xs font-semibold text-white transition hover:bg-white/28"
          >
            <Plus className="h-4 w-4" />
            <span>Add Pin</span>
          </button>
          <button
            type="button"
            onClick={isSignedIn ? onCreateHotspot : onPromptSignIn}
            className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#0F2A7A]/70 px-2 py-3 text-center text-xs font-semibold text-white transition hover:bg-[#0F2A7A]/90"
          >
            <MapPin className="h-4 w-4" />
            <span>New Spot</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleMemberReach(!showMemberReach)}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3 text-center text-xs font-semibold transition ${
              showMemberReach
                ? 'bg-[#10B981] text-white'
                : 'bg-white text-[#1D4ED8] hover:bg-white/90'
            }`}
          >
            <Radio className="h-4 w-4" />
            <span>{showMemberReach ? 'Rings On' : 'Reach'}</span>
          </button>
        </div>
      </div>

      {/* 2x2 Minimal Stat Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="soft-card rounded-3xl p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Volunteers</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F6EE] text-[#15803D]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#151821]">{members.length}</div>
          <div className="mt-0.5 text-[11px] font-medium text-[#15803D]">
            {focusCenter ? `${inRadiusMembers.length} in radius` : 'Visible to all'}
          </div>
        </div>

        <div className="soft-card rounded-3xl p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Centers</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF0FD] text-[#1D4ED8]">
              <Building2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#151821]">{centersCount}</div>
          <div className="mt-0.5 text-[11px] text-[#6B7280]">Active hubs</div>
        </div>

        <button
          type="button"
          onClick={onOpenHotspots}
          className="soft-card rounded-3xl p-4 text-left transition hover:border-[#D97706]/40"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Hotspots</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FEF6E6] text-[#B45309]">
              <MapPin className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#B45309]">{savedHotspots.length}</div>
          <div className="mt-0.5 text-[11px] text-[#6B7280]">{confirmedCount} confirmed</div>
        </button>

        <div className="soft-card rounded-3xl p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Avg Reach</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FDECEC] text-[#C2410C]">
              <Compass className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#151821]">
            {avgReachKm} <span className="text-sm font-semibold text-[#6B7280]">km</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#6B7280]">Travel coverage</div>
        </div>
      </div>

      {/* Event Reach Slider Card */}
      <div className="soft-card rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#151821]">Event Reach Radius</span>
          <span className="rounded-full bg-[#FEF6E6] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309]">
            {focusRadiusKm} km
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[#6B7280]">
          {focusCenter
            ? `Centered on ${focusLabel} · ${inRadiusMembers.length} of ${members.length} reachable`
            : 'Tap any pin on the map and choose "Check reach" to measure distance.'}
        </p>
        <input
          type="range"
          min={1}
          max={30}
          value={focusRadiusKm}
          onChange={(e) => onFocusRadiusChange(Number(e.target.value))}
          className="mt-2.5 w-full accent-[#1D4ED8]"
        />
        {focusCenter && (
          <label className="mt-2 flex items-center gap-2 text-xs font-medium text-[#4B5563]">
            <input
              type="checkbox"
              checked={onlyInRadius}
              onChange={(e) => setOnlyInRadius(e.target.checked)}
              className="rounded accent-[#1D4ED8]"
            />
            Show only volunteers inside {focusRadiusKm} km
          </label>
        )}
      </div>

      {/* Admin Control Login / Moderation Section */}
      {!isSignedIn ? (
        <div className="soft-card rounded-3xl p-5 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF0FD] text-[#1D4ED8]">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[#151821]">Admin Control Login Required</h3>
          <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
            Everyone can view volunteer pins on the map. Sign in as admin to create hotspots, view
            private phone/email contacts, remove pins, or export reports.
          </p>
          <button
            type="button"
            onClick={onPromptSignIn}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1D4ED8] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#1E40AF]"
          >
            <Shield className="h-4 w-4" /> Sign in with Google
          </button>
        </div>
      ) : (
        <div className="soft-card rounded-3xl p-4">
          <div className="flex items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#E8F6EE] text-[#15803D]">
                <Shield className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-[#151821]">
                  {isAdmin ? 'Admin Controls' : 'Coordinator Controls'}
                </div>
                <div className="text-[10px] text-[#6B7280]">
                  {isAdmin ? 'Full contacts & moderation unlocked' : 'Create & manage your hotspots'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={enrichedMembers.length === 0}
              className="inline-flex items-center gap-1 rounded-full bg-[#F4F0E8] px-3 py-1.5 text-[11px] font-semibold text-[#151821] hover:bg-[#E7E1D6] disabled:opacity-45"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          </div>

          {enrichedMembers.length === 0 ? (
            <p className="py-3 text-center text-xs text-[#6B7280]">
              No volunteer pins in {city?.cityName ?? 'this city'} yet.
            </p>
          ) : (
            <div className="space-y-2 border-t border-[#F1ECE4] pt-3">
              {enrichedMembers.map(({ member, distKm }) => {
                const privateContact = contacts[member.id];
                const canManage = currentUserId === member.ownerId || isAdmin;
                return (
                  <div
                    key={member.id}
                    className="flex items-start justify-between gap-2 rounded-2xl bg-[#FAF8F4] p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectMember(member)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[#151821]">
                          {member.displayName}
                        </span>
                        {focusCenter && (
                          <span className="rounded-full bg-[#E8F6EE] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                            {formatDistance(distKm)}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-[#6B7280]">{member.areaLabel}</div>
                      {privateContact &&
                        (privateContact.contactPhone || privateContact.contactEmail) && (
                          <div className="mt-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                            {[privateContact.contactPhone, privateContact.contactEmail]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      {focusCenter && (
                        <button
                          type="button"
                          onClick={() => onRouteMember(member)}
                          className="rounded-lg bg-[#EAF0FD] p-1.5 text-[#1D4ED8] hover:bg-[#DBEAFE]"
                          aria-label="Route"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onDeleteMember(member.id)}
                          className="rounded-lg bg-[#FDECEC] p-1.5 text-[#C2410C] hover:bg-[#FCD5D5]"
                          aria-label={`Remove ${member.displayName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {savedHotspots.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-[#F1ECE4] pt-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                Hotspot Status
              </div>
              {savedHotspots.map((spot) => {
                const canEdit = currentUserId === spot.ownerId || isAdmin;
                return (
                  <div
                    key={spot.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[#FAF8F4] px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProgram(spot)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-semibold text-[#151821]">
                        {spot.title}
                      </div>
                    </button>
                    {canEdit ? (
                      <select
                        value={spot.status}
                        onChange={(e) =>
                          onUpdateProgramStatus(spot.id, e.target.value as ProgramHotspot['status'])
                        }
                        className="rounded-lg border border-[#EAE4DA] bg-white px-2 py-1 text-[11px] font-semibold text-[#151821]"
                      >
                        <option value="idea">Idea</option>
                        <option value="checking">Checking</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="completed">Completed</option>
                      </select>
                    ) : (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold capitalize text-[#6B7280]">
                        {spot.status}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
