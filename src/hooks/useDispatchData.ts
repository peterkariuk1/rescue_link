import { useCallback, useEffect, useState } from 'react';
import type { EmergencyCase, Hospital } from '@/types';
import { subscribeEmergencyCase, subscribeEmergencyCases, subscribeHospitals } from '@/services/dispatchFirestore';

interface LiveState<T> { data: T; loading: boolean; error: string | null; retry: () => void }

function useLiveSubscription<T>(subscribe: (onData: (value: T) => void, onError: (error: Error) => void) => () => void, initial: T): LiveState<T> {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setLoading(true); setError(null);
    return subscribe((value) => { setData(value); setLoading(false); setError(null); }, (cause) => { setLoading(false); setError(cause.message || 'The dispatch data could not be loaded.'); });
  }, [subscribe, attempt]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { data, loading, error, retry };
}

export function useDispatchCases(): LiveState<EmergencyCase[]> {
  return useLiveSubscription(subscribeEmergencyCases, []);
}

export function useDispatchHospitals(): LiveState<Hospital[]> {
  return useLiveSubscription(subscribeHospitals, []);
}

export function useDispatchCase(caseId: string | undefined): LiveState<EmergencyCase | null> {
  const subscribe = useCallback((onData: (value: EmergencyCase | null) => void, onError: (error: Error) => void) => {
    if (!caseId) { onData(null); return () => undefined; }
    return subscribeEmergencyCase(caseId, onData, onError);
  }, [caseId]);
  return useLiveSubscription(subscribe, null);
}

