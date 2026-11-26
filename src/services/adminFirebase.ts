import {
  collection, deleteField, doc, getDoc, getDocs, onSnapshot, orderBy, query, where,
  runTransaction, serverTimestamp, writeBatch, type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig.js';
import type { ActivityLog, Hospital, User } from '@/types';

type Unsubscribe = () => void;
type PartnerDirectoryEntry = { id: string; name: string; location: string; status: 'active' | 'suspended' };
const roles = ['superadmin', 'healthpartner', 'paramedic'] as const;
const iso = (value: unknown) => value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function' ? value.toDate().toISOString() : String(value || '');
const userFrom = (d: QueryDocumentSnapshot<DocumentData>): User => {
  const value = d.data();
  return { id: d.id, full_name: String(value.full_name || 'Unnamed user'), email: String(value.email || ''), phone: String(value.phone || ''), phone_country_code: typeof value.phone_country_code === 'string' ? value.phone_country_code : undefined, phone_national_number: typeof value.phone_national_number === 'string' ? value.phone_national_number : undefined, role: roles.includes(value.role) ? value.role : 'paramedic', status: ['pending', 'approved', 'rejected', 'suspended'].includes(value.status) ? value.status : 'pending', hospital_id: typeof value.hospital_id === 'string' ? value.hospital_id : undefined, requested_hospital_id: typeof value.requested_hospital_id === 'string' ? value.requested_hospital_id : undefined, professional_registration: typeof value.professional_registration === 'string' ? value.professional_registration : undefined, application_notes: typeof value.application_notes === 'string' ? value.application_notes : undefined, registration_date: iso(value.registration_date), last_login: value.last_login ? iso(value.last_login) : undefined, avatar_color: String(value.avatar_color || '#5260D8'), deleted: value.deleted === true };
};
const hospitalFrom = (id: string, value: DocumentData): Hospital => ({ id, name: String(value.name || 'Unnamed Health Partner'), level: Number(value.level) || 4, latitude: Number(value.latitude) || 0, longitude: Number(value.longitude) || 0, location: String(value.location || ''), max_bed_capacity: Number(value.max_bed_capacity) || 0, available_beds: Number(value.available_beds) || 0, partner_status: value.partner_status === 'suspended' ? 'suspended' : 'active', registration_date: iso(value.registration_date), admin_id: typeof value.admin_id === 'string' ? value.admin_id : undefined, services: Array.isArray(value.services) ? value.services : [], ambulances: Array.isArray(value.ambulances) ? value.ambulances : [] } as Hospital);
const activityFrom = (id: string, value: DocumentData): ActivityLog => ({ id, user: String(value.user || value.actor_uid || 'System'), role: roles.includes(value.role) ? value.role : 'paramedic', action: String(value.action || 'Activity'), description: String(value.description || ''), timestamp: iso(value.timestamp), status: ['success', 'warning', 'error', 'info'].includes(value.status) ? value.status : 'info', affected_id: typeof value.affected_id === 'string' ? value.affected_id : undefined } as ActivityLog);

async function getAdminActor() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with a Super Admin account.');
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists() || snap.data().role !== 'superadmin' || snap.data().status !== 'approved') throw new Error('Super Admin access is required.');
  return { id: uid, full_name: String(snap.data().full_name || snap.data().email || 'Super Admin'), role: 'superadmin' as const };
}

function adminLog(actor: { id: string; full_name: string; role: string }, action: string, affectedId: string, description: string, status: ActivityLog['status'] = 'success') {
  return { actor_uid: actor.id, user: actor.full_name, role: actor.role, action, affected_id: affectedId, description, status, timestamp: serverTimestamp() };
}

