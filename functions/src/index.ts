import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();
const auth = getAuth();
type Role = 'superadmin' | 'healthpartner' | 'paramedic';
const text = (v: unknown, max = 300) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const log = async (actorUid: string, action: string, affectedId: string, description: string, status = 'success') => {
  const actor = await db.doc(`users/${actorUid}`).get();
  await db.collection('activityLogs').add({ actor_uid: actorUid, user: text(actor.get('full_name')) || text(actor.get('email')), role: actor.get('role'), action, affected_id: affectedId, description, status, timestamp: new Date().toISOString() });
};
const requireAdmin = async (uid?: string) => {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign-in required.');
  const snap = await db.doc(`users/${uid}`).get();
  if (!snap.exists || snap.get('role') !== 'superadmin' || snap.get('status') !== 'approved' || snap.get('deleted')) throw new HttpsError('permission-denied', 'Super Admin access required.');
  return snap;
};

export const submitApplication = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign-in required.');
  const data = request.data || {};
  const role: Role = data.role;
  if (!['paramedic', 'healthpartner'].includes(role)) throw new HttpsError('invalid-argument', 'Unsupported application role.');
  const email = text(data.email, 254).toLowerCase();
  const full_name = text(data.full_name, 120);
  const phone = text(data.phone, 40);
  if (!email || !full_name || !phone) throw new HttpsError('invalid-argument', 'Name, email and phone are required.');
  const user = await auth.getUser(uid);
  if (user.email?.toLowerCase() !== email) throw new HttpsError('permission-denied', 'Application email must match the signed-in account.');
  const userRef = db.doc(`users/${uid}`);
  if ((await userRef.get()).exists) throw new HttpsError('already-exists', 'This account already has an application.');
  const requested = text(data.requested_hospital_id, 120);
  if (role === 'healthpartner') {
    if (!requested || !(await db.doc(`hospitals/${requested}`).get()).exists) throw new HttpsError('invalid-argument', 'Select a valid Health Partner.');
  }
  await userRef.create({ full_name, email, phone, role, status: 'pending', requested_hospital_id: role === 'healthpartner' ? requested : null, professional_registration: role === 'paramedic' ? text(data.professional_registration, 120) : text(data.professional_registration, 120) || null, application_notes: text(data.application_notes, 1000) || null, registration_date: new Date().toISOString(), last_login: null, avatar_color: '#5260D8', created_at: FieldValue.serverTimestamp() });
  return { success: true };
});

export const recordLogin = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign-in required.');
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get('status') !== 'approved' || snap.get('deleted')) throw new HttpsError('permission-denied', 'Account is not approved.');
  await ref.update({ last_login: new Date().toISOString() });
  return { success: true };
});

export const getSignupPartnerDirectory = onCall(async () => {
  const snap = await db.collection('hospitals').where('partner_status', '==', 'active').get();
  return { partners: snap.docs.map((d) => ({ id: d.id, name: text(d.get('name'), 120), location: text(d.get('location'), 120) })) };
});

export const reviewApplication = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const { uid, action } = request.data || {};
  if (typeof uid !== 'string' || uid === request.auth?.uid || !['approve', 'reject'].includes(action)) throw new HttpsError('invalid-argument', 'Invalid application review.');
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get('status') !== 'pending') throw new HttpsError('not-found', 'Pending application not found.');
  let hospitalId: string | null = null;
  if (action === 'approve' && snap.get('role') === 'healthpartner') {
    hospitalId = text(request.data.hospitalId || snap.get('requested_hospital_id'), 120);
    const hospital = await db.doc(`hospitals/${hospitalId}`).get();
    if (!hospital.exists || (snap.get('requested_hospital_id') && snap.get('requested_hospital_id') !== hospitalId)) throw new HttpsError('failed-precondition', 'Select the valid requested partner.');
    const owner = text(hospital.get('admin_id'));
    if (owner && owner !== uid) throw new HttpsError('already-exists', 'This partner already has an administrator.');
  }
  const batch = db.batch();
  batch.update(ref, { status: action === 'approve' ? 'approved' : 'rejected', ...(hospitalId ? { hospital_id: hospitalId } : {}), review_notes: text(request.data.notes, 1000), reviewed_by: admin.id, reviewed_at: FieldValue.serverTimestamp() });
  if (hospitalId) batch.update(db.doc(`hospitals/${hospitalId}`), { admin_id: uid });
  if (action === 'reject' && snap.get('requested_hospital_id')) {
    const requestedPartner = db.doc(`hospitals/${text(snap.get('requested_hospital_id'))}`);
    const partnerSnap = await requestedPartner.get();
    if (partnerSnap.exists && partnerSnap.get('admin_id') === uid) batch.update(requestedPartner, { admin_id: '' });
  }
  await batch.commit();
  await log(admin.id, action === 'approve' ? 'Application Approved' : 'Application Rejected', uid, `${action}d ${text(snap.get('full_name'))} (${text(snap.get('role'))}).`);
  return { success: true };
});

