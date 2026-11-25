import {
  arrayUnion,
  collection,
  deleteField,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../../firebaseConfig.js';
import type { EmergencyCase, Hospital, PatientVitals, CaseStatus, TimelineEvent } from '@/types';
import { matchHospitals } from '@/services/hospitalMatching';
import { caseStatusLabels, getDispatchStatusOptions } from '@/data/dispatchConstants';

const CASES = 'emergencyCases';
const HOSPITALS = 'hospitals';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripUndefined(item)) as T;
  if (value && typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, stripUndefined(item)])) as T;
    }
  }
  return value;
}

function iso(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return value.toDate().toISOString();
  return fallback;
}

function caseFromDocument(id: string, data: DocumentData): EmergencyCase {
  const now = new Date().toISOString();
  const timeline = Array.isArray(data.timeline) ? data.timeline.map((event: DocumentData, index: number) => ({
    ...event,
    id: String(event.id || `event-${index}`),
    timestamp: iso(event.timestamp, now),
  })) : [];
  return {
    ...data,
    id,
    case_reference: String(data.case_reference || id),
    call_received_time: iso(data.call_received_time, now),
    triage_timestamp: iso(data.triage_timestamp, now),
    created_time: iso(data.created_time, now),
    updated_time: iso(data.updated_time, now),
    timeline,
  } as EmergencyCase;
}

function hospitalFromDocument(id: string, data: DocumentData): Hospital {
  return {
    ...data,
    id,
    services: Array.isArray(data.services) ? data.services : [],
    ambulances: Array.isArray(data.ambulances) ? data.ambulances : [],
    registration_date: iso(data.registration_date),
  } as Hospital;
}

export function subscribeEmergencyCases(onData: (cases: EmergencyCase[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, CASES), (snapshot) => {
    const cases = snapshot.docs.map((item) => caseFromDocument(item.id, item.data()));
    cases.sort((a, b) => Date.parse(b.created_time) - Date.parse(a.created_time));
    onData(cases);
  }, (cause) => onError(cause));
}

export function subscribeHospitals(onData: (hospitals: Hospital[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, HOSPITALS), (snapshot) => onData(snapshot.docs.map((item) => hospitalFromDocument(item.id, item.data()))), onError);
}

export function subscribeEmergencyCase(caseId: string, onData: (emergencyCase: EmergencyCase | null) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(doc(db, CASES, caseId), (snapshot) => onData(snapshot.exists() ? caseFromDocument(snapshot.id, snapshot.data()) : null), onError);
}

export async function startDispatch(data: Partial<EmergencyCase>, hospitalId: string, dispatcherName: string): Promise<string> {
  if (!Number.isFinite(data.patient_latitude) || !Number.isFinite(data.patient_longitude)) throw new Error('A valid patient location is required to start this trip.');
  const caseRef = doc(collection(db, CASES));
  const hospitalRef = doc(db, HOSPITALS, hospitalId);
  const now = new Date().toISOString();
  await runTransaction(db, async (transaction) => {
    const hospitalSnapshot = await transaction.get(hospitalRef);
    if (!hospitalSnapshot.exists()) throw new Error('The selected hospital is no longer available.');
    const hospital = hospitalFromDocument(hospitalSnapshot.id, hospitalSnapshot.data());
    if (hospital.partner_status !== 'active') throw new Error('The selected hospital is no longer active.');
    const suitable = matchHospitals([hospital], data.patient_latitude ?? 0, data.patient_longitude ?? 0, data.triage_category || 'yellow_amber', data.required_services || [])[0]?.is_suitable;
    if (!suitable) throw new Error('The selected hospital no longer meets the recorded suitability checks.');
    const caseReference = `RL-${new Date().toISOString().slice(0, 10).split('-').join('')}-${caseRef.id.slice(-6).toUpperCase()}`;
    const initialTimeline = Array.isArray(data.timeline) ? stripUndefined(data.timeline) : [];
    const timeline: TimelineEvent[] = [
      ...initialTimeline,
      { id: `event-${caseRef.id}-hospital`, event: 'Hospital Confirmed', timestamp: now, description: `${hospital.name} selected for this case.` },
      { id: `event-${caseRef.id}-dispatch`, event: 'Dispatched', timestamp: now, description: 'Trip started toward the selected hospital.' },
    ];
    const record = {
      ...stripUndefined(data),
      id: caseRef.id,
      case_reference: caseReference,
      dispatcher_name: data.dispatcher_name || dispatcherName,
      assigned_hospital_id: hospital.id,
      status: 'dispatched' as CaseStatus,
      call_received_time: data.call_received_time || now,
      triage_timestamp: data.triage_timestamp || now,
      created_time: serverTimestamp(),
      updated_time: serverTimestamp(),
      timeline,
    };
    transaction.set(caseRef, record);
  });
  return caseRef.id;
}

