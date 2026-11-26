import { useState, useMemo, useEffect } from 'react';
import { Search, Eye, Ban, RotateCcw, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { revokeUserAccess, manageUser, subscribeActivity, subscribeUsers } from '@/services/adminFirebase';
import { useAuth } from '@/context/AuthContext';
import type { User } from '@/types';

export function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ user: User; action: string } | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<import('@/types').ActivityLog[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => subscribeUsers((items) => { setAllUsers(items); setLoading(false); }, (e) => { setError(e.message); setLoading(false); }), []);
  useEffect(() => subscribeActivity(setLogs, (e) => setError(e.message)), []);

  const users = useMemo(() => {
    let list = allUsers.filter((u) => !u.deleted);
    if (search) list = list.filter((u) => u.full_name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()));
    if (roleFilter) list = list.filter((u) => u.role === roleFilter);
    if (statusFilter) list = list.filter((u) => u.status === statusFilter);
    return list;
  }, [search, roleFilter, statusFilter, allUsers]);

  const handleAction = async (user: User, action: string) => {
    if (user.id === currentUser?.id) {
      toast('error', 'You cannot modify your own account.');
      return;
    }
    try {
      if (action === 'delete') await revokeUserAccess(user.id);
      else await manageUser(user.id, action === 'suspend' ? 'suspend' : 'restore');
      toast('success', `${user.full_name}'s platform access has been ${action === 'suspend' ? 'suspended' : action === 'delete' ? 'revoked' : 'restored'}.`);
      setSelectedUser(null); setConfirmAction(null);
    } catch (e) { toast('error', e instanceof Error ? e.message : 'Unable to update user.'); }
  };

  const roleLabels: Record<string, string> = {
    superadmin: 'Super Admin', healthpartner: 'Health Partner', paramedic: 'Paramedic',
  };

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Manage all user accounts and access across the platform."
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'User Management' }]}
      />

      <Card className="mb-4">
        <div className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-10" placeholder="Search users..." />
          </div>
          <select className="input sm:w-40" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All Roles</option>
            <option value="superadmin">Super Admin</option>
            <option value="healthpartner">Health Partner</option>
            <option value="paramedic">Paramedic</option>
          </select>
          <select className="input sm:w-40" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="approved">Active</option>
            <option value="pending">Pending</option>
            <option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </Card>

      <Card>
        {error && <p className="p-4 text-sm text-red-700">Unable to load users: {error}</p>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-navy-50">
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Name</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Email</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Role</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Status</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Registered</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Last Login</th>
                <th className="text-right text-xs font-semibold text-navy-400 uppercase px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-navy-50/50 hover:bg-navy-50/30">
                  <td className="px-4 py-3 text-sm font-medium text-navy-800">{u.full_name}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{u.email}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{roleLabels[u.role]}</td>
                  <td className="px-4 py-3">
                    <Badge variant={u.status === 'approved' ? 'success' : u.status === 'pending' ? 'warning' : u.status === 'suspended' ? 'danger' : 'neutral'}>
                      {u.status.charAt(0).toUpperCase() + u.status.slice(1)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-navy-400">{new Date(u.registration_date).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-sm text-navy-400">{u.last_login ? new Date(u.last_login).toLocaleDateString() : 'Never'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setSelectedUser(u)} className="p-1.5 rounded text-navy-500 hover:bg-navy-50" title="View"><Eye size={16} /></button>
                      {u.status === 'approved' && u.id !== currentUser?.id && (
                        <button onClick={() => setConfirmAction({ user: u, action: 'suspend' })} className="p-1.5 rounded text-amber-600 hover:bg-amber-50" title="Suspend"><Ban size={16} /></button>
                      )}
                      {u.status === 'suspended' && u.id !== currentUser?.id && (
                        <button onClick={() => setConfirmAction({ user: u, action: 'resume' })} className="p-1.5 rounded text-green-600 hover:bg-green-50" title="Resume"><RotateCcw size={16} /></button>
                      )}
                      {u.id !== currentUser?.id && <button onClick={() => setConfirmAction({ user: u, action: 'delete' })} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Delete"><Trash2 size={16} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && <tr><td colSpan={7} className="text-center py-12 text-sm text-navy-400">{loading ? 'Loading users…' : error ? 'User records are unavailable.' : 'No users found.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!selectedUser} onClose={() => setSelectedUser(null)} title="User Profile">
        {selectedUser && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 pb-3 border-b border-navy-50">
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-semibold" style={{ backgroundColor: selectedUser.avatar_color }}>
                {selectedUser.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </div>
              <div>
                <p className="text-base font-semibold text-navy-950">{selectedUser.full_name}</p>
                <p className="text-sm text-navy-400">{roleLabels[selectedUser.role]}</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between"><span className="text-sm text-navy-400">Email</span><span className="text-sm text-navy-800">{selectedUser.email}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Phone</span><span className="text-sm text-navy-800">{selectedUser.phone}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Status</span><Badge variant={selectedUser.status === 'approved' ? 'success' : 'warning'}>{selectedUser.status}</Badge></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Registered</span><span className="text-sm text-navy-800">{new Date(selectedUser.registration_date).toLocaleDateString()}</span></div>
              {selectedUser.last_login && <div className="flex justify-between"><span className="text-sm text-navy-400">Last Login</span><span className="text-sm text-navy-800">{new Date(selectedUser.last_login).toLocaleString()}</span></div>}
              <div><label className="label">Change role</label><select className="input" value={selectedUser.role} disabled={selectedUser.id === currentUser?.id} onChange={async (e) => { try { await manageUser(selectedUser.id, 'setRole', e.target.value as User['role']); toast('success', 'User role updated.'); } catch (err) { toast('error', err instanceof Error ? err.message : 'Unable to change role.'); } }}><option value="paramedic">Paramedic</option><option value="healthpartner">Health Partner</option><option value="superadmin">Super Admin</option></select></div>
              <div className="pt-2 border-t border-navy-50"><p className="text-sm font-semibold text-navy-700 mb-2">Recent activity</p>{logs.filter((l) => (l as unknown as { affected_id?: string }).affected_id === selectedUser.id).slice(0, 5).map((l) => <p key={l.id} className="text-xs text-navy-500 py-1">{l.action} · {new Date(l.timestamp).toLocaleString()}</p>)}{!logs.some((l) => (l as unknown as { affected_id?: string }).affected_id === selectedUser.id) && <p className="text-xs text-navy-400">No account activity recorded.</p>}</div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && handleAction(confirmAction.user, confirmAction.action)}
        title={confirmAction?.action === 'suspend' ? 'Suspend User' : confirmAction?.action === 'delete' ? 'Revoke User Access' : 'Restore User'}
        message={confirmAction?.action === 'delete' ? `Revoke platform access for ${confirmAction?.user.full_name} (${confirmAction?.user.email})? Their Firebase Authentication sign-in remains, but trusted status and Firestore rules will block app access. The user and audit records are retained.` : `Are you sure you want to ${confirmAction?.action} ${confirmAction?.user.full_name}?`}
        confirmLabel={confirmAction?.action === 'suspend' ? 'Suspend' : confirmAction?.action === 'delete' ? 'Revoke Access' : 'Restore'}
        variant={confirmAction?.action === 'restore' ? 'primary' : 'danger'}
      />
    </div>
  );
}