export function subscribeUsers(next: (data: User[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'users'), (s) => next(s.docs.map(userFrom)), error);
}
export function subscribeHospitals(next: (data: Hospital[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'hospitals'), (s) => next(s.docs.filter((d) => d.data().deleted !== true).map((d) => hospitalFrom(d.id, d.data()))), error);
}
export function subscribePartnerDirectory(next: (data: PartnerDirectoryEntry[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, 'partnerDirectory'), where('status', '==', 'active')), (s) => next(s.docs.map((d) => ({ id: d.id, name: String(d.data().name || ''), location: String(d.data().location || ''), status: 'active' }))), error);
}
export function subscribeActivity(next: (data: ActivityLog[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, 'activityLogs'), orderBy('timestamp', 'desc')), (s) => next(s.docs.map((d) => activityFrom(d.id, d.data()))), error);
}
export function subscribeCases(next: (data: { id: string; status: string }[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'emergencyCases'), (s) => next(s.docs.map((d) => ({ id: d.id, status: String(d.data().status || '') }))), error);
}

export async function reviewApplication(uid: string, action: 'approve' | 'reject', hospitalId?: string, notes = '') {
  const actor = await getAdminActor();
  if (uid === actor.id) throw new Error('You cannot review your own account.');
  const userRef = doc(db, 'users', uid);
  const hospitalRef = hospitalId ? doc(db, 'hospitals', hospitalId) : undefined;
  const logRef = doc(collection(db, 'activityLogs'));
  await runTransaction(db, async (tx) => {
    const applicant = await tx.get(userRef);
    if (!applicant.exists() || applicant.data().status !== 'pending') throw new Error('Pending application not found.');
    const data = applicant.data();
    let hospital: DocumentData | undefined;
    if (action === 'approve' && data.role === 'healthpartner') {
      const requestedId = String(data.requested_hospital_id || '');
      if (!hospitalRef || hospitalRef.id !== requestedId) throw new Error('Approve the Health Partner for the partner they requested.');
      const snap = await tx.get(hospitalRef);
      if (!snap.exists() || (snap.data().admin_id && snap.data().admin_id !== uid)) throw new Error('That partner is unavailable or already has an administrator.');
      hospital = snap.data();
    }
    if (action === 'approve' && data.role === 'healthpartner' && hospitalRef) tx.update(hospitalRef, { admin_id: uid });
    tx.update(userRef, { status: action === 'approve' ? 'approved' : 'rejected', ...(action === 'approve' && hospitalRef && hospital ? { hospital_id: hospitalRef.id } : {}), review_notes: notes.trim().slice(0, 1000), reviewed_by: actor.id, reviewed_at: serverTimestamp() });
    tx.set(logRef, adminLog(actor, action === 'approve' ? 'Application Approved' : 'Application Rejected', uid, `${action === 'approve' ? 'Approved' : 'Rejected'} ${String(data.full_name || data.email)} (${data.role}).`));
  });
}

export async function manageUser(uid: string, action: 'suspend' | 'restore' | 'setRole', role?: User['role']) {
  const actor = await getAdminActor();
  if (uid === actor.id) throw new Error('You cannot modify your own account.');
  const userRef = doc(db, 'users', uid);
  const logRef = doc(collection(db, 'activityLogs'));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists() || snap.data().deleted) throw new Error('User not found.');
    const target = snap.data();
    if (target.role === 'superadmin' && target.status === 'approved' && (action === 'suspend' || (action === 'setRole' && role !== 'superadmin'))) {
      const admins = await getDocs(collection(db, 'users'));
      if (admins.docs.filter((d) => d.data().role === 'superadmin' && d.data().status === 'approved' && !d.data().deleted).length <= 1) throw new Error('Cannot remove the last active Super Admin.');
    }
    const hospitalId = String(target.hospital_id || '');
    const hospitalRef = hospitalId ? doc(db, 'hospitals', hospitalId) : undefined;
    const hospital = hospitalRef ? await tx.get(hospitalRef) : undefined;
    if (action === 'setRole' && (!role || !roles.includes(role))) throw new Error('Choose one of the supported roles.');
    if (action === 'setRole' && role === 'healthpartner' && !hospitalId) throw new Error('Associate a Health Partner before assigning that role.');
    const update = action === 'suspend' ? { status: 'suspended' } : action === 'restore' ? { status: 'approved' } : { role, ...(role !== 'healthpartner' && hospitalId ? { hospital_id: deleteField(), former_hospital_id: hospitalId } : {}) };
    if (action === 'setRole' && target.role === 'healthpartner' && role !== 'healthpartner' && hospitalRef && hospital?.exists() && hospital.data().admin_id === uid) tx.update(hospitalRef, { admin_id: '' });
    tx.update(userRef, { ...update, updated_at: serverTimestamp() });
    const label = action === 'setRole' ? 'Role Changed' : action === 'suspend' ? 'User Suspended' : 'User Restored';
    tx.set(logRef, adminLog(actor, label, uid, `Updated ${String(target.full_name || target.email)}: ${action}${role ? ` to ${role}` : ''}.`, action === 'suspend' ? 'warning' : 'success'));
  });
}