export const manageUser = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const { uid, action } = request.data || {};
  if (typeof uid !== 'string' || uid === admin.id) throw new HttpsError('invalid-argument', 'You cannot manage your own account.');
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get('deleted')) throw new HttpsError('not-found', 'User not found.');
  if (action === 'suspend' || action === 'restore') await ref.update({ status: action === 'suspend' ? 'suspended' : 'approved', updated_at: FieldValue.serverTimestamp() });
  else if (action === 'setRole') {
    const role = request.data.role as Role;
    if (!['superadmin', 'healthpartner', 'paramedic'].includes(role) || (role === 'healthpartner' && !snap.get('hospital_id'))) throw new HttpsError('invalid-argument', 'Role or partner association is invalid.');
    await ref.update({ role, updated_at: FieldValue.serverTimestamp() });
  } else throw new HttpsError('invalid-argument', 'Unsupported user action.');
  await log(admin.id, action === 'setRole' ? 'Role Changed' : action === 'suspend' ? 'User Suspended' : 'User Restored', uid, `Updated ${text(snap.get('full_name'))}: ${action}.`, action === 'suspend' ? 'warning' : 'success');
  return { success: true };
});

export const deleteUserAccount = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const uid = text(request.data?.uid, 120);
  if (!uid || uid === admin.id) throw new HttpsError('invalid-argument', 'You cannot delete your own account.');
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get('deleted')) throw new HttpsError('not-found', 'User not found.');
  if (snap.get('role') === 'superadmin') {
    const admins = await db.collection('users').where('role', '==', 'superadmin').where('status', '==', 'approved').get();
    if (admins.size <= 1) throw new HttpsError('failed-precondition', 'Cannot delete the last active Super Admin.');
  }
  await ref.update({ status: 'suspended', deleted: true, deleted_at: FieldValue.serverTimestamp(), deleted_by: admin.id });
  try { await auth.deleteUser(uid); } catch (e) { if ((e as { code?: string }).code !== 'auth/user-not-found') throw e; }
  await log(admin.id, 'User Deleted', uid, `Deleted account ${text(snap.get('full_name'))} (${text(snap.get('email'))}); retained audit profile.`, 'warning');
  return { success: true };
});

