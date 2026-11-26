import { useState, useEffect, type ReactNode } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Building2, BedDouble, Stethoscope, Ambulance, Activity, Pencil, Users, UserPlus, UserMinus } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { MapPlaceholder } from '@/components/ui/MapPlaceholder';
import { subscribeActivity, subscribeHospitals, subscribeUsers, updateHealthPartner, updateHospitalAdministrator } from '@/services/adminFirebase';
import type { ActivityLog, Hospital, User } from '@/types';
import { useToast } from '@/components/ui/Toast';
import { LocationMap, type PatientLocation } from '@/components/dispatch/LocationMap';
import { ConfirmDialog } from '@/components/ui/Modal';

type Tab = 'overview' | 'services' | 'beds' | 'ambulances' | 'activity';

export function HospitalDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadError, setLoadError] = useState('');
  const [hospitalLoaded, setHospitalLoaded] = useState(false);
  useEffect(() => subscribeHospitals((items) => { setHospitals(items); setHospitalLoaded(true); }, (e) => { setLoadError(e.message); setHospitalLoaded(true); }), []);
  useEffect(() => subscribeActivity(setLogs, (e) => setLoadError(e.message)), []);
  const hospital = hospitals.find((h) => h.id === id);

  if (!hospital) {
    return (
      <div>
        <PageHeader title={loadError ? 'Unable to Load Health Partner' : hospitalLoaded ? 'Health Partner Not Found' : 'Loading Health Partner'} breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners', href: '/admin/hospitals' }]} />
        <Card><CardBody><p className="text-sm text-navy-400 text-center py-8">{loadError || (hospitalLoaded ? 'The Health Partner does not exist or is unavailable.' : 'Loading live Health Partner details…')}</p></CardBody></Card>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Building2 size={16} /> },
    { id: 'services', label: 'Services', icon: <Stethoscope size={16} /> },
    { id: 'beds', label: 'Bed Availability', icon: <BedDouble size={16} /> },
    { id: 'ambulances', label: 'Ambulances', icon: <Ambulance size={16} /> },
    { id: 'activity', label: 'Activity', icon: <Activity size={16} /> },
  ];

  const utilization = hospital.max_bed_capacity ? Math.round(((hospital.max_bed_capacity - hospital.available_beds) / hospital.max_bed_capacity) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={hospital.name}
        description={`Level ${hospital.level} · ${hospital.location}`}
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners', href: '/admin/hospitals' }, { label: hospital.name }]}
        actions={
          <>
            <Badge variant={hospital.partner_status === 'active' ? 'success' : 'danger'}>
              {hospital.partner_status === 'active' ? 'Active' : 'Suspended'}
            </Badge>
            <button onClick={() => navigate(`/admin/hospitals/${hospital.id}/edit`)} className="btn-secondary">
              <Pencil size={16} /> Edit
            </button>
          </>
        }
      />

      <div className="flex gap-1 mb-6 border-b border-navy-50 overflow-x-auto scrollbar-hide">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === t.id ? 'border-accent text-accent' : 'border-transparent text-navy-400 hover:text-navy-700'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader><CardTitle>Hospital Information</CardTitle></CardHeader>
            <CardBody className="space-y-3">
              <div className="flex justify-between"><span className="text-sm text-navy-400">Hospital Name</span><span className="text-sm font-medium text-navy-800">{hospital.name}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Level</span><span className="text-sm font-medium text-navy-800">Level {hospital.level}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Location</span><span className="text-sm font-medium text-navy-800">{hospital.location}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Coordinates</span><span className="text-sm font-mono text-navy-800">{hospital.latitude.toFixed(4)}, {hospital.longitude.toFixed(4)}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Max Bed Capacity</span><span className="text-sm font-medium text-navy-800">{hospital.max_bed_capacity}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Available Beds</span><span className="text-sm font-medium text-navy-800">{hospital.available_beds}</span></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Partner Status</span><StatusBadge status={hospital.partner_status} /></div>
              <div className="flex justify-between"><span className="text-sm text-navy-400">Registration Date</span><span className="text-sm text-navy-800">{new Date(hospital.registration_date).toLocaleDateString()}</span></div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader><CardTitle>Location Preview</CardTitle></CardHeader>
            <CardBody>
              <MapPlaceholder
                latitude={hospital.latitude}
                longitude={hospital.longitude}
                markers={[{ lat: hospital.latitude, lon: hospital.longitude, label: hospital.name, type: 'hospital' }]}
                height="h-72"
              />
            </CardBody>
          </Card>
        </div>
      )}

      {tab === 'services' && (
        <Card>
          <CardHeader><CardTitle>Services ({hospital.services?.length || 0})</CardTitle></CardHeader>
          <CardBody className="p-0">
            <table className="w-full">
              <thead><tr className="border-b border-navy-50">
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Service</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Description</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Status</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Last Updated</th>
              </tr></thead>
              <tbody>
                {(hospital.services || []).map((s) => (
                  <tr key={s.id} className="border-b border-navy-50/50">
                    <td className="px-4 py-3 text-sm font-medium text-navy-800">{s.name}</td>
                    <td className="px-4 py-3 text-sm text-navy-500">{s.description}</td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                    <td className="px-4 py-3 text-sm text-navy-400">{new Date(s.last_updated).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {tab === 'beds' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card><CardBody><p className="text-sm text-navy-400">Maximum Capacity</p><p className="text-3xl font-bold text-navy-950 mt-1">{hospital.max_bed_capacity}</p></CardBody></Card>
          <Card><CardBody><p className="text-sm text-navy-400">Available Beds</p><p className="text-3xl font-bold text-green-600 mt-1">{hospital.available_beds}</p></CardBody></Card>
          <Card><CardBody><p className="text-sm text-navy-400">Utilization</p><p className="text-3xl font-bold text-navy-950 mt-1">{utilization}%</p><div className="h-2 bg-navy-50 rounded-full mt-2"><div className="h-full bg-accent rounded-full" style={{ width: `${utilization}%` }} /></div></CardBody></Card>
        </div>
      )}

      {tab === 'ambulances' && (
        <Card>
          <CardHeader><CardTitle>Ambulances ({hospital.ambulances?.length || 0})</CardTitle></CardHeader>
          <CardBody className="p-0">
            <table className="w-full">
              <thead><tr className="border-b border-navy-50">
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Plate Number</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Identifier</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Type</th>
                <th className="text-left text-xs font-semibold text-navy-400 uppercase px-4 py-3">Status</th>
              </tr></thead>
              <tbody>
                {(hospital.ambulances || []).map((a) => (
                  <tr key={a.id} className="border-b border-navy-50/50">
                    <td className="px-4 py-3 text-sm font-medium text-navy-800">{a.plate_number}</td>
                    <td className="px-4 py-3 text-sm text-navy-600">{a.identifier}</td>
                    <td className="px-4 py-3 text-sm text-navy-500">{a.type}</td>
                    <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
                {(hospital.ambulances || []).length === 0 && (
                  <tr><td colSpan={4} className="text-center py-8 text-sm text-navy-400">No ambulances registered.</td></tr>
                )}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {tab === 'activity' && (
        <Card>
          <CardHeader><CardTitle>Activity History</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-3">
              {logs.filter((a) => a.affected_id === hospital.id).slice(0, 10).map((a) => (
                <div key={a.id} className="flex items-start gap-3 p-3 rounded-lg bg-navy-50/30">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shrink-0">
                    <Activity size={14} className="text-navy-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-navy-800">{a.action}</p>
                    <p className="text-xs text-navy-400">{a.description}</p>
                    <p className="text-[10px] text-navy-300 mt-0.5">{a.user} · {new Date(a.timestamp).toLocaleString()}</p>
                  </div>
                </div>
              ))}
              {logs.filter((a) => a.affected_id === hospital.id).length === 0 && (
                <p className="text-sm text-navy-400 text-center py-8">No activity recorded.</p>
              )}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

export function EditHospitalPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [usersLoading, setUsersLoading] = useState(true);
  const [userLoadError, setUserLoadError] = useState('');
  const [selectedAdminId, setSelectedAdminId] = useState('');
  const [associationAction, setAssociationAction] = useState<'save' | 'remove' | null>(null);
  useEffect(() => subscribeHospitals(setHospitals, (e) => setLoadError(e.message)), []);
  useEffect(() => subscribeUsers((items) => { setUsers(items); setUsersLoading(false); }, (e) => { setUserLoadError(e.message); setUsersLoading(false); }), []);
  const hospital = hospitals.find((h) => h.id === id);
  const hospitalName = hospital?.name;
  const hospitalLevel = hospital?.level;
  const hospitalLatitude = hospital?.latitude;
  const hospitalLongitude = hospital?.longitude;
  const hospitalLocation = hospital?.location;
  const hospitalCapacity = hospital?.max_bed_capacity;
  const [form, setForm] = useState({ name: '', level: '4', location: '', max_bed_capacity: '' });
  const [mapLocation, setMapLocation] = useState<PatientLocation | null>(null);
  useEffect(() => {
    if (hospitalName !== undefined && hospitalLevel !== undefined && hospitalLatitude !== undefined && hospitalLongitude !== undefined && hospitalLocation !== undefined && hospitalCapacity !== undefined) {
      setForm({ name: hospitalName, level: String(hospitalLevel), location: hospitalLocation, max_bed_capacity: String(hospitalCapacity) });
      setMapLocation({ latitude: hospitalLatitude, longitude: hospitalLongitude, address: hospitalLocation, accuracy: 'high' });
    }
  }, [hospitalName, hospitalLevel, hospitalLatitude, hospitalLongitude, hospitalLocation, hospitalCapacity]);
  useEffect(() => setSelectedAdminId(hospital?.admin_id || ''), [hospital?.admin_id]);

  if (!hospital) {
    return <div><PageHeader title="Health Partner" /><Card><CardBody><p className="text-sm text-navy-400 text-center py-8">{loadError || 'Loading Health Partner details…'}</p></CardBody></Card></div>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapLocation || !Number.isFinite(mapLocation.latitude) || !Number.isFinite(mapLocation.longitude)) {
      toast('error', 'Select the hospital location on the map before saving.');
      return;
    }
    setSaving(true);
    try {
      await updateHealthPartner(hospital.id, { name: form.name, level: Number(form.level), latitude: mapLocation.latitude, longitude: mapLocation.longitude, location: form.location, max_bed_capacity: parseInt(form.max_bed_capacity) });
      toast('success', 'Health Partner details updated.');
      navigate(`/admin/hospitals/${hospital.id}`);
    } catch (e) { toast('error', e instanceof Error ? e.message : 'Unable to save Health Partner details.'); }
    finally { setSaving(false); }
  };

  const currentAdmin = users.find((user) => user.id === hospital.admin_id);
  const eligibleAdmins = users.filter((user) => user.role === 'healthpartner' && ['approved', 'suspended'].includes(user.status) && !user.deleted && (!user.hospital_id || user.hospital_id === hospital.id));
  const confirmAssociationChange = async () => {
    const nextId = associationAction === 'remove' ? null : selectedAdminId || null;
    try {
      await updateHospitalAdministrator(hospital.id, nextId);
      toast('success', nextId ? 'Health Partner administrator association updated.' : 'Health Partner administrator association removed.');
      setAssociationAction(null);
    } catch (cause) { toast('error', cause instanceof Error ? cause.message : 'Unable to update the association.'); }
  };

  return (
    <div>
      <PageHeader
        title="Edit Hospital"
        description={hospital.name}
        breadcrumbs={[{ label: 'Super Admin' }, { label: 'Health Partners', href: '/admin/hospitals' }, { label: hospital.name, href: `/admin/hospitals/${hospital.id}` }, { label: 'Edit' }]}
        actions={<a href="#hospital-users" className="btn-secondary"><Users size={16} /> Manage Users</a>}
      />
      <Card className="max-w-2xl">
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="label">Hospital Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="label">Hospital Level</label><select className="input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>{[2, 3, 4, 5, 6].map((l) => <option key={l} value={l}>Level {l}</option>)}</select></div>
          </div>
          <div>
            <label className="label">Hospital location</label>
            <LocationMap
              value={mapLocation}
              onChange={(point) => {
                setMapLocation(point);
                setForm((current) => ({ ...current, location: point.address || `Pinned location (${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)})` }));
              }}
              selectionLabel="Hospital location"
              selectionHint="Search for the hospital, select a result, then tap the map or drag the pin to adjust its location."
              heightClass="h-[300px]"
              showMapErrors
              showGeocoderAttribution
            />
            <div className="mt-3"><label className="label" htmlFor="hospital-location-address">Location description</label><input id="hospital-location-address" className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
          </div>
          <div><label className="label">Maximum Bed Capacity</label><input type="number" className="input" value={form.max_bed_capacity} onChange={(e) => setForm({ ...form, max_bed_capacity: e.target.value })} /></div>
          <div className="flex items-center justify-end gap-3 pt-4">
            <button type="button" className="btn-secondary" onClick={() => navigate(`/admin/hospitals/${hospital.id}`)}>Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving…' : 'Save Changes'}</button>
          </div>
        </form>
      </Card>

      <div id="hospital-users" className="mt-5 max-w-2xl scroll-mt-6"><Card>
        <CardHeader><CardTitle>Associated Health Partner User</CardTitle></CardHeader>
        <CardBody className="space-y-4">
          <p className="text-sm text-navy-600">Assign one approved Health Partner account to administer this hospital. A user can only be associated with one hospital.</p>
          {currentAdmin ? <div className="rounded-lg bg-navy-50 p-3"><p className="text-sm font-medium text-navy-900">{currentAdmin.full_name}</p><p className="mt-0.5 text-xs text-navy-500">{currentAdmin.email} · {currentAdmin.status}</p></div> : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">No administrator is currently associated.</p>}
          {userLoadError && <p className="text-sm text-red-700">Unable to load users: {userLoadError}</p>}
          <div>
            <label className="label" htmlFor="hospital-admin-user">Choose an existing Health Partner user</label>
            <select id="hospital-admin-user" className="input" value={selectedAdminId} onChange={(event) => setSelectedAdminId(event.target.value)} disabled={usersLoading || !!userLoadError || hospital.partner_status === 'suspended'}>
              <option value="">Select a user</option>
              {eligibleAdmins.map((user) => <option key={user.id} value={user.id}>{user.full_name} · {user.email} · {user.status}</option>)}
            </select>
            {usersLoading && <p className="mt-1 text-xs text-navy-400">Loading eligible users…</p>}
            {hospital.partner_status === 'suspended' && <p className="mt-1 text-xs text-amber-700">Resume this Health Partner before assigning a user.</p>}
          </div>
          <p className="text-xs text-navy-500">Changing or removing an approved user suspends their access until they are assigned again and restored by a Super Admin. Suspended users remain suspended when assigned.</p>
          <div className="flex justify-end gap-2">
            {hospital.admin_id && <button type="button" className="btn-secondary text-red-700" onClick={() => { setSelectedAdminId(''); setAssociationAction('remove'); }}><UserMinus size={16} /> Remove association</button>}
            <button type="button" className="btn-primary" disabled={usersLoading || !!userLoadError || hospital.partner_status === 'suspended' || !selectedAdminId || selectedAdminId === (hospital.admin_id || '')} onClick={() => setAssociationAction('save')}><UserPlus size={16} /> Save association</button>
          </div>
        </CardBody>
      </Card></div>
      <ConfirmDialog
        open={!!associationAction}
        onClose={() => { setAssociationAction(null); setSelectedAdminId(hospital.admin_id || ''); }}
        onConfirm={() => void confirmAssociationChange()}
        title={associationAction === 'remove' ? 'Remove Hospital User' : 'Save Hospital User Association'}
        message={associationAction === 'remove' ? 'Remove the current user from this hospital? An approved account will be suspended so it cannot retain access without an association.' : 'Change this hospital’s associated user? If the current administrator is approved, that account will be suspended until reassigned.'}
        confirmLabel={associationAction === 'remove' ? 'Remove Association' : 'Save Association'}
        variant={associationAction === 'save' ? 'primary' : 'danger'}
      />
    </div>
  );
}
