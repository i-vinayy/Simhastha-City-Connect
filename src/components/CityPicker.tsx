import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Search, X, Loader2 } from 'lucide-react';
import { fetchAutocomplete, fetchPlaceDetails, geocodeCity, type AutocompleteSuggestion } from '../api/maps';
import type { CityInfo } from '../types';

const QUICK_CITIES = ['Ujjain', 'Indore', 'Bhopal', 'Pune', 'Delhi', 'Mumbai', 'Bengaluru'];

interface CityPickerProps {
  currentCity: CityInfo | null;
  onSelectCity: (city: CityInfo) => void;
  onError: (msg: string) => void;
}

export function CityPicker({ currentCity, onSelectCity, onError }: CityPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const sessionTokenRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const failedQueryRef = useRef<string | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || !open) {
      setSuggestions([]);
      return;
    }
    if (failedQueryRef.current === trimmed) return;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        sessionTokenRef.current ??= crypto.randomUUID();
        const items = await fetchAutocomplete(trimmed, sessionTokenRef.current, { cityOnly: true });
        setSuggestions(items);
        failedQueryRef.current = null;
      } catch (err) {
        failedQueryRef.current = trimmed;
        onError(err instanceof Error ? err.message : 'Unable to search cities right now.');
      } finally {
        setLoading(false);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [query, open, onError]);

  async function pickSuggestion(s: AutocompleteSuggestion) {
    setLoading(true);
    setOpen(false);
    try {
      const city = await fetchPlaceDetails(s.placeId, sessionTokenRef.current ?? undefined);
      sessionTokenRef.current = null;
      setQuery('');
      onSelectCity(city);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load city details.');
    } finally {
      setLoading(false);
    }
  }

  async function pickQuickCity(name: string) {
    setLoading(true);
    setOpen(false);
    try {
      const city = await geocodeCity(`${name}, India`);
      setQuery('');
      onSelectCity(city);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Could not locate ${name}.`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="flex items-center gap-2 rounded-full border border-white/60 bg-white/95 px-3.5 py-2 shadow-[0_8px_24px_-8px_rgba(21,24,33,0.22)] backdrop-blur-md transition focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/20">
        {loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1D4ED8]" />
        ) : (
          <Search className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
        )}
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            failedQueryRef.current = null;
          }}
          placeholder={
            currentCity
              ? `${currentCity.cityName}${currentCity.stateName ? `, ${currentCity.stateName}` : ''} — Switch city`
              : 'Search any city in India...'
          }
          className="w-full bg-transparent text-xs font-medium text-[#151821] placeholder:text-[#4B5563] focus:outline-none sm:text-sm"
          aria-label="Search city in India"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
            }}
            className="text-[#8B939E] hover:text-[#151821]"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-3xl border border-[#ECE7DE] bg-white shadow-[0_20px_40px_-14px_rgba(21,24,33,0.22)]">
          {suggestions.length > 0 && (
            <div className="border-b border-[#F1ECE4] py-1.5">
              <div className="px-4 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                Matching Cities
              </div>
              {suggestions.map((s) => (
                <button
                  key={s.placeId}
                  type="button"
                  onClick={() => pickSuggestion(s)}
                  className="flex w-full items-start gap-2.5 px-4 py-2 text-left text-sm transition hover:bg-[#EFF4FF]"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#151821]">{s.mainText}</div>
                    {s.secondaryText && (
                      <div className="truncate text-xs text-[#6B7280]">{s.secondaryText}</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="p-3.5">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
              Quick Cities
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CITIES.map((name) => {
                const active = currentCity?.cityName.toLowerCase() === name.toLowerCase();
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => pickQuickCity(name)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#1D4ED8] text-white shadow-xs'
                        : 'bg-[#F4F0E8] text-[#151821] hover:bg-[#E7E1D6]'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
