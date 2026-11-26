import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { doc, getDoc, getDocs, collection, setDoc, writeBatch, serverTimestamp, updateDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

let testEnv;
const projectId = 'demo-rescue-link-rules';

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'users/admin'), { full_name: 'Admin', role: 'superadmin', status: 'approved' }),
      setDoc(doc(db, 'users/medic'), { full_name: 'Medic', role: 'paramedic', status: 'approved' }),
      setDoc(doc(db, 'users/otherMedic'), { full_name: 'Other Medic', role: 'paramedic', status: 'approved' }),
      setDoc(doc(db, 'users/partnerA'), { role: 'healthpartner', status: 'approved', hospital_id: 'hospitalA' }),
      setDoc(doc(db, 'users/availablePartner'), { role: 'healthpartner', status: 'approved' }),
      setDoc(doc(db, 'users/pending'), { role: 'paramedic', status: 'pending' }),
      setDoc(doc(db, 'users/suspended'), { role: 'healthpartner', status: 'suspended', hospital_id: 'hospitalA' }),
      setDoc(doc(db, 'hospitals/hospitalA'), { name: 'Hospital A', admin_id: 'partnerA', partner_status: 'active' }),
      setDoc(doc(db, 'hospitals/hospitalB'), { name: 'Hospital B', admin_id: 'partnerB' }),
      setDoc(doc(db, 'hospitals/hospitalC'), { name: 'Hospital C', admin_id: '' }),
      setDoc(doc(db, 'partnerDirectory/hospitalA'), { name: 'Hospital A', location: 'City A', status: 'active' }),
      setDoc(doc(db, 'partnerDirectory/hospitalB'), { name: 'Hospital B', location: 'City B', status: 'active' }),
      setDoc(doc(db, 'partnerDirectory/hospitalC'), { name: 'Hospital C', location: 'City C', status: 'active' }),
      setDoc(doc(db, 'users/pendingPartner'), { full_name: 'Pending Partner', email: 'pending-partner@example.com', role: 'healthpartner', status: 'pending', requested_hospital_id: 'hospitalC' }),
      setDoc(doc(db, 'emergencyCases/caseA'), { assigned_hospital_id: 'hospitalA', dispatcher_uid: 'medic', status: 'new' }),
      setDoc(doc(db, 'emergencyCases/caseB'), { assigned_hospital_id: 'hospitalB', dispatcher_uid: 'otherMedic', status: 'new' }),
      setDoc(doc(db, 'activityLogs/logA'), { user: 'Admin', role: 'superadmin', action: 'Created record' }),
    ]);
  });
});

after(async () => { await testEnv?.cleanup(); });

test('unauthenticated, pending, and suspended users cannot read protected operational data', async () => {
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'hospitals/hospitalA')));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'emergencyCases/caseA')));
  for (const uid of ['pending', 'suspended']) {
    const db = testEnv.authenticatedContext(uid).firestore();
    await assertFails(getDoc(doc(db, 'hospitals/hospitalA')));
    await assertFails(getDoc(doc(db, 'emergencyCases/caseA')));
  }
});

test('approved Health Partner access is limited to its associated hospital and cases', async () => {
  const db = testEnv.authenticatedContext('partnerA').firestore();
  await assertSucceeds(getDoc(doc(db, 'hospitals/hospitalA')));
  await assertFails(getDoc(doc(db, 'hospitals/hospitalB')));
  await assertSucceeds(getDoc(doc(db, 'emergencyCases/caseA')));
  await assertFails(getDoc(doc(db, 'emergencyCases/caseB')));
});

test('paramedics can read their own cases, and Super Admins can read platform records', async () => {
  const medic = testEnv.authenticatedContext('medic').firestore();
  await assertSucceeds(getDoc(doc(medic, 'emergencyCases/caseA')));
  await assertFails(getDoc(doc(medic, 'emergencyCases/caseB')));
  await assertSucceeds(getDocs(collection(medic, 'hospitals')));
  const admin = testEnv.authenticatedContext('admin').firestore();
  await assertSucceeds(getDoc(doc(admin, 'activityLogs/logA')));
  await assertSucceeds(getDocs(collection(admin, 'users')));
});

