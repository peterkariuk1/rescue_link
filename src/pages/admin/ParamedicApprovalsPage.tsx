import { useState, useMemo, useEffect } from 'react';
import { Search, Eye, Check, X } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { reviewApplication, subscribeHospitals, subscribeUsers } from '@/services/adminFirebase';
import type { Hospital, User } from '@/types';

export function ParamedicApprovalsPage() {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ user: User; action: string } | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [error, setError] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => subscribeUsers((items) => { setUsers(items); setLoading(false); }, (e) => { setError(e.message); setLoading(false); }), []);
  useEffect(() => subscribeHospitals(setHospitals, (e) => setError(e.message)), []);

  const paramedics = useMemo(() => {
    let list = users.filter((u) => u.role === 'paramedic' || u.role === 'healthpartner');
    if (search) list = list.filter((p) => p.full_name.toLowerCase().includes(search.toLowerCase()) || p.email.toLowerCase().includes(search.toLowerCase()));
    if (statusFilter) list = list.filter((p) => p.status === statusFilter);
    if (roleFilter) list = list.filter((p) => p.role === roleFilter);
    return list;
  }, [search, statusFilter, roleFilter, users]);

  const handleAction = async (user: User, action: string) => {
    try {
      await reviewApplication(user.id, action as 'approve' | 'reject', user.requested_hospital_id, reviewNotes);
      toast('success', `${user.full_name} has been ${action === 'approve' ? 'approved' : 'rejected'}.`);
      setSelectedUser(null); setConfirmAction(null);
    } catch (e) { toast('error', e instanceof Error ? e.message : 'Unable to update application.'); }
  };

  return (
    <div>
      <PageHeader
        title="User Approvals"
        description="Review and manage paramedic and Health Partner applications."
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'User Approvals' }]}
      />

      <Card className="mb-4">
        <div className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-10" placeholder="Search by name or email..." />
          </div>
          <select className="input sm:w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
          <select className="input sm:w-44" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}><option value="">All Roles</option><option value="paramedic">Paramedic</option><option value="healthpartner">Health Partner</option></select>
        </div>
      </Card>

      <Card>
        {error && <p className="p-4 text-sm text-red-700">Unable to load applications: {error}</p>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-navy-50">
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Full Name</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Email</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Phone</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Role</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Registered</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Status</th>
                <th className="text-right text-xs font-semibold text-navy-400 uppercase px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paramedics.map((p) => (
                <tr key={p.id} className="border-b border-navy-50/50 hover:bg-navy-50/30">
                  <td className="px-4 py-3 text-sm font-medium text-navy-800">{p.full_name}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{p.email}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{p.phone}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{p.role === 'healthpartner' ? 'Health Partner' : 'Paramedic'}</td>
                  <td className="px-4 py-3 text-sm text-navy-400">{new Date(p.registration_date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <Badge variant={p.status === 'approved' ? 'success' : p.status === 'pending' ? 'warning' : p.status === 'suspended' ? 'danger' : 'neutral'}>
                      {p.status.charAt(0).toUpperCase() + p.status.slice(1)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setSelectedUser(p)} className="p-1.5 rounded text-navy-500 hover:bg-navy-50" title="View Details"><Eye size={16} /></button>
                      {p.status === 'pending' && (
                        <>
                          <button onClick={() => setConfirmAction({ user: p, action: 'approve' })} className="p-1.5 rounded text-green-600 hover:bg-green-50" title="Approve"><Check size={16} /></button>
                          <button onClick={() => setConfirmAction({ user: p, action: 'reject' })} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Reject"><X size={16} /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {paramedics.length === 0 && (
                <tr><td colSpan={7} className="text-center py-12 text-sm text-navy-400">{loading ? 'Loading applications…' : error ? 'Applications are unavailable.' : 'No applications found.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Details Modal */}
      <Modal
        open={!!selectedUser}
        onClose={() => setSelectedUser(null)}
        title={`${selectedUser?.role === 'healthpartner' ? 'Health Partner' : 'Paramedic'} Application Details`}
        footer={
          selectedUser && (
            <>
              {selectedUser.status === 'pending' && (
                <>
                  <button className="btn-danger" onClick={() => setConfirmAction({ user: selectedUser, action: 'reject' })}>Reject</button>
                  <button className="btn-primary" onClick={() => setConfirmAction({ user: selectedUser, action: 'approve' })}>Approve</button>
                </>
              )}
            </>
          )
        }
      >
        {selectedUser && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 pb-3 border-b border-navy-50">
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-semibold" style={{ backgroundColor: selectedUser.avatar_color }}>
                {selectedUser.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </div>
              <div>
                <p className="text-base font-semibold text-navy-950">{selectedUser.full_name}</p>
                <Badge variant={selectedUser.status === 'approved' ? 'success' : selectedUser.status === 'pending' ? 'warning' : selectedUser.status === 'suspended' ? 'danger' : 'neutral'}>
                  {selectedUser.status.charAt(0).toUpperCase() + selectedUser.status.slice(1)}
                </Badge>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between"><span className="text-sm text-navy-400">Email</span><span className="text-sm text-navy-800">{selectedUser.email}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Phone</span><span className="text-sm text-navy-800">{selectedUser.phone}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Role</span><span className="text-sm text-navy-800">{selectedUser.role === 'healthpartner' ? 'Health Partner' : 'Paramedic'}</span></div>
              {selectedUser.requested_hospital_id && <div className="flex justify-between"><span className="text-sm text-navy-400">Requested partner</span><span className="text-sm text-navy-800">{hospitals.find((h) => h.id === selectedUser.requested_hospital_id)?.name || selectedUser.requested_hospital_id}</span></div>}
              {selectedUser.application_notes && <div><span className="text-sm text-navy-400">Applicant notes</span><p className="text-sm text-navy-800 mt-1">{selectedUser.application_notes}</p></div>}
              <div><label className="label">Super Admin review notes</label><textarea className="input min-h-20" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} maxLength={1000} placeholder="Optional decision context" /></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Professional Registration</span><span className="text-sm text-navy-800">{selectedUser.professional_registration || 'N/A'}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Registration Date</span><span className="text-sm text-navy-800">{new Date(selectedUser.registration_date).toLocaleString()}</span></div>
              {selectedUser.last_login && <div className="flex justify-between"><span className="text-sm text-navy-400">Last Login</span><span className="text-sm text-navy-800">{new Date(selectedUser.last_login).toLocaleString()}</span></div>}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && handleAction(confirmAction.user, confirmAction.action)}
        title={`${confirmAction?.action.charAt(0).toUpperCase()}${confirmAction?.action.slice(1)} Paramedic`}
        message={`Are you sure you want to ${confirmAction?.action} ${confirmAction?.user.full_name}?`}
        confirmLabel={confirmAction ? confirmAction.action.charAt(0).toUpperCase() + confirmAction.action.slice(1) : 'Confirm'}
        variant={confirmAction?.action === 'approve' || confirmAction?.action === 'resume' ? 'primary' : 'danger'}
      />
    </div>
  );
}
