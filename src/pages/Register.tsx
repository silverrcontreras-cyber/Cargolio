import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Mail, Lock, User, ArrowRight, Eye, EyeOff, CircleAlert as AlertCircle, CircleCheck as CheckCircle } from 'lucide-react';
import { cn, authRedirectUrl } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { validatePassword } from '../lib/passwordPolicy';
import PasswordStrengthMeter from '../components/PasswordStrengthMeter';

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

interface Form {
  companyName: string;
  companySlug: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirm: string;
}

const EMPTY: Form = { companyName: '', companySlug: '', firstName: '', lastName: '', email: '', password: '', confirm: '' };

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm]     = useState<Form>({ ...EMPTY });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr]         = useState('');

  // If a user is already authenticated (orphaned — auth account exists but no profile),
  // we skip signUp and just create their workspace with the existing user ID.
  const [existingUserId, setExistingUserId] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        console.log('[Register] Detected existing session for user:', session.user.id, '— will skip signUp');
        setExistingUserId(session.user.id);
        // Pre-fill email from the session so user doesn't have to retype it
        setForm(f => ({ ...f, email: session.user.email ?? '' }));
      }
      setCheckingSession(false);
    });
  }, []);

  function setF(k: keyof Form, v: string) {
    setForm(f => {
      const next = { ...f, [k]: v };
      if (k === 'companyName') next.companySlug = slugify(v);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!form.companyName.trim() || !form.companySlug.trim()) return setErr('Company name and URL slug are required.');
    if (!form.email.trim()) return setErr('Email is required.');
    if (form.email.trim().toLowerCase() === 'admin@cargolio.com') {
      return setErr('This email belongs to the Platform Owner and cannot be used to create a company.');
    }

    // Validate password against policy
    const pwValidation = validatePassword(form.password, {
      email: form.email.trim(),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
    });
    if (!pwValidation.valid) return setErr(pwValidation.errors[0]);

    let userId: string;

    setLoading(true);

    if (existingUserId) {
      // Already authenticated — check if email is verified before creating workspace
      console.log('[Register] Using existing auth session for user:', existingUserId);
      userId = existingUserId;

      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!currentUser?.email_confirmed_at) {
        // Email not verified — redirect to verification page
        sessionStorage.setItem('pending_registration', JSON.stringify({
          userId,
          companyName: form.companyName.trim(),
          companySlug: form.companySlug.trim(),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
        }));
        sessionStorage.setItem('pending_verification_email', form.email.trim());
        setLoading(false);
        navigate('/verify-email', { replace: true });
        return;
      }

      // Email is verified — proceed to create the workspace now
      const { data: rpcData, error: rpcErr } = await supabase.rpc('register_new_tenant', {
        p_company_name:  form.companyName.trim(),
        p_company_slug:  form.companySlug.trim(),
        p_admin_user_id: userId,
        p_first_name:    form.firstName.trim(),
        p_last_name:     form.lastName.trim(),
        p_email:         form.email.trim(),
      });
      setLoading(false);
      if (rpcErr) {
        console.error('[Register] register_new_tenant RPC error:', rpcErr.message, rpcErr);
        setErr(rpcErr.message);
        return;
      }
      const result = rpcData as { error?: string; tenant_id?: string };
      if (result?.error) {
        console.error('[Register] register_new_tenant returned error:', result.error);
        setErr(result.error);
        return;
      }
      console.log('[Register] Workspace created successfully, tenant_id:', result?.tenant_id);
      navigate('/onboarding/plan', { replace: true });
      return;
    } else {
      // New user — require password and create auth account first
      if (!form.password) return (setLoading(false), setErr('Password is required.'));
      if (form.password.length < 8) return (setLoading(false), setErr('Password must be at least 8 characters.'));
      if (form.password !== form.confirm) return (setLoading(false), setErr('Passwords do not match.'));

      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: {
          emailRedirectTo: authRedirectUrl('/email-verified'),
        },
      });

      if (signUpErr) {
        setLoading(false);
        console.error('[Register] signUp error:', signUpErr.message);
        if (signUpErr.message.toLowerCase().includes('already')) {
          setErr('An account with this email already exists. Please sign in instead.');
        } else {
          setErr(signUpErr.message);
        }
        return;
      }

      const uid = signUpData.user?.id;
      if (!uid) { setLoading(false); setErr('Signup failed. Please try again.'); return; }
      userId = uid;

      // ── Email verification gate ──────────────────────────────────────────
      // Phase 1: Do NOT create the tenant yet. The user must verify their email first.
      // Save registration details so we can complete workspace creation after verification.
      sessionStorage.setItem('pending_registration', JSON.stringify({
        userId,
        companyName: form.companyName.trim(),
        companySlug: form.companySlug.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
      }));
      sessionStorage.setItem('pending_verification_email', form.email.trim());
      setLoading(false);
      navigate('/verify-email', { replace: true });
      return;
    }

    // Register tenant atomically via SECURITY DEFINER function
    // ── Workspace creation is deferred until after email verification ───────
    // The register_new_tenant RPC is now called from the EmailVerified page
    // (or AuthProvider) after the user confirms their email. This ensures
    // no tenant is created for an unverified account.
  }

  const inputCls = 'w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 px-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all';

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-16 w-auto mx-auto mb-4 object-contain" />
          <h1 className="text-2xl font-bold text-white">
            {existingUserId ? 'Complete your workspace setup' : 'Create your workspace'}
          </h1>
          <p className="text-gray-400 mt-1 text-sm">
            {existingUserId
              ? 'Your account is ready — just set up your company workspace to continue.'
              : 'Set up your company workspace in seconds'}
          </p>
        </div>

        {/* Resuming-registration banner */}
        {existingUserId && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-sm">
            <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Your account was created. Fill in your company details below to finish setup.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 space-y-5 shadow-xl">
          {err && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {err}
            </div>
          )}

          {/* Company */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Your Company</h2>
            <div>
              <label htmlFor="company_name" className="block text-sm font-medium text-gray-300 mb-1.5">Company Name *</label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input id="company_name" name="company_name" value={form.companyName} onChange={e => setF('companyName', e.target.value)}
                  placeholder="Acme Logistics Inc." className={cn(inputCls, 'pl-10')} />
              </div>
            </div>
            <div>
              <label htmlFor="company_slug" className="block text-sm font-medium text-gray-300 mb-1.5">Company URL *</label>
              <div className="flex items-center gap-0">
                <span className="shrink-0 px-3 py-3 text-sm text-gray-500 bg-[#0d1117] border border-gray-700/60 border-r-0 rounded-l-xl">
                  cargolio.app/
                </span>
                <input id="company_slug" name="company_slug" value={form.companySlug} onChange={e => setF('companySlug', slugify(e.target.value))}
                  placeholder="acme-logistics"
                  className="flex-1 bg-[#111827] border border-gray-700/60 rounded-r-xl py-3 px-3 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all" />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-700/40" />

          {/* Admin */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Admin Account</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="first_name" className="block text-sm font-medium text-gray-300 mb-1.5">First Name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                  <input id="first_name" name="first_name" value={form.firstName} onChange={e => setF('firstName', e.target.value)}
                    placeholder="John" className={cn(inputCls, 'pl-10')} />
                </div>
              </div>
              <div>
                <label htmlFor="last_name" className="block text-sm font-medium text-gray-300 mb-1.5">Last Name</label>
                <input id="last_name" name="last_name" value={form.lastName} onChange={e => setF('lastName', e.target.value)}
                  placeholder="Smith" className={inputCls} />
              </div>
            </div>
            <div>
              <label htmlFor="reg_email" className="block text-sm font-medium text-gray-300 mb-1.5">Work Email *</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input id="reg_email" name="email" type="email" value={form.email}
                  onChange={e => setF('email', e.target.value)}
                  disabled={!!existingUserId}
                  placeholder="you@company.com" autoComplete="email"
                  className={cn(inputCls, 'pl-10', existingUserId && 'opacity-60 cursor-not-allowed')} />
              </div>
            </div>

            {/* Only show password fields for new users */}
            {!existingUserId && (
              <>
                <div>
                  <label htmlFor="reg_password" className="block text-sm font-medium text-gray-300 mb-1.5">Password *</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                    <input id="reg_password" name="password" type={showPw ? 'text' : 'password'} value={form.password} onChange={e => setF('password', e.target.value)}
                      placeholder="Min. 12 characters with upper, lower, number, and special" autoComplete="new-password" className={cn(inputCls, 'pl-10 pr-10')} />
                    <button type="button" onClick={() => setShowPw(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {form.password && (
                    <PasswordStrengthMeter
                      password={form.password}
                      context={{ email: form.email, firstName: form.firstName, lastName: form.lastName }}
                    />
                  )}
                </div>
                <div>
                  <label htmlFor="reg_confirm" className="block text-sm font-medium text-gray-300 mb-1.5">Confirm Password *</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                    <input id="reg_confirm" name="confirm_password" type="password" value={form.confirm} onChange={e => setF('confirm', e.target.value)}
                      placeholder="Repeat password" autoComplete="new-password" className={cn(inputCls, 'pl-10')} />
                  </div>
                </div>
              </>
            )}
          </div>

          <button type="submit" disabled={loading}
            className={cn('w-full py-3.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-lg flex items-center justify-center gap-2',
              loading && 'opacity-70 cursor-not-allowed')}>
            {loading ? (
              <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> {existingUserId ? 'Finishing setup…' : 'Creating workspace…'}</>
            ) : (
              <>{existingUserId ? 'Complete Setup' : 'Create Workspace'} <ArrowRight className="w-4 h-4" /></>
            )}
          </button>

          {!existingUserId && (
            <p className="text-xs text-gray-600 text-center">
              Already have an account?{' '}
              <button type="button" onClick={() => navigate('/login')} className="text-blue-400 hover:text-blue-300 transition-colors">
                Sign in
              </button>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