export const createHealthPartner = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const d = request.data || {};
  let adminUid = text(d.adminUid, 120);
  const name = text(d.name, 160);
  const invitedName = text(d.adminName, 120);
  const invitedEmail = text(d.adminEmail, 254).toLowerCase();
  const invitedPhone = text(d.adminPhone, 40);
  if (!name || (!adminUid && (!invitedName || !invitedEmail || !invitedPhone))) throw new HttpsError('invalid-argument', 'Partner name and a valid administrator association are required.');
  const hospitalValues = { level: Number(d.level), latitude: Number(d.latitude), longitude: Number(d.longitude), location: text(d.location, 160), max_bed_capacity: Number(d.max_bed_capacity) };
  if (![2,3,4,5,6].includes(hospitalValues.level) || !Number.isFinite(hospitalValues.latitude) || !Number.isFinite(hospitalValues.longitude) || hospitalValues.max_bed_capacity <= 0 || !hospitalValues.location) throw new HttpsError('invalid-argument', 'Invalid hospital details.');
  let userRef = adminUid ? db.doc(`users/${adminUid}`) : undefined;
  let user = userRef ? await userRef.get() : undefined;
  let inviteLink: string | undefined;
  if (adminUid && (!user?.exists || user.get('role') !== 'healthpartner' || user.get('status') !== 'approved' || user.get('hospital_id'))) throw new HttpsError('failed-precondition', 'Choose an approved, unassigned Health Partner user.');
  if (!adminUid) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) throw new HttpsError('invalid-argument', 'Enter a valid administrator email.');
    let createdUid = '';
    try {
      const invited = await auth.createUser({ email: invitedEmail, displayName: invitedName, emailVerified: false });
      createdUid = invited.uid;
      adminUid = invited.uid;
      userRef = db.doc(`users/${adminUid}`);
      user = await userRef.get();
      inviteLink = await auth.generatePasswordResetLink(invitedEmail);
    } catch (error) {
      if (createdUid) await auth.deleteUser(createdUid).catch(() => undefined);
      if ((error as { code?: string }).code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'An Authentication account already uses this email. Select its approved profile instead.');
      throw new HttpsError('internal', 'Could not create the administrator invitation.');
    }
  }
  const hospitalRef = db.collection('hospitals').doc();
  const hospital = { name, ...hospitalValues, available_beds: hospitalValues.max_bed_capacity, partner_status: 'active', registration_date: new Date().toISOString(), admin_id: adminUid, services: [], ambulances: [] };
  const batch = db.batch();
  batch.create(hospitalRef, hospital);
  if (inviteLink && userRef) batch.create(userRef, { full_name: invitedName, email: invitedEmail, phone: invitedPhone, role: 'healthpartner', status: 'pending', requested_hospital_id: hospitalRef.id, professional_registration: text(d.adminIdentifier, 120) || null, application_notes: 'Administrator invited by Super Admin during partner creation.', registration_date: new Date().toISOString(), last_login: null, avatar_color: '#5260D8', created_at: FieldValue.serverTimestamp() });
  else if (userRef) batch.update(userRef, { hospital_id: hospitalRef.id });
  await batch.commit();
  await log(admin.id, 'Health Partner Created', hospitalRef.id, `Created ${name} and associated ${inviteLink ? invitedName : text(user?.get('full_name'))}.`);
  return { id: hospitalRef.id, inviteLink };
});

export const manageHealthPartner = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const id = text(request.data?.id, 120);
  const action = request.data?.action;
  if (!id || !['suspend', 'restore', 'delete'].includes(action)) throw new HttpsError('invalid-argument', 'Invalid partner action.');
  const ref = db.doc(`hospitals/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Health Partner not found.');
  await ref.update(action === 'delete' ? { deleted: true, partner_status: 'suspended', deleted_at: FieldValue.serverTimestamp() } : { partner_status: action === 'suspend' ? 'suspended' : 'active' });
  const owner = text(snap.get('admin_id'));
  if (owner && action !== 'restore') await db.doc(`users/${owner}`).update({ status: 'suspended' });
  if (owner && action === 'restore') await db.doc(`users/${owner}`).update({ status: 'approved' });
  await log(admin.id, action === 'delete' ? 'Health Partner Archived' : action === 'suspend' ? 'Health Partner Suspended' : 'Health Partner Restored', id, `${action}d ${text(snap.get('name'))}.`, action === 'suspend' ? 'warning' : 'success');
  return { success: true };
});

export const updateHealthPartner = onCall(async (request) => {
  const admin = await requireAdmin(request.auth?.uid);
  const id = text(request.data?.id, 120);
  const ref = db.doc(`hospitals/${id}`);
  const current = await ref.get();
  if (!id || !current.exists || current.get('deleted')) throw new HttpsError('not-found', 'Health Partner not found.');
  const data = request.data || {};
  const name = text(data.name, 160);
  const location = text(data.location, 160);
  const level = Number(data.level);
  const latitude = Number(data.latitude);
  const longitude = Number(data.longitude);
  const max_bed_capacity = Number(data.max_bed_capacity);
  if (!name || !location || ![2,3,4,5,6].includes(level) || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 || !Number.isInteger(max_bed_capacity) || max_bed_capacity < 1) throw new HttpsError('invalid-argument', 'Invalid Health Partner details.');
  await ref.update({ name, location, level, latitude, longitude, max_bed_capacity });
  await log(admin.id, 'Health Partner Updated', id, `Updated ${name}.`);
  return { success: true };
});
