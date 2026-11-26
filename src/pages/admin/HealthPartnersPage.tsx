import { useState, useMemo, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Plus, Eye, Pencil, Ban, RotateCcw, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { LocationMap, type PatientLocation } from '@/components/dispatch/LocationMap';
import { createHealthPartner, manageHealthPartner, subscribeHospitals, subscribeUsers } from '@/services/adminFirebase';
import type { Hospital, HospitalLevel, User } from '@/types';

export function HealthPartnersPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [confirmDelete, setConfirmDelete] = useState<Hospital | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState<Hospital | null>(null);
  const [confirmResume, setConfirmResume] = useState<Hospital | null>(null);
  const [partnerRecords, setPartnerRecords] = useState<Hospital[]>([]);
  const [pageError, setPageError] = useState('');
  const [partnersLoading, setPartnersLoading] = useState(true);
  useEffect(() => subscribeHospitals((items) => { setPartnerRecords(items); setPartnersLoading(false); }, (e) => { setPageError(e.message); setPartnersLoading(false); }), []);

  const hospitals = useMemo(() => {
    let list = partnerRecords.filter((h) => !(h as Hospital & { deleted?: boolean }).deleted);
    if (search) list = list.filter((h) => h.name.toLowerCase().includes(search.toLowerCase()));
    if (levelFilter) list = list.filter((h) => h.level === Number(levelFilter));
    if (statusFilter) list = list.filter((h) => h.partner_status === statusFilter);
    list.sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey];
      const bv = (b as unknown as Record<string, unknown>)[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') return sortDir === 'asc' ? av - bv : bv - av;
      return sortDir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
    return list;
  }, [search, levelFilter, statusFilter, sortKey, sortDir, partnerRecords]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleSuspend = (h: Hospital) => {
    void manageHealthPartner(h.id, 'suspend').then(() => toast('success', `${h.name} has been suspended.`)).catch((e) => toast('error', e.message || 'Unable to suspend partner.'));
  };

  const handleResume = (h: Hospital) => {
    void manageHealthPartner(h.id, 'restore').then(() => toast('success', `${h.name} has been resumed.`)).catch((e) => toast('error', e.message || 'Unable to restore partner.'));
  };

  const handleDelete = (h: Hospital) => {
    void manageHealthPartner(h.id, 'delete').then(() => toast('success', `${h.name} has been archived.`)).catch((e) => toast('error', e.message || 'Unable to archive partner.'));
  };

  return (
    <div>
      <PageHeader
        title="Health Partners"
        description="Manage registered hospital partners and their operational status."
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners' }]}
        actions={<Link to="/admin/hospitals/new" className="btn-primary"><Plus size={16} /> Add Health Partner</Link>}
      />
      {pageError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Unable to load partners: {pageError}</p>}

      <Card className="mb-4">
        <div className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-10"
              placeholder="Search by hospital name..."
            />
          </div>
          <Select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="sm:w-40">
            <option value="">All Levels</option>
            {[2, 3, 4, 5, 6].map((l) => <option key={l} value={l}>Level {l}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-40">
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-navy-50">
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3 cursor-pointer" onClick={() => handleSort('name')}>Hospital Name</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3 cursor-pointer" onClick={() => handleSort('level')}>Level</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Location</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3 cursor-pointer" onClick={() => handleSort('max_bed_capacity')}>Max Beds</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3 cursor-pointer" onClick={() => handleSort('available_beds')}>Available</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Status</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3 cursor-pointer" onClick={() => handleSort('registration_date')}>Registered</th>
                <th className="text-right text-xs font-semibold text-navy-400 uppercase px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {hospitals.map((h) => (
                <tr key={h.id} className="border-b border-navy-50/50 hover:bg-navy-50/30 transition-colors">
                  <td className="px-4 py-3 text-sm font-medium text-navy-800">{h.name}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">Level {h.level}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{h.location}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{h.max_bed_capacity}</td>
                  <td className="px-4 py-3 text-sm text-navy-600">{h.available_beds}</td>
                  <td className="px-4 py-3"><StatusBadge status={h.partner_status} /></td>
                  <td className="px-4 py-3 text-sm text-navy-400">{new Date(h.registration_date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => navigate(`/admin/hospitals/${h.id}`)} className="p-1.5 rounded text-navy-500 hover:bg-navy-50" title="View"><Eye size={16} /></button>
                      <button onClick={() => navigate(`/admin/hospitals/${h.id}/edit`)} className="p-1.5 rounded text-navy-500 hover:bg-navy-50" title="Edit"><Pencil size={16} /></button>
                      {h.partner_status === 'active' ? (
                        <button onClick={() => setConfirmSuspend(h)} className="p-1.5 rounded text-amber-600 hover:bg-amber-50" title="Suspend"><Ban size={16} /></button>
                      ) : (
                        <button onClick={() => setConfirmResume(h)} className="p-1.5 rounded text-green-600 hover:bg-green-50" title="Resume"><RotateCcw size={16} /></button>
                      )}
                      <button onClick={() => setConfirmDelete(h)} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Delete"><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {hospitals.length === 0 && (
                <tr><td colSpan={8} className="text-center py-12 text-sm text-navy-400">{partnersLoading ? 'Loading Health Partners…' : pageError ? 'Health Partners are unavailable.' : 'No health partners found.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmDialog
        open={!!confirmSuspend}
        onClose={() => setConfirmSuspend(null)}
        onConfirm={() => confirmSuspend && handleSuspend(confirmSuspend)}
        title="Suspend Health Partner"
        message={`Are you sure you want to suspend ${confirmSuspend?.name}? The hospital will lose access to the platform.`}
        confirmLabel="Suspend"
      />
      <ConfirmDialog
        open={!!confirmResume}
        onClose={() => setConfirmResume(null)}
        onConfirm={() => confirmResume && handleResume(confirmResume)}
        title="Resume Health Partner"
        message={`Are you sure you want to resume ${confirmResume?.name}? The hospital will regain platform access.`}
        confirmLabel="Resume"
        variant="primary"
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && handleDelete(confirmDelete)}
        title="Delete Health Partner"
        message={`Archive ${confirmDelete?.name}? Its history will remain preserved, while its administrator access is suspended.`}
        confirmLabel="Archive"
      />
    </div>
  );
}

export function AddHealthPartnerPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [form, setForm] = useState({
    name: '',
    level: '4' as string,
    max_bed_capacity: '',
    admin_mode: 'existing' as 'existing' | 'invite',
    admin_id: '', admin_name: '', admin_email: '', admin_phone: '',
  });
  const [location, setLocation] = useState<PatientLocation | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [createdPartnerName, setCreatedPartnerName] = useState('');
  const [eligibleAdmins, setEligibleAdmins] = useState<User[]>([]);
  const [loadError, setLoadError] = useState('');
  useEffect(() => subscribeUsers((users) => setEligibleAdmins(users.filter((u) => u.role === 'healthpartner' && u.status === 'approved' && !u.hospital_id)), (e) => setLoadError(e.message)), []);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Hospital name is required';
    if (form.admin_mode === 'existing' && !form.admin_id) e.admin_id = 'Select an approved, unassigned Health Partner administrator.';
    if (form.admin_mode === 'invite' && !form.admin_name.trim()) e.admin_name = 'Administrator name is required.';
    if (form.admin_mode === 'invite' && !form.admin_email.trim()) e.admin_email = 'Administrator email is required.';
    if (form.admin_mode === 'invite' && !form.admin_phone.trim()) e.admin_phone = 'Administrator phone is required.';
    if (!form.level) e.level = 'Hospital level is required';
    if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) e.location = 'Search for and select a location, or place a pin on the map.';
    const cap = parseInt(form.max_bed_capacity);
    if (isNaN(cap) || cap <= 0) e.max_bed_capacity = 'Must be a positive number';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !location) return;
    try {
    const result = await createHealthPartner({
      name: form.name,
      level: Number(form.level) as HospitalLevel,
      latitude: location.latitude,
      longitude: location.longitude,
      location: location.address || `Pinned location (${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)})`,
      max_bed_capacity: parseInt(form.max_bed_capacity),
      ...(form.admin_mode === 'existing' ? { adminUid: form.admin_id } : { adminName: form.admin_name, adminEmail: form.admin_email, adminPhone: form.admin_phone }),
    });
    toast('success', `${form.name} has been registered as a health partner.`);
    if (result.data.invitationEmail) { setInviteEmail(result.data.invitationEmail); setCreatedPartnerName(form.name); }
    else navigate('/admin/hospitals');
    } catch (error) { toast('error', error instanceof Error ? error.message : 'Unable to register partner.'); }
  };

  if (inviteEmail) return <div><PageHeader title="Health Partner Created" breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners', href: '/admin/hospitals' }, { label: createdPartnerName }]} /><Card className="max-w-2xl p-6 space-y-4"><h2 className="text-lg font-semibold text-navy-900">Administrator invitation recorded</h2><p className="text-sm text-navy-600">The partner is ready for the invited administrator to register with email and password. No password or reset link is created in the browser.</p><p className="rounded-lg bg-navy-50 p-3 text-sm font-medium text-navy-800">{inviteEmail}</p><p className="text-xs text-amber-700">Ask this person to choose Health Partner during registration and select {createdPartnerName}. Their account will remain pending until you approve it.</p><Button onClick={() => navigate('/admin/hospitals')}>Back to Health Partners</Button></Card></div>;

  return (
    <div>
      <PageHeader
        title="Add Health Partner"
        description="Register a new hospital as a health partner on the platform."
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners', href: '/admin/hospitals' }, { label: 'Add New' }]}
      />
      <Card className="max-w-2xl">
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <Input label="Hospital Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} placeholder="e.g. Kenyatta National Hospital" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Hospital Level" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} error={errors.level}>
              <option value="">Select level</option>
              {[2, 3, 4, 5, 6].map((l) => <option key={l} value={l}>Level {l}</option>)}
            </Select>
            <Input label="Maximum Bed Capacity" type="number" value={form.max_bed_capacity} onChange={(e) => setForm({ ...form, max_bed_capacity: e.target.value })} error={errors.max_bed_capacity} placeholder="e.g. 200" />
          </div>
          <div>
            <label className="label">Health Partner location <span className="text-red-500">*</span></label>
            <LocationMap
              value={location}
              onChange={setLocation}
              heightClass="h-[300px]"
              selectionLabel="Health Partner location"
              selectionHint="Search for the hospital, select a result, then tap the map or drag the pin to adjust its exact location."
              showMapErrors
              showGeocoderAttribution
            />
            {errors.location && <p className="mt-1 text-xs text-red-600" role="alert">{errors.location}</p>}
            {location && <p className="mt-2 text-xs text-navy-500">Selected location: <span className="font-medium text-navy-700">{location.address || 'Map pin selected'}</span> · {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>}
          </div>
          <div className="pt-4 border-t border-navy-50">
            <p className="text-sm font-semibold text-navy-800 mb-3">Health Partner Administrator <span className="text-red-500">*</span></p>
            <div className="flex gap-4 mb-3"><label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.admin_mode === 'existing'} onChange={() => setForm({ ...form, admin_mode: 'existing' })} /> Select approved account</label><label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.admin_mode === 'invite'} onChange={() => setForm({ ...form, admin_mode: 'invite' })} /> Invite new administrator</label></div>
            {form.admin_mode === 'existing' ? <><label className="label">Approved, unassigned Health Partner account</label><select className="input" value={form.admin_id} onChange={(e) => setForm({ ...form, admin_id: e.target.value })} required><option value="">Select an administrator</option>{eligibleAdmins.map((u) => <option key={u.id} value={u.id}>{u.full_name} · {u.email}</option>)}</select>{errors.admin_id && <p className="text-xs text-red-600">{errors.admin_id}</p>}</> : <div className="space-y-3"><Input label="Administrator name" value={form.admin_name} onChange={(e) => setForm({ ...form, admin_name: e.target.value })} error={errors.admin_name} /><Input label="Administrator email" type="email" value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} error={errors.admin_email} /><Input label="Administrator phone" value={form.admin_phone} onChange={(e) => setForm({ ...form, admin_phone: e.target.value })} error={errors.admin_phone} /><p className="text-xs text-navy-500">An invitation will be recorded for this email. The person must create their own password during registration, then wait for Super Admin approval.</p></div>}
            {loadError && <p className="text-xs text-red-600">Unable to load users: {loadError}</p>}
          </div>
          <div className="flex items-center justify-end gap-3 pt-4">
            <Button variant="secondary" onClick={() => navigate('/admin/hospitals')}>Cancel</Button>
            <Button type="submit"><Plus size={16} /> Register Health Partner</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
