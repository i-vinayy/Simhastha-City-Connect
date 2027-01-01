import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Flame,
  LayoutGrid,
  MapPin,
  Navigation,
  Plus,
  Radio,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  ensureGoogleSignIn,
  getStandaloneSignInUrl,
  handleFirestoreError,
  logoutUser,
  OperationType,
} from './firebase';
import { computeRoadRoute, geocodeCity, reverseGeocode, searchHotspotsText } from './api/maps';
import type {
  ActiveTab,
  Availability,
  CityInfo,
  LatLng,
  LiveHotspot,
  LocationType,
  MapPinSelection,
  MemberContact,
  MemberLocation,
  MemberRole,
  ProgramHotspot,
  ProgramStatus,
  RoutePreview,
  SpotType,
} from './types';
import { formatDistance, haversineKm } from './utils/geo';
import { CityPicker } from './components/CityPicker';
import { CityMap } from './components/CityMap';
import { HOTSPOT_CATEGORIES, HotspotsPanel } from './components/HotspotsPanel';
import { UploadLocationForm } from './components/UploadLocationForm';
import { PinsPanel } from './components/PinsPanel';
import { AdminPanel } from './components/AdminPanel';
import { SaveHotspotModal } from './components/SaveHotspotModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [city, setCity] = useState<CityInfo | null>(null);
  // Start directly on full-screen Map view so the user sees maximum map immediately
  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [sheetHeightPct, setSheetHeightPct] = useState(56);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const mapStageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ startY: number; startPct: number; moved: boolean } | null>(null);

  const [members, setMembers] = useState<MemberLocation[]>([]);
  const [myLocations, setMyLocations] = useState<MemberLocation[]>([]);
  const [contacts, setContacts] = useState<Record<string, MemberContact>>({});
  const [savedHotspots, setSavedHotspots] = useState<ProgramHotspot[]>([]);
  const [liveHotspots, setLiveHotspots] = useState<LiveHotspot[]>([]);
  const [hotspotCategory, setHotspotCategory] = useState<SpotType>('park');
  const [loadingHotspots, setLoadingHotspots] = useState(false);

  const [selectedPin, setSelectedPin] = useState<MapPinSelection>(null);
  const [focusCenter, setFocusCenter] = useState<LatLng | null>(null);
  const [focusLabel, setFocusLabel] = useState('');
  const [focusRadiusKm, setFocusRadiusKm] = useState(5);
  const [showMemberReach, setShowMemberReach] = useState(false);

  const [showMembers, setShowMembers] = useState(true);
  const [showLiveHotspots, setShowLiveHotspots] = useState(true);
  const [showSavedHotspots, setShowSavedHotspots] = useState(true);

  const [pickMode, setPickMode] = useState(false);
  const [pickTarget, setPickTarget] = useState<'member' | 'hotspot'>('member');
  const [draftCoords, setDraftCoords] = useState<LatLng | null>(null);
  const [routePreview, setRoutePreview] = useState<RoutePreview | null>(null);
  const [spotToSave, setSpotToSave] = useState<LiveHotspot | null>(null);
  const [isCustomSpot, setIsCustomSpot] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Resolve Ujjain live on startup from Google Maps
  useEffect(() => {
    let cancelled = false;
    geocodeCity('Ujjain, Madhya Pradesh, India')
      .then((info) => {
        if (!cancelled) setCity(info);
      })
      .catch((err) => {
        if (!cancelled) {
          setBannerError(err instanceof Error ? err.message : 'Could not load Ujjain map.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // On-demand Google Maps venue search (only triggered by coordinator)
  const runHotspotSearch = useCallback(
    async (targetCity: CityInfo, category: SpotType, customQuery?: string) => {
      const catMeta = HOTSPOT_CATEGORIES.find((c) => c.id === category);
      const q = customQuery
        ? `${customQuery} in ${targetCity.cityName}, India`
        : `${catMeta?.querySuffix ?? 'public park'} in ${targetCity.cityName}, India`;
      setHotspotCategory(category);
      setLoadingHotspots(true);
      setBannerError(null);
      try {
        const results = await searchHotspotsText(q, targetCity.center, category, 14000);
        setLiveHotspots(results);
        setShowLiveHotspots(true);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Could not load venues from Google Maps.');
      } finally {
        setLoadingHotspots(false);
      }
    },
    []
  );

  // Never auto-create default hotspots on city change
  useEffect(() => {
    if (!city) return;
    setLiveHotspots([]);
    setFocusCenter(null);
    setFocusLabel('');
    setRoutePreview(null);
    setSelectedPin(null);
  }, [city]);

  // Auth listener (optional for coordinators/admins)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        setIsAdmin(false);
        setMyLocations([]);
        setContacts({});
        return;
      }
      setIsAdmin(
        Boolean(nextUser.emailVerified && nextUser.email === 'buildwithcs@gmail.com')
      );
    });
    return () => unsub();
  }, []);

  // Public non-PII reads so everyone can view all volunteer locations & saved hotspots without login
  const loadPublicCityData = useCallback(async (cityKey: string) => {
    try {
      const [locRes, spotRes] = await Promise.all([
        fetch(`/api/locations?cityKey=${encodeURIComponent(cityKey)}`),
        fetch(`/api/hotspots?cityKey=${encodeURIComponent(cityKey)}`),
      ]);
      if (locRes.ok) {
        const locData = await locRes.json().catch(() => ({}));
        if (Array.isArray(locData.locations)) setMembers(locData.locations);
      }
      if (spotRes.ok) {
        const spotData = await spotRes.json().catch(() => ({}));
        if (Array.isArray(spotData.hotspots)) setSavedHotspots(spotData.hotspots);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (!city || user) return;
    loadPublicCityData(city.cityKey);
  }, [city, user, loadPublicCityData]);

  // Real-time Firestore listeners when signed in as coordinator/admin
  useEffect(() => {
    if (!user || !city) return;
    const unsubs: Unsubscribe[] = [];

    const membersQuery = query(
      collection(db, 'memberLocations'),
      where('cityKey', '==', city.cityKey),
      where('isShared', '==', true)
    );
    unsubs.push(
      onSnapshot(
        membersQuery,
        (snap) => setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MemberLocation)),
        (err) => {
          setBannerError('Unable to load shared city locations.');
          handleFirestoreError(err, OperationType.LIST, 'memberLocations');
        }
      )
    );

    const mineQuery = query(collection(db, 'memberLocations'), where('ownerId', '==', user.uid));
    unsubs.push(
      onSnapshot(
        mineQuery,
        (snap) => setMyLocations(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MemberLocation)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'memberLocations')
      )
    );

    const programsQuery = query(
      collection(db, 'programHotspots'),
      where('cityKey', '==', city.cityKey)
    );
    unsubs.push(
      onSnapshot(
        programsQuery,
        (snap) => setSavedHotspots(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProgramHotspot)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'programHotspots')
      )
    );

    let ownContacts: Record<string, MemberContact> = {};
    let cityContacts: Record<string, MemberContact> = {};
    const mergeContacts = () => setContacts({ ...cityContacts, ...ownContacts });

    const myContactsQuery = query(collection(db, 'memberContacts'), where('ownerId', '==', user.uid));
    unsubs.push(
      onSnapshot(
        myContactsQuery,
        (snap) => {
          const next: Record<string, MemberContact> = {};
          snap.docs.forEach((d) => {
            next[d.id] = { id: d.id, ...d.data() } as MemberContact;
          });
          ownContacts = next;
          mergeContacts();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'memberContacts')
      )
    );

    if (isAdmin) {
      const cityContactsQuery = query(
        collection(db, 'memberContacts'),
        where('cityKey', '==', city.cityKey)
      );
      unsubs.push(
        onSnapshot(
          cityContactsQuery,
          (snap) => {
            const next: Record<string, MemberContact> = {};
            snap.docs.forEach((d) => {
              next[d.id] = { id: d.id, ...d.data() } as MemberContact;
            });
            cityContacts = next;
            mergeContacts();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'memberContacts')
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [user, city, isAdmin]);

  async function requireSignIn(): Promise<User | null> {
    if (user) return user;
    try {
      const signedIn = await ensureGoogleSignIn();
      setAuthError(null);
      return signedIn;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setAuthError(
          'Google Sign-In popup could not complete here. Open the app in a new browser tab to sign in.'
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
      return null;
    }
  }

  async function handleSaveLocation(payload: {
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
  }) {
    // New volunteer submissions do NOT require login
    if (!payload.id) {
      const resp = await fetch('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to save your location.');
      }
      const created = data?.location as MemberLocation | undefined;
      if (created && city && created.cityKey === city.cityKey && !user) {
        setMembers((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
      }
      showToast('Your location is now live on the map!');
      setActiveTab('map');
      setFocusCenter({ lat: created?.lat ?? payload.lat, lng: created?.lng ?? payload.lng });
      setFocusLabel(payload.displayName);
      setFocusRadiusKm(payload.reachKm);
      return;
    }

    const activeUser = await requireSignIn();
    if (!activeUser) return;

    const now = new Date().toISOString();
    const docId = payload.id;
    const locRef = doc(db, 'memberLocations', docId);
    const existing = myLocations.find((m) => m.id === docId);

    const record = {
      ownerId: activeUser.uid,
      displayName: payload.displayName,
      role: payload.role,
      locationType: payload.locationType,
      cityKey: payload.cityKey,
      cityName: payload.cityName,
      stateName: payload.stateName,
      areaLabel: payload.areaLabel,
      lat: payload.lat,
      lng: payload.lng,
      reachKm: payload.reachKm,
      availability: payload.availability,
      notes: payload.notes,
      isShared: payload.isShared,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    try {
      const batch = writeBatch(db);
      batch.set(locRef, record);
      const contactRef = doc(db, 'memberContacts', docId);
      if (payload.contactPhone || payload.contactEmail) {
        batch.set(contactRef, {
          ownerId: activeUser.uid,
          cityKey: payload.cityKey,
          contactPhone: payload.contactPhone,
          contactEmail: payload.contactEmail,
          updatedAt: now,
        });
      } else {
        const contactSnap = await getDoc(contactRef);
        if (contactSnap.exists()) batch.delete(contactRef);
      }
      await batch.commit();
      showToast('Location updated.');
      setActiveTab('map');
      setFocusCenter({ lat: payload.lat, lng: payload.lng });
      setFocusLabel(payload.displayName);
      setFocusRadiusKm(payload.reachKm);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `memberLocations/${docId}`);
    }
  }

  async function handleDeleteMember(id: string) {
    const activeUser = await requireSignIn();
    if (!activeUser) return;
    try {
      const contactRef = doc(db, 'memberContacts', id);
      const contactSnap = await getDoc(contactRef);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'memberLocations', id));
      if (contactSnap.exists()) batch.delete(contactRef);
      await batch.commit();
      setSelectedPin(null);
      showToast('Location removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `memberLocations/${id}`);
    }
  }

  async function handleSaveHotspot(details: {
    title: string;
    spotType: SpotType;
    addressLabel: string;
    targetRadiusKm: number;
    capacityEstimate?: number;
    status: ProgramStatus;
    scheduledDate?: string;
    notes?: string;
  }) {
    if (!spotToSave || !city) return;
    const activeUser = await requireSignIn();
    if (!activeUser) return;

    const now = new Date().toISOString();
    const docId = doc(collection(db, 'programHotspots')).id;
    const isRealPlaceId = !isCustomSpot && spotToSave.id && !spotToSave.id.startsWith('custom-');
    const record = {
      ownerId: activeUser.uid,
      organizerName: Array.from(activeUser.displayName || 'Organizer').slice(0, 80).join(''),
      cityKey: city.cityKey,
      cityName: city.cityName,
      title: details.title,
      spotType: details.spotType,
      addressLabel: details.addressLabel,
      ...(isRealPlaceId ? { placeId: spotToSave.id.slice(0, 200) } : {}),
      lat: spotToSave.position.lat,
      lng: spotToSave.position.lng,
      targetRadiusKm: details.targetRadiusKm,
      ...(details.capacityEstimate ? { capacityEstimate: details.capacityEstimate } : {}),
      status: details.status,
      ...(details.scheduledDate ? { scheduledDate: details.scheduledDate } : {}),
      ...(details.notes ? { notes: details.notes } : {}),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'programHotspots', docId), record);
      setShowSavedHotspots(true);
      setIsCustomSpot(false);
      showToast(`Saved "${details.title}" hotspot.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `programHotspots/${docId}`);
    }
  }

  async function handleDeleteProgram(id: string) {
    const activeUser = await requireSignIn();
    if (!activeUser) return;
    try {
      await deleteDoc(doc(db, 'programHotspots', id));
      setSelectedPin(null);
      showToast('Hotspot removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `programHotspots/${id}`);
    }
  }

  async function handleUpdateProgramStatus(id: string, status: ProgramStatus) {
    const activeUser = await requireSignIn();
    if (!activeUser) return;
    try {
      await updateDoc(doc(db, 'programHotspots', id), {
        status,
        updatedAt: new Date().toISOString(),
      });
      showToast('Status updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `programHotspots/${id}`);
    }
  }

  async function handleRouteMember(member: MemberLocation) {
    if (!focusCenter) {
      setBannerError('Tap a hotspot or pin and choose "Check reach" first to compute a route.');
      return;
    }
    try {
      const route = await computeRoadRoute({
        origin: { lat: member.lat, lng: member.lng },
        destination: focusCenter,
        originLabel: member.displayName,
        destinationLabel: focusLabel || 'Selected Venue',
        travelMode: 'DRIVE',
      });
      setRoutePreview(route);
      setSelectedPin(null);
      setActiveTab('map');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to compute road route.');
    }
  }

  async function handleRouteToSpot(coords: LatLng, label: string) {
    const anchor = myLocations[0] ?? members[0];
    const origin = anchor ? { lat: anchor.lat, lng: anchor.lng } : city?.center;
    const originLabel = anchor ? anchor.displayName : city?.cityName || 'City Center';
    if (!origin) return;
    try {
      const route = await computeRoadRoute({
        origin,
        destination: coords,
        originLabel,
        destinationLabel: label,
        travelMode: 'DRIVE',
      });
      setRoutePreview(route);
      setActiveTab('map');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to compute road route.');
    }
  }

  async function handleInstallClick() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }

  function clampSheetPct(val: number) {
    return Math.min(Math.max(val, 22), 86);
  }

  function handleSheetPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button[data-sheet-step]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSheet(true);
    dragStartRef.current = { startY: e.clientY, startPct: sheetHeightPct, moved: false };
  }

  function handleSheetPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    const stage = mapStageRef.current;
    if (!start || !stage) return;
    const deltaY = start.startY - e.clientY;
    if (Math.abs(deltaY) > 4) start.moved = true;
    const stageHeight = stage.getBoundingClientRect().height;
    if (stageHeight <= 0) return;
    setSheetHeightPct(clampSheetPct(start.startPct + (deltaY / stageHeight) * 100));
  }

  function handleSheetPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setIsDraggingSheet(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (start && !start.moved) {
      setSheetHeightPct((prev) => (prev < 66 ? 80 : 48));
    }
  }

  function stepSheet(direction: 'up' | 'down') {
    setSheetHeightPct((prev) => {
      if (direction === 'up') return prev < 56 ? 60 : prev < 78 ? 82 : 86;
      return prev > 66 ? 50 : 28;
    });
  }

  async function handleMapPickCoords(coords: LatLng) {
    setPickMode(false);
    if (pickTarget === 'hotspot') {
      let label = city ? `${city.cityName} spot` : `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
      try {
        const info = await reverseGeocode(coords);
        label = info.formattedAddress || label;
      } catch {
        // Fallback label
      }
      setIsCustomSpot(true);
      setSpotToSave({
        id: `custom-${crypto.randomUUID()}`,
        name: '',
        address: label,
        position: coords,
        spotType: 'park',
      });
      return;
    }
    setDraftCoords(coords);
    setActiveTab('upload');
  }

  const membersInFocusRadius = useMemo(() => {
    if (!focusCenter) return [];
    return members.filter(
      (m) => haversineKm(focusCenter, { lat: m.lat, lng: m.lng }) <= focusRadiusKm
    );
  }, [focusCenter, focusRadiusKm, members]);

  const sheetOpen = activeTab !== 'map';

  function selectTab(next: ActiveTab) {
    if (next === activeTab && next !== 'map') {
      // Tapping the active sheet tab collapses back to full-screen map
      setActiveTab('map');
      setPickMode(false);
      return;
    }
    setActiveTab(next);
    if (next !== 'upload' && next !== 'hotspots') setPickMode(false);
    if (next !== 'map' && sheetHeightPct < 36) setSheetHeightPct(56);
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#F4F0E8]">
      {/* Royal Cobalt Blue Header Bar */}
      <header className="z-30 flex shrink-0 items-center justify-between gap-3 bg-[#1D4ED8] px-3.5 py-2.5 text-white shadow-[0_6px_18px_-8px_rgba(29,78,216,0.55)] sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/18 ring-1 ring-white/25">
            <img src="/icon.svg" alt="" className="h-6 w-6 rounded-lg" />
          </div>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
              Sahaj City Connect
            </h1>
            <p className="truncate text-[11px] font-medium text-white/80">
              {city ? `${city.cityName} · ${members.length} pins` : 'City Volunteer Map'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowMemberReach((v) => !v);
              showToast(!showMemberReach ? 'Travel reach rings shown' : 'Travel reach rings hidden');
            }}
            className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
              showMemberReach
                ? 'bg-white text-[#1D4ED8]'
                : 'bg-white/18 text-white ring-1 ring-white/25 hover:bg-white/25'
            }`}
          >
            Reach
          </button>
          {installPrompt ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1 rounded-full bg-white/18 px-3 py-1.5 text-[11px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/25"
            >
              <Download className="h-3 w-3" /> Install
            </button>
          ) : (
            <button
              type="button"
              onClick={() => selectTab('admin')}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                activeTab === 'admin'
                  ? 'bg-white text-[#1D4ED8]'
                  : 'bg-white/18 text-white ring-1 ring-white/25 hover:bg-white/25'
              }`}
            >
              {isAdmin ? 'Admin ✓' : 'Admin'}
            </button>
          )}
        </div>
      </header>

      {/* Alert Banner */}
      {(bannerError || authError) && (
        <div
          role="alert"
          className="z-30 flex items-center justify-between gap-2 bg-[#FEF2EE] px-4 py-2 text-xs font-medium text-[#9A3412] border-b border-[#F5C5B2]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="truncate">{authError || bannerError}</span>
            {authError && (
              <a
                href={getStandaloneSignInUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 font-bold underline"
              >
                Open Tab
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setBannerError(null);
              setAuthError(null);
            }}
            className="rounded-full p-0.5 hover:bg-[#FDE2D8]"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Full-Screen Map Stage */}
      <div ref={mapStageRef} className="relative min-h-0 flex-1 overflow-hidden">
        <CityMap
          city={city}
          members={members}
          savedHotspots={savedHotspots}
          liveHotspots={liveHotspots}
          selectedPin={selectedPin}
          onSelectPin={setSelectedPin}
          focusCenter={focusCenter}
          focusRadiusKm={focusRadiusKm}
          showMemberReach={showMemberReach}
          pickMode={pickMode}
          pickModeLabel={
            pickTarget === 'hotspot'
              ? 'Tap map to place a hotspot pin'
              : 'Tap map to place your location pin'
          }
          draftCoords={draftCoords}
          onPickCoords={handleMapPickCoords}
          routePreview={routePreview}
          onSetEventCenter={(coords, label) => {
            setFocusCenter(coords);
            setFocusLabel(label);
            showToast(`Reach centered on ${label}`);
          }}
          onSaveLiveHotspot={async (spot) => {
            const u = await requireSignIn();
            if (!u) return;
            setIsCustomSpot(false);
            setSpotToSave(spot);
          }}
          onRouteFromMember={handleRouteMember}
          onRouteToSpot={handleRouteToSpot}
          canRouteFromSelected={Boolean(myLocations.length > 0 || members.length > 0 || city)}
          currentUserId={user?.uid ?? null}
          showMembers={showMembers}
          showLiveHotspots={showLiveHotspots}
          showSavedHotspots={showSavedHotspots}
        />

        {/* Floating Minimalist City Search + Quick Filter Pills */}
        <div className="pointer-events-none absolute left-3 right-3 top-3 z-20 flex flex-col gap-2 md:left-4 md:right-auto md:w-[370px]">
          <div className="pointer-events-auto">
            <CityPicker
              currentCity={city}
              onSelectCity={(nextCity) => {
                setCity(nextCity);
                showToast(`Switched to ${nextCity.cityName}`);
              }}
              onError={(msg) => setBannerError(msg)}
            />
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setShowMembers((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold shadow-[0_4px_14px_-4px_rgba(21,24,33,0.18)] backdrop-blur-md transition ${
                showMembers
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-white/95 text-[#4B5563]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-current opacity-80" />
              Volunteers ({members.length})
            </button>
            <button
              type="button"
              onClick={() => setShowSavedHotspots((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold shadow-[0_4px_14px_-4px_rgba(21,24,33,0.18)] backdrop-blur-md transition ${
                showSavedHotspots
                  ? 'bg-[#D97706] text-white'
                  : 'bg-white/95 text-[#4B5563]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-current opacity-80" />
              Hotspots ({savedHotspots.length})
            </button>
            {liveHotspots.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLiveHotspots((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold shadow-[0_4px_14px_-4px_rgba(21,24,33,0.18)] backdrop-blur-md transition ${
                  showLiveHotspots
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-white/95 text-[#4B5563]'
                }`}
              >
                Venues ({liveHotspots.length})
              </button>
            )}
          </div>
        </div>

        {/* Floating Active Reach Badge on full-screen map */}
        {activeTab === 'map' && focusCenter && !routePreview && (
          <div className="absolute bottom-24 left-3 right-3 z-20 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-full border border-white/60 bg-white/95 px-4 py-2 text-xs shadow-[0_10px_28px_-10px_rgba(21,24,33,0.28)] backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-2">
              <Radio className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
              <span className="truncate font-semibold text-[#151821]">
                {membersInFocusRadius.length} within {focusRadiusKm} km of {focusLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFocusCenter(null)}
              className="shrink-0 rounded-full p-1 text-[#6B7280] hover:bg-[#F4F0E8]"
              aria-label="Clear reach circle"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Floating Route Preview Card */}
        {routePreview && !sheetOpen && (
          <div className="absolute bottom-24 left-3 right-3 z-20 mx-auto max-w-md rounded-3xl border border-white/60 bg-white/95 p-3.5 shadow-[0_14px_34px_-12px_rgba(21,24,33,0.28)] backdrop-blur-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8]">
                  <Navigation className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {routePreview.originLabel} → {routePreview.destinationLabel}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-[#4B5563]">
                  <span className="font-extrabold text-[#151821]">
                    {formatDistance(routePreview.distanceMeters / 1000)}
                  </span>
                  <span>•</span>
                  <span>{routePreview.durationText} by road</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoutePreview(null)}
                className="rounded-full p-1 text-[#6B7280] hover:bg-[#F4F0E8]"
                aria-label="Clear route"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Floating Toast */}
        {toast && (
          <div className="pointer-events-none absolute left-1/2 top-24 z-30 -translate-x-1/2 rounded-full bg-[#151821] px-4 py-2 text-xs font-semibold text-white shadow-xl">
            {toast}
          </div>
        )}

        {/* Resizable Cream Sheet Overlay (Mobile Bottom Sheet / Desktop Floating Left Card) */}
        {sheetOpen && (
          <section
            style={{ '--sheet-height': `${sheetHeightPct}%` } as React.CSSProperties}
            className={`sheet-panel absolute bottom-0 left-0 right-0 z-25 flex flex-col overflow-hidden rounded-t-[28px] border border-[#E6E0D6] bg-[#F4F0E8] shadow-[0_-12px_40px_-12px_rgba(21,24,33,0.22)] md:bottom-auto md:left-4 md:right-auto md:top-[100px] md:w-[376px] md:rounded-[28px] md:shadow-[0_18px_48px_-14px_rgba(21,24,33,0.26)] ${
              isDraggingSheet ? '' : 'transition-[height] duration-200'
            }`}
          >
            {/* Mobile Drag Handle + Up/Down Height Buttons */}
            <div
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={handleSheetPointerUp}
              onPointerCancel={handleSheetPointerUp}
              className="flex h-10 shrink-0 cursor-ns-resize touch-none select-none items-center justify-between border-b border-[#E8E2D8] bg-[#F4F0E8] px-4 md:hidden"
              aria-label="Drag to resize panel"
            >
              <button
                type="button"
                data-sheet-step="down"
                onClick={() => stepSheet('down')}
                className="inline-flex h-6 w-7 items-center justify-center rounded-full bg-white text-[#4B5563] shadow-xs"
                aria-label="Shrink panel"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <span className="h-1.5 w-12 rounded-full bg-[#C9C1B4]" />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-sheet-step="up"
                  onClick={() => stepSheet('up')}
                  className="inline-flex h-6 w-7 items-center justify-center rounded-full bg-white text-[#4B5563] shadow-xs"
                  aria-label="Expand panel"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-sheet-step="close"
                  onClick={() => setActiveTab('map')}
                  className="inline-flex h-6 w-7 items-center justify-center rounded-full bg-white text-[#4B5563] shadow-xs"
                  aria-label="Close panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Desktop subtle close row */}
            <div className="hidden items-center justify-between border-b border-[#E8E2D8] px-4 py-2.5 md:flex">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                {activeTab === 'hotspots'
                  ? 'Hotspots'
                  : activeTab === 'upload'
                    ? 'Add Volunteer Pin'
                    : activeTab === 'pins'
                      ? 'Volunteer Directory'
                      : 'Admin Dashboard'}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('map')}
                className="rounded-full bg-white p-1 text-[#6B7280] shadow-xs hover:text-[#151821]"
                aria-label="Show full map"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="panel-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-24 pt-3.5 md:pb-5">
              {activeTab === 'hotspots' && (
                <HotspotsPanel
                  city={city}
                  liveHotspots={liveHotspots}
                  savedHotspots={savedHotspots}
                  loading={loadingHotspots}
                  activeCategory={hotspotCategory}
                  isPickingHotspot={pickMode && pickTarget === 'hotspot'}
                  onPickHotspotOnMap={async () => {
                    const u = await requireSignIn();
                    if (!u) return;
                    setPickTarget('hotspot');
                    setPickMode(true);
                    setActiveTab('map');
                    showToast('Tap anywhere on the map to place a hotspot');
                  }}
                  onClearLive={() => setLiveHotspots([])}
                  onSearchCategory={(cat, q) => city && runHotspotSearch(city, cat, q)}
                  onSelectLive={(spot) => {
                    setSelectedPin({ kind: 'live', data: spot });
                    setFocusCenter(spot.position);
                    setFocusLabel(spot.name);
                    setShowLiveHotspots(true);
                    setActiveTab('map');
                  }}
                  onSaveLive={async (spot) => {
                    const u = await requireSignIn();
                    if (!u) return;
                    setIsCustomSpot(false);
                    setSpotToSave(spot);
                  }}
                  onSelectSaved={(spot) => {
                    setSelectedPin({ kind: 'program', data: spot });
                    setFocusCenter({ lat: spot.lat, lng: spot.lng });
                    setFocusLabel(spot.title);
                    setFocusRadiusKm(spot.targetRadiusKm);
                    setShowSavedHotspots(true);
                    setActiveTab('map');
                  }}
                  onDeleteSaved={handleDeleteProgram}
                  currentUserId={user?.uid ?? null}
                  isAdmin={isAdmin}
                />
              )}

              {activeTab === 'upload' && (
                <UploadLocationForm
                  city={city}
                  draftCoords={draftCoords}
                  onDraftCoordsChange={setDraftCoords}
                  pickMode={pickMode && pickTarget === 'member'}
                  onTogglePickMode={(active) => {
                    setPickTarget('member');
                    setPickMode(active);
                    if (active) {
                      setActiveTab('map');
                      showToast('Tap anywhere on the map to place your pin');
                    }
                  }}
                  existingMine={myLocations}
                  contacts={contacts}
                  isAdmin={isAdmin}
                  userDisplayName={user?.displayName ?? ''}
                  userEmail={user?.email ?? ''}
                  onSave={handleSaveLocation}
                  onDelete={handleDeleteMember}
                  onError={(msg) => setBannerError(msg)}
                />
              )}

              {activeTab === 'pins' && (
                <PinsPanel
                  city={city}
                  members={members}
                  focusCenter={focusCenter}
                  focusRadiusKm={focusRadiusKm}
                  onSelectMember={(m) => {
                    setSelectedPin({ kind: 'member', data: m });
                    setActiveTab('map');
                  }}
                  onRouteMember={handleRouteMember}
                  onAddPin={() => setActiveTab('upload')}
                />
              )}

              {activeTab === 'admin' && (
                <AdminPanel
                  city={city}
                  members={members}
                  contacts={contacts}
                  savedHotspots={savedHotspots}
                  focusCenter={focusCenter}
                  focusLabel={focusLabel}
                  focusRadiusKm={focusRadiusKm}
                  onFocusRadiusChange={setFocusRadiusKm}
                  showMemberReach={showMemberReach}
                  onToggleMemberReach={setShowMemberReach}
                  onSelectMember={(m) => {
                    setSelectedPin({ kind: 'member', data: m });
                    setActiveTab('map');
                  }}
                  onSelectProgram={(p) => {
                    setSelectedPin({ kind: 'program', data: p });
                    setFocusCenter({ lat: p.lat, lng: p.lng });
                    setFocusLabel(p.title);
                    setFocusRadiusKm(p.targetRadiusKm);
                    setActiveTab('map');
                  }}
                  onRouteMember={handleRouteMember}
                  onDeleteMember={handleDeleteMember}
                  onUpdateProgramStatus={handleUpdateProgramStatus}
                  onAddPin={() => setActiveTab('upload')}
                  onCreateHotspot={() => {
                    setPickTarget('hotspot');
                    setPickMode(true);
                    setActiveTab('map');
                    showToast('Tap anywhere on the map to place a hotspot');
                  }}
                  onOpenHotspots={() => setActiveTab('hotspots')}
                  currentUserId={user?.uid ?? null}
                  isAdmin={isAdmin}
                  isSignedIn={Boolean(user)}
                  onPromptSignIn={requireSignIn}
                  onSignOut={() => logoutUser()}
                />
              )}
            </div>
          </section>
        )}

        {/* Signature Floating Obsidian Pill Bottom Dock with Centered Blue + Button */}
        <nav
          aria-label="Primary navigation"
          className="absolute bottom-3 left-1/2 z-30 flex w-[calc(100%-24px)] max-w-[390px] -translate-x-1/2 items-center justify-between rounded-full bg-[#151821]/95 px-4 py-2 text-white shadow-[0_14px_38px_-8px_rgba(15,18,28,0.58)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => selectTab('map')}
            className={`flex w-14 flex-col items-center gap-0.5 text-[10px] font-semibold transition ${
              activeTab === 'map' ? 'text-[#60A5FA]' : 'text-white/70 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-[19px] w-[19px]" />
            <span>Map</span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('hotspots')}
            className={`flex w-14 flex-col items-center gap-0.5 text-[10px] font-semibold transition ${
              activeTab === 'hotspots' ? 'text-[#60A5FA]' : 'text-white/70 hover:text-white'
            }`}
          >
            <Flame className="h-[19px] w-[19px]" />
            <span>Hotspots</span>
          </button>

          {/* Center Raised Cobalt Blue + Button (Login-free Share Location) */}
          <button
            type="button"
            onClick={() => selectTab('upload')}
            aria-label="Share your location"
            className="-mt-7 flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#1D4ED8] text-white ring-4 ring-[#F4F0E8] shadow-[0_10px_24px_-6px_rgba(29,78,216,0.72)] transition hover:scale-105 hover:bg-[#1E40AF] active:scale-95"
          >
            <Plus className="h-7 w-7 stroke-[2.6]" />
          </button>

          <button
            type="button"
            onClick={() => selectTab('pins')}
            className={`flex w-14 flex-col items-center gap-0.5 text-[10px] font-semibold transition ${
              activeTab === 'pins' ? 'text-[#60A5FA]' : 'text-white/70 hover:text-white'
            }`}
          >
            <Users className="h-[19px] w-[19px]" />
            <span>Pins</span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('admin')}
            className={`flex w-14 flex-col items-center gap-0.5 text-[10px] font-semibold transition ${
              activeTab === 'admin' ? 'text-[#60A5FA]' : 'text-white/70 hover:text-white'
            }`}
          >
            <Shield className="h-[19px] w-[19px]" />
            <span>Admin</span>
          </button>
        </nav>
      </div>

      {/* Save / Create Hotspot Modal */}
      {spotToSave && city && (
        <SaveHotspotModal
          spot={spotToSave}
          cityName={city.cityName}
          isCustom={isCustomSpot}
          onClose={() => {
            setSpotToSave(null);
            setIsCustomSpot(false);
          }}
          onSave={handleSaveHotspot}
        />
      )}
    </div>
  );
}

export default App;
