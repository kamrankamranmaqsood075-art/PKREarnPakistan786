import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Globe, Lock, ShieldCheck } from 'lucide-react';
import type { Language, MemberDashboardData, Plan, WebsiteSettings } from './types';
import { t } from './i18n/translations';
import { apiFetch, getSupabaseClient, isSupabaseClientConfigured } from './lib/supabaseClient';
import { AdminPanel } from './components/AdminPanel';
import { MemberPanel } from './components/MemberPanel';
import { PublicPortal } from './components/PublicPortal';
import { PasswordInput } from './components/PasswordInput';
import { VipLogo } from './components/VipLogo';

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('pkr_earn_lang') : null;
    return saved === 'ur' ? 'ur' : 'en';
  });

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/admin') : false
  );
  const [referralFromUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('ref') || '').trim().toUpperCase();
  });

  const [recoveryMode, setRecoveryMode] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [publicPlans, setPublicPlans] = useState<Plan[]>([]);
  const [websiteSettings, setWebsiteSettings] = useState<WebsiteSettings | null>(null);
  const [dashboardData, setDashboardData] = useState<MemberDashboardData | null>(null);
  const [authError, setAuthError] = useState('');

  // Dedicated Admin Portal login form state
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    window.localStorage.setItem('pkr_earn_lang', lang);
  }, [lang]);

  function toggleLang() {
    setLang((prev) => (prev === 'en' ? 'ur' : 'en'));
  }

  function navigateAdmin(open: boolean) {
    setIsAdminRoute(open);
    setAuthError('');
    if (typeof window !== 'undefined') {
      const nextUrl = open ? '/admin' : '/';
      window.history.pushState({}, '', nextUrl);
    }
  }

  useEffect(() => {
    const onPop = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await apiFetch<{ plans: Plan[]; settings: WebsiteSettings | null }>(
        '/api/public/bootstrap'
      );
      setPublicPlans(res.plans || []);
      setWebsiteSettings(res.settings || null);
    } catch {
      // Static plan list remains visible if Supabase is not connected yet
    }
  }, []);

  const loadMemberSession = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb) {
      setDashboardData(null);
      setBootstrapping(false);
      return;
    }
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session?.access_token) {
        setDashboardData(null);
        setBootstrapping(false);
        return;
      }
      const dash = await apiFetch<MemberDashboardData>('/api/member/dashboard', {
        accessToken: data.session.access_token,
      });
      setDashboardData(dash);
      setAuthError('');
    } catch (err: unknown) {
      setDashboardData(null);
      if (err instanceof Error && !err.message.includes('not configured')) {
        setAuthError(err.message);
      }
    } finally {
      setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
    loadMemberSession();

    const sb = getSupabaseClient();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        loadMemberSession();
      }
      if (event === 'SIGNED_OUT') {
        setDashboardData(null);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [loadBootstrap, loadMemberSession]);

  async function handleLogout() {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    setDashboardData(null);
    navigateAdmin(false);
  }

  async function handleAdminSignIn(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    const sb = getSupabaseClient();
    if (!sb) {
      setAuthError(t(lang, 'supabaseSetupNeeded'));
      return;
    }
    setAdminLoginBusy(true);
    try {
      const { error } = await sb.auth.signInWithPassword({
        email: adminEmail.trim().toLowerCase(),
        password: adminPassword,
      });
      if (error) throw error;
      await loadMemberSession();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Admin login failed');
    } finally {
      setAdminLoginBusy(false);
    }
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center gap-4 p-6">
        <VipLogo size={54} />
        <div className="font-display text-xl font-bold text-[#252525]">{t(lang, 'brandName')}</div>
      </div>
    );
  }

  // Maintenance mode gate for non-admin members
  if (
    websiteSettings?.maintenance_mode &&
    !isAdminRoute &&
    dashboardData?.profile.role !== 'admin'
  ) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#D4AF37] rounded-3xl p-8 text-center space-y-4">
          <div className="flex justify-center">
            <VipLogo size={56} />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#252525]">{t(lang, 'brandName')}</h1>
          <p className="text-sm text-[#252525]/75">
            {lang === 'ur'
              ? 'ویب سائٹ فی الحال مینٹیننس کے لیے عارضی طور پر بند ہے۔ جلد واپسی ہوگی۔'
              : 'Scheduled maintenance is underway. Please check back shortly.'}
          </p>
          <button
            type="button"
            onClick={() => navigateAdmin(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover border border-[#B88E1E] text-[#252525] text-xs font-extrabold tracking-wide inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t(lang, 'adminPanelBtn')}</span>
          </button>
        </div>
      </div>
    );
  }

  // PRIVATE OWNER ADMIN PANEL ROUTE (/admin)
  if (isAdminRoute) {
    if (dashboardData && dashboardData.profile.role === 'admin') {
      return (
        <AdminPanel
          lang={lang}
          onToggleLang={toggleLang}
          adminProfile={dashboardData.profile}
          onBackToMember={() => navigateAdmin(false)}
          onLogout={handleLogout}
        />
      );
    }

    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col">
        <header className="bg-white border-b border-[#E8D5A3] h-16 px-4 sm:px-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateAdmin(false)}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <VipLogo size={32} />
            <span className="font-display text-lg font-bold text-[#252525]">
              {t(lang, 'brandName')}
            </span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="min-h-[40px] px-3 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{lang === 'en' ? 'اردو' : 'English'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAdmin(false)}
              className="min-h-[40px] px-3 rounded-lg border border-[#E8D5A3] text-xs font-semibold cursor-pointer"
            >
              {t(lang, 'backToSite')}
            </button>
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#D4AF37] rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <Lock className="w-6 h-6 text-[#D4AF37]" />
              <div>
                <h1 className="font-display text-2xl font-bold text-[#252525]">
                  {t(lang, 'adminLoginTitle')}
                </h1>
                <p className="text-xs text-[#252525]/65">{t(lang, 'adminTitle')}</p>
              </div>
            </div>

            {!isSupabaseClientConfigured() && (
              <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#D4AF37] text-xs text-[#252525]/80 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>{t(lang, 'supabaseSetupDesc')}</span>
              </div>
            )}

            {dashboardData && dashboardData.profile.role !== 'admin' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>{t(lang, 'adminAccessDeniedTitle')}</span>
                  </div>
                  <p>
                    {t(lang, 'adminAccessDeniedMsg')} ({dashboardData.profile.email})
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => navigateAdmin(false)}
                    className="flex-1 min-h-[44px] rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                  >
                    Return to Member Panel
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="min-h-[44px] px-4 rounded-xl border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
                  >
                    {t(lang, 'logout')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAdminSignIn} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">{t(lang, 'email')}</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="owner@gmail.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">{t(lang, 'password')}</label>
                  <PasswordInput
                    lang={lang}
                    required
                    autoComplete="current-password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full min-h-[44px] ps-3.5 pe-12 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                {authError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={adminLoginBusy}
                  className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm cursor-pointer"
                >
                  {adminLoginBusy ? '...' : t(lang, 'signInBtn')}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // AUTHENTICATED MEMBER PANEL
  if (dashboardData && !recoveryMode) {
    return (
      <MemberPanel
        lang={lang}
        onToggleLang={toggleLang}
        data={dashboardData}
        onRefresh={loadMemberSession}
        onLogout={handleLogout}
        onOpenAdmin={() => navigateAdmin(true)}
      />
    );
  }

  // PUBLIC LANDING / AUTHENTICATION PORTAL
  return (
    <PublicPortal
      lang={lang}
      onToggleLang={toggleLang}
      plans={publicPlans}
      websiteSettings={websiteSettings}
      recoveryMode={recoveryMode}
      onClearRecovery={() => setRecoveryMode(false)}
      onOpenAdminLogin={() => navigateAdmin(true)}
      onAuthSuccess={loadMemberSession}
      initialReferralCode={referralFromUrl}
    />
  );
}
