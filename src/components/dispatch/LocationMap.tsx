import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, LocateFixed, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getMapProviderConfig } from '@/services/mapProviders';
import type { RoadRoute } from '@/services/roadRouting';

export interface MapPoint {
  latitude: number;
  longitude: number;
  label: string;
}

export interface PatientLocation {
  latitude: number;
  longitude: number;
  address: string;
  accuracy: string;
}

interface LocationMapProps {
  value: PatientLocation | null;
  onChange: (location: PatientLocation) => void;
  destination?: MapPoint;
  heightClass?: string;
  route?: RoadRoute | null;
  currentPosition?: { latitude: number; longitude: number } | null;
  selectionEnabled?: boolean;
}

interface SearchResult {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
}

interface ReverseResult {
  display_name?: string;
}

const NAirobiCenter: L.LatLngExpression = [-1.2864, 36.8172];
const nominatimRequests = { lastStartedAt: 0, queue: Promise.resolve() as Promise<void> };

function popupContent(title: string, detail: string) {
  const content = document.createElement('div');
  const heading = document.createElement('strong');
  heading.textContent = title;
  const description = document.createElement('div');
  description.textContent = detail;
  content.append(heading, description);
  return content;
}

function markerIcon(kind: 'patient' | 'hospital') {
  const color = kind === 'patient' ? '#DC2626' : '#122056';
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:24px;height:24px;border:3px solid white;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);box-shadow:0 1px 5px #0008"></span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
  });
}

