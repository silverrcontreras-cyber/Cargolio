import { useAuth } from '../lib/auth';
import { ShieldAlert, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function TenantBlockedScreen() {
  const { tenantBlocked, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-[#0d1117] flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="bg-[#161b22] border border-red-500/20 rounded-2xl p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-5">
            <ShieldAlert className="w-8 h-8 text-red-400" />
          </div>
          <h1 className="text-xl font-bold text-white mb-2">Access Suspended</h1>
          <p className="text-sm text-white/50 leading-relaxed mb-6">
            {tenantBlocked ?? 'Your company account has been suspended. Please contact your account administrator.'}
          </p>
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              await signOut();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-sm font-medium transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
