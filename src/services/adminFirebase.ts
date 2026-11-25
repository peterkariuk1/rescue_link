import { collection, onSnapshot, query, orderBy, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../firebaseConfig.js';
import type { ActivityLog, Hospital, User } from '@/types';

type Unsubscribe = () => void;
const userFrom = (d: QueryDocumentSnapshot<DocumentData>): User => ({ id: d.id, ...d.data() } as User);
export function subscribeUsers(next: (data: User[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'users'), (s) => next(s.docs.map(userFrom)), error);
}
export function subscribeHospitals(next: (data: Hospital[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'hospitals'), (s) => next(s.docs.map((d) => ({ id: d.id, ...d.data() } as Hospital))), error);
}
export function subscribeActivity(next: (data: ActivityLog[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, 'activityLogs'), orderBy('timestamp', 'desc')), (s) => next(s.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))), error);
}
export function subscribeCases(next: (data: { id: string; status: string }[]) => void, error: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'emergencyCases'), (s) => next(s.docs.map((d) => ({ id: d.id, status: String(d.data().status || '') }))), error);
}
export async function reviewApplication(uid: string, action: 'approve' | 'reject', hospitalId?: string, notes?: string) {
  return httpsCallable(functions, 'reviewApplication')({ uid, action, hospitalId, notes });
}
export async function manageUser(uid: string, action: 'suspend' | 'restore' | 'setRole', role?: User['role']) {
  return httpsCallable(functions, 'manageUser')({ uid, action, role });
}
export async function deleteUserAccount(uid: string) { return httpsCallable(functions, 'deleteUserAccount')({ uid }); }
export async function createHealthPartner(data: Record<string, unknown>) { return httpsCallable(functions, 'createHealthPartner')(data); }
export async function manageHealthPartner(id: string, action: 'suspend' | 'restore' | 'delete') { return httpsCallable(functions, 'manageHealthPartner')({ id, action }); }
export async function updateHealthPartner(id: string, data: Record<string, unknown>) { return httpsCallable(functions, 'updateHealthPartner')({ id, ...data }); }
