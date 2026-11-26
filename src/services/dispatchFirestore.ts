import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig.js';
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
    registration_date: iso(data.registration_date),
  } as Hospital;
}

export function subscribeEmergencyCases(onData: (cases: EmergencyCase[]) => void, onError: (error: Error) => void): Unsubscribe {
  const uid = auth.currentUser?.uid;
  if (!uid) { onError(new Error('Sign in again to view your emergency cases.')); return () => undefined; }
  return onSnapshot(query(collection(db, CASES), where('dispatcher_uid', '==', uid)), (snapshot) => {
    const cases = snapshot.docs.map((item) => caseFromDocument(item.id, item.data()));
    cases.sort((a, b) => Date.parse(b.created_time) - Date.parse(a.created_time));
    onData(cases);
  }, (cause) => onError(cause));
}

export function subscribeHospitalCases(hospitalId: string, onData: (cases: EmergencyCase[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, CASES), where('assigned_hospital_id', '==', hospitalId)), (snapshot) => {
    const cases = snapshot.docs.map((item) => caseFromDocument(item.id, item.data()));
    cases.sort((a, b) => Date.parse(b.created_time) - Date.parse(a.created_time));
    onData(cases);
  }, onError);
}

export function subscribeHospitals(onData: (hospitals: Hospital[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, HOSPITALS), (snapshot) => onData(snapshot.docs.map((item) => hospitalFromDocument(item.id, item.data()))), onError);
}

export function subscribeEmergencyCase(caseId: string, onData: (emergencyCase: EmergencyCase | null) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(doc(db, CASES, caseId), (snapshot) => onData(snapshot.exists() ? caseFromDocument(snapshot.id, snapshot.data()) : null), onError);
}

export async function startDispatch(data: Partial<EmergencyCase>, hospitalId: string, dispatcher: { uid: string; name: string }, requestId: string): Promise<string> {
  if (!Number.isFinite(data.patient_latitude) || !Number.isFinite(data.patient_longitude)) throw new Error('A valid patient location is required to start this trip.');
  const caseRef = doc(db, CASES, requestId);
  const hospitalRef = doc(db, HOSPITALS, hospitalId);
  const now = new Date().toISOString();
  await runTransaction(db, async (transaction) => {
    const existingCase = await transaction.get(caseRef);
    if (existingCase.exists()) {
      if (existingCase.data().dispatcher_uid === dispatcher.uid) return;
      throw new Error('This emergency request could not be confirmed. Please start a new request.');
    }
    const hospitalSnapshot = await transaction.get(hospitalRef);
    if (!hospitalSnapshot.exists()) throw new Error('The selected hospital is no longer available.');
    const hospital = hospitalFromDocument(hospitalSnapshot.id, hospitalSnapshot.data());
    if (hospital.partner_status !== 'active') throw new Error('The selected hospital is no longer active.');
    if (!hospital.admin_id) throw new Error('This hospital is not connected to an approved receiving team yet. Choose another hospital or contact support.');
    const hospitalAdmin = await transaction.get(doc(db, 'users', hospital.admin_id));
    if (!hospitalAdmin.exists() || hospitalAdmin.data().role !== 'healthpartner' || hospitalAdmin.data().status !== 'approved' || hospitalAdmin.data().hospital_id !== hospital.id) throw new Error('The receiving team for this hospital could not be verified. Choose another hospital or contact support.');
    const suitable = matchHospitals([hospital], data.patient_latitude ?? 0, data.patient_longitude ?? 0, data.triage_category || 'yellow_amber', data.required_services || [])[0]?.is_suitable;
    if (!suitable) throw new Error('The selected hospital no longer meets the recorded suitability checks.');
    const caseReference = `RL-${new Date().toISOString().slice(0, 10).split('-').join('')}-${caseRef.id.slice(-6).toUpperCase()}`;
    const initialTimeline = Array.isArray(data.timeline) ? stripUndefined(data.timeline) : [];
    const timeline: TimelineEvent[] = [
      ...initialTimeline,
      { id: `event-${caseRef.id}-hospital`, event: 'Hospital Confirmed', timestamp: now, description: `${hospital.name} selected for this case.`, actor_uid: dispatcher.uid },
      { id: `event-${caseRef.id}-dispatch`, event: 'Dispatched', timestamp: now, description: 'Trip started toward the selected hospital.', actor_uid: dispatcher.uid },
    ];
    const record = {
      ...stripUndefined(data),
      id: caseRef.id,
      case_reference: caseReference,
      dispatcher_name: data.dispatcher_name || dispatcher.name,
      dispatcher_uid: dispatcher.uid,
      assigned_hospital_id: hospital.id,
      status: 'dispatched' as CaseStatus,
      call_received_time: data.call_received_time || now,
      triage_timestamp: data.triage_timestamp || now,
      created_time: serverTimestamp(),
      updated_time: serverTimestamp(),
      timeline,
    };
    transaction.set(caseRef, record);
    transaction.set(doc(collection(db, 'activityLogs')), { actor_uid: dispatcher.uid, user: dispatcher.name, role: 'paramedic', action: 'Emergency Registered', affected_id: caseRef.id, description: `Registered ${caseReference} for ${hospital.name}.`, status: 'success', timestamp: serverTimestamp() });
    const recipients = [
      { uid: dispatcher.uid, role: 'paramedic', title: 'Emergency trip started', message: `Trip ${caseReference} is underway.` },
      ...(hospital.admin_id ? [{ uid: String(hospital.admin_id), role: 'healthpartner', title: 'New emergency incoming', message: `${caseReference} is on the way to ${hospital.name}.` }] : []),
    ];
    for (const recipient of recipients) {
      const notificationRef = doc(db, 'notifications', `${caseRef.id}_${recipient.uid}_registered`);
      transaction.set(notificationRef, { user_id: recipient.uid, role: recipient.role, case_id: caseRef.id, event_id: `${caseRef.id}:registered`, title: recipient.title, message: recipient.message, read: false, timestamp: serverTimestamp() });
    }
  });
  return caseRef.id;
}

