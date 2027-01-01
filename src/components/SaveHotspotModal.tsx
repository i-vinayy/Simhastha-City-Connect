import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { LiveHotspot, ProgramStatus, SpotType } from '../types';

const SPOT_TYPE_OPTIONS: Array<{ value: SpotType; label: string }> = [
  { value: 'park', label: 'Park / Garden' },
  { value: 'hall', label: 'Community Hall' },
  { value: 'school', label: 'School / College' },
  { value: 'auditorium', label: 'Auditorium' },
  { value: 'temple', label: 'Temple / Ashram' },
  { value: 'square', label: 'Public Ground' },
  { value: 'other', label: 'Other Venue' },
];

interface SaveHotspotModalProps {
  spot: LiveHotspot;
  cityName: string;
  isCustom?: boolean;
  onClose: () => void;
  onSave: (details: {
    title: string;
    spotType: SpotType;
    addressLabel: string;
    targetRadiusKm: number;
    capacityEstimate?: number;
    status: ProgramStatus;
    scheduledDate?: string;
    notes?: string;
  }) => Promise<void>;
}

export function SaveHotspotModal({ spot, cityName, isCustom, onClose, onSave }: SaveHotspotModalProps) {
  const [title, setTitle] = useState(isCustom ? '' : spot.name.slice(0, 120));
  const [spotType, setSpotType] = useState<SpotType>(spot.spotType || 'other');
  const [addressLabel, setAddressLabel] = useState((spot.address || '').slice(0, 200));
  const [targetRadiusKm, setTargetRadiusKm] = useState(5);
  const [capacity, setCapacity] = useState('');
  const [status, setStatus] = useState<ProgramStatus>('idea');
  const [scheduledDate, setScheduledDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter a name for this program spot.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const capNum = capacity ? Number(capacity) : undefined;
      await onSave({
        title: title.trim().slice(0, 120),
        spotType,
        addressLabel: (addressLabel.trim() || `${cityName} venue`).slice(0, 200),
        targetRadiusKm: Math.min(Math.max(Math.round(targetRadiusKm), 1), 50),
        capacityEstimate:
          capNum && Number.isFinite(capNum) && capNum >= 1 ? Math.min(Math.round(capNum), 50000) : undefined,
        status,
        scheduledDate: scheduledDate || undefined,
        notes: notes.trim().slice(0, 300) || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save program spot.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E242B]/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[#E5DDD1] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-[#151821]">
              {isCustom ? 'Create Program Hotspot' : 'Save as Program Spot'}
            </h3>
            <p className="mt-0.5 text-xs text-[#5B6470]">
              Add this venue to the {cityName} coordination map.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[#6B7280] hover:bg-[#F3EEE7]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">Spot Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="e.g., Dussehra Maidan Morning Session"
              className="w-full rounded-xl border border-[#DFD7CB] px-3 py-2 text-sm text-[#1E242B] focus:border-[#C26D3A] focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">Venue Type</label>
              <select
                value={spotType}
                onChange={(e) => setSpotType(e.target.value as SpotType)}
                className="w-full rounded-xl border border-[#DFD7CB] bg-white px-2.5 py-2 text-xs text-[#1E242B]"
              >
                {SPOT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProgramStatus)}
                className="w-full rounded-xl border border-[#DFD7CB] bg-white px-2.5 py-2 text-xs text-[#1E242B]"
              >
                <option value="idea">Idea</option>
                <option value="checking">Checking Permission</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">
              Area / Address Landmark
            </label>
            <input
              type="text"
              value={addressLabel}
              onChange={(e) => setAddressLabel(e.target.value)}
              maxLength={200}
              placeholder={`e.g., Freeganj Park, ${cityName}`}
              className="w-full rounded-xl border border-[#DFD7CB] px-3 py-2 text-xs text-[#1E242B] focus:border-[#C26D3A] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                Est. Capacity
              </label>
              <input
                type="number"
                min={1}
                max={50000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="e.g., 50"
                className="w-full rounded-xl border border-[#DFD7CB] px-3 py-2 text-xs text-[#1E242B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                Target Reach ({targetRadiusKm} km)
              </label>
              <input
                type="range"
                min={1}
                max={30}
                value={targetRadiusKm}
                onChange={(e) => setTargetRadiusKm(Number(e.target.value))}
                className="mt-2 w-full accent-[#C26D3A]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                Planned Date (opt.)
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-xl border border-[#DFD7CB] px-2.5 py-1.5 text-xs text-[#1E242B]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">
              Notes (seating, shade, sound, timings — no phone/email)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="e.g., Morning shade near east lawn, good footfall. Avoid personal phone/email here."
              className="w-full resize-none rounded-xl border border-[#DFD7CB] px-3 py-2 text-xs text-[#1E242B]"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[#DFD7CB] py-2.5 text-xs font-semibold text-[#374151] hover:bg-[#F3EEE7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Program Spot
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