export async function revokeUserAccess(uid: string) {
  const actor = await getAdminActor();
  if (uid === actor.id) throw new Error('You cannot delete your own account.');
  const targetRef = doc(db, 'users', uid);
  const logRef = doc(collection(db, 'activityLogs'));
  await runTransaction(db, async (tx) => {
    const target = await tx.get(targetRef);
    if (!target.exists() || target.data().deleted) throw new Error('User not found.');
    const data = target.data();
    if (data.role === 'superadmin' && data.status === 'approved') {
      const admins = await getDocs(query(collection(db, 'users')));
      if (admins.docs.filter((d) => d.data().role === 'superadmin' && d.data().status === 'approved' && !d.data().deleted).length <= 1) throw new Error('Cannot remove the last active Super Admin.');
    }
    const hospitalId = String(data.hospital_id || '');
    const hospitalRef = hospitalId ? doc(db, 'hospitals', hospitalId) : undefined;
    const hospital = hospitalRef ? await tx.get(hospitalRef) : undefined;
    if (hospitalRef && hospital?.exists() && hospital.data().admin_id === uid) tx.update(hospitalRef, { admin_id: '' });
    tx.update(targetRef, { status: 'suspended', deleted: true, deleted_at: serverTimestamp(), deleted_by: actor.id, ...(hospitalId ? { hospital_id: deleteField(), former_hospital_id: hospitalId } : {}) });
    tx.set(logRef, adminLog(actor, 'User Access Revoked', uid, `Revoked platform access for ${String(data.full_name || data.email)}. Firebase Authentication account is retained.`, 'warning'));
  });
  return { accessRevoked: true, authAccountDeleted: false };
}

