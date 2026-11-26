import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Check, ChevronLeft, ChevronRight, HeartPulse, MapPin, Stethoscope } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import type { PatientLocation } from '@/components/dispatch/LocationMap';
import { HospitalMatchList } from '@/components/dispatch/HospitalMatchList';
import { TriagePrioritySelector } from '@/components/dispatch/TriagePrioritySelector';
import { priorityToTriageCategory, type EmergencyPriority } from '@/data/triagePriority';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { matchHospitals } from '@/services/hospitalMatching';
import { startDispatch } from '@/services/dispatchFirestore';
import { useDispatchHospitals } from '@/hooks/useDispatchData';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';
import { triageCategories } from '@/data/dispatchConstants';
import type { EmergencyCase, HospitalMatch, PatientVitals } from '@/types';
import { CLINICAL_WARNING_SOURCE, validateVitals } from '@/services/vitals';
import { estimateArrivalMinutes, formatDistance, getDrivingRoute, type RoadRoute } from '@/services/roadRouting';
import { extractVitals } from '@/services/vitals';
import { VoiceVitalsRecorder } from '@/components/dispatch/VoiceVitalsRecorder';

const LocationMap = lazy(() => import('@/components/dispatch/LocationMap').then((module) => ({ default: module.LocationMap })));

const workflowSteps = [
  { id: 1, label: 'Vitals', icon: HeartPulse },
  { id: 2, label: 'Priority', icon: Stethoscope },
  { id: 3, label: 'Location', icon: MapPin },
  { id: 4, label: 'Hospital', icon: Building2 },
  { id: 5, label: 'Start trip', icon: Check },
];

function parseBloodPressure(input: string) {
  const parts = input.match(/^\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*$/);
  if (!parts) return null;
  return { systolic: Number(parts[1]), diastolic: Number(parts[2]) };
}