export function LocationMap({ value, onChange, destination, heightClass = 'h-[360px]', selectionEnabled = true, route, currentPosition }: LocationMapProps) {
  const mapNode = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const patientMarkerRef = useRef<L.Marker | null>(null);
  const destinationMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const currentMarkerRef = useRef<L.CircleMarker | null>(null);
  const boundsKeyRef = useRef('');
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const reverseTimer = useRef<number | undefined>();
  const [mapReady, setMapReady] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => { valueRef.current = value; }, [value]);

  useEffect(() => () => {
    if (reverseTimer.current) window.clearTimeout(reverseTimer.current);
  }, []);

  const waitForNominatim = useCallback(async () => {
    const nextRequest = nominatimRequests.queue.then(async () => {
      const wait = Math.max(0, 1100 - (Date.now() - nominatimRequests.lastStartedAt));
      if (wait) await new Promise((resolve) => window.setTimeout(resolve, wait));
      nominatimRequests.lastStartedAt = Date.now();
    });
    nominatimRequests.queue = nextRequest;
    await nextRequest;
  }, []);

  const reverseGeocode = useCallback((latitude: number, longitude: number) => {
    if (reverseTimer.current) window.clearTimeout(reverseTimer.current);
    reverseTimer.current = window.setTimeout(() => {
      void (async () => {
        try {
          await waitForNominatim();
          const { nominatimUrl } = await getMapProviderConfig();
          const url = new URL(`${nominatimUrl}/reverse`);
          url.search = new URLSearchParams({ format: 'jsonv2', lat: String(latitude), lon: String(longitude) }).toString();
          const response = await fetch(url);
          if (!response.ok) throw new Error('Address lookup is unavailable.');
          const result = await response.json() as ReverseResult;
          const current = valueRef.current;
          if (current && current.latitude === latitude && current.longitude === longitude && result.display_name) {
            onChangeRef.current({ ...current, address: result.display_name });
          }
        } catch {
          // A picked coordinate remains valid even when address lookup is unavailable.
        }
      })();
    }, 450);
  }, [waitForNominatim]);

  const selectPoint = useCallback((latitude: number, longitude: number, address: string, accuracy: string) => {
    onChangeRef.current({ latitude, longitude, address, accuracy });
    mapRef.current?.setView([latitude, longitude], Math.max(mapRef.current.getZoom(), 15));
    if (!address) void reverseGeocode(latitude, longitude);
  }, [reverseGeocode]);

  useEffect(() => {
    if (!mapNode.current || mapRef.current) return;
    let active = true;
    let map: L.Map | null = null;
    let resizeTimer: number | undefined;
    const createMap = async () => {
      const providers = await getMapProviderConfig();
      if (!active || !mapNode.current) return;
      map = L.map(mapNode.current, { zoomControl: true }).setView(NAirobiCenter, 12);
      L.tileLayer(providers.tileUrl, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      }).addTo(map);
      map.on('click', (event: L.LeafletMouseEvent) => {
        if (selectionEnabled) selectPoint(event.latlng.lat, event.latlng.lng, '', 'high');
      });
      mapRef.current = map;
      const initial = valueRef.current;
      if (initial) map.setView([initial.latitude, initial.longitude], 15);
      resizeTimer = window.setTimeout(() => map?.invalidateSize(), 100);
      setMapReady(true);
    };
    void createMap();
    return () => {
      active = false;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      map?.remove();
      mapRef.current = null;
      patientMarkerRef.current = null;
      destinationMarkerRef.current = null;
      routeLineRef.current = null;
      currentMarkerRef.current = null;
      boundsKeyRef.current = '';
    };
  }, [selectPoint, selectionEnabled]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    if (value) {
      if (!patientMarkerRef.current) {
        patientMarkerRef.current = L.marker([value.latitude, value.longitude], {
          icon: markerIcon('patient'),
          draggable: selectionEnabled,
          title: 'Patient pickup location',
        }).addTo(map);
        patientMarkerRef.current.on('dragend', () => {
          const point = patientMarkerRef.current?.getLatLng();
          if (point) selectPoint(point.lat, point.lng, '', 'high');
        });
      } else {
        patientMarkerRef.current.setLatLng([value.latitude, value.longitude]);
      }
      patientMarkerRef.current.bindPopup(popupContent('Patient', `${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`));
    } else if (patientMarkerRef.current) {
      patientMarkerRef.current.remove();
      patientMarkerRef.current = null;
    }

    if (destination) {
      if (!destinationMarkerRef.current) {
        destinationMarkerRef.current = L.marker([destination.latitude, destination.longitude], {
          icon: markerIcon('hospital'),
          title: destination.label,
        }).addTo(map);
      } else {
        destinationMarkerRef.current.setLatLng([destination.latitude, destination.longitude]);
      }
      destinationMarkerRef.current.bindPopup(popupContent('Hospital', destination.label));
    } else if (destinationMarkerRef.current) {
      destinationMarkerRef.current.remove();
      destinationMarkerRef.current = null;
    }

    const boundsKey = value && destination
      ? `${value.latitude},${value.longitude};${destination.latitude},${destination.longitude};${route?.coordinates.length || 0}`
      : value ? `${value.latitude},${value.longitude}` : '';
    if (boundsKey && boundsKey !== boundsKeyRef.current) {
      boundsKeyRef.current = boundsKey;
      if (value && destination) {
        const bounds = route?.coordinates?.length ? L.latLngBounds(route.coordinates) : L.latLngBounds([[value.latitude, value.longitude], [destination.latitude, destination.longitude]]);
        map.fitBounds(bounds.pad(0.12), { maxZoom: 14 });
      } else if (value) map.setView([value.latitude, value.longitude], Math.max(map.getZoom(), 15));
    }
    if (route?.coordinates.length) {
      if (!routeLineRef.current) routeLineRef.current = L.polyline(route.coordinates, { color: '#2563eb', weight: 5, opacity: 0.85 }).addTo(map);
      else routeLineRef.current.setLatLngs(route.coordinates);
    } else if (routeLineRef.current) { routeLineRef.current.remove(); routeLineRef.current = null; }
    if (currentPosition) {
      const marker = currentMarkerRef.current ?? L.circleMarker([currentPosition.latitude, currentPosition.longitude], { radius: 8, color: '#fff', weight: 3, fillColor: '#0ea5e9', fillOpacity: 1 }).addTo(map);
      currentMarkerRef.current = marker;
      marker.setLatLng([currentPosition.latitude, currentPosition.longitude]);
      marker.bindPopup(popupContent('Your location', `${currentPosition.latitude.toFixed(5)}, ${currentPosition.longitude.toFixed(5)}`));
    } else if (currentMarkerRef.current) { currentMarkerRef.current.remove(); currentMarkerRef.current = null; }
  }, [mapReady, value, destination, selectionEnabled, selectPoint, route, currentPosition]);

  const searchPlaces = async (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    setError('');
    setResults([]);
    setSearching(true);
    try {
      await waitForNominatim();
      const { nominatimUrl } = await getMapProviderConfig();
      const url = new URL(`${nominatimUrl}/search`);
      url.search = new URLSearchParams({ format: 'jsonv2', limit: '5', q: text }).toString();
      const response = await fetch(url);
      if (!response.ok) throw new Error('Place search is unavailable. Try again or select the map directly.');
      const found = await response.json() as SearchResult[];
      setResults(found);
      if (!found.length) setError('No matching places found. Try a nearby street, landmark, or locality.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Place search failed. You can still select a point on the map.');
    } finally {
      setSearching(false);
    }
  };

  const useCurrentLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('This browser does not provide location services. Search for a place or tap the map.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        selectPoint(coords.latitude, coords.longitude, '', 'high');
        setLocating(false);
      },
      (cause) => {
        setError(cause.code === cause.PERMISSION_DENIED
          ? 'Location permission was denied. Allow location access or select the map manually.'
          : cause.code === cause.TIMEOUT
            ? 'Location lookup timed out. Try again or select the map manually.'
            : 'Current location is unavailable. Try again or select the map manually.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 },
    );
  };

  return (
    <section className="space-y-3" aria-label="Patient location map">
      {selectionEnabled && (
        <>
          <form className="flex flex-col sm:flex-row gap-2" onSubmit={searchPlaces}>
            <div className="relative flex-1">
              <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="input pl-10"
                placeholder="Search a street, landmark, or locality"
                aria-label="Search for a location"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={searching || !query.trim()}>
              {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
              Search
            </Button>
            <Button type="button" variant="secondary" onClick={useCurrentLocation} disabled={locating}>
              {locating ? <Loader2 size={16} className="animate-spin" /> : <LocateFixed size={16} />}
              Use my location
            </Button>
          </form>

          {results.length > 0 && (
            <div className="rounded-lg border border-navy-100 bg-white divide-y divide-navy-50" aria-label="Search suggestions">
              {results.map((result) => (
                <button
                  key={result.place_id}
                  type="button"
                  className="w-full flex items-start gap-2 px-3 py-2.5 text-left text-sm text-navy-700 hover:bg-navy-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  onClick={() => {
                    selectPoint(Number(result.lat), Number(result.lon), result.display_name, 'medium');
                    setResults([]);
                    setQuery(result.display_name);
                  }}
                >
                  <MapPin size={16} className="mt-0.5 shrink-0 text-accent" />
                  <span>{result.display_name}</span>
                </button>
              ))}
            </div>
          )}

          <p className="text-xs text-navy-500">Choose a search result, tap the map, or drag the patient pin to refine the pickup point.</p>
          <p className="text-[11px] text-navy-400">This prototype sends map and place/address requests to public OpenStreetMap services. Do not use real confidential patient locations until an approved provider is configured. Never enter patient names, phone numbers, or medical details in search.</p>
        </>
      )}
      {error && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">{error}</p>}
      <div ref={mapNode} className={`${heightClass} w-full overflow-hidden rounded-xl border border-navy-100 bg-navy-50`} />
      {value && (
        <div className="rounded-lg bg-navy-50/60 p-3 text-sm">
          {value.address && <p className="font-medium text-navy-800">{value.address}</p>}
          <p className="font-mono text-xs text-navy-600">{value.latitude.toFixed(5)}, {value.longitude.toFixed(5)} · {value.accuracy === 'high' ? 'map/GPS point' : 'search result, refine pin if needed'}</p>
        </div>
      )}
    </section>
  );
}
