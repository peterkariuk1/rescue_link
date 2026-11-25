import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, deleteUser, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../../firebaseConfig.js';
import type { User, UserRole } from '@/types';

type Application = { full_name: string; email: string; phone: string; password: string; role: 'paramedic' | 'healthpartner'; professional_registration?: string; requested_hospital_id?: string; application_notes?: string };
interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  register: (data: Application) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapProfile(id: string, data: Record<string, unknown>): User {
  return { id, full_name: String(data.full_name || ''), email: String(data.email || ''), phone: String(data.phone || ''), role: data.role as UserRole, status: data.status as User['status'], hospital_id: data.hospital_id as string | undefined, requested_hospital_id: data.requested_hospital_id as string | undefined, professional_registration: data.professional_registration as string | undefined, registration_date: String(data.registration_date || ''), last_login: data.last_login as string | undefined, avatar_color: String(data.avatar_color || '#5260D8'), application_notes: data.application_notes as string | undefined };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const registering = useRef(false);
  useEffect(() => onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) { setUser(null); setIsLoading(false); return; }
    try {
      const profile = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (!profile.exists()) { if (!registering.current) await signOut(auth); setUser(null); }
      else {
        const value = mapProfile(firebaseUser.uid, profile.data());
        if (value.status !== 'approved' || value.deleted) { if (!registering.current) await signOut(auth); setUser(null); }
        else setUser(value);
      }
    } catch { setUser(null); }
    finally { setIsLoading(false); }
  }), []);

  const login = async (email: string, password: string) => {
    try {
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const snap = await getDoc(doc(db, 'users', credential.user.uid));
      if (!snap.exists()) { await signOut(auth); return { success: false, error: 'This account has no approved Rescue Link profile.' }; }
      const profile = mapProfile(credential.user.uid, snap.data());
      if (profile.status === 'pending') { await signOut(auth); return { success: false, error: 'pending' }; }
      if (profile.status === 'rejected') { await signOut(auth); return { success: false, error: 'Your application was rejected. Contact support.' }; }
      if (profile.status === 'suspended' || profile.deleted) { await signOut(auth); return { success: false, error: 'Your account is suspended. Contact your administrator.' }; }
      setUser(profile);
      try { await httpsCallable(functions, 'recordLogin')({}); } catch { /* Sign-in remains available if audit timestamping is temporarily unavailable. */ }
      return { success: true, role: profile.role };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Unable to sign in.' }; }
  };

  const register = async (data: Application) => {
    let createdUid: string | undefined;
    registering.current = true;
    try {
      const credential = await createUserWithEmailAndPassword(auth, data.email.trim(), (data as Application & { password?: string }).password || '');
      createdUid = credential.user.uid;
      const application: Record<string, unknown> = { ...data };
      delete application.password;
      await httpsCallable(functions, 'submitApplication')(application);
      await signOut(auth);
      registering.current = false;
      return { success: true };
    } catch (error) {
      if (createdUid && auth.currentUser?.uid === createdUid) {
        try { await deleteUser(auth.currentUser); } catch { await signOut(auth); }
      }
      registering.current = false;
      return { success: false, error: error instanceof Error ? error.message : 'Unable to submit application.' };
    }
  };
  return <AuthContext.Provider value={{ user, isLoading, login, register, logout: () => signOut(auth) }}>{children}</AuthContext.Provider>;
}

export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth must be used within AuthProvider'); return ctx; }
export function getDashboardPath(role: UserRole): string {
  switch (role) { case 'superadmin': return '/admin/dashboard'; case 'healthpartner': return '/hospital/dashboard'; case 'paramedic': return '/dispatch/new-case'; default: return '/login'; }
}