export function NewEmergencyCasePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const dispatchRequestId = useRef(crypto.randomUUID());
  const [isSaving, setIsSaving] = useState(false);
  const [callInfo, setCallInfo] = useState({
    caller_name: '',
    caller_phone: '',
    emergency_description: '',
    number_of_patients: '1',
    additional_notes: '',
    unknown_caller: false,
  });
  const [vitals, setVitals] = useState<PatientVitals>({
    temperature: undefined,
    temperature_unit: '°C',
    heart_rate: undefined,
    respiratory_rate: undefined,
    blood_pressure_systolic: undefined,
    blood_pressure_diastolic: undefined,
    oxygen_saturation: undefined,
    glasgow_coma_scale: undefined,
    blood_glucose: undefined,
    additional_observations: '',
    time_recorded: new Date().toISOString(),
    notes: '',
  });
  const [bloodPressure, setBloodPressure] = useState('');
  const [priority, setPriority] = useState<EmergencyPriority | null>(null);
  const [triageNotes, setTriageNotes] = useState('');
  const [requiredServices, setRequiredServices] = useState<string[]>([]);
  const [location, setLocation] = useState<PatientLocation | null>(null);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [roadRoute, setRoadRoute] = useState<RoadRoute | null>(null);
  const [routeError, setRouteError] = useState('');
  const [routeLoading, setRouteLoading] = useState(false);
  const [warningsConfirmedFor, setWarningsConfirmedFor] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');

  const hospitals = useDispatchHospitals();
  const availableServiceNames = useMemo(() => Array.from(new Set(
    hospitals.data.filter((hospital) => hospital.partner_status === 'active').flatMap((hospital) => hospital.services.map((service) => service.name)),
  )).sort((a, b) => a.localeCompare(b)), [hospitals.data]);
  const triageCategory = priority === null ? null : priorityToTriageCategory[priority];
  const triage = triageCategory ? triageCategories.find((item) => item.id === triageCategory) : undefined;
  const matches = useMemo(() => {
    if (!location || !triageCategory) return [];
    return matchHospitals(hospitals.data, location.latitude, location.longitude, triageCategory, requiredServices);
  }, [hospitals.data, location, triageCategory, requiredServices]);
  const selectedMatch = matches.find((match) => match.hospital.id === selectedHospitalId);
  const selectedHospital = selectedMatch?.hospital;
  const bloodPressureParsed = parseBloodPressure(bloodPressure);
  const bloodPressureError = bloodPressure.trim() !== '' && !bloodPressureParsed
    ? 'Use systolic/diastolic format, for example 120/80.'
    : '';
  const vitalsValidation = validateVitals({ ...vitals, blood_pressure_systolic: bloodPressureParsed?.systolic, blood_pressure_diastolic: bloodPressureParsed?.diastolic });
  const vitalsWarningSignature = JSON.stringify([vitals.temperature, vitals.oxygen_saturation, bloodPressureParsed?.systolic, bloodPressureParsed?.diastolic]);

  const canProceed = () => {
    if (step === 1) return callInfo.emergency_description.trim().length > 0 && !bloodPressureError && vitalsValidation.errors.length === 0 && (!vitalsValidation.warnings.length || warningsConfirmedFor === vitalsWarningSignature);
    if (step === 2) return priority !== null;
    if (step === 3) return !!location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude);
    if (step === 4) return !hospitals.loading && !hospitals.error && !!selectedMatch?.is_suitable;
    return !hospitals.loading && !hospitals.error && !!selectedMatch?.is_suitable;
  };

  const toggleRequiredService = (service: string) => {
    setRequiredServices((current) => current.includes(service)
      ? current.filter((item) => item !== service)
      : [...current, service]);
    setSelectedHospitalId(null);
  };

  const updateLocation = (next: PatientLocation) => {
    if (location && (location.latitude !== next.latitude || location.longitude !== next.longitude)) {
      setSelectedHospitalId(null);
    }
    setLocation(next);
  };

  const selectHospital = (match: HospitalMatch) => {
    setSelectedHospitalId(match.hospital.id);
  };

  const applyVoiceText = (text: string, appendTranscript: boolean) => {
    const extracted = extractVitals(text);
    setVitals((current) => {
      const next = { ...current };
      for (const key of ['temperature', 'heart_rate', 'respiratory_rate', 'blood_pressure_systolic', 'blood_pressure_diastolic', 'oxygen_saturation', 'glasgow_coma_scale', 'blood_glucose'] as const) {
        const value = extracted[key];
        if (value !== undefined) next[key] = value;
      }
      if (extracted.observations.length) {
        const existing = current.additional_observations?.trim();
        const additions = extracted.observations.filter((note) => !existing?.includes(note));
        if (additions.length) next.additional_observations = [existing, ...additions].filter(Boolean).join('\n');
      }
      if (appendTranscript) next.notes = [current.notes?.trim(), `Voice transcript: ${text.trim()}`].filter(Boolean).join('\n');
      return next;
    });
    if (extracted.blood_pressure_systolic !== undefined && extracted.blood_pressure_diastolic !== undefined) {
      setBloodPressure(`${extracted.blood_pressure_systolic}/${extracted.blood_pressure_diastolic}`);
    }
  };

  useEffect(() => {
    if (step !== 5 || !selectedHospital || !location) return;
    let active = true;
    setRoadRoute(null); setRouteError(''); setRouteLoading(true);
    void getDrivingRoute(location, { latitude: selectedHospital.latitude, longitude: selectedHospital.longitude })
      .then((route) => { if (active) setRoadRoute(route); })
      .catch((error: unknown) => { if (active) setRouteError(error instanceof Error ? error.message : 'The road route could not be loaded.'); })
      .finally(() => { if (active) setRouteLoading(false); });
    return () => { active = false; };
  }, [step, selectedHospital, location]);

  const startTrip = async () => {
    if (!user || !location || !priority || !triage || !selectedMatch?.is_suitable || !selectedHospital || vitalsValidation.errors.length || (vitalsValidation.warnings.length && warningsConfirmedFor !== vitalsWarningSignature)) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const bloodPressureValues = bloodPressureParsed;
      const caseData: Partial<EmergencyCase> = {
        dispatcher_name: user.full_name,
        caller_name: callInfo.unknown_caller ? undefined : callInfo.caller_name || undefined,
        caller_phone: callInfo.unknown_caller ? undefined : callInfo.caller_phone || undefined,
        emergency_description: callInfo.emergency_description.trim(),
        number_of_patients: Number(callInfo.number_of_patients) || 1,
        additional_notes: callInfo.additional_notes || undefined,
        triage_category: triage.id,
        priority_level: priority,
        required_services: [...requiredServices],
        triage_notes: triageNotes || undefined,
        triage_timestamp: now,
        patient_latitude: location.latitude,
        patient_longitude: location.longitude,
        location_address: location.address || undefined,
        location_accuracy: location.accuracy,
        vitals: {
          ...vitals,
          blood_pressure_systolic: bloodPressureValues?.systolic,
          blood_pressure_diastolic: bloodPressureValues?.diastolic,
          time_recorded: now,
        },
        status: 'new',
        timeline: [{ id: `t-${Date.now()}`, event: 'Case Created', timestamp: now, description: 'Emergency case registered by paramedic.' }],
      };
      await startDispatch({ ...caseData, route_distance_km: roadRoute ? roadRoute.distanceMeters / 1000 : undefined, estimated_arrival_minutes: roadRoute ? estimateArrivalMinutes(roadRoute.distanceMeters) ?? undefined : undefined }, selectedHospital.id, { uid: user.id, name: user.full_name }, dispatchRequestId.current);
      toast('success', 'Trip started successfully.');
      navigate('/dispatch/active');
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : 'The case could not be started. Please review the details and try again.');
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="New Emergency"
        description="Record the patient, choose a receiving hospital, and start the trip."
        breadcrumbs={[{ label: 'Paramedic Dispatch' }, { label: 'New Emergency' }]}
      />

      <nav aria-label="Emergency workflow progress" className="mb-5 rounded-xl border border-navy-50 bg-white p-3 shadow-card">
        <ol className="grid grid-cols-5 gap-1">
          {workflowSteps.map(({ id, label, icon: Icon }) => {
            const completed = step > id;
            const current = step === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => completed && setStep(id)}
                  disabled={!completed}
                  aria-current={current ? 'step' : undefined}
                  className={`flex min-h-12 w-full items-center justify-center gap-1.5 rounded-lg px-1.5 text-[11px] font-medium transition sm:gap-2 sm:px-3 sm:text-sm ${current ? 'bg-navy-950 text-white' : completed ? 'bg-green-50 text-green-800 hover:bg-green-100' : 'bg-navy-50/60 text-navy-400'}`}
                >
                  {completed ? <Check size={15} /> : <Icon size={15} />}
                  <span className="truncate">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Card>
        <CardBody className="p-4 sm:p-6">
          {step === 1 && (
            <section className="space-y-5" aria-labelledby="vitals-step-title">
              <div>
                <h2 id="vitals-step-title" className="flex items-center gap-2 text-lg font-semibold text-navy-950"><HeartPulse size={19} className="text-accent" />Patient vitals</h2>
                <p className="mt-1 text-sm text-navy-500">Record measurements that are available. Vitals may be left blank if not yet taken.</p>
              </div>
              <Textarea
                label="Incident summary"
                value={callInfo.emergency_description}
                onChange={(event) => setCallInfo({ ...callInfo, emergency_description: event.target.value })}
                placeholder="Briefly describe what happened"
                required
                rows={2}
              />
              <VoiceVitalsRecorder onTranscript={(text) => {
                setVoiceTranscript((current) => [current.trim(), text].filter(Boolean).join('\n'));
                applyVoiceText(text, true);
              }} />
              {voiceTranscript && <div className="space-y-2 rounded-lg border border-navy-100 p-3"><Textarea label="Recognized transcript (editable)" value={voiceTranscript} onChange={(event) => setVoiceTranscript(event.target.value)} rows={3} /><Button type="button" variant="secondary" size="sm" onClick={() => applyVoiceText(voiceTranscript, false)}>Apply transcript corrections to fields</Button><p className="text-xs text-navy-500">Only explicitly labeled measurements are extracted. Review and correct every value before continuing.</p></div>}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Input label="Temperature" type="number" step="any" value={vitals.temperature ?? ''} onChange={(event) => setVitals({ ...vitals, temperature: event.target.value ? Number(event.target.value) : undefined })} suffix="°C" />
                <Input label="Heart rate" type="number" value={vitals.heart_rate ?? ''} onChange={(event) => setVitals({ ...vitals, heart_rate: event.target.value ? Number(event.target.value) : undefined })} suffix="bpm" />
                <Input label="Respiratory rate" type="number" value={vitals.respiratory_rate ?? ''} onChange={(event) => setVitals({ ...vitals, respiratory_rate: event.target.value ? Number(event.target.value) : undefined })} suffix="/min" />
                <Input label="Blood pressure" type="text" inputMode="numeric" value={bloodPressure} onChange={(event) => {
                  const next = event.target.value;
                  setBloodPressure(next);
                  const parsed = parseBloodPressure(next);
                  if (parsed) setVitals({ ...vitals, blood_pressure_systolic: parsed.systolic, blood_pressure_diastolic: parsed.diastolic });
                }} placeholder="120/80" suffix="mmHg" error={bloodPressureError} />
                <Input label="Oxygen saturation" type="number" value={vitals.oxygen_saturation ?? ''} onChange={(event) => setVitals({ ...vitals, oxygen_saturation: event.target.value ? Number(event.target.value) : undefined })} suffix="%" />
                <Input label="Glasgow Coma Scale" type="number" min="3" max="15" value={vitals.glasgow_coma_scale ?? ''} onChange={(event) => setVitals({ ...vitals, glasgow_coma_scale: event.target.value ? Number(event.target.value) : undefined })} hint="3–15" />
                <Input label="Blood glucose" type="number" value={vitals.blood_glucose ?? ''} onChange={(event) => setVitals({ ...vitals, blood_glucose: event.target.value ? Number(event.target.value) : undefined })} suffix="mg/dL" />
              </div>
              <Textarea label="Additional observations (optional)" value={vitals.additional_observations || ''} onChange={(event) => setVitals({ ...vitals, additional_observations: event.target.value })} placeholder="Visible injuries or other observations" rows={2} />
              <Textarea label="Vitals notes (optional)" value={vitals.notes || ''} onChange={(event) => setVitals({ ...vitals, notes: event.target.value })} placeholder="Additional notes about recorded measurements" rows={2} />
              {vitalsValidation.errors.length > 0 && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert"><p className="font-semibold">Review invalid measurements</p><ul className="mt-1 list-inside list-disc">{vitalsValidation.errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
              {vitalsValidation.warnings.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="alert"><p className="font-semibold">Clinical reference warning</p><ul className="mt-1 list-inside list-disc">{vitalsValidation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul><p className="mt-2 text-xs">Reference: {CLINICAL_WARNING_SOURCE} This is not a diagnosis or treatment rule.</p><label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={warningsConfirmedFor === vitalsWarningSignature} onChange={(event) => setWarningsConfirmedFor(event.target.checked ? vitalsWarningSignature : '')} className="mt-1" /><span>I reviewed these values and want to continue.</span></label></div>}
              <p className="text-xs text-navy-500">Hard limits are data plausibility checks, not normal ranges. Patient age is not captured. Clinical flags only cover SpO₂ and temperature, for which the cited guideline specifies the same references for adults and children. Other age-dependent warning thresholds need approval from the responsible medical stakeholders.</p>
              <details className="rounded-lg border border-navy-50 px-3 py-2.5">
                <summary className="cursor-pointer text-sm font-medium text-navy-700">Caller and incident details (optional)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Input label="Caller name" value={callInfo.caller_name} onChange={(event) => setCallInfo({ ...callInfo, caller_name: event.target.value })} disabled={callInfo.unknown_caller} />
                  <Input label="Caller phone" type="tel" value={callInfo.caller_phone} onChange={(event) => setCallInfo({ ...callInfo, caller_phone: event.target.value })} disabled={callInfo.unknown_caller} />
                  <label className="flex items-center gap-2 text-sm text-navy-600 sm:col-span-2">
                    <input type="checkbox" checked={callInfo.unknown_caller} onChange={(event) => setCallInfo({ ...callInfo, unknown_caller: event.target.checked })} />
                    Caller is unknown
                  </label>
                  <label className="text-sm font-medium text-navy-700">
                    Number of patients
                    <select value={callInfo.number_of_patients} onChange={(event) => setCallInfo({ ...callInfo, number_of_patients: event.target.value })} className="input mt-1">
                      {[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count}</option>)}
                      <option value="6">6 or more</option>
                    </select>
                  </label>
                  <Textarea label="Additional case notes" value={callInfo.additional_notes} onChange={(event) => setCallInfo({ ...callInfo, additional_notes: event.target.value })} rows={2} />
                </div>
              </details>
            </section>
          )}

          {step === 2 && (
            <section className="space-y-5" aria-labelledby="priority-step-title">
              <div>
                <h2 id="priority-step-title" className="flex items-center gap-2 text-lg font-semibold text-navy-950"><Stethoscope size={19} className="text-accent" />Triage priority</h2>
                <p className="mt-1 text-sm text-navy-500">Choose the priority used for this case. The existing triage category remains attached to the record.</p>
              </div>
              <TriagePrioritySelector value={priority} onChange={(value) => {
                setPriority(value);
                setSelectedHospitalId(null);
              }} />
              <Textarea label="Triage notes (optional)" value={triageNotes} onChange={(event) => setTriageNotes(event.target.value)} placeholder="Brief supporting notes" rows={2} />
              <fieldset>
                <legend className="text-sm font-semibold text-navy-800">Required hospital services (optional)</legend>
                <p className="mb-2 mt-1 text-xs text-navy-500">Select only services known to be required. Matching will not infer clinical needs from the incident summary.</p>
                {availableServiceNames.length ? (
                  <div className="flex flex-wrap gap-2">
                    {availableServiceNames.map((service) => {
                      const checked = requiredServices.includes(service);
                      return (
                        <label key={service} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${checked ? 'border-accent bg-accent/10 text-navy-900' : 'border-navy-100 text-navy-600 hover:bg-navy-50'}`}>
                          <input type="checkbox" checked={checked} onChange={() => toggleRequiredService(service)} className="accent-indigo-600" />
                          {service}
                        </label>
                      );
                    })}
                  </div>
                ) : <p className="text-sm text-navy-400">No hospital services are registered yet.</p>}
              </fieldset>
            </section>
          )}

          {step === 3 && (
            <section className="space-y-4" aria-labelledby="location-step-title">
              <div>
                <h2 id="location-step-title" className="flex items-center gap-2 text-lg font-semibold text-navy-950"><MapPin size={19} className="text-accent" />Patient location</h2>
                <p className="mt-1 text-sm text-navy-500">Search for a place, use GPS, or tap and drag the pin to the pickup point.</p>
              </div>
              <Suspense fallback={<div className="h-[360px] animate-pulse rounded-xl border border-navy-100 bg-navy-50" role="status">Loading map…</div>}>
                <LocationMap value={location} onChange={updateLocation} />
              </Suspense>
              {!location && <p className="text-sm font-medium text-amber-800" role="status">Select a patient location to continue.</p>}
            </section>
          )}

          {step === 4 && (
            <section className="space-y-4" aria-labelledby="hospital-step-title">
              <div>
                <h2 id="hospital-step-title" className="text-lg font-semibold text-navy-950">Hospital matching</h2>
                <p className="mt-1 text-sm text-navy-500">Compare registered hospitals and explicitly select a suitable destination.</p>
              </div>
              {hospitals.loading || hospitals.error ? <DispatchDataState loading={hospitals.loading} error={hospitals.error} retry={hospitals.retry} /> : hospitals.data.filter((hospital) => hospital.partner_status === 'active').length === 0 ? <DispatchDataState loading={false} error={null} retry={hospitals.retry} empty="No active hospitals are available in Firestore yet." /> : <HospitalMatchList matches={matches} selectedHospitalId={selectedHospitalId} onSelect={selectHospital} requiredServices={requiredServices} />}
              {selectedMatch && !selectedMatch.is_suitable && <p className="text-sm text-red-700" role="status">This hospital does not meet all recorded availability and suitability checks.</p>}
              <p className="rounded-lg bg-navy-50/70 p-3 text-xs text-navy-600">The percentage is an equal-weight comparison score based only on the displayed factors. It is not a probability of treatment success or survival. Distance is straight-line distance; no road travel time is available.</p>
            </section>
          )}

          {step === 5 && selectedMatch && selectedHospital && location && (
            <section className="space-y-5" aria-labelledby="start-trip-title">
              <div>
                <h2 id="start-trip-title" className="text-lg font-semibold text-navy-950">Confirm and start trip</h2>
                <p className="mt-1 text-sm text-navy-500">Review the road route and hospital destination, then start the trip.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-navy-100 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">Patient pickup</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{location.address || 'Selected map point'}</p>
                  <p className="font-mono text-xs text-navy-500">{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>
                </div>
                <div className="rounded-lg border border-navy-100 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">Hospital destination</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{selectedHospital.name} · Level {selectedHospital.level}</p>
                  <p className="text-xs text-navy-500">{selectedHospital.location}</p>
                </div>
              </div>
              <Suspense fallback={<div className="h-[300px] animate-pulse rounded-xl border border-navy-100 bg-navy-50" role="status">Loading map…</div>}>
                <LocationMap
                  value={location}
                  onChange={updateLocation}
                  destination={{ latitude: selectedHospital.latitude, longitude: selectedHospital.longitude, label: selectedHospital.name }}
                  route={roadRoute}
                  selectionEnabled={false}
                  heightClass="h-[300px]"
                />
              </Suspense>
              {routeLoading && <p className="text-sm text-navy-600" role="status">Calculating driving route…</p>}
              {routeError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">The road distance and estimated arrival time are unavailable right now. You can still review the pickup and hospital.</p>}
              {roadRoute && <div className="grid grid-cols-2 gap-3 sm:max-w-md"><div className="rounded-lg bg-blue-50 p-3"><p className="text-xs text-blue-800">Road distance</p><p className="mt-1 text-lg font-semibold text-blue-950">{formatDistance(roadRoute.distanceMeters)}</p></div><div className="rounded-lg bg-blue-50 p-3"><p className="text-xs text-blue-800">Estimated arrival</p><p className="mt-1 text-lg font-semibold text-blue-950">{estimateArrivalMinutes(roadRoute.distanceMeters)} min</p></div></div>}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-navy-50/60 p-3">
                  <p className="text-xs text-navy-500">Incident summary</p>
                  <p className="mt-1 text-sm font-medium text-navy-900">{callInfo.emergency_description}</p>
                  <p className="mt-2 text-xs text-navy-600">{callInfo.number_of_patients} patient{callInfo.number_of_patients === '1' ? '' : 's'} · Caller: {callInfo.unknown_caller ? 'Unknown' : callInfo.caller_name || 'Not provided'}{!callInfo.unknown_caller && callInfo.caller_phone ? ` · ${callInfo.caller_phone}` : ''}</p>
                  {callInfo.additional_notes && <p className="mt-1 text-xs text-navy-600">{callInfo.additional_notes}</p>}
                </div>
                <div className="rounded-lg bg-navy-50/60 p-3"><p className="text-xs text-navy-500">Priority</p><p className="mt-1 text-sm font-medium text-navy-900">{priority} · {triage?.label}</p>{triageNotes && <p className="mt-1 text-xs text-navy-600">{triageNotes}</p>}</div>
                <div className="rounded-lg bg-navy-50/60 p-3"><p className="text-xs text-navy-500">Suitability score</p><p className="mt-1 text-sm font-medium text-navy-900">{selectedMatch.match_percentage}% · {selectedMatch.distance_km} km straight-line</p></div>
              </div>
              <div className="flex flex-wrap gap-2" aria-label="Selected case information">
                {requiredServices.map((service) => <Badge key={service}>{service}</Badge>)}
                {vitals.temperature !== undefined && <Badge>Temp {vitals.temperature}{vitals.temperature_unit}</Badge>}
                {vitals.heart_rate !== undefined && <Badge>HR {vitals.heart_rate} bpm</Badge>}
                {vitals.respiratory_rate !== undefined && <Badge>RR {vitals.respiratory_rate}/min</Badge>}
                {bloodPressureParsed && <Badge>BP {bloodPressureParsed.systolic}/{bloodPressureParsed.diastolic}</Badge>}
                {vitals.oxygen_saturation !== undefined && <Badge>O₂ {vitals.oxygen_saturation}%</Badge>}
                {vitals.glasgow_coma_scale !== undefined && <Badge>GCS {vitals.glasgow_coma_scale}</Badge>}
                {vitals.blood_glucose !== undefined && <Badge>Glucose {vitals.blood_glucose} mg/dL</Badge>}
              </div>
            </section>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-navy-50 pt-4">
            <Button variant="secondary" onClick={() => step > 1 ? setStep(step - 1) : navigate('/dispatch/active')}>
              <ChevronLeft size={16} />{step === 1 ? 'Cancel' : 'Back'}
            </Button>
            {step < 5 ? (
              <Button onClick={() => setStep(step + 1)} disabled={!canProceed()}>
                Continue<ChevronRight size={16} />
              </Button>
            ) : (
              <Button onClick={() => void startTrip()} disabled={!canProceed() || isSaving}>
                <Check size={16} />{isSaving ? 'Starting…' : 'Start trip'}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
