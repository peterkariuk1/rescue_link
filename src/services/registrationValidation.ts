import { isValidPhoneNumber, parsePhoneNumber } from 'react-phone-number-input';

export type RegistrationRole = 'paramedic' | 'healthpartner';

export interface RegistrationValues {
  full_name: string;
  email: string;
  phone: string;
  professional_registration: string;
  requested_hospital_id: string;
  password: string;
  confirmPassword: string;
}

export function validateRegistration(values: RegistrationValues, role: RegistrationRole): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!values.full_name.trim()) errors.full_name = 'Enter your full name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) errors.email = 'Enter a valid email address.';
  if (!values.phone || !isValidPhoneNumber(values.phone)) errors.phone = 'Enter a valid phone number for the selected country.';
  if (!/^\d{6}$/.test(values.professional_registration)) errors.professional_registration = 'Enter all six digits of your KMPDC licensing number.';
  if (role === 'healthpartner' && !values.requested_hospital_id) errors.requested_hospital_id = 'Select the Health Partner you are applying to.';
  if (values.password.length < 6) errors.password = 'Password must be at least 6 characters.';
  if (values.password !== values.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}

export function splitInternationalPhone(phone: string) {
  const parsed = parsePhoneNumber(phone);
  if (!parsed) return null;
  return { phone: parsed.number, phone_country_code: parsed.countryCallingCode, phone_national_number: parsed.nationalNumber };
}
