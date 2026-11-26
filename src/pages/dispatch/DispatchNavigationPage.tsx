import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2, MapPin, Navigation, Square } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { LocationMap } from '@/components/dispatch/LocationMap';
import type { PatientLocation } from '@/components/dispatch/LocationMap';
import { estimateArrivalMinutes, formatDistance, getDrivingRoute, type RoadRoute } from '@/services/roadRouting';
import { triageCategories } from '@/data/dispatchConstants';
import { useDispatchCase, useDispatchHospitals } from '@/hooks/useDispatchData';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';

export function DispatchNavigationPage() {
  const { caseId = '' } = useParams();
  const liveCase = useDispatchCase(caseId);
  const hospitals = useDispatchHospitals();
  const dispatch = liveCase.data;
  const hospital = dispatch?.assigned_hospital_id ? hospitals.data.find((item) => item.id === dispatch.assigned_hospital_id) : undefined;
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [routeError, setRouteError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tracking, setTracking] = useState(false);
  const [currentPosition, setCurrentPosition] = useState<PatientLocation | null>(null);
  const [locationError, setLocationError] = useState('');
  useEffect(() => {
    if (!dispatch || !hospital) { setLoading(false); return; }
    let active = true;
    setLoading(true); setRouteError('');
    void getDrivingRoute({ latitude: dispatch.patient_latitude, longitude: dispatch.patient_longitude }, { latitude: hospital.latitude, longitude: hospital.longitude })
      .then((value) => { if (active) setRoute(value); })
      .catch((error: unknown) => { if (active) setRouteError(error instanceof Error ? error.message : 'Road routing is unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [caseId, dispatch, hospital]);
  useEffect(() => {
    if (!tracking || !navigator.geolocation) return;
    let lastUpdate = 0;
    const watchId = navigator.geolocation.watchPosition(({ coords }) => {
      const now = Date.now();
      if (now - lastUpdate < 5000) return;
      lastUpdate = now;
      setCurrentPosition({ latitude: coords.latitude, longitude: coords.longitude, address: '', accuracy: 'live GPS' });
      setLocationError('');
    }, (error) => {
      setTracking(false);
      setLocationError(error.code === error.PERMISSION_DENIED ? 'Location permission denied. You can still use the route overview.' : 'Current location is unavailable. You can still use the route overview.');
    }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [tracking]);
  if (liveCase.loading || hospitals.loading || liveCase.error || hospitals.error) return <DispatchDataState loading={liveCase.loading || hospitals.loading} error={liveCase.error || hospitals.error} retry={() => { liveCase.retry(); hospitals.retry(); }} />;
  if (!dispatch || !hospital) return <Card className="p-6"><h1 className="text-xl font-semibold">Dispatch unavailable</h1><p className="mt-2 text-sm text-navy-600">This case or its selected hospital could not be found in Firestore.</p><Link className="mt-4 inline-block text-accent underline" to="/dispatch/active">Back to Active Dispatches</Link></Card>;
  const triage = triageCategories.find((item) => item.id === dispatch.triage_category);
  const patientLocation: PatientLocation = { latitude: dispatch.patient_latitude, longitude: dispatch.patient_longitude, address: dispatch.location_address || '', accuracy: dispatch.location_accuracy };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><Link to="/dispatch/active" className="text-sm text-accent hover:underline">← Active Dispatches</Link><h1 className="mt-1 text-2xl font-bold text-navy-950">En route to hospital</h1><p className="text-sm text-navy-500">Case {dispatch.case_reference} · {dispatch.status.split('_').join(' ')}</p></div><Badge variant={triage?.color === 'triage-red' ? 'triage-red' : triage?.color === 'triage-orange' ? 'triage-orange' : 'info'}>{dispatch.priority_level ? `Priority ${dispatch.priority_level}` : triage?.label}</Badge></div>
    <Card className="overflow-hidden"><div className="relative"><LocationMap value={patientLocation} onChange={() => undefined} destination={{ latitude: hospital.latitude, longitude: hospital.longitude, label: hospital.name }} route={route} currentPosition={currentPosition} selectionEnabled={false} heightClass="h-[58vh] min-h-[360px] max-h-[680px]" />{loading && <div className="absolute left-3 top-3 rounded-lg bg-white/95 px-3 py-2 text-sm shadow"><Loader2 size={15} className="mr-2 inline animate-spin" />Loading road route</div>}</div><div className="grid gap-3 border-t border-navy-100 p-4 sm:grid-cols-3"><div><p className="text-xs text-navy-500">Road distance</p><p className="mt-1 text-lg font-semibold">{route ? formatDistance(route.distanceMeters) : dispatch.route_distance_km !== undefined ? `${dispatch.route_distance_km.toFixed(1)} km` : 'Unavailable'}</p></div><div><p className="text-xs text-navy-500">Estimated arrival</p><p className="mt-1 text-lg font-semibold">{route ? `${estimateArrivalMinutes(route.distanceMeters)} min` : dispatch.estimated_arrival_minutes !== undefined ? `${dispatch.estimated_arrival_minutes} min` : 'Unavailable'}</p></div><div><p className="text-xs text-navy-500">Destination</p><p className="mt-1 font-semibold">{hospital.name}</p></div></div></Card>
    {routeError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{routeError}</p>}
    <div className="flex flex-wrap gap-2"><Button variant={tracking ? 'secondary' : 'primary'} onClick={() => { setLocationError(''); if (!navigator.geolocation) setLocationError('This browser does not provide location services.'); else setTracking((value) => !value); }}>{tracking ? <Square size={16} /> : <Navigation size={16} />}{tracking ? 'Stop live location' : 'Show my live location'}</Button>{tracking && <span className="self-center text-xs text-navy-500">Location updates at most every 5 seconds.</span>}</div>
    {locationError && <p className="text-sm text-amber-800" role="status">{locationError}</p>}
    <Card className="grid gap-4 p-4 sm:grid-cols-2"><div><p className="flex items-center gap-2 text-sm font-semibold"><MapPin size={16} className="text-red-600"/>Patient pickup</p><p className="mt-1 text-sm text-navy-600">{dispatch.location_address || `${dispatch.patient_latitude.toFixed(5)}, ${dispatch.patient_longitude.toFixed(5)}`}</p><p className="mt-3 text-sm font-semibold">Patient and case</p><p className="mt-1 text-sm text-navy-600">{dispatch.emergency_description}</p>{dispatch.vitals && <p className="mt-1 text-xs text-navy-600">{[dispatch.vitals.heart_rate !== undefined && `HR ${dispatch.vitals.heart_rate}`, dispatch.vitals.oxygen_saturation !== undefined && `SpO₂ ${dispatch.vitals.oxygen_saturation}%`, dispatch.vitals.blood_pressure_systolic !== undefined && `BP ${dispatch.vitals.blood_pressure_systolic}/${dispatch.vitals.blood_pressure_diastolic}`].filter(Boolean).join(' · ')}</p>}</div><div><p className="flex items-center gap-2 text-sm font-semibold"><MapPin size={16} className="text-navy-700"/>Hospital</p><p className="mt-1 text-sm text-navy-600">{hospital.name} · Level {hospital.level}</p><p className="text-sm text-navy-500">{hospital.location}</p></div></Card>
    <p className="text-xs text-navy-400">Route overview only; turn-by-turn directions are not provided. Map data © OpenStreetMap contributors; route via OSRM.</p>
  </div>;
}