test('private notifications are limited to their recipient and the recipient controls only read state', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'notifications/medicNote'), { user_id: 'medic', role: 'paramedic', case_id: 'caseA', title: 'New emergency', message: 'Trip started.', event_id: 'caseA:registered', read: false, timestamp: new Date() });
  });
  const medic = testEnv.authenticatedContext('medic').firestore();
  const other = testEnv.authenticatedContext('otherMedic').firestore();
  await assertSucceeds(getDoc(doc(medic, 'notifications/medicNote')));
  await assertFails(getDoc(doc(other, 'notifications/medicNote')));
  await assertSucceeds(updateDoc(doc(medic, 'notifications/medicNote'), { read: true }));
  await assertFails(updateDoc(doc(medic, 'notifications/medicNote'), { title: 'Edited by recipient' }));
});

test('emergency creation requires an approved receiving team and permits only addressed notifications', async () => {
  const db = testEnv.authenticatedContext('medic').firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'emergencyCases/newCase'), { dispatcher_uid: 'medic', dispatcher_name: 'Medic', assigned_hospital_id: 'hospitalA', status: 'dispatched', case_reference: 'RL-TEST-001', created_time: serverTimestamp(), updated_time: serverTimestamp(), timeline: [] });
  batch.set(doc(db, 'notifications/newCase_medic_registered'), { user_id: 'medic', role: 'paramedic', case_id: 'newCase', event_id: 'newCase:registered', title: 'Emergency trip started', message: 'Trip underway.', read: false, timestamp: serverTimestamp() });
  batch.set(doc(db, 'notifications/newCase_partnerA_registered'), { user_id: 'partnerA', role: 'healthpartner', case_id: 'newCase', event_id: 'newCase:registered', title: 'New emergency incoming', message: 'Emergency incoming.', read: false, timestamp: serverTimestamp() });
  batch.set(doc(db, 'activityLogs/newCaseRegistered'), { actor_uid: 'medic', user: 'Medic', role: 'paramedic', action: 'Emergency Registered', affected_id: 'newCase', description: 'Registered emergency.', status: 'success', timestamp: serverTimestamp() });
  await assertSucceeds(batch.commit());

  const unavailable = writeBatch(db);
  unavailable.set(doc(db, 'emergencyCases/noReceivingTeam'), { dispatcher_uid: 'medic', assigned_hospital_id: 'hospitalC', status: 'dispatched' });
  await assertFails(unavailable.commit());
});

test('clients cannot mutate trusted profiles or authoritative audit logs', async () => {
  const admin = testEnv.authenticatedContext('admin').firestore();
  const medic = testEnv.authenticatedContext('medic').firestore();
  await assertFails(setDoc(doc(medic, 'users/medic'), { role: 'superadmin', status: 'approved' }));
  await assertFails(setDoc(doc(admin, 'activityLogs/fake'), { action: 'forged' }));
  await assertFails(getDoc(doc(medic, 'activityLogs/logA')));
  await assertFails(updateDoc(doc(medic, 'users/medic'), { role: 'superadmin' }));
});

test('a new account can only create its own pending profile and matching application audit event', async () => {
  const db = testEnv.authenticatedContext('newMedic', { email: 'new.medic@example.com' }).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users/newMedic'), { full_name: 'New Medic', email: 'new.medic@example.com', phone: '+254700000000', phone_country_code: '254', phone_national_number: '700000000', role: 'paramedic', status: 'pending', requested_hospital_id: null, professional_registration: 'P#123456', application_notes: null, registration_date: serverTimestamp(), last_login: null, avatar_color: '#5260D8', created_at: serverTimestamp() });
  batch.set(doc(db, 'activityLogs/application'), { actor_uid: 'newMedic', user: 'New Medic', role: 'paramedic', action: 'Application Submitted', affected_id: 'newMedic', description: 'New Medic submitted a paramedic application.', status: 'info', timestamp: serverTimestamp() });
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(doc(db, 'users/newMedic'), { status: 'approved' }));
});

