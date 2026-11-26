import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Loader2, AlertCircle, CheckCircle2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import PhoneInput from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import { useAuth } from '@/context/AuthContext';
import { subscribePartnerDirectory } from '@/services/adminFirebase';
import { Logo } from '@/components/ui/Logo';
import { splitInternationalPhone, validateRegistration } from '@/services/registrationValidation';

export function RegisterPage() {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    professional_registration: '',
    requested_hospital_id: '',
    application_notes: '',
  });
  const digitInputs = useRef<(HTMLInputElement | null)[]>([]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState<'paramedic' | 'healthpartner'>('paramedic');
  const [partners, setPartners] = useState<{ id: string; name: string; location: string }[]>([]);
  const [partnerError, setPartnerError] = useState('');
  useEffect(() => {
    return subscribePartnerDirectory(setPartners, (error) => setPartnerError(error.message || 'Partner directory is temporarily unavailable.'));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const errors = validateRegistration({ ...form, password, confirmPassword }, role);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    const parsedPhone = splitInternationalPhone(form.phone);
    if (!parsedPhone) {
      setFieldErrors({ phone: 'Enter a valid phone number for the selected country.' });
      return;
    }
    setLoading(true);
    const result = await register({ ...form, ...parsedPhone, professional_registration: `P#${form.professional_registration}`, role, password });
    setLoading(false);
    if (result.success) {
      navigate('/pending-approval');
    } else {
      setError(result.error || 'Registration failed.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-6">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-6">
          <Logo size="md" />
        </div>
        <div className="card p-6">
          <h2 className="text-2xl font-bold text-navy-950 text-center">Create an Account</h2>
          <p className="text-sm text-navy-400 text-center mt-1">
            Create an account to apply for access to Rescue Link.
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-100">
              <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div><label className="label">Account type</label><select className="input" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="paramedic">Paramedic</option><option value="healthpartner">Health Partner</option></select></div>
            <div>
              <label className="label">Full name</label>
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="input pl-10"
                  placeholder="Jane Doe"
                  aria-label="Full name"
                />
              </div>
              {fieldErrors.full_name && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.full_name}</p>}
            </div>
            {role === 'healthpartner' && <div><label className="label" htmlFor="requested-hospital">Requested Health Partner</label><select id="requested-hospital" className="input" value={form.requested_hospital_id || ''} onChange={(e) => setForm({ ...form, requested_hospital_id: e.target.value })}><option value="">Select a partner</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.location}</option>)}</select>{fieldErrors.requested_hospital_id && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.requested_hospital_id}</p>}{partnerError && <p className="text-xs text-red-600 mt-1">{partnerError}</p>}</div>}
            <div>
              <label className="label">Email address</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="input pl-10"
                  placeholder="you@example.com"
                  aria-label="Email address"
                />
              </div>
              {fieldErrors.email && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.email}</p>}
            </div>
            <div>
              <label className="label" htmlFor="registration-phone">Phone number</label>
              <PhoneInput
                defaultCountry="KE"
                countryOptionsOrder={['KE', 'UG', 'TZ', 'RW', 'ET', 'ZA', 'GB', 'US', 'IN', '...']}
                international
                countryCallingCodeEditable={false}
                limitMaxLength={false}
                value={form.phone || undefined}
                onChange={(phone) => setForm({ ...form, phone: phone || '' })}
                className="registration-phone"
                numberInputProps={{ id: 'registration-phone', name: 'phone', className: 'input PhoneInputInput', autoComplete: 'tel', 'aria-label': 'Phone number with country calling code', 'aria-invalid': Boolean(fieldErrors.phone) }}
              />
              {fieldErrors.phone && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.phone}</p>}
            </div>
            <div>
              <label className="label">KMPDC licensing number</label>
              <div className="flex items-center gap-2" role="group" aria-label="KMPDC licensing number. Prefix P hash followed by six digits.">
                <span className="input flex h-11 w-14 shrink-0 items-center justify-center font-semibold" aria-hidden="true">P#</span>
                <div className="grid min-w-0 flex-1 grid-cols-6 gap-2">
                  {Array.from({ length: 6 }, (_, index) => (
                    <input
                      key={index}
                      ref={(node) => { digitInputs.current[index] = node; }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={index === 0 ? 'one-time-code' : 'off'}
                      pattern="[0-9]*"
                      maxLength={1}
                      value={form.professional_registration[index] || ''}
                      onChange={(event) => {
                        const digit = event.target.value.replace(/\D/g, '').slice(-1);
                        const digits = form.professional_registration.slice(0, 6).split('');
                        digits[index] = digit;
                        const next = digits.join('');
                        setForm({ ...form, professional_registration: next });
                        if (digit && index < 5) digitInputs.current[index + 1]?.focus();
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Backspace' && !form.professional_registration[index] && index > 0) digitInputs.current[index - 1]?.focus();
                        if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); digitInputs.current[index - 1]?.focus(); }
                        if (event.key === 'ArrowRight' && index < 5) { event.preventDefault(); digitInputs.current[index + 1]?.focus(); }
                      }}
                      onPaste={(event) => {
                        event.preventDefault();
                        const pasted = event.clipboardData.getData('text').replace(/^\s*P#\s*/i, '').replace(/\D/g, '');
                        const start = pasted.length >= 6 ? 0 : index;
                        const next = form.professional_registration.slice(0, 6).split('');
                        for (let offset = 0; offset < pasted.length && start + offset < 6; offset++) next[start + offset] = pasted[offset];
                        setForm({ ...form, professional_registration: pasted.length > 6 ? pasted : next.join('') });
                        digitInputs.current[Math.min(start + pasted.length, 5)]?.focus();
                      }}
                      aria-label={`KMPDC licensing number digit ${index + 1} of 6`}
                      aria-invalid={Boolean(fieldErrors.professional_registration)}
                      className="input h-11 px-1 text-center text-lg font-semibold"
                    />
                  ))}
                </div>
              </div>
              <p className="mt-1 text-xs text-navy-400">Enter six digits after the fixed P# prefix.</p>
              {fieldErrors.professional_registration && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.professional_registration}</p>}
            </div>
            {role === 'healthpartner' && <div><label className="label">Notes for reviewer (optional)</label><textarea className="input min-h-20" value={form.application_notes || ''} onChange={(e) => setForm({ ...form, application_notes: e.target.value })} maxLength={1000} /></div>}
            <div>
              <label className="label" htmlFor="registration-password">Password</label>
              <div className="relative">
                <input id="registration-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="input pr-11" autoComplete="new-password" aria-invalid={Boolean(fieldErrors.password)} />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-2 text-navy-400 hover:text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
              <p className="mt-1 text-xs text-navy-400">Password must be at least 6 characters.</p>
              {fieldErrors.password && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.password}</p>}
            </div>
            <div>
              <label className="label" htmlFor="registration-confirm-password">Confirm password</label>
              <input
                id="registration-confirm-password"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input"
                placeholder="Re-enter password"
                autoComplete="new-password"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
              />
              {fieldErrors.confirmPassword && <p className="mt-1 text-xs text-red-600" role="alert">{fieldErrors.confirmPassword}</p>}
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full btn-lg">
              {loading ? <><Loader2 size={18} className="animate-spin" /> Registering...</> : 'Register'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-sm text-navy-400">
              Already have an account?{' '}
              <Link to="/login" className="text-accent font-medium hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PendingApprovalPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-6">
      <div className="w-full max-w-md text-center">
        <div className="flex justify-center mb-6">
          <Logo size="md" />
        </div>
        <div className="card p-8">
          <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-amber-500" />
          </div>
          <h2 className="text-2xl font-bold text-navy-950">Thank you for applying</h2>
          <p className="text-sm text-navy-400 mt-2">
            Your application has been received.
          </p>
          <p className="text-sm text-navy-400 mt-3">
            Please wait while we review your application. You’ll be able to sign in once it has been approved.
          </p>
          <div className="mt-6 p-4 rounded-lg bg-navy-50/50 border border-navy-50">
            <p className="text-xs text-navy-500 text-left">
              <ShieldCheck size={14} className="inline mr-1.5" />
              We’ll let you know when you can sign in.
            </p>
          </div>
          <Link to="/login" className="btn-primary w-full btn-lg mt-6 inline-flex">
            Return to login
          </Link>
        </div>
      </div>
    </div>
  );
}
