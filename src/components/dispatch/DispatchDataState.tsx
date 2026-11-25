import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

export function DispatchDataState({ loading, error, retry, empty, children }: {
  loading: boolean; error: string | null; retry: () => void; empty?: string; children?: ReactNode;
}) {
  if (loading) return <div className="flex items-center justify-center gap-2 rounded-xl border border-navy-100 bg-white p-10 text-sm text-navy-500" role="status"><Loader2 className="animate-spin" size={18} />Loading live dispatch data…</div>;
  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-950" role="alert"><div className="flex items-start gap-3"><AlertTriangle size={18} className="mt-0.5 shrink-0"/><div className="flex-1"><p className="font-semibold">Dispatch data could not be loaded</p><p className="mt-1 text-sm">{error}</p><Button variant="secondary" size="sm" className="mt-3" onClick={retry}><RefreshCw size={14}/>Try again</Button></div></div></div>;
  if (empty) return <div className="rounded-xl border border-dashed border-navy-200 bg-white p-10 text-center text-sm text-navy-500">{empty}</div>;
  return <>{children}</>;
}
