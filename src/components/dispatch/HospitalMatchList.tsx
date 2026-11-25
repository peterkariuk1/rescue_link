import { Ambulance, BedDouble, Building2, Check, MapPin, Stethoscope } from 'lucide-react';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import type { HospitalMatch } from '@/types';

interface HospitalMatchListProps {
  matches: HospitalMatch[];
  selectedHospitalId: string | null;
  onSelect: (match: HospitalMatch) => void;
  requiredServices: string[];
}

export function HospitalMatchList({ matches, selectedHospitalId, onSelect, requiredServices }: HospitalMatchListProps) {
  if (!matches.length) {
    return <Card><CardBody><p className="py-8 text-center text-sm text-navy-500">No active registered hospitals are available to compare.</p></CardBody></Card>;
  }

  return (
    <div className="space-y-3">
      {matches.map((match) => {
        const selected = selectedHospitalId === match.hospital.id;
        return (
          <Card key={match.hospital.id} className={selected ? 'border-accent ring-2 ring-accent/20' : ''}>
            <CardBody className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-navy-950">{match.hospital.name}</h3>
                    <Badge variant="info">Level {match.hospital.level}</Badge>
                    <StatusBadge status={match.hospital.partner_status} />
                    <Badge variant={match.is_suitable ? 'success' : 'danger'}>{match.is_suitable ? 'Meets recorded checks' : 'Not suitable'}</Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-navy-500"><MapPin size={14} />{match.hospital.location}</p>
                </div>
                <div className="flex items-center gap-3 self-start rounded-lg bg-navy-50/70 px-3 py-2">
                  <div className="text-right">
                    <p className="text-2xl font-bold leading-none text-navy-950">{match.match_percentage}%</p>
                    <p className="mt-1 text-[10px] text-navy-500">suitability score</p>
                  </div>
                  <div className="h-10 w-1.5 overflow-hidden rounded-full bg-navy-200" aria-hidden="true">
                    <div className="w-full rounded-full bg-accent" style={{ height: `${match.match_percentage}%`, marginTop: `${100 - match.match_percentage}%` }} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-navy-50 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-navy-500"><MapPin size={13} />Straight-line distance</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{match.distance_km} km</p>
                </div>
                <div className="rounded-lg border border-navy-50 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-navy-500"><BedDouble size={13} />Available beds</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{match.available_beds} / {match.hospital.max_bed_capacity}</p>
                </div>
                <div className="rounded-lg border border-navy-50 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-navy-500"><Ambulance size={13} />Available ambulances</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{match.ambulances_available}</p>
                </div>
                <div className="rounded-lg border border-navy-50 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-navy-500"><Building2 size={13} />Location</p>
                  <p className="mt-1 truncate text-sm font-semibold text-navy-900">{match.hospital.location}</p>
                </div>
              </div>

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy-500"><Stethoscope size={13} />Registered services</p>
                {match.hospital.services.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {match.hospital.services.map((service) => {
                      const required = requiredServices.some((name) => name.toLowerCase() === service.name.toLowerCase());
                      return <Badge key={service.id} variant={service.status === 'available' ? 'success' : 'neutral'}>{required ? 'Required · ' : ''}{service.name} · {service.status === 'available' ? 'Available' : 'Suspended'}</Badge>;
                    })}
                  </div>
                ) : <p className="text-sm text-navy-400">No services are registered.</p>}
              </div>

              <details className="rounded-lg bg-navy-50/50 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-navy-700">How this suitability score is calculated</summary>
                <p className="mt-2 text-xs text-navy-500">The score is the equal-weight average of applicable checks below. It is a comparison aid, not a treatment or survival probability. Distance is ranked against the active hospitals shown here; service and resource values come from the current mock records.</p>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {match.score_factors.map((factor) => (
                    <li key={factor.label} className="text-xs text-navy-600">
                      <span className="font-semibold">{factor.label}:</span> {factor.score === null ? 'Not scored' : `${factor.score}%`} — {factor.detail}
                    </li>
                  ))}
                </ul>
              </details>
              {match.reasons.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-red-100 bg-red-50/60 px-3 py-2 text-xs text-red-800" aria-label="Why this hospital cannot be selected">
                  {match.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              )}

              <div className="flex justify-end">
                <Button onClick={() => onSelect(match)} disabled={!match.is_suitable} variant={selected ? 'secondary' : 'primary'}>
                  {selected ? <><Check size={16} /> Selected</> : 'Select hospital'}
                </Button>
              </div>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
