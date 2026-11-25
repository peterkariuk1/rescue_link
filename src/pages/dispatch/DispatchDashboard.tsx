import { Activity, ArrowUpRight, Building2, Clock3, Plus, Siren, Truck, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';
import { useDispatchCases, useDispatchHospitals } from '@/hooks/useDispatchData';
import { triageCategories } from '@/data/dispatchConstants';
import type { EmergencyCase } from '@/types';

const isClosed = (status: EmergencyCase['status']) => status === 'completed' || status === 'cancelled';
const timestamp = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Time unavailable';

function Metric({ label, value, icon: Icon, tone }: { label: string; value: number; icon: typeof Siren; tone: string }) {
  return <Card className="p-4"><div className="flex items-center justify-between"><p className="text-sm font-medium text-navy-500">{label}</p><span className={`rounded-xl p-2 ${tone}`}><Icon size={18}/></span></div><p className="mt-3 text-3xl font-bold tracking-tight text-navy-950">{value}</p></Card>;
}

export function DispatchDashboard() {
  const cases = useDispatchCases();
  const hospitals = useDispatchHospitals();
  const waiting = cases.data.filter((item) => !isClosed(item.status));
  const active = waiting.filter((item) => ['dispatched', 'in_transit', 'arrived'].includes(item.status));
  const awaiting = waiting.filter((item) => ['matching', 'awaiting_confirmation', 'hospital_confirmed'].includes(item.status));
  const critical = waiting.filter((item) => item.triage_category === 'pure_red');
  const today = new Date().toDateString();
  const closedToday = cases.data.filter((item) => item.status === 'completed' && new Date(item.updated_time).toDateString() === today).length;
  const activeHospitals = hospitals.data.filter((hospital) => hospital.partner_status === 'active').length;
  const timeline = cases.data.flatMap((item) => item.timeline.map((event) => ({ ...event, caseId: item.id, caseReference: item.case_reference })))
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 6);
  const retry = () => { cases.retry(); hospitals.retry(); };

  return <div className="space-y-6">
    <PageHeader title="Dispatch Dashboard" description="Live overview of emergency coordination and hospital availability." breadcrumbs={[{ label: 'Paramedic Dispatch' }, { label: 'Dashboard' }]} actions={<Link to="/dispatch/new-case" className="btn-primary"><Plus size={16}/> New Emergency</Link>}/>
    {(cases.loading || hospitals.loading || cases.error || hospitals.error) ? <DispatchDataState loading={cases.loading || hospitals.loading} error={cases.error || hospitals.error} retry={retry}/> : <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" aria-label="Dispatch metrics">
        <Metric label="Active trips" value={active.length} icon={Truck} tone="bg-blue-50 text-blue-700"/>
        <Metric label="Awaiting action" value={awaiting.length} icon={Clock3} tone="bg-amber-50 text-amber-700"/>
        <Metric label="Critical cases" value={critical.length} icon={Siren} tone="bg-red-50 text-red-700"/>
        <Metric label="Cases today" value={cases.data.filter((item) => new Date(item.created_time).toDateString() === today).length} icon={UsersRound} tone="bg-violet-50 text-violet-700"/>
        <Metric label="Active hospitals" value={activeHospitals} icon={Building2} tone="bg-green-50 text-green-700"/>
        <Metric label="Completed today" value={closedToday} icon={Activity} tone="bg-teal-50 text-teal-700"/>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card><div className="flex items-center justify-between border-b border-navy-50 px-5 py-4"><div><h2 className="font-semibold text-navy-950">Active dispatch queue</h2><p className="mt-1 text-xs text-navy-400">Live case updates from Firestore</p></div><Link to="/dispatch/active" className="inline-flex items-center gap-1 text-sm font-medium text-accent">View active<ArrowUpRight size={15}/></Link></div>
          {active.length ? <div className="divide-y divide-navy-50">{active.slice(0, 7).map((item) => {
            const triage = triageCategories.find((value) => value.id === item.triage_category);
            return <Link key={item.id} to={`/dispatch/active/${item.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-navy-50/60"><span className={`h-10 w-1 shrink-0 rounded-full bg-${triage?.color || 'triage-yellow'}`}/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-navy-900">{item.case_reference}</span><Badge variant={triage?.color === 'triage-red' ? 'triage-red' : triage?.color === 'triage-orange' ? 'triage-orange' : 'info'}>{item.priority_level ? `Priority ${item.priority_level}` : triage?.label}</Badge></div><p className="mt-1 truncate text-sm text-navy-500">{item.emergency_description}</p></div><div className="hidden shrink-0 text-right sm:block"><StatusBadge status={item.status}/><p className="mt-1 text-xs text-navy-400">{timestamp(item.updated_time)}</p></div><ArrowUpRight className="shrink-0 text-navy-300 sm:hidden" size={16}/></Link>;
          })}</div> : <div className="p-8 text-center"><Truck className="mx-auto text-navy-300" size={25}/><p className="mt-2 text-sm font-medium text-navy-700">No active trips</p><p className="mt-1 text-xs text-navy-400">New dispatches will appear here as cases are started.</p></div>}
        </Card>

        <Card><div className="border-b border-navy-50 px-5 py-4"><h2 className="font-semibold text-navy-950">Current triage load</h2><p className="mt-1 text-xs text-navy-400">Open cases grouped by protocol category</p></div><CardBody className="space-y-4">{triageCategories.map((triage) => {
          const count = waiting.filter((item) => item.triage_category === triage.id).length;
          const width = waiting.length ? `${Math.max(count ? 5 : 0, count / waiting.length * 100)}%` : '0%';
          return <div key={triage.id}><div className="mb-1.5 flex items-center justify-between text-sm"><span className="font-medium text-navy-700">{triage.label}</span><span className="font-semibold text-navy-950">{count}</span></div><div className="h-2 overflow-hidden rounded-full bg-navy-50"><div className={`h-full rounded-full bg-${triage.color}`} style={{ width }}/></div></div>;
        })}{waiting.length === 0 && <p className="text-xs text-navy-400">No open cases yet.</p>}</CardBody></Card>
      </section>

      <Card><div className="border-b border-navy-50 px-5 py-4"><h2 className="font-semibold text-navy-950">Recent dispatch activity</h2><p className="mt-1 text-xs text-navy-400">Events recorded in case timelines</p></div>{timeline.length ? <div className="grid gap-0 divide-y divide-navy-50 md:grid-cols-2 md:divide-y-0">{timeline.map((event) => <Link key={`${event.caseId}-${event.id}`} to={`/dispatch/cases/${event.caseId}`} className="flex gap-3 border-b border-navy-50 p-4 last:border-0 hover:bg-navy-50/50"><span className="mt-0.5 rounded-lg bg-navy-50 p-2 text-navy-500"><Activity size={15}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-navy-800">{event.event} · {event.caseReference}</span><span className="mt-0.5 block truncate text-xs text-navy-500">{event.description || 'Dispatch update'}</span><span className="mt-1 block text-[11px] text-navy-400">{timestamp(event.timestamp)}</span></span></Link>)}</div> : <p className="p-8 text-center text-sm text-navy-400">No dispatch activity recorded yet.</p>}</Card>
    </>}
  </div>;
}
