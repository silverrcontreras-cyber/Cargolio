import { useEffect, useState } from 'react';
import { Building2, Lock, Shield, Clock, Check, Monitor, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useVendorProfile } from './Layout';

type Section = 'company' | 'password' | 'security' | 'history';

const SECTIONS: { key: Section; label: string; icon: React.ElementType }[] = [
  { key: 'company', label: 'Company Profile', icon: Building2 },
  { key: 'password', label: 'Change Password', icon: Lock },
  { key: 'security', label: 'Two-Factor Auth', icon: Shield },
  { key: 'history', label: 'Login History', icon: Clock },
];

interface LoginEvent {
  id: string;
  created_at: string;
  event_type: string;
  ip: string | null;
  device_type: string | null;
}

export default function VendorAccount() {
  const { vendor, loading: vendorLoading } = useVendorProfile();
  const { profile } = useAuth();
  const [section, setSection] = useState<Section>('company');
  const [companyForm, setCompanyForm] = useState({ name: '', email: '', phone: '', company: '', address: '' });
  const [pwForm, setPwForm] = useState({ new: '', confirm: '' });
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loginEvents, setLoginEvents] = useState<LoginEvent[]>([]);
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(false);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  useEffect(() => {
    if (vendor) {
      setCompanyForm({
        name: vendor.name, email: vendor.email, phone: vendor.phone ?? '',
        company: vendor.company ?? '', address: vendor.address ?? '',
      });
    }
  }, [vendor]);

  useEffect(() => {
    async function checkMFA() {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (!error && data) {
        setMfaEnrolled(data.totp.length > 0);
      }
    }
    checkMFA();
  }, []);

  useEffect(() => {
    if (section !== 'history') return;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      const ua = navigator.userAgent;
      const deviceType = /Mobile|Android|iPhone/.test(ua) ? 'mobile' : 'desktop';
      setLoginEvents([{
        id: 'current',
        created_at: new Date((session.user as { created_at?: string }).created_at ?? Date.now()).toISOString(),
        event_type: 'logged_in',
        ip: null,
        device_type: deviceType,
      }]);
    });
  }, [section]);

  async function saveCompany() {
    if (!vendor?.id) return;
    setSaving(true);
    await supabase.from('vendor_profiles').update({
      name: companyForm.name, email: companyForm.email,
      phone: companyForm.phone || null, company: companyForm.company || null,
      address: companyForm.address || null,
    }).eq('id', vendor.id);
    setSaving(false);
    showToast('Company profile saved');
  }

  async function changePassword() {
    if (pwForm.new !== pwForm.confirm) { showToast('Passwords do not match'); return; }
    if (pwForm.new.length < 8) { showToast('Password must be at least 8 characters'); return; }
    const { error } = await supabase.auth.updateUser({ password: pwForm.new });
    if (error) { showToast(error.message); return; }
    setPwForm({ new: '', confirm: '' });
    showToast('Password changed successfully');
  }

  async function enrollMFA() {
    setMfaLoading(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Cargolio Vendor', friendlyName: 'Vendor Portal' });
      if (error) { showToast(error.message); setMfaLoading(false); return; }
      // Open the QR code URL in a new tab for the user to scan
      if (data?.totp?.uri) {
        window.open(data.totp.uri, '_blank');
        showToast('Scan the QR code with your authenticator app, then verify');
      }
    } catch {
      showToast('Could not start MFA enrollment');
    }
    setMfaLoading(false);
  }

  async function unenrollMFA() {
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp[0];
    if (!factor) return;
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setMfaEnrolled(false);
    showToast('Two-factor authentication disabled');
  }

  const inp = 'w-full bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-teal-400/50';

  function timeAgo(dateStr: string): string {
    const d = new Date(dateStr);
    const diff = Date.now() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Account</h1>
        <p className="text-sm text-white/40 mt-0.5">Manage your company profile, security, and login history</p>
      </div>

      <div className="flex gap-6">
        {/* Section sidebar */}
        <div className="w-52 shrink-0 space-y-0.5">
          {SECTIONS.map(s => {
            const Icon = s.icon;
            return (
              <button key={s.key} onClick={() => setSection(s.key)}
                className={cn('w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                  section === s.key ? 'bg-teal-500/15 text-teal-400' : 'text-white/60 hover:bg-white/5 hover:text-white')}>
                <Icon className="w-4 h-4 shrink-0" /> {s.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">

            {section === 'company' && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-white">Company Information</h2>
                {vendorLoading ? <p className="text-sm text-white/40">Loading…</p> : (
                  <>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Company Name</label>
                        <input value={companyForm.company} onChange={e => setCompanyForm(f => ({ ...f, company: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Contact Name</label>
                        <input value={companyForm.name} onChange={e => setCompanyForm(f => ({ ...f, name: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Email</label>
                        <input value={companyForm.email} onChange={e => setCompanyForm(f => ({ ...f, email: e.target.value }))} className={inp} />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Phone</label>
                        <input value={companyForm.phone} onChange={e => setCompanyForm(f => ({ ...f, phone: e.target.value }))} className={inp} />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Address</label>
                      <input value={companyForm.address} onChange={e => setCompanyForm(f => ({ ...f, address: e.target.value }))} className={inp} />
                    </div>
                    <button onClick={saveCompany} disabled={saving}
                      className="flex items-center gap-2 px-5 py-2 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 disabled:opacity-50 transition-colors">
                      {saving ? <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save Changes
                    </button>
                  </>
                )}
              </div>
            )}

            {section === 'password' && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-white">Change Password</h2>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">New Password</label>
                  <input type="password" value={pwForm.new} onChange={e => setPwForm(f => ({ ...f, new: e.target.value }))} className={inp} placeholder="Enter new password" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Confirm Password</label>
                  <input type="password" value={pwForm.confirm} onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))} className={inp} placeholder="Confirm new password" />
                </div>
                <button onClick={changePassword}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 transition-colors">
                  <Check className="w-3.5 h-3.5" /> Update Password
                </button>
              </div>
            )}

            {section === 'security' && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-white">Two-Factor Authentication</h2>
                <div className={cn('flex items-center gap-3 p-4 rounded-xl border', mfaEnrolled ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-white/[0.02] border-white/10')}>
                  <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center', mfaEnrolled ? 'bg-emerald-500/10' : 'bg-white/5')}>
                    <Shield className={cn('w-5 h-5', mfaEnrolled ? 'text-emerald-400' : 'text-white/40')} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-white">{mfaEnrolled ? '2FA is enabled' : '2FA is not enabled'}</p>
                    <p className="text-xs text-white/40 mt-0.5">{mfaEnrolled ? 'Your account is protected with an authenticator app' : 'Add an extra layer of security with an authenticator app'}</p>
                  </div>
                  {mfaEnrolled ? (
                    <button onClick={unenrollMFA} className="px-4 py-2 rounded-lg bg-red-500/10 text-red-400 text-sm font-semibold hover:bg-red-500/20 transition-colors">Disable</button>
                  ) : (
                    <button onClick={enrollMFA} disabled={mfaLoading}
                      className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 disabled:opacity-50 transition-colors">
                      {mfaLoading ? 'Starting…' : 'Enable 2FA'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {section === 'history' && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-white">Login History</h2>
                {loginEvents.length === 0 ? (
                  <div className="text-center py-8">
                    <Clock className="w-8 h-8 text-white/15 mx-auto mb-2" />
                    <p className="text-sm text-white/40">No recent login events</p>
                    <p className="text-xs text-white/30 mt-1">Your login activity will appear here</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {loginEvents.map(e => (
                      <div key={e.id} className="flex items-center gap-3 bg-white/[0.02] border border-white/10 rounded-lg p-3">
                        <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                          {e.device_type === 'mobile' ? <Smartphone className="w-4 h-4 text-white/40" /> : <Monitor className="w-4 h-4 text-white/40" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white capitalize">{e.event_type.replace(/_/g, ' ')}</p>
                          <p className="text-xs text-white/40">{e.ip ?? 'Unknown IP'}</p>
                        </div>
                        <span className="text-xs text-white/30 shrink-0">{timeAgo(e.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {profile?.email && (
            <p className="text-xs text-white/30 mt-4 text-center">Signed in as {profile.email}</p>
          )}
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 bg-[#131617] border border-teal-500/30 rounded-xl px-4 py-3 shadow-2xl z-50 flex items-center gap-2 text-sm text-white animate-[dropdownIn_0.15s_ease-out]">
          <Check className="w-4 h-4 text-emerald-400" /> {toast}
        </div>
      )}
    </div>
  );
}
