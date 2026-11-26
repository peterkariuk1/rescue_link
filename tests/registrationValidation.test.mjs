import test from 'node:test';
import assert from 'node:assert/strict';
import { splitInternationalPhone, validateRegistration } from '../src/services/registrationValidation.ts';

const validForm = {
  full_name: 'Amina Otieno',
  email: 'amina@example.org',
  phone: '+254712345678',
  professional_registration: '123456',
  requested_hospital_id: 'hospitalA',
  password: 'secret1',
  confirmPassword: 'secret1',
};

test('both applicant roles require the six digit KMPDC number', () => {
  for (const role of ['paramedic', 'healthpartner']) {
    assert.deepEqual(validateRegistration(validForm, role), {});
    assert.equal(validateRegistration({ ...validForm, professional_registration: '12345' }, role).professional_registration, 'Enter all six digits of your KMPDC licensing number.');
    assert.equal(validateRegistration({ ...validForm, professional_registration: '12345x' }, role).professional_registration, 'Enter all six digits of your KMPDC licensing number.');
  }
});

test('email, selected-country phone, and password policy are validated without changing entered values', () => {
  const invalid = { ...validForm, email: 'not-an-email', phone: '+25471234567899', password: '123', confirmPassword: 'different' };
  const before = { ...invalid };
  const errors = validateRegistration(invalid, 'paramedic');
  assert.ok(errors.email);
  assert.ok(errors.phone);
  assert.ok(errors.password);
  assert.ok(errors.confirmPassword);
  assert.deepEqual(invalid, before);
});

test('valid international phone numbers split without duplicating the calling code', () => {
  assert.deepEqual(splitInternationalPhone('+254712345678'), {
    phone: '+254712345678', phone_country_code: '254', phone_national_number: '712345678',
  });
  assert.deepEqual(splitInternationalPhone('+442071838750'), {
    phone: '+442071838750', phone_country_code: '44', phone_national_number: '2071838750',
  });
});
