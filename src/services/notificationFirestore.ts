import { collection, doc, onSnapshot, orderBy, query, updateDoc, where, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig.js';
import type { Notification } from '@/types';

const toNotification = (id: string, data: Record<string, unknown>): Notification => ({ ...data, id, timestamp: data.timestamp && typeof data.timestamp === 'object' && 'toDate' in data.timestamp && typeof data.timestamp.toDate === 'function' ? data.timestamp.toDate().toISOString() : String(data.timestamp || '') } as Notification);
export function subscribeUserNotifications(uid: string, next: (items: Notification[]) => void, error: (cause: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(db, 'notifications'), where('user_id', '==', uid), orderBy('timestamp', 'desc')), (snapshot) => next(snapshot.docs.map((item) => toNotification(item.id, item.data()))), error);
}
export async function markNotificationRead(id: string) {
  if (!auth.currentUser) throw new Error('Sign in again to continue.');
  await updateDoc(doc(db, 'notifications', id), { read: true });
}
export async function markAllNotificationsRead(items: Notification[]) {
  if (!auth.currentUser) throw new Error('Sign in again to continue.');
  const unread = items.filter((item) => !item.read);
  const batch = writeBatch(db);
  unread.forEach((item) => batch.update(doc(db, 'notifications', item.id), { read: true }));
  if (unread.length) await batch.commit();
}
