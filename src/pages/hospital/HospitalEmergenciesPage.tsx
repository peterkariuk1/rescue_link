import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Siren } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { LocationMap, type PatientLocation } from '@/components/dispatch/LocationMap';
import { useAuth } from '@/context/AuthContext';
import { usePartnerData } from '@/hooks/usePartnerData';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';
import { triageCategories } from '@/data/dispatchConstants';
import { estimateArrivalMinutes, formatDistance, getDrivingRoute, type RoadRoute } from '@/services/roadRouting';

export function HospitalEmergenciesPage() {
  const { user } = useAuth();
  const live = usePartnerData(user?.hospital_id);
  if (live.loading || live.error || !live.hospital) return <div><PageHeader title="Incoming Emergencies"/><DispatchDataState loading={live.loading} error={live.error} retry={live.retry} empty={!live.loading && !live.error ? 'Hospital details are unavailable.' : undefined}/></div>;
  return <div><PageHeader title="Incoming Emergencies" description={`Emergencies assigned to ${live.hospital.name}.`} breadcrumbs={[{ label: 'Health Partner' }, { label: 'Incoming Emergencies' }]}/><Card><div className="divide-y divide-navy-50">{live.cases.length === 0 ? <p className="p-8 text-center text-sm text-navy-400">No emergencies have been assigned to this hospital.</p> : live.cases.map((item) => { const triage = triageCategories.find((entry) => entry.id === item.triage_category); return <Link key={item.id} to={`/hospital/emergencies/${item.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-navy-50/50"><Siren size={18} className="text-triage-red"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-navy-900">{item.case_reference} · {item.emergency_description}</p><p className="mt-1 text-xs text-navy-500">{item.number_of_patients} patient(s) · {item.location_address || 'Pickup location selected'}</p></div>{triage && <Badge variant={triage.color === 'triage-red' ? 'triage-red' : triage.color === 'triage-orange' ? 'triage-orange' : 'info'}>{triage.label}</Badge>}<StatusBadge status={item.status}/></Link>; })}</div></Card></div>;
}

function arrivalEstimate(minutes: number | null): string {
  if (minutes === null) return 'Unavailable';
  if (minutes < 60) return `About ${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `About ${hours} hour${hours === 1 ? '' : 's'}${remainingMinutes ? ` ${remainingMinutes} minutes` : ''}`;
}

export function HospitalEmergencyDetailsPage() {
  const { user } = useAuth();
  const { caseId } = useParams<{ caseId: string }>();
  const live = usePartnerData(user?.hospital_id);
  // This case comes from the authenticated hospital's assigned-hospital query.
  const item = live.cases.find((candidate) => candidate.id === caseId);
  const hospital = live.hospital;
  const activeTrip = item?.status === 'dispatched' || item?.status === 'in_transit';
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const pickupLatitude = item?.patient_latitude;
  const pickupLongitude = item?.patient_longitude;
  const hospitalLatitude = hospital?.latitude;
  const hospitalLongitude = hospital?.longitude;

  useEffect(() => {
    setRoute(null);
    setRouteError('');
    if (!activeTrip || !Number.isFinite(pickupLatitude) || !Number.isFinite(pickupLongitude)
      || !Number.isFinite(hospitalLatitude) || !Number.isFinite(hospitalLongitude)) {
      setRouteLoading(false);
      return;
    }
    let current = true;
    setRouteLoading(true);
    void getDrivingRoute(
      { latitude: pickupLatitude!, longitude: pickupLongitude! },
      { latitude: hospitalLatitude!, longitude: hospitalLongitude! },
    ).then((value) => {
      if (current) setRoute(value);
    }).catch(() => {
      if (current) setRouteError('The road route and arrival estimate are unavailable right now.');
    }).finally(() => {
      if (current) setRouteLoading(false);
    });
    return () => { current = false; };
  }, [activeTrip, pickupLatitude, pickupLongitude, hospitalLatitude, hospitalLongitude]);

  if (live.loading || live.error) return <DispatchDataState loading={live.loading} error={live.error} retry={live.retry}/>;
  if (!item || !user?.hospital_id || item.assigned_hospital_id !== user.hospital_id || !hospital) return <div><PageHeader title="Emergency unavailable"/><Card><CardBody><p className="text-center py-8 text-sm text-navy-500">This emergency isn’t available for this hospital.</p></CardBody></Card></div>;
  const triage = triageCategories.find((entry) => entry.id === item.triage_category);
  const patientLocation: PatientLocation = { latitude: item.patient_latitude, longitude: item.patient_longitude, address: item.location_address || '', accuracy: item.location_accuracy || '' };
  const hasCoordinates = Number.isFinite(item.patient_latitude) && Number.isFinite(item.patient_longitude)
    && Number.isFinite(hospital.latitude) && Number.isFinite(hospital.longitude);
  const eta = arrivalEstimate(route ? estimateArrivalMinutes(route.distanceMeters) : null);

  return <div className="space-y-5"><PageHeader title={item.case_reference} description={item.emergency_description} breadcrumbs={[{ label: 'Health Partner' }, { label: 'Incoming Emergencies', href: '/hospital/emergencies' }, { label: item.case_reference }]} actions={<Link to="/hospital/emergencies" className="btn-secondary"><ArrowLeft size={16}/> Back to emergencies</Link>}/>
    <div className="flex flex-wrap items-center gap-2">{triage && <Badge variant={triage.color === 'triage-red' ? 'triage-red' : triage.color === 'triage-orange' ? 'triage-orange' : 'info'}>{triage.label} · Priority {item.priority_level}</Badge>}<StatusBadge status={item.status}/></div>
    <div className="grid gap-5 lg:grid-cols-2"><Card><CardBody className="space-y-3"><h2 className="font-semibold text-navy-900">Patient and incident</h2><p className="text-sm text-navy-700">{item.number_of_patients} patient(s)</p><p className="text-sm text-navy-700">Caller: {item.caller_name || 'Not provided'}{item.caller_phone ? ` · ${item.caller_phone}` : ''}</p><p className="text-sm text-navy-700">{item.emergency_description}</p>{item.additional_notes && <p className="text-sm text-navy-600">{item.additional_notes}</p>}{item.triage_notes && <p className="text-sm text-navy-600">Triage notes: {item.triage_notes}</p>}{item.required_services?.length ? <div className="flex flex-wrap gap-1.5">{item.required_services.map((service) => <Badge key={service}>{service}</Badge>)}</div> : null}</CardBody></Card>
      <Card><CardBody className="space-y-3"><h2 className="font-semibold text-navy-900">Reported vitals</h2>{item.vitals ? <div className="grid grid-cols-2 gap-3 text-sm">{item.vitals.temperature !== undefined && <p>Temperature: {item.vitals.temperature}{item.vitals.temperature_unit}</p>}{item.vitals.heart_rate !== undefined && <p>Heart rate: {item.vitals.heart_rate} bpm</p>}{item.vitals.respiratory_rate !== undefined && <p>Respiratory rate: {item.vitals.respiratory_rate}/min</p>}{item.vitals.blood_pressure_systolic !== undefined && <p>Blood pressure: {item.vitals.blood_pressure_systolic}/{item.vitals.blood_pressure_diastolic} mmHg</p>}{item.vitals.oxygen_saturation !== undefined && <p>Oxygen saturation: {item.vitals.oxygen_saturation}%</p>}{item.vitals.glasgow_coma_scale !== undefined && <p>Glasgow Coma Scale: {item.vitals.glasgow_coma_scale}</p>}{item.vitals.blood_glucose !== undefined && <p>Blood glucose: {item.vitals.blood_glucose} mg/dL</p>}{item.vitals.additional_observations && <p className="col-span-2">Observations: {item.vitals.additional_observations}</p>}{item.vitals.notes && <p className="col-span-2">Notes: {item.vitals.notes}</p>}</div> : <p className="text-sm text-navy-500">No vitals were reported.</p>}</CardBody></Card>
    </div>
    <Card><CardBody className="space-y-3"><div><h2 className="font-semibold text-navy-900">{activeTrip ? 'Incoming route' : 'Pickup location'}</h2><p className="text-sm text-navy-500">{item.location_address || 'Pickup address unavailable'}</p></div>{hasCoordinates ? <LocationMap value={patientLocation} onChange={() => undefined} destination={{ latitude: hospital.latitude, longitude: hospital.longitude, label: hospital.name }} route={route} selectionEnabled={false} selectionLabel="Patient pickup" heightClass="h-[360px]" /> : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Pickup or hospital coordinates are unavailable, so the map and route cannot be shown.</p>}{activeTrip ? <><div className="grid gap-3 text-sm sm:grid-cols-2"><div><p className="text-xs text-navy-500">Road distance</p><p className="mt-1 font-semibold">{route ? formatDistance(route.distanceMeters) : 'Unavailable'}</p></div><div><p className="text-xs text-navy-500">Estimated arrival</p><p className="mt-1 font-semibold">{eta}</p></div></div>{routeLoading && <p className="text-sm text-navy-500" role="status"><Loader2 size={15} className="mr-2 inline animate-spin"/>Loading road route…</p>}{routeError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{routeError}</p>}<p className="text-xs text-navy-400">Arrival time is an estimate.</p></> : <p className="text-sm text-navy-500">A route will appear here when this emergency is being transported.</p>}</CardBody></Card>
  </div>;
}