export async function updateDispatchCase(caseId: string, patch: Partial<EmergencyCase>, event?: Omit<TimelineEvent, 'id' | 'timestamp'>): Promise<void> {
  const ref = doc(db, CASES, caseId);
  const update: DocumentData = { ...patch, updated_time: serverTimestamp() };
  if (event) update.timeline = arrayUnion({ id: `event-${Date.now()}`, timestamp: new Date().toISOString(), ...event });
  await updateDoc(ref, update);
}

export async function updateDispatchStatus(caseId: string, status: CaseStatus, description?: string): Promise<void> {
  const ref = doc(db, CASES, caseId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This emergency case no longer exists.');
    const currentStatus = snapshot.data().status as CaseStatus;
    if (!getDispatchStatusOptions(currentStatus).some((option) => option.value === status)) throw new Error(`A case cannot move from ${caseStatusLabels[currentStatus] || currentStatus} to ${caseStatusLabels[status] || status}. Refresh and try again.`);
    const label = caseStatusLabels[status] || status;
    transaction.update(ref, {
      status,
      updated_time: serverTimestamp(),
      timeline: arrayUnion({ id: `event-${Date.now()}`, event: label, timestamp: new Date().toISOString(), description: description || `Status updated to ${label}.` }),
    });
  });
}

export async function updateDispatchVitals(caseId: string, vitals: PatientVitals): Promise<void> {
  return updateDispatchCase(caseId, { vitals });
}

export async function assignDispatchAmbulance(caseId: string, hospitalId: string, ambulanceId: string): Promise<void> {
  const caseRef = doc(db, CASES, caseId);
  const hospitalRef = doc(db, HOSPITALS, hospitalId);
  await runTransaction(db, async (transaction) => {
    const [caseSnapshot, hospitalSnapshot] = await Promise.all([transaction.get(caseRef), transaction.get(hospitalRef)]);
    if (!caseSnapshot.exists() || !hospitalSnapshot.exists()) throw new Error('The case or hospital could not be found.');
    const ambulances = Array.isArray(hospitalSnapshot.data().ambulances) ? hospitalSnapshot.data().ambulances : [];
    const ambulance = ambulances.find((item: DocumentData) => item.id === ambulanceId);
    if (!ambulance || ambulance.status !== 'available') throw new Error('That ambulance is no longer available. Refresh and try again.');
    transaction.update(hospitalRef, { ambulances: ambulances.map((item: DocumentData) => item.id === ambulanceId ? { ...item, status: 'dispatched', last_updated: new Date().toISOString() } : item) });
    transaction.update(caseRef, {
      assigned_ambulance_id: ambulanceId,
      status: 'ambulance_assigned',
      updated_time: serverTimestamp(),
      timeline: arrayUnion({ id: `event-${Date.now()}`, event: 'Ambulance Assigned', timestamp: new Date().toISOString(), description: `${ambulance.identifier || ambulanceId} assigned to case.` }),
    });
  });
}

export async function unassignDispatchAmbulance(caseId: string, hospitalId: string, ambulanceId: string): Promise<void> {
  const caseRef = doc(db, CASES, caseId);
  const hospitalRef = doc(db, HOSPITALS, hospitalId);
  await runTransaction(db, async (transaction) => {
    const [caseSnapshot, hospitalSnapshot] = await Promise.all([transaction.get(caseRef), transaction.get(hospitalRef)]);
    if (!caseSnapshot.exists() || !hospitalSnapshot.exists()) throw new Error('The case or hospital could not be found.');
    const ambulances = Array.isArray(hospitalSnapshot.data().ambulances) ? hospitalSnapshot.data().ambulances : [];
    transaction.update(hospitalRef, { ambulances: ambulances.map((item: DocumentData) => item.id === ambulanceId ? { ...item, status: 'available', last_updated: new Date().toISOString() } : item) });
    transaction.update(caseRef, {
      assigned_ambulance_id: deleteField(),
      status: 'hospital_confirmed',
      updated_time: serverTimestamp(),
      timeline: arrayUnion({ id: `event-${Date.now()}`, event: 'Ambulance Unassigned', timestamp: new Date().toISOString(), description: 'Ambulance was removed from this case.' }),
    });
  });
}

