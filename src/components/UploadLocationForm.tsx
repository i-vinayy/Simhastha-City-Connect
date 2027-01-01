import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, ShieldCheck, Trash2 } from 'lucide-react';
import { reverseGeocode } from '../api/maps';
import type {
  Availability,
  CityInfo,
  LatLng,
  LocationType,
  MemberContact,
  MemberLocation,
  MemberRole,
} from '../types';

interface UploadLocationFormProps {
  city: CityInfo | null;
  draftCoords: LatLng | null;
  onDraftCoordsChange: (coords: LatLng | null) => void;
  pickMode: boolean;
  onTogglePickMode: (active: boolean) => void;
  existingMine: MemberLocation[];
  contacts: Record<string, MemberContact>;
  isAdmin: boolean;
  userDisplayName: string;
  userEmail: string;
  onSave: (payload: {
    id?: string;
    displayName: string;
    role: MemberRole;
    locationType: LocationType;
    areaLabel: string;
    lat: number;
    lng: number;
    reachKm: number;
    availability: Availability;
    notes: string;
    isShared: boolean;
    contactPhone: string;
    contactEmail: string;
    cityKey: string;
    cityName: string;
    stateName: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onError: (msg: string) => void;
}

export function UploadLocationForm({
  city,
  draftCoords,
  onDraftCoordsChange,
  pickMode,
  onTogglePickMode,
  existingMine,
  contacts,
  isAdmin,
  userDisplayName,
  userEmail,
  onSave,
  onDelete,
  onError,
}: UploadLocationFormProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(userDisplayName || '');
  const [role, setRole] = useState<MemberRole>('sahaj_yogi');
  const [locationType, setLocationType] = useState<LocationType>('home');
  const [areaLabel, setAreaLabel] = useState('');
  const [reachKm, setReachKm] = useState(8);
  const [availability, setAvailability] = useState<Availability>('both');
  const [notes, setNotes] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [consent, setConsent] = useState(true);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const emailPrefilledRef = useRef(false);
  const [detectedCity, setDetectedCity] = useState<{
    cityKey: string;
    cityName: string;
    stateName: string;
  } | null>(null);

  useEffect(() => {
    if (!displayName && userDisplayName) setDisplayName(userDisplayName);
    if (!editingId && !emailPrefilledRef.current && userEmail) {
      setContactEmail(userEmail);
      emailPrefilledRef.current = true;
    }
  }, [userDisplayName, userEmail, displayName, editingId]);

  useEffect(() => {
    if (!draftCoords) return;
    let cancelled = false;
    reverseGeocode(draftCoords)
      .then((info) => {
        if (cancelled) return;
        // Keep area label to city/area rather than forcing exact street address
        setAreaLabel((prev) => prev || `${info.cityName} area`);
        setDetectedCity({
          cityKey: info.cityKey,
          cityName: info.cityName,
          stateName: info.stateName,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setAreaLabel((prev) => prev || `${city?.cityName ?? 'City'} area`);
      });
    return () => {
      cancelled = true;
    };
  }, [draftCoords, city]);

  function handleUseGps() {
    if (!navigator.geolocation) {
      onError('Geolocation is not supported by your browser. Tap "Pick on Map" instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onDraftCoordsChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        onTogglePickMode(false);
      },
      (err) => {
        setLocating(false);
        onError(err.message || 'Could not access device location. You can pick directly on the map.');
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  function startEdit(item: MemberLocation) {
    const existingContact = contacts[item.id];
    setEditingId(item.id);
    setDisplayName(item.displayName);
    setRole(item.role);
    setLocationType(item.locationType);
    setAreaLabel(item.areaLabel);
    setReachKm(item.reachKm);
    setAvailability(item.availability);
    setNotes(item.notes || '');
    setContactPhone(existingContact?.contactPhone || '');
    setContactEmail(existingContact?.contactEmail || '');
    emailPrefilledRef.current = true;
    setConsent(item.isShared);
    setDetectedCity({
      cityKey: item.cityKey,
      cityName: item.cityName,
      stateName: item.stateName || '',
    });
    onDraftCoordsChange({ lat: item.lat, lng: item.lng });
  }

  function resetForm() {
    setEditingId(null);
    setAreaLabel('');
    setNotes('');
    setContactPhone('');
    setContactEmail('');
    emailPrefilledRef.current = true;
    setDetectedCity(null);
    onDraftCoordsChange(null);
    onTogglePickMode(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      onError('Please enter your name.');
      return;
    }
    if (!draftCoords) {
      onError('Please pick your location using GPS or tap directly on the map.');
      return;
    }
    if (!consent) {
      onError('Please confirm consent to share your approximate location with signed-in members.');
      return;
    }

    const activeCity = detectedCity ?? (city ? { cityKey: city.cityKey, cityName: city.cityName, stateName: city.stateName } : null);
    if (!activeCity) {
      onError('Select a city first.');
      return;
    }

    // Round home pin coordinates to ~110m precision (3 decimals) for neighborhood privacy
    const savedLat = locationType === 'home' ? Number(draftCoords.lat.toFixed(3)) : draftCoords.lat;
    const savedLng = locationType === 'home' ? Number(draftCoords.lng.toFixed(3)) : draftCoords.lng;

    setSaving(true);
    try {
      await onSave({
        id: editingId ?? undefined,
        displayName: displayName.trim().slice(0, 80),
        role: !isAdmin && role === 'coordinator' && !editingId ? 'volunteer' : role,
        locationType,
        areaLabel: (areaLabel.trim() || `${activeCity.cityName} area`).slice(0, 160),
        lat: savedLat,
        lng: savedLng,
        reachKm: Math.min(Math.max(Math.round(reachKm), 1), 100),
        availability,
        notes: notes.trim().slice(0, 240),
        isShared: consent,
        contactPhone: contactPhone.trim().slice(0, 40),
        contactEmail: contactEmail.trim().slice(0, 120),
        ...activeCity,
      });
      resetForm();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save your location.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[#151821]">
          {editingId ? 'Update Your Location' : 'Share Your Location'}
        </h2>
        <p className="mt-0.5 text-xs text-[#6B7280]">
          Pin your home, center, or volunteer spot in{' '}
          <span className="font-semibold text-[#151821]">{city?.cityName ?? 'your city'}</span>. No
          login required.
        </p>
      </div>

      {/* Location Picker Actions */}
      <div className="soft-card rounded-3xl p-3.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#1D4ED8] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
            Use My GPS
          </button>
          <button
            type="button"
            onClick={() => onTogglePickMode(!pickMode)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-bold transition ${
              pickMode
                ? 'border-[#E11D48] bg-[#E11D48] text-white'
                : 'border-[#EAE4DA] bg-[#F4F0E8] text-[#151821] hover:bg-[#E7E1D6]'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            {pickMode ? 'Tap Map...' : 'Pick on Map'}
          </button>
        </div>

        {draftCoords && (
          <div className="mt-2.5 rounded-2xl bg-[#EAF0FD] px-3 py-2 text-xs text-[#1E3A8A]">
            <div className="font-bold">
              Pin set ({draftCoords.lat.toFixed(4)}, {draftCoords.lng.toFixed(4)})
              {detectedCity ? ` · ${detectedCity.cityName}` : ''}
            </div>
            <div className="mt-0.5 truncate text-[#1D4ED8]">{areaLabel || 'Resolving area...'}</div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">Your Name</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={80}
            placeholder="e.g., Vinay"
            className="w-full rounded-xl border border-[#DFD7CB] bg-white px-3 py-2 text-sm text-[#1E242B] focus:border-[#2E5E72] focus:outline-none focus:ring-2 focus:ring-[#2E5E72]/15"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">Your Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
              className="w-full rounded-xl border border-[#DFD7CB] bg-white px-2.5 py-2 text-xs text-[#1E242B] focus:border-[#2E5E72] focus:outline-none"
            >
              <option value="sahaj_yogi">Sahaj Yogi</option>
              <option value="volunteer">Volunteer / Worker</option>
              {(isAdmin || role === 'coordinator') && (
                <option value="coordinator">City Coordinator</option>
              )}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">Location Type</label>
            <select
              value={locationType}
              onChange={(e) => setLocationType(e.target.value as LocationType)}
              className="w-full rounded-xl border border-[#DFD7CB] bg-white px-2.5 py-2 text-xs text-[#1E242B] focus:border-[#2E5E72] focus:outline-none"
            >
              <option value="home">Home</option>
              <option value="center">Meditation Center</option>
              <option value="hub">Volunteer Hub</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">
            Colony / Area / Landmark (avoid house number)
          </label>
          <input
            type="text"
            value={areaLabel}
            onChange={(e) => setAreaLabel(e.target.value)}
            maxLength={160}
            placeholder="e.g., Freeganj, near Tower Chowk"
            className="w-full rounded-xl border border-[#DFD7CB] bg-white px-3 py-2 text-sm text-[#1E242B] focus:border-[#2E5E72] focus:outline-none focus:ring-2 focus:ring-[#2E5E72]/15"
            required
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs font-medium text-[#374151]">
            <span>How far can you travel for programs?</span>
            <span className="font-semibold text-[#2E5E72]">{reachKm} km</span>
          </div>
          <input
            type="range"
            min={1}
            max={50}
            value={reachKm}
            onChange={(e) => setReachKm(Number(e.target.value))}
            className="w-full accent-[#2E5E72]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">Availability</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['weekdays', 'weekends', 'both'] as Availability[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setAvailability(opt)}
                className={`rounded-xl border py-1.5 text-xs font-medium capitalize transition ${
                  availability === opt
                    ? 'border-[#2E5E72] bg-[#E8F0F3] text-[#2E5E72]'
                    : 'border-[#DFD7CB] bg-white text-[#5B6470] hover:bg-[#F7F3ED]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#374151]">
            Optional Coordination Note
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={240}
            rows={2}
            placeholder="e.g., Available Sunday mornings, can bring mats or sound speaker."
            className="w-full resize-none rounded-xl border border-[#DFD7CB] bg-white px-3 py-2 text-xs text-[#1E242B] focus:border-[#2E5E72] focus:outline-none"
          />
        </div>

        <div className="rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#3D7A5E]" />
            Private Contact (Visible only to you & city admins)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              maxLength={40}
              placeholder="Phone (optional)"
              className="w-full rounded-lg border border-[#DFD7CB] bg-white px-2.5 py-1.5 text-xs text-[#1E242B] focus:border-[#2E5E72] focus:outline-none"
            />
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              maxLength={120}
              placeholder="Email (optional)"
              className="w-full rounded-lg border border-[#DFD7CB] bg-white px-2.5 py-1.5 text-xs text-[#1E242B] focus:border-[#2E5E72] focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[#4B5563]">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 rounded accent-[#2E5E72]"
          />
          <span>
            I voluntarily share this approximate neighborhood pin (rounded for homes) on the city
            map for Sahaj Yoga public program planning. No sign-in required.
          </span>
        </label>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1D4ED8] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingId ? 'Save Changes' : 'Share My Location'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-[#D8CFC3] bg-white px-3 py-2.5 text-xs font-medium text-[#374151] hover:bg-[#F3EEE7]"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {existingMine.length > 0 && (
        <div className="border-t border-[#E8E2D9] pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
            Your Saved Pins
          </h3>
          <div className="mt-2 space-y-2">
            {existingMine.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E5DDD1] bg-white p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#1E242B]">
                    {item.displayName}{' '}
                    <span className="text-xs font-normal text-[#6B7280]">· {item.cityName}</span>
                  </div>
                  <div className="truncate text-xs text-[#5B6470]">{item.areaLabel}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    className="rounded-lg bg-[#F3EEE7] px-2.5 py-1 text-xs font-medium text-[#1E242B] hover:bg-[#E7DFD3]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    className="rounded-lg p-1.5 text-[#9B2C2C] hover:bg-[#FEE2E2]"
                    aria-label="Delete saved location"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