export async function createHealthPartner(data: Record<string, unknown>) {
  const actor = await getAdminActor();
  const hospitalRef = doc(collection(db, 'hospitals'));
  const directoryRef = doc(db, 'partnerDirectory', hospitalRef.id);
  const batch = writeBatch(db);
  const hospital: Record<string, unknown> = { name: String(data.name || '').trim(), level: Number(data.level), latitude: Number(data.latitude), longitude: Number(data.longitude), location: String(data.location || '').trim(), max_bed_capacity: Number(data.max_bed_capacity), available_beds: Number(data.max_bed_capacity), partner_status: 'active', registration_date: new Date().toISOString(), admin_id: '', services: [], ambulances: [] };
  if (data.adminUid) {
    const adminRef = doc(db, 'users', String(data.adminUid));
    const admin = await getDoc(adminRef);
    if (!admin.exists() || admin.data().role !== 'healthpartner' || admin.data().status !== 'approved' || admin.data().hospital_id) throw new Error('Choose an approved, unassigned Health Partner user.');
    hospital.admin_id = admin.id;
    batch.update(adminRef, { hospital_id: hospitalRef.id });
  } else {
    const email = String(data.adminEmail || '').trim().toLowerCase();
    const name = String(data.adminName || '').trim();
    const phone = String(data.adminPhone || '').trim();
    if (!name || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A valid administrator name, email, and phone are required.');
    const invitationRef = doc(db, 'partnerInvitations', encodeURIComponent(email));
    const existingInvite = await getDoc(invitationRef);
    if (existingInvite.exists()) throw new Error('An invitation for that email already exists.');
    batch.set(invitationRef, { email, full_name: name, phone, hospital_id: hospitalRef.id, created_by: actor.id, status: 'pending', created_at: serverTimestamp() });
  }
  batch.set(hospitalRef, { ...hospital, created_at: serverTimestamp() });
  batch.set(directoryRef, { name: hospital.name, location: hospital.location, status: 'active', created_at: serverTimestamp() });
  const logRef = doc(collection(db, 'activityLogs'));
  batch.set(logRef, adminLog(actor, 'Health Partner Created', hospitalRef.id, `Created ${String(hospital.name)} and associated ${data.adminUid ? 'an approved administrator' : `an invitation for ${String(data.adminEmail)}`}.`));
  await batch.commit();
  return { data: { id: hospitalRef.id, invitationEmail: data.adminUid ? undefined : String(data.adminEmail) } };
}

export async function manageHealthPartner(id: string, action: 'suspend' | 'restore' | 'delete') {
  const actor = await getAdminActor();
  const hospitalRef = doc(db, 'hospitals', id);
  const hospitalSnap = await getDoc(hospitalRef);
  if (!hospitalSnap.exists()) throw new Error('Health Partner not found.');
  const hospital = hospitalSnap.data();
  const batch = writeBatch(db);
  const deleted = action === 'delete';
  const status = action === 'restore' ? 'active' : 'suspended';
  batch.update(hospitalRef, { partner_status: status, ...(deleted ? { deleted: true, deleted_at: serverTimestamp(), admin_id: '' } : {}) });
  batch.update(doc(db, 'partnerDirectory', id), { status: deleted ? 'suspended' : status, ...(deleted ? { deleted: true } : {}) });
  if (hospital.admin_id) {
    const adminRef = doc(db, 'users', String(hospital.admin_id));
    const admin = await getDoc(adminRef);
    if (admin.exists()) {
      const oldStatus = admin.data().status;
      batch.update(adminRef, action === 'suspend' ? { status_before_partner_suspension: oldStatus, status: 'suspended' } : action === 'restore' ? { status: admin.data().status_before_partner_suspension || 'pending', status_before_partner_suspension: deleteField() } : { status: 'suspended', deleted: true, deleted_at: serverTimestamp(), hospital_id: deleteField(), former_hospital_id: id });
    }
  }
  const logRef = doc(collection(db, 'activityLogs'));
  batch.set(logRef, adminLog(actor, deleted ? 'Health Partner Archived' : action === 'suspend' ? 'Health Partner Suspended' : 'Health Partner Restored', id, `${action}d ${String(hospital.name)}.`, action === 'suspend' ? 'warning' : 'success'));
  await batch.commit();
}

export async function updateHealthPartner(id: string, data: Record<string, unknown>) {
  const actor = await getAdminActor();
  const hospitalRef = doc(db, 'hospitals', id);
  const hospital = await getDoc(hospitalRef);
  if (!hospital.exists()) throw new Error('Health Partner not found.');
  const name = String(data.name || '').trim();
  const location = String(data.location || '').trim();
  const level = Number(data.level);
  const latitude = Number(data.latitude);
  const longitude = Number(data.longitude);
  const capacity = Number(data.max_bed_capacity);
  if (!name || !location || ![2, 3, 4, 5, 6].includes(level) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 || !Number.isInteger(capacity) || capacity < 1) throw new Error('Enter valid Health Partner details.');
  const batch = writeBatch(db);
  const oldData = hospital.data();
  const locationChanged = Number(oldData.latitude) !== latitude || Number(oldData.longitude) !== longitude || String(oldData.location || '') !== location;
  batch.update(hospitalRef, { name, location, level, latitude, longitude, max_bed_capacity: capacity });
  batch.update(doc(db, 'partnerDirectory', id), { name, location });
  batch.set(doc(collection(db, 'activityLogs')), adminLog(actor, 'Health Partner Updated', id, `Updated ${name}.`));
  if (locationChanged) batch.set(doc(collection(db, 'activityLogs')), adminLog(actor, 'Hospital Location Updated', id, `Updated the location for ${name} from ${Number(oldData.latitude)}, ${Number(oldData.longitude)} (${String(oldData.location || 'no address')}) to ${latitude}, ${longitude} (${location}).`));
  await batch.commit();
}

export async function updateHospitalAdministrator(hospitalId: string, nextUid: string | null) {
  const actor = await getAdminActor();
  const hospitalRef = doc(db, 'hospitals', hospitalId);
  const logRef = doc(collection(db, 'activityLogs'));
  const linkedUsers = await getDocs(query(collection(db, 'users'), where('hospital_id', '==', hospitalId)));
  await runTransaction(db, async (tx) => {
    const hospitalSnap = await tx.get(hospitalRef);
    if (!hospitalSnap.exists() || hospitalSnap.data().deleted === true) throw new Error('Health Partner not found.');
    const hospital = hospitalSnap.data();
    const previousUid = typeof hospital.admin_id === 'string' && hospital.admin_id ? hospital.admin_id : null;
    if (previousUid === nextUid) return;
    if (nextUid && hospital.partner_status === 'suspended') throw new Error('Resume this Health Partner before assigning an administrator.');
    if (linkedUsers.docs.some((linked) => linked.id !== previousUid && linked.id !== nextUid)) throw new Error('More than one user is already linked to this hospital. Resolve the existing association before changing it.');

    const previousRef = previousUid ? doc(db, 'users', previousUid) : null;
    const nextRef = nextUid ? doc(db, 'users', nextUid) : null;
    const previousSnap = previousRef ? await tx.get(previousRef) : null;
    const nextSnap = nextRef ? await tx.get(nextRef) : null;
    if (nextUid && (!nextSnap?.exists() || nextSnap.data().role !== 'healthpartner' || !['approved', 'suspended'].includes(nextSnap.data().status) || nextSnap.data().deleted === true || (nextSnap.data().hospital_id && nextSnap.data().hospital_id !== hospitalId))) {
      throw new Error('Choose an approved or suspended Health Partner account that is not associated with another hospital.');
    }

    tx.update(hospitalRef, { admin_id: nextUid || '' });
    if (previousRef && previousSnap?.exists()) {
      const previous = previousSnap.data();
      if (previous.hospital_id === hospitalId) {
        tx.update(previousRef, { hospital_id: null, former_hospital_id: hospitalId, ...(previous.status === 'approved' ? { status: 'suspended' } : {}), updated_at: serverTimestamp() });
      }
    }
    if (nextRef && nextSnap?.exists()) tx.update(nextRef, { hospital_id: hospitalId, updated_at: serverTimestamp() });

    const oldName = previousSnap?.exists() ? String(previousSnap.data().full_name || previousSnap.data().email || previousUid) : previousUid;
    const nextName = nextSnap?.exists() ? String(nextSnap.data().full_name || nextSnap.data().email || nextUid) : nextUid;
    const action = !previousUid ? 'Hospital User Associated' : !nextUid ? 'Hospital User Unassociated' : 'Hospital Administrator Changed';
    const status: ActivityLog['status'] = previousUid && !nextUid ? 'warning' : 'success';
    tx.set(logRef, adminLog(actor, action, hospitalId, `${nextUid ? `Associated ${nextName}` : `Removed ${oldName}`} ${nextUid && previousUid ? `in place of ${oldName}` : ''} ${nextUid ? 'with' : 'from'} Health Partner ${String(hospital.name)}.`, status));
  });
}
