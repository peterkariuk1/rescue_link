import { collection, doc, getDoc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, type DocumentData, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig.js';
import type { ActivityLog, EmergencyCase, Hospital, HospitalService } from '@/types';
import { subscribeHospitalCases as subscribeCases } from '@/services/dispatchFirestore';

const iso = (v: unknown) => v && typeof v === 'object' && 'toDate' in v && typeof v.toDate === 'function' ? v.toDate().toISOString() : String(v || '');
function toHospital(id: string, data: DocumentData): Hospital {
  return { ...data, id, services: Array.isArray(data.services) ? data.services : [], registration_date: iso(data.registration_date) } as Hospital;
}
export function subscribeHospitalRecord(id: string, next: (value: Hospital | null) => void, error: (cause: Error) => void): Unsubscribe {
  return onSnapshot(doc(db, 'hospitals', id), (snap) => next(snap.exists() && snap.data().deleted !== true ? toHospital(snap.id, snap.data()) : null), error);
}
export const subscribeHospitalCases = (id: string, next: (cases: EmergencyCase[]) => void, error: (cause: Error) => void) => subscribeCases(id, next, error);
export function subscribeHospitalActivity(id: string, next: (logs: ActivityLog[]) => void, error: (cause: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, 'activityLogs'), where('affected_id', '==', id), orderBy('timestamp', 'desc')), (snap) => next(snap.docs.map((item) => ({ ...item.data(), id: item.id, timestamp: iso(item.data().timestamp) } as ActivityLog))), error);
}

async function partnerActor(hospitalId: string) {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in again to continue.');
  const profile = await getDoc(doc(db, 'users', actor.uid));
  if (!profile.exists() || profile.data().role !== 'healthpartner' || profile.data().status !== 'approved' || profile.data().hospital_id !== hospitalId) throw new Error('Your hospital association could not be verified. Please sign in again.');
  return { id: actor.uid, name: String(profile.data().full_name || '') };
}
function log(actor: { id: string; name: string }, hospitalId: string, action: string, description: string) {
  return { actor_uid: actor.id, user: actor.name, role: 'healthpartner', action, affected_id: hospitalId, description, status: 'info', timestamp: serverTimestamp() };
}

async function withHospitalTransaction(hospitalId: string, change: (hospital: Hospital, tx: Parameters<Parameters<typeof runTransaction>[1]>[0], ref: ReturnType<typeof doc>, actor: {id:string;name:string}) => Promise<void>) {
  const actor = await partnerActor(hospitalId);
  const ref = doc(db, 'hospitals', hospitalId);
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists() || snapshot.data().admin_id !== actor.id || snapshot.data().partner_status === 'suspended') throw new Error('Your hospital is unavailable. Refresh and try again.');
    await change(toHospital(snapshot.id, snapshot.data()), tx, ref, actor);
  });
}

export function updateHospitalBeds(hospitalId: string, availableBeds: number) {
  return withHospitalTransaction(hospitalId, async (hospital, tx, ref, actor) => {
    if (!Number.isInteger(availableBeds) || availableBeds < 0 || availableBeds > hospital.max_bed_capacity) throw new Error('Enter a bed count within the hospital’s capacity.');
    tx.update(ref, { available_beds: availableBeds, updated_at: serverTimestamp() });
    tx.set(doc(collection(db, 'activityLogs')), log(actor, hospitalId, 'Bed Availability Updated', `Updated available beds to ${availableBeds}.`));
  });
}

export function saveHospitalService(hospitalId: string, service: Pick<HospitalService, 'name'|'description'|'status'>, serviceId?: string) {
  return withHospitalTransaction(hospitalId, async (hospital, tx, ref, actor) => {
    const now = new Date().toISOString();
    const next: HospitalService = { id: serviceId || doc(collection(db, 'hospitals')).id, hospital_id: hospitalId, name: service.name.trim(), description: service.description.trim(), status: service.status, last_updated: now };
    if (!next.name) throw new Error('Enter a service name.');
    const services = [...hospital.services];
    const index = services.findIndex((item) => item.id === serviceId);
    if (index >= 0) services[index] = next; else services.push(next);
    tx.update(ref, { services });
    tx.set(doc(collection(db, 'activityLogs')), log(actor, hospitalId, serviceId ? 'Service Updated' : 'Service Added', `${serviceId ? 'Updated' : 'Added'} ${next.name}.`));
  });
}

export function changeHospitalServiceStatus(hospitalId: string, serviceId: string, status: HospitalService['status']) {
  return withHospitalTransaction(hospitalId, async (hospital, tx, ref, actor) => {
    const service = hospital.services.find((item) => item.id === serviceId);
    if (!service) throw new Error('This service is no longer available. Refresh and try again.');
    tx.update(ref, { services: hospital.services.map((item) => item.id === serviceId ? { ...item, status, last_updated: new Date().toISOString() } : item) });
    tx.set(doc(collection(db, 'activityLogs')), log(actor, hospitalId, 'Service Availability Updated', `${service.name} is now ${status}.`));
  });
}

export function removeHospitalService(hospitalId: string, serviceId: string) {
  return withHospitalTransaction(hospitalId, async (hospital, tx, ref, actor) => {
    const service = hospital.services.find((item) => item.id === serviceId);
    if (!service) throw new Error('This service is no longer available. Refresh and try again.');
    tx.update(ref, { services: hospital.services.filter((item) => item.id !== serviceId) });
    tx.set(doc(collection(db, 'activityLogs')), log(actor, hospitalId, 'Service Removed', `Removed ${service.name}.`));
  });
}

