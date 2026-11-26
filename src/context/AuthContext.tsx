import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { browserLocalPersistence, createUserWithEmailAndPassword, deleteUser, onIdTokenChanged, setPersistence, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig.js';
import type { User, UserRole } from '@/types';

type Application = { full_name: string; email: string; phone: string; phone_country_code: string; phone_national_number: string; password: string; role: 'paramedic' | 'healthpartner'; professional_registration?: string; requested_hospital_id?: string; application_notes?: string };
interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  associationStatus: 'loading' | 'none' | 'ready' | 'missing' | 'invalid' | 'error';
  associatedHospital: { id: string; name: string; location: string } | null;
  authError: string;
  authMessage: string;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  register: (data: Application) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
let browserPersistencePromise: Promise<void> | undefined;

function mapProfile(id: string, data: Record<string, unknown>): User {
  const asIso = (value: unknown) => value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function' ? value.toDate().toISOString() : String(value || '');
  return { id, full_name: String(data.full_name || ''), email: String(data.email || ''), phone: String(data.phone || ''), phone_country_code: data.phone_country_code as string | undefined, phone_national_number: data.phone_national_number as string | undefined, role: data.role as UserRole, status: data.status as User['status'], hospital_id: data.hospital_id as string | undefined, requested_hospital_id: data.requested_hospital_id as string | undefined, professional_registration: data.professional_registration as string | undefined, registration_date: asIso(data.registration_date), last_login: data.last_login ? asIso(data.last_login) : undefined, avatar_color: String(data.avatar_color || '#5260D8'), application_notes: data.application_notes as string | undefined };
}

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [associationStatus, setAssociationStatus] = useState<AuthContextType['associationStatus']>('loading');
  const [associatedHospital, setAssociatedHospital] = useState<AuthContextType['associatedHospital']>(null);
  const registering = useRef(false);
  const expectedSignOutMessage = useRef('');
  const suppressNextSignOutMessage = useRef(false);
  const previousUid = useRef<string | null>(null);
  const associationCheck = useRef(0);
  const persistenceReady = useRef<Promise<void> | null>(null);

  const resolveAssociatedHospital = useCallback(async (uid: string, hospitalId?: string) => {
    const checkId = ++associationCheck.current;
    setAssociationStatus('loading');
    setAssociatedHospital(null);
    if (!hospitalId) {
      console.warn('[auth] Approved Health Partner profile has no trusted hospital association.');
      setAssociationStatus('missing');
      return false;
    }
    try {
      const hospital = await getDoc(doc(db, 'hospitals', hospitalId));
      if (checkId !== associationCheck.current) return null;
      if (!hospital.exists() || hospital.data().admin_id !== uid || hospital.data().partner_status !== 'active' || hospital.data().deleted === true) {
        console.warn('[auth] Health Partner hospital association did not match the trusted hospital record.');
        setAssociationStatus('invalid');
        return false;
      }
      const data = hospital.data();
      setAssociatedHospital({ id: hospital.id, name: String(data.name || 'Health Partner'), location: String(data.location || '') });
      setAssociationStatus('ready');
      return true;
    } catch (error) {
      if (checkId !== associationCheck.current) return null;
      console.warn('[auth] Health Partner association lookup failed.', { code: errorCode(error) });
      setAssociationStatus('error');
      return false;
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let stopAuth: (() => void) | undefined;
    let stopProfile: (() => void) | undefined;
    browserPersistencePromise ??= setPersistence(auth, browserLocalPersistence);
    persistenceReady.current = browserPersistencePromise;
    void persistenceReady.current.then(() => {
      if (disposed) return;
      console.info('[auth] Firebase browser persistence initialized.');
      stopAuth = onIdTokenChanged(auth, (firebaseUser) => {
        if (firebaseUser && previousUid.current === firebaseUser.uid && stopProfile) return;
        stopProfile?.();
        stopProfile = undefined;
        associationCheck.current++;
        setAuthError('');
        if (!firebaseUser) {
          setUser(null);
          setAssociatedHospital(null);
          setAssociationStatus('none');
          if (previousUid.current && !suppressNextSignOutMessage.current) {
            const message = expectedSignOutMessage.current || 'Your Firebase session ended. Sign in again to continue.';
            setAuthMessage(message);
            console.info('[auth] Firebase reported an unauthenticated session.');
          }
          suppressNextSignOutMessage.current = false;
          previousUid.current = null;
          expectedSignOutMessage.current = '';
          setIsLoading(false);
          return;
        }

        previousUid.current = firebaseUser.uid;
        setAuthMessage('');
        setIsLoading(true);
        console.info('[auth] Verifying the signed-in account profile.');
        stopProfile = onSnapshot(doc(db, 'users', firebaseUser.uid), (profile) => {
          if (!profile.exists()) {
            if (registering.current) { setUser(null); setIsLoading(false); return; }
            associationCheck.current++;
            expectedSignOutMessage.current = 'We could not find an account for this sign-in. Please contact us for help.';
            console.warn('[auth] Trusted user profile is missing; ending the session.');
            void signOut(auth);
            setUser(null);
            setAssociatedHospital(null);
            setAssociationStatus('none');
            setIsLoading(false);
            return;
          }
          const raw = profile.data();
          const value = mapProfile(firebaseUser.uid, raw);
          if (raw.deleted === true || value.status !== 'approved' || !['superadmin', 'healthpartner', 'paramedic'].includes(value.role)) {
            if (registering.current) { setUser(null); setIsLoading(false); return; }
            associationCheck.current++;
            expectedSignOutMessage.current = raw.deleted === true || value.status === 'suspended'
              ? 'This account is currently unavailable. Please contact us for help.'
              : 'This account is not ready for sign-in yet. Please contact us for help.';
            console.info('[auth] Trusted profile denies application access; ending the session.');
            void signOut(auth);
            setUser(null);
            setAssociatedHospital(null);
            setAssociationStatus('none');
          } else if (value.role === 'healthpartner') {
            setUser(value);
            setIsLoading(true);
            void resolveAssociatedHospital(firebaseUser.uid, value.hospital_id).then((resolved) => {
              if (resolved !== null) setIsLoading(false);
            });
            return;
          } else {
            associationCheck.current++;
            setUser(value);
            setAssociatedHospital(null);
            setAssociationStatus('none');
            setAuthError('');
          }
          setIsLoading(false);
        }, (error) => {
          console.warn('[auth] Profile verification failed; Firebase session was retained.', { code: errorCode(error) });
          setAuthError('We could not verify your Rescue Link profile. Your sign-in is still active. Check your connection, then reload this page.');
          setIsLoading(false);
        });
      }, (error) => {
        console.warn('[auth] Firebase auth state listener failed.', { code: errorCode(error) });
        setAuthError('We could not check your sign-in state. Check your connection and reload this page.');
        setIsLoading(false);
      });
    }).catch((error: unknown) => {
      console.warn('[auth] Persistent browser auth initialization failed.', { code: errorCode(error) });
      setAuthError('We could not initialize secure sign-in. Check your connection and reload this page.');
      setIsLoading(false);
    });
    return () => { disposed = true; stopProfile?.(); stopAuth?.(); };
  }, [resolveAssociatedHospital]);

  const login = async (email: string, password: string) => {
    try {
      await persistenceReady.current;
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const snap = await getDoc(doc(db, 'users', credential.user.uid));
      if (!snap.exists()) {
        expectedSignOutMessage.current = 'We could not find an account for this sign-in. Please contact us for help.';
        await signOut(auth);
        return { success: false, error: expectedSignOutMessage.current };
      }
      const raw = snap.data();
      const profile = mapProfile(credential.user.uid, raw);
      if (raw.deleted === true || profile.status !== 'approved' || !['superadmin', 'healthpartner', 'paramedic'].includes(profile.role)) {
        const message = profile.status === 'pending' ? 'pending' : profile.status === 'rejected'
          ? 'We’re unable to approve this application. Please contact us for help.'
          : profile.status === 'suspended' || raw.deleted === true
            ? 'This account is currently unavailable. Please contact us for help.'
            : 'This account is not ready for sign-in yet. Please contact us for help.';
        expectedSignOutMessage.current = message === 'pending' ? 'Your application is still being reviewed. Please try signing in again later.' : message;
        await signOut(auth);
        return { success: false, error: message };
      }

      setUser(profile);
      if (profile.role === 'healthpartner') {
        setAssociationStatus('loading');
        setIsLoading(true);
        const resolved = await resolveAssociatedHospital(credential.user.uid, profile.hospital_id);
        if (resolved !== null) setIsLoading(false);
      } else {
        associationCheck.current++;
        setAssociatedHospital(null);
        setAssociationStatus('none');
      }
      setAuthError('');
      // Audit/last-login writes must not turn a successfully verified sign-in into a logout.
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', credential.user.uid), { last_login: serverTimestamp() });
        batch.set(doc(collection(db, 'activityLogs')), { actor_uid: credential.user.uid, user: profile.full_name, role: profile.role, action: 'User Signed In', affected_id: credential.user.uid, description: 'Signed in to Rescue Link.', status: 'info', timestamp: serverTimestamp() });
        await batch.commit();
      } catch (error) {
        console.warn('[auth] Sign-in audit update failed; verified session was retained.', { code: errorCode(error) });
      }
      console.info('[auth] Sign-in completed with approved profile.');
      return { success: true, role: profile.role };
    } catch (error) {
      console.warn('[auth] Sign-in or profile verification failed; no automatic sign-out was issued.', { code: errorCode(error) });
      const code = errorCode(error);
      const message = code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found'
        ? 'That email and password do not match. Check them and try again.'
        : code === 'auth/too-many-requests'
          ? 'Sign-in is temporarily unavailable after several attempts. Please wait a little and try again.'
          : code === 'auth/network-request-failed'
            ? 'We could not connect. Check your internet connection and try again.'
            : code.startsWith('auth/') ? 'We could not sign you in. Check your details and try again.'
              : 'We could not verify your account. Check your connection and try again. If you are signed in, reload this page.';
      return { success: false, error: message };
    }
  };

  const register = async (data: Application) => {
    let createdUid: string | undefined;
    registering.current = true;
    try {
      await persistenceReady.current;
      const credential = await createUserWithEmailAndPassword(auth, data.email.trim().toLowerCase(), data.password);
      createdUid = credential.user.uid;
      const invitationId = encodeURIComponent(data.email.trim().toLowerCase());
      const invitation = await getDoc(doc(db, 'partnerInvitations', invitationId));
      const invited = invitation.exists() ? invitation.data() : undefined;
      if (invited && (data.role !== 'healthpartner' || data.requested_hospital_id !== invited.hospital_id)) throw new Error('This email has a Health Partner invitation. Select the invited partner and register as a Health Partner.');
      const role = invited ? 'healthpartner' : data.role;
      const fullName = invited ? String(invited.full_name || data.full_name) : data.full_name;
      const phone = data.phone;
      const userRef = doc(db, 'users', credential.user.uid);
      const batch = writeBatch(db);
      batch.set(userRef, { full_name: fullName.trim(), email: credential.user.email, phone: phone.trim(), phone_country_code: data.phone_country_code, phone_national_number: data.phone_national_number, role, status: 'pending', requested_hospital_id: role === 'healthpartner' ? data.requested_hospital_id : null, professional_registration: data.professional_registration?.trim() || null, application_notes: data.application_notes?.trim() || null, registration_date: serverTimestamp(), last_login: null, avatar_color: '#5260D8', created_at: serverTimestamp() });
      batch.set(doc(collection(db, 'activityLogs')), { actor_uid: credential.user.uid, user: fullName.trim(), role, action: 'Application Submitted', affected_id: credential.user.uid, description: `${fullName.trim()} submitted a ${role} application.`, status: 'info', timestamp: serverTimestamp() });
      await batch.commit();
      suppressNextSignOutMessage.current = true;
      await signOut(auth);
      registering.current = false;
      return { success: true };
    } catch (error) {
      if (createdUid && auth.currentUser?.uid === createdUid) {
        try { await deleteUser(auth.currentUser); } catch { await signOut(auth); }
      }
      registering.current = false;
      const code = errorCode(error);
      const message = code === 'auth/email-already-in-use'
        ? 'An account already exists for this email. Sign in or use a different email address.'
        : code === 'auth/invalid-email'
          ? 'Enter a valid email address and try again.'
          : code === 'auth/weak-password'
            ? 'Choose a password with at least 6 characters.'
            : error instanceof Error && error.message.startsWith('This email has a Health Partner invitation')
              ? error.message
              : 'We could not submit your application. Check your connection and try again.';
      return { success: false, error: message };
    }
  };

  const logout = async () => {
    expectedSignOutMessage.current = '';
    setAuthMessage('');
    suppressNextSignOutMessage.current = true;
    console.info('[auth] Explicit sign-out requested.');
    await signOut(auth);
  };

  return <AuthContext.Provider value={{ user, isLoading, associationStatus, associatedHospital, authError, authMessage, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth must be used within AuthProvider'); return ctx; }
export function getDashboardPath(role: UserRole): string {
  switch (role) { case 'superadmin': return '/admin/dashboard'; case 'healthpartner': return '/hospital/dashboard'; case 'paramedic': return '/dispatch/new-case'; default: return '/login'; }
}