test('Health Partner registration requires the requested active partner, matching phone fields, and KMPDC format', async () => {
  const db = testEnv.authenticatedContext('newPartner', { email: 'new.partner@example.com' }).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users/newPartner'), { full_name: 'New Partner', email: 'new.partner@example.com', phone: '+254712345678', phone_country_code: '254', phone_national_number: '712345678', role: 'healthpartner', status: 'pending', requested_hospital_id: 'hospitalC', professional_registration: 'P#654321', application_notes: null, registration_date: serverTimestamp(), last_login: null, avatar_color: '#5260D8', created_at: serverTimestamp() });
  batch.set(doc(db, 'activityLogs/newPartnerApplication'), { actor_uid: 'newPartner', user: 'New Partner', role: 'healthpartner', action: 'Application Submitted', affected_id: 'newPartner', description: 'New Partner submitted a healthpartner application.', status: 'info', timestamp: serverTimestamp() });
  await assertSucceeds(batch.commit());

  const invalidDb = testEnv.authenticatedContext('invalidPartner', { email: 'invalid.partner@example.com' }).firestore();
  const invalidBatch = writeBatch(invalidDb);
  invalidBatch.set(doc(invalidDb, 'users/invalidPartner'), { full_name: 'Invalid Partner', email: 'invalid.partner@example.com', phone: '+254712345678', phone_country_code: '254', phone_national_number: '712345678', role: 'healthpartner', status: 'pending', requested_hospital_id: 'hospitalC', professional_registration: 'KMPDC/PR/123', application_notes: null, registration_date: serverTimestamp(), last_login: null, avatar_color: '#5260D8', created_at: serverTimestamp() });
  invalidBatch.set(doc(invalidDb, 'activityLogs/invalidPartnerApplication'), { actor_uid: 'invalidPartner', user: 'Invalid Partner', role: 'healthpartner', action: 'Application Submitted', affected_id: 'invalidPartner', description: 'Invalid Partner submitted an application.', status: 'info', timestamp: serverTimestamp() });
  await assertFails(invalidBatch.commit());
});

test('a Super Admin can approve a Health Partner only with a matching partner association', async () => {
  const db = testEnv.authenticatedContext('admin').firestore();
  const batch = writeBatch(db);
  batch.update(doc(db, 'users/pendingPartner'), { status: 'approved', hospital_id: 'hospitalC', reviewed_by: 'admin', reviewed_at: serverTimestamp() });
  batch.update(doc(db, 'hospitals/hospitalC'), { admin_id: 'pendingPartner' });
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(db, 'hospitals/hospitalC')));
});

test('Super Admin association changes keep the user and hospital owner records in sync', async () => {
  const db = testEnv.authenticatedContext('admin').firestore();
  const batch = writeBatch(db);
  batch.update(doc(db, 'users/partnerA'), { hospital_id: null, status: 'suspended', former_hospital_id: 'hospitalA', updated_at: serverTimestamp() });
  batch.update(doc(db, 'users/availablePartner'), { hospital_id: 'hospitalA', updated_at: serverTimestamp() });
  batch.update(doc(db, 'hospitals/hospitalA'), { admin_id: 'availablePartner' });
  batch.set(doc(db, 'activityLogs/associationChanged'), { actor_uid: 'admin', user: 'Admin', role: 'superadmin', action: 'Hospital Administrator Changed', affected_id: 'hospitalA', description: 'Changed associated account.', status: 'success', timestamp: serverTimestamp() });
  await assertSucceeds(batch.commit());

  await assertFails(updateDoc(doc(db, 'users/availablePartner'), { hospital_id: 'hospitalB' }));
});
