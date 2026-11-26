import { useCallback, useEffect, useState } from 'react';
import type { EmergencyCase, Hospital } from '@/types';
import { subscribeHospitalCases, subscribeHospitalRecord } from '@/services/hospitalFirestore';

export function usePartnerData(hospitalId?: string) {
  const [hospital, setHospital] = useState<Hospital | null>(null);
  const [cases, setCases] = useState<EmergencyCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setLoading(true); setError(null); setHospital(null); setCases([]);
    if (!hospitalId) { setLoading(false); setError('Your hospital association is unavailable. Please contact us for help.'); return; }
    let remaining = 2;
    const onError = (cause: Error) => { setError(cause.message || 'Hospital information could not be loaded. Check your connection and try again.'); if (--remaining === 0) setLoading(false); };
    const stopHospital = subscribeHospitalRecord(hospitalId, (value) => { setHospital(value); if (!value) setError('Your hospital information is unavailable. Please contact us for help.'); if (--remaining === 0) setLoading(false); }, onError);
    const stopCases = subscribeHospitalCases(hospitalId, (value) => { setCases(value); if (--remaining === 0) setLoading(false); }, onError);
    return () => { stopHospital(); stopCases(); };
  }, [hospitalId, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { hospital, cases, loading, error, retry };
}