export async function updateDispatchCase(caseId: string, patch: Partial<EmergencyCase>, event?: Omit<TimelineEvent, 'id' | 'timestamp'>): Promise<void> {
  const ref = doc(db, CASES, caseId);
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in again to continue.');
  const profile = await getDoc(doc(db, 'users', actor.uid));
  if (!profile.exists()) throw new Error('Your account could not be verified. Sign in again to continue.');
  const update: DocumentData = { ...patch, updated_time: serverTimestamp() };
  if (event) update.timeline = arrayUnion({ id: `event-${Date.now()}`, timestamp: new Date().toISOString(), actor_uid: actor.uid, ...event });
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists() || snapshot.data().dispatcher_uid !== actor.uid) throw new Error('This emergency is no longer available to your account.');
    const oldHospitalId = snapshot.data().assigned_hospital_id;
    const changedHospital = typeof patch.assigned_hospital_id === 'string' && patch.assigned_hospital_id !== oldHospitalId;
    const newHospital = changedHospital ? await tx.get(doc(db, HOSPITALS, patch.assigned_hospital_id!)) : null;
    const newAdminId = newHospital?.exists() ? newHospital.data().admin_id : undefined;
    const newAdmin = typeof newAdminId === 'string' ? await tx.get(doc(db, 'users', newAdminId)) : null;
    if (changedHospital && (!newHospital?.exists() || newHospital.data().partner_status !== 'active' || !newAdmin?.exists() || newAdmin.data().role !== 'healthpartner' || newAdmin.data().status !== 'approved' || newAdmin.data().hospital_id !== patch.assigned_hospital_id)) throw new Error('This hospital does not have an approved receiving team. Choose another hospital.');
    tx.update(ref, update);
    if (event || changedHospital) tx.set(doc(collection(db, 'activityLogs')), { actor_uid: actor.uid, user: String(profile.data().full_name || ''), role: 'paramedic', action: changedHospital ? 'Hospital Association Updated' : event!.event, affected_id: caseId, description: changedHospital ? `Changed the receiving hospital for ${snapshot.data().case_reference || caseId}.` : event?.description || event?.event, status: 'info', timestamp: serverTimestamp() });
    if (changedHospital && newAdminId) tx.set(doc(db, 'notifications', `${caseId}_${newAdminId}_hospital_${patch.assigned_hospital_id}`), { user_id: newAdminId, role: 'healthpartner', case_id: caseId, event_id: `${caseId}:hospital:${patch.assigned_hospital_id}`, title: 'Emergency assigned to your hospital', message: `${snapshot.data().case_reference || caseId} has been assigned to your hospital.`, read: false, timestamp: serverTimestamp() });
  });
}

export async function updateDispatchStatus(caseId: string, status: CaseStatus, description?: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in again to continue.');
  const profile = await getDoc(doc(db, 'users', actor.uid));
  if (!profile.exists()) throw new Error('Your account could not be verified. Sign in again to continue.');
  const ref = doc(db, CASES, caseId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This emergency case no longer exists.');
    const currentStatus = snapshot.data().status as CaseStatus;
    if (!getDispatchStatusOptions(currentStatus).some((option) => option.value === status)) throw new Error(`A case cannot move from ${caseStatusLabels[currentStatus] || currentStatus} to ${caseStatusLabels[status] || status}. Refresh and try again.`);
    const label = caseStatusLabels[status] || status;
    const eventDescription = description || `Status updated to ${label}.`;
    const hospitalId = snapshot.data().assigned_hospital_id;
    const hospitalSnapshot = typeof hospitalId === 'string' ? await transaction.get(doc(db, HOSPITALS, hospitalId)) : null;
    const recipient = hospitalSnapshot?.exists() ? hospitalSnapshot.data().admin_id : undefined;
    const recipientProfile = typeof recipient === 'string' ? await transaction.get(doc(db, 'users', recipient)) : null;
    transaction.update(ref, {
      status,
      updated_time: serverTimestamp(),
      timeline: arrayUnion({ id: `event-${Date.now()}`, event: label, timestamp: new Date().toISOString(), description: eventDescription, actor_uid: actor.uid }),
    });
    transaction.set(doc(collection(db, 'activityLogs')), { actor_uid: actor.uid, user: String(profile.data().full_name || ''), role: 'paramedic', action: status === 'cancelled' ? 'Emergency Cancelled' : 'Emergency Status Updated', affected_id: caseId, description: `${snapshot.data().case_reference || caseId}: ${label}. ${eventDescription}`, status: status === 'cancelled' ? 'warning' : 'info', timestamp: serverTimestamp() });
    if (recipient && recipientProfile?.exists() && recipientProfile.data().status === 'approved') transaction.set(doc(db, 'notifications', `${caseId}_${recipient}_status_${status}`), { user_id: String(recipient), role: 'healthpartner', case_id: caseId, event_id: `${caseId}:status:${status}`, title: status === 'cancelled' ? 'Emergency cancelled' : 'Emergency status updated', message: `${snapshot.data().case_reference || caseId}: ${label}.`, read: false, timestamp: serverTimestamp() });
  });
}

export async function updateDispatchVitals(caseId: string, vitals: PatientVitals): Promise<void> {
  return updateDispatchCase(caseId, { vitals });
}

