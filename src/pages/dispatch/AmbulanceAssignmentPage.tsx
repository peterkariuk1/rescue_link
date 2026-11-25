import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Ambulance as AmbulanceIcon, Check, X, AlertCircle } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { useDispatchCase, useDispatchHospitals } from '@/hooks/useDispatchData';
import { DispatchDataState } from '@/components/dispatch/DispatchDataState';
import { ambulanceStatusLabels } from '@/data/dispatchConstants';
import { assignDispatchAmbulance, unassignDispatchAmbulance } from '@/services/dispatchFirestore';
import type { Ambulance } from '@/types';
export function AmbulanceAssignmentPage() {
  const { caseId } = useParams<{ caseId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [confirmAssign, setConfirmAssign] = useState<Ambulance | null>(null);
  const liveCase = useDispatchCase(caseId);
  const liveHospitals = useDispatchHospitals();
  const emergencyCase = liveCase.data;
  const hospital = emergencyCase?.assigned_hospital_id ? liveHospitals.data.find((item) => item.id === emergencyCase.assigned_hospital_id) : undefined;

  if (liveCase.loading || liveHospitals.loading || liveCase.error || liveHospitals.error) return <DispatchDataState loading={liveCase.loading || liveHospitals.loading} error={liveCase.error || liveHospitals.error} retry={() => { liveCase.retry(); liveHospitals.retry(); }} />;

  if (!emergencyCase || !hospital) {
    return <div><PageHeader title="Ambulance Assignment" /><Card><CardBody><p className="text-sm text-navy-400 text-center py-8">No hospital confirmed for this case.</p></CardBody></Card></div>;
  }

  const availableAmbulances = hospital.ambulances.filter((a) => a.status === 'available');
  const currentAmbulance = emergencyCase.assigned_ambulance_id ? hospital.ambulances.find((a) => a.id === emergencyCase.assigned_ambulance_id) : null;

  const handleAssign = async (amb: Ambulance) => {
    try { await assignDispatchAmbulance(emergencyCase.id, hospital.id, amb.id); toast('success', `${amb.identifier} assigned successfully.`); }
    catch (cause) { toast('error', cause instanceof Error ? cause.message : 'Ambulance could not be assigned.'); }
    setConfirmAssign(null);
  };

  const handleReassign = async () => {
    if (currentAmbulance) {
      try { await unassignDispatchAmbulance(emergencyCase.id, hospital.id, currentAmbulance.id); toast('success', 'Ambulance unassigned. Select a new ambulance.'); }
      catch (cause) { toast('error', cause instanceof Error ? cause.message : 'Ambulance could not be unassigned.'); }
    }
  };

  return (
    <div>
      <PageHeader
        title="Ambulance Assignment"
        description={`Case ${emergencyCase.case_reference} · ${hospital.name}`}
        breadcrumbs={[
          { label: 'Paramedic Dispatch' },
          { label: 'Confirm', href: `/dispatch/confirm/${emergencyCase.id}` },
          { label: 'Ambulance' },
        ]}
        actions={<Link to={`/dispatch/confirm/${emergencyCase.id}`} className="btn-secondary"><ArrowLeft size={16} /> Back</Link>}
      />

      {currentAmbulance ? (
        <Card className="mb-6">
          <CardHeader><CardTitle>Currently Assigned Ambulance</CardTitle></CardHeader>
          <CardBody>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center"><AmbulanceIcon size={20} className="text-green-600" /></div>
                <div>
                  <p className="text-sm font-semibold text-navy-950">{currentAmbulance.identifier}</p>
                  <p className="text-xs text-navy-400">{currentAmbulance.plate_number} · {currentAmbulance.type}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={currentAmbulance.status} />
                <Button variant="danger" size="sm" onClick={handleReassign}><X size={14} /> Reassign</Button>
                <Button size="sm" onClick={() => navigate(`/dispatch/active`)}><Check size={14} /> Go to Active Dispatches</Button>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : (
        <div className="mb-4 p-4 rounded-lg bg-navy-50/30 text-sm text-navy-500">
          <AlertCircle size={14} className="inline mr-1.5" />
          Select an available ambulance to assign to this case. Ambulances marked as dispatched, on mission, maintenance, or unavailable cannot be assigned.
        </div>
      )}

      <Card>
        <CardHeader><CardTitle>Available Ambulances at {hospital.name}</CardTitle></CardHeader>
        <CardBody className="p-0">
          {availableAmbulances.length === 0 ? (
            <p className="text-sm text-navy-400 text-center py-8">No available ambulances at this hospital. Please contact the hospital directly.</p>
          ) : (
            <div className="divide-y divide-navy-50/50">
              {availableAmbulances.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-4 hover:bg-navy-50/30">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-navy-50 flex items-center justify-center"><AmbulanceIcon size={20} className="text-navy-600" /></div>
                    <div>
                      <p className="text-sm font-medium text-navy-800">{a.identifier}</p>
                      <p className="text-xs text-navy-400">{a.plate_number} · {a.type}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="success">Available</Badge>
                    <Button size="sm" onClick={() => setConfirmAssign(a)} disabled={!!currentAmbulance}><Check size={14} /> Assign</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {hospital.ambulances.filter((a) => a.status !== 'available').length > 0 && (
            <div className="p-4 border-t border-navy-50">
              <p className="text-xs text-navy-400 mb-2">Unavailable Ambulances:</p>
              <div className="flex flex-wrap gap-2">
                {hospital.ambulances.filter((a) => a.status !== 'available').map((a) => (
                  <span key={a.id} className="text-xs text-navy-400 flex items-center gap-1">
                    <X size={12} className="text-red-400" />
                    {a.identifier} ({ambulanceStatusLabels[a.status]})
                  </span>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={!!confirmAssign}
        onClose={() => setConfirmAssign(null)}
        onConfirm={() => confirmAssign && void handleAssign(confirmAssign)}
        title="Assign Ambulance"
        message={`Assign ${confirmAssign?.identifier} to case ${emergencyCase.case_reference}?`}
        confirmLabel="Assign"
        variant="primary"
      />
    </div>
  );
}
