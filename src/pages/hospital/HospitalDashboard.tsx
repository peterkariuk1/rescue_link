import { BedDouble, Stethoscope, Siren } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { KPICard } from '@/components/ui/Feedback';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { usePartnerData } from '@/hooks/usePartnerData';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';

export function HospitalDashboard() {
  const { user } = useAuth();
  const live = usePartnerData(user?.hospital_id);
  const hospital = live.hospital;
  if (live.loading || live.error || !hospital) return <div><PageHeader title="Health Partner Dashboard" /><DispatchDataState loading={live.loading} error={live.error} retry={live.retry} empty={!live.loading && !live.error ? 'Hospital details are unavailable.' : undefined} /></div>;
  const occupied = hospital.max_bed_capacity - hospital.available_beds;
  const utilization = hospital.max_bed_capacity ? Math.round((occupied / hospital.max_bed_capacity) * 100) : 0;
  const activeServices = hospital.services.filter((service) => service.status === 'available').length;
  const activeCases = live.cases.filter((item) => !['completed', 'cancelled'].includes(item.status));
  return <div>
    <PageHeader title="Health Partner Dashboard" description={`${hospital.name} · Level ${hospital.level} · ${hospital.location}`} breadcrumbs={[{ label: 'Health Partner' }, { label: 'Dashboard' }]} />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <KPICard label="Max Bed Capacity" value={hospital.max_bed_capacity} icon={<BedDouble size={20} />} color="navy" />
      <KPICard label="Available Beds" value={hospital.available_beds} icon={<BedDouble size={20} />} color="success" trend={`${utilization}% occupied`} />
      <KPICard label="Active Services" value={activeServices} icon={<Stethoscope size={20} />} color="accent" />
      <KPICard label="Incoming Emergencies" value={activeCases.length} icon={<Siren size={20} />} color="warning" />
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card><CardHeader><CardTitle>Bed Availability Overview</CardTitle></CardHeader><CardBody>
        <div className="flex items-center justify-between mb-4"><div><p className="text-3xl font-bold text-navy-950">{hospital.available_beds}<span className="text-base text-navy-400 font-normal"> / {hospital.max_bed_capacity}</span></p><p className="text-sm text-navy-400">Available beds</p></div><div className="text-right"><p className="text-3xl font-bold text-navy-950">{utilization}%</p><p className="text-sm text-navy-400">Utilization</p></div></div>
        <div className="h-3 bg-navy-50 rounded-full overflow-hidden"><div className={`h-full rounded-full transition-all ${utilization > 80 ? 'bg-red-400' : utilization > 60 ? 'bg-amber-400' : 'bg-green-400'}`} style={{ width: `${utilization}%` }} /></div><div className="flex justify-between mt-2 text-xs text-navy-400"><span>{occupied} occupied</span><span>{hospital.available_beds} available</span></div>
      </CardBody></Card>
      <Card><CardHeader><CardTitle>Service Availability</CardTitle></CardHeader><CardBody className="p-0"><div className="divide-y divide-navy-50/50">{hospital.services.map((service) => <div key={service.id} className="flex items-center justify-between p-4"><div><p className="text-sm font-medium text-navy-800">{service.name}</p><p className="text-xs text-navy-400">Updated {new Date(service.last_updated).toLocaleDateString()}</p></div><StatusBadge status={service.status} /></div>)}{!hospital.services.length && <p className="p-4 text-sm text-navy-400 text-center">No services are listed yet.</p>}</div></CardBody></Card>
      <Card className="lg:col-span-2"><CardHeader><div className="flex items-center justify-between"><CardTitle>Incoming Emergencies</CardTitle><Badge variant="info">{activeCases.length}</Badge></div></CardHeader><CardBody>{live.cases.length === 0 ? <p className="py-6 text-center text-sm text-navy-400">No emergencies have been assigned to this hospital.</p> : <div className="divide-y divide-navy-50">{live.cases.map((item) => <div key={item.id} className="flex items-center gap-3 py-3"><Siren size={18} className="text-triage-red"/><div className="min-w-0 flex-1"><p className="text-sm font-medium text-navy-800">{item.case_reference} · {item.emergency_description}</p><p className="text-xs text-navy-500">{item.number_of_patients} patient(s) · {item.location_address || 'Location selected'}</p>{item.route_distance_km !== undefined && <p className="text-xs text-navy-500">{item.route_distance_km.toFixed(1)} km · Estimated arrival: {item.estimated_arrival_minutes} min</p>}</div><StatusBadge status={item.status}/></div>)}</div>}</CardBody></Card>
    </div>
  </div>;
}
