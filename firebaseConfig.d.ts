import type { FirebaseApp } from 'firebase/app';
import type { Firestore } from 'firebase/firestore';
import type { Analytics } from 'firebase/analytics';
import type { Auth } from 'firebase/auth';

export const app: FirebaseApp;
export const db: Firestore;
export const analytics: Analytics;
export const auth: Auth;
