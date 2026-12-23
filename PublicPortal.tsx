import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import type { Language, Plan, WebsiteSettings } from '../types';
import { STATIC_FALLBACK_PLANS, t } from '../i18n/translations';
import { formatPkr } from '../lib/format';
import { apiFetch, getSupabaseClient, isSupabaseClientConfigured } from '../lib/supabaseClient';
import { PasswordInput } from './PasswordInput';
import { PromoTicker } from './PromoTicker';
import { VipLogo } from './VipLogo';

interface PublicPortalProps {
  lang: Language;
  onToggleLang: () => void;
  plans: Plan[];
  websiteSettings: WebsiteSettings | null;
  recoveryMode: boolean;
  onClearRecovery: () => void;
  onOpenAdminLogin: () => void;
  onAuthSuccess: () => void;
  initialReferralCode?: string;
}

export function PublicPortal({
  lang,
  onToggleLang,
  plans,
  websiteSettings,
  recoveryMode,
  onClearRecovery,
  onOpenAdminLogin,
  onAuthSuccess,
  initialReferralCode = '',
}: PublicPortalProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>(
    initialReferralCode ? 'register' : 'login'
  );

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);

  // Forgot / Reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (initialReferralCode) {
      setReferralCode(initialReferralCode);
      setAuthTab('register');
    }
  }, [initialReferralCode]);

  const sbConfigured = isSupabaseClientConfigured();
  const displayPlans = plans.length > 0 ? plans : STATIC_FALLBACK_PLANS;

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMsg(t(lang, 'supabaseSetupNeeded'));
      return;
    }
    setLoading(true);
    try {
      const { error } = await sb.auth.signInWithPassword({
        email: loginEmail.trim().toLowerCase(),
        password: loginPassword,
      });
      if (error) throw error;
      onAuthSuccess();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!sbConfigured) {
      setErrorMsg(t(lang, 'supabaseSetupNeeded'));
      return;
    }
    if (regPassword !== confirmPassword) {
      setErrorMsg(lang === 'ur' ? 'پاس ورڈ اور تصدیقی پاس ورڈ ایک جیسے نہیں ہیں۔' : 'Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: {
          fullName,
          email: regEmail,
          mobileNumber,
          password: regPassword,
          confirmPassword,
          referralCode,
        },
      });
      // Immediately sign in with real Supabase Auth
      const sb = getSupabaseClient();
      if (sb) {
        const { error: signInErr } = await sb.auth.signInWithPassword({
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
        });
        if (!signInErr) {
          onAuthSuccess();
          return;
        }
      }
      setSuccessMsg(
        lang === 'ur'
          ? 'رجسٹریشن کامیاب! اب اپنے ای میل اور پاس ورڈ سے لاگ ان کریں۔'
          : 'Registration successful! Please sign in with your email and password.'
      );
      setAuthTab('login');
      setLoginEmail(regEmail.trim().toLowerCase());
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMsg(t(lang, 'supabaseSetupNeeded'));
      return;
    }
    setLoading(true);
    try {
      const { error } = await sb.auth.resetPasswordForEmail(forgotEmail.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/?reset=1`,
      });
      if (error) throw error;
      setSuccessMsg(
        lang === 'ur'
          ? 'پاس ورڈ ری سیٹ لنک آپ کے ای میل پر بھیج دیا گیا ہے۔'
          : 'Password reset link has been sent to your email address.'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateRecoveredPassword(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (newPassword.length < 6 || newPassword !== confirmNewPassword) {
      setErrorMsg(
        lang === 'ur'
          ? 'کم از کم 6 حروف کا مماثل نیا پاس ورڈ درج کریں۔'
          : 'Enter a matching new password of at least 6 characters.'
      );
      return;
    }
    const sb = getSupabaseClient();
    if (!sb) return;
    setLoading(true);
    try {
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setSuccessMsg(
        lang === 'ur' ? 'پاس ورڈ کامیابی سے تبدیل ہو گیا!' : 'Password updated successfully!'
      );
      onClearRecovery();
      onAuthSuccess();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setLoading(false);
    }
  }

  function scrollToAuth(tab: 'login' | 'register') {
    setAuthTab(tab);
    document.getElementById('auth-section')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#252525]">
      {/* Top Bar with Prominent Golden ADMIN PANEL Control */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E8D5A3]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-6">
          <a href="/" className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <VipLogo size={32} />
            <span className="font-display text-base sm:text-xl font-bold tracking-tight text-[#252525]">
              {t(lang, 'brandName')}
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#252525]/80">
            <a href="#plans" className="hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0">
              {t(lang, 'navPlans')}
            </a>
            <a href="#how-it-works" className="hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0">
              {t(lang, 'navHowItWorks')}
            </a>
            <a href="#payments" className="hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0">
              {t(lang, 'navPayments')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold text-[#252525] hover:border-[#D4AF37] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{lang === 'en' ? 'اردو' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="hidden sm:inline-flex min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4AF37] bg-white hover:bg-[#FAF9F6] text-[#252525] text-xs sm:text-sm font-semibold items-center justify-center transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'memberLogin')}
            </button>
            <span aria-hidden="true" className="hidden sm:inline-block h-6 w-px bg-[#E8D5A3] mx-0.5" />
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="min-h-[42px] px-3 sm:px-4 py-2 rounded-xl vip-gold-gradient vip-gold-gradient-hover border border-[#B88E1E] text-[#252525] text-[11px] sm:text-xs font-extrabold tracking-wide shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'adminPanelBtn')}</span>
            </button>
          </div>
        </div>

        {/* Mobile Quick Action Row (keeps Member Login + section links cleanly below top Admin Bar on narrow Android screens) */}
        <div className="sm:hidden border-t border-[#E8D5A3]/60 bg-[#FAF9F6] px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 font-medium text-[#252525]/80">
            <a href="#plans" className="hover:text-[#B88E1E] whitespace-nowrap">
              {t(lang, 'navPlans')}
            </a>
            <a href="#how-it-works" className="hover:text-[#B88E1E] whitespace-nowrap">
              {t(lang, 'navHowItWorks')}
            </a>
            <a href="#payments" className="hover:text-[#B88E1E] whitespace-nowrap">
              {t(lang, 'navPayments')}
            </a>
          </div>
          <button
            type="button"
            onClick={() => scrollToAuth('login')}
            className="min-h-[34px] px-3 rounded-lg border border-[#D4AF37] bg-white text-[#252525] font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t(lang, 'memberLogin')}
          </button>
        </div>
      </header>

      {/* VIP Bilingual Scrolling Promotional Ticker */}
      <PromoTicker lang={lang} settings={websiteSettings} />

      {/* Supabase Live Configuration Notice (Honest status when keys aren't set yet) */}
      {!sbConfigured && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
          <div className="bg-white border border-[#D4AF37] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-6 h-6 text-[#D4AF37] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#252525]">{t(lang, 'supabaseSetupNeeded')}</h2>
                <p className="text-xs sm:text-sm text-[#252525]/75 mt-1">{t(lang, 'supabaseSetupDesc')}</p>
              </div>
            </div>
            <span className="text-xs font-mono-num text-[#252525]/70 whitespace-nowrap shrink-0">
              supabase/schema.sql
            </span>
          </div>
        </div>
      )}

      {/* Hero + Authentication Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Hero Column */}
          <div className="lg:col-span-7 bg-white border border-[#E8D5A3] rounded-3xl p-6 sm:p-10 flex flex-col justify-between overflow-hidden relative">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-8 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E1E]">
                  <Crown className="w-4 h-4 text-[#D4AF37]" />
                  <span>{t(lang, 'brandName')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t(lang, 'tagline')}</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-[#252525] leading-tight text-balance">
                  {t(lang, 'heroTitle')}
                </h1>
                <p className="text-sm sm:text-base text-[#252525]/75 leading-relaxed max-w-xl">
                  {t(lang, 'heroSubtitle')}
                </p>
              </div>
              <div className="md:col-span-4 flex justify-center">
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden border border-[#E8D5A3] bg-[#FAF9F6] shrink-0">
                  <img
                    src="/src/assets/images/vip_crown_shield_1797843688174.jpg"
                    alt="PKR Earn Pakistan Crown and Shield"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-[#E8D5A3]/70 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                <div className="text-xs text-[#252525]/65">
                  {lang === 'ur' ? 'ادائیگی کے طریقے' : 'Local Payment Rails'}
                </div>
                <div className="text-sm font-bold text-[#252525] mt-1">Easypaisa · JazzCash · Bank</div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                <div className="text-xs text-[#252525]/65">
                  {lang === 'ur' ? 'روزانہ انعام کا نظام' : 'Automated Daily Reward'}
                </div>
                <div className="text-sm font-bold text-[#252525] mt-1 font-mono-num">
                  {lang === 'ur' ? '1 اشتہار / دن · 15 دن' : '1 Ad / Day · 15 Days'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                <div className="text-xs text-[#252525]/65">
                  {lang === 'ur' ? 'ودڈرال کی حد' : 'Withdrawal Limits'}
                </div>
                <div className="text-sm font-bold text-[#252525] mt-1 font-mono-num">Rs 20 – Rs 10,000</div>
              </div>
            </div>
          </div>

          {/* Right Auth Column */}
          <div
            id="auth-section"
            className="lg:col-span-5 bg-white border border-[#E8D5A3] rounded-3xl p-6 sm:p-8 flex flex-col justify-between"
          >
            {recoveryMode ? (
              <div>
                <div className="flex items-center gap-2.5 mb-4">
                  <KeyRound className="w-5 h-5 text-[#D4AF37]" />
                  <h2 className="font-display text-2xl font-bold text-[#252525]">
                    {t(lang, 'resetNewPasswordTitle')}
                  </h2>
                </div>
                <form onSubmit={handleUpdateRecoveredPassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                      {t(lang, 'password')}
                    </label>
                    <PasswordInput
                      lang={lang}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                      {t(lang, 'confirmPassword')}
                    </label>
                    <PasswordInput
                      lang={lang}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                    />
                  </div>
                  {errorMsg && <p className="text-xs text-red-600 font-medium">{errorMsg}</p>}
                  {successMsg && <p className="text-xs text-emerald-700 font-medium">{successMsg}</p>}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? '...' : t(lang, 'updatePasswordBtn')}
                  </button>
                </form>
              </div>
            ) : (
              <div>
                {/* Segmented Tabs */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3] mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      authTab === 'login'
                        ? 'vip-gold-gradient text-[#252525] shadow-sm'
                        : 'text-[#252525]/70 hover:text-[#252525]'
                    }`}
                  >
                    {t(lang, 'memberLogin')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      authTab === 'register'
                        ? 'vip-gold-gradient text-[#252525] shadow-sm'
                        : 'text-[#252525]/70 hover:text-[#252525]'
                    }`}
                  >
                    {t(lang, 'createAccount')}
                  </button>
                </div>

                {authTab === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <h2 className="font-display text-2xl font-bold text-[#252525]">
                      {t(lang, 'loginTitle')}
                    </h2>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                        {t(lang, 'email')}
                      </label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                        {t(lang, 'password')}
                      </label>
                      <PasswordInput
                        lang={lang}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('forgot');
                          setErrorMsg('');
                          setSuccessMsg('');
                        }}
                        className="text-[#B88E1E] hover:underline font-medium cursor-pointer"
                      >
                        {t(lang, 'forgotLink')}
                      </button>
                      <button
                        type="button"
                        onClick={onOpenAdminLogin}
                        className="text-[#252525]/70 hover:text-[#D4AF37] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t(lang, 'navAdminPortal')}</span>
                      </button>
                    </div>

                    {errorMsg && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                        {errorMsg}
                      </div>
                    )}
                    {successMsg && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                        {successMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
                    >
                      <span>{loading ? '...' : t(lang, 'signInBtn')}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {authTab === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-3">
                    <h2 className="font-display text-2xl font-bold text-[#252525]">
                      {t(lang, 'registerTitle')}
                    </h2>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                        {t(lang, 'fullName')}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                          {t(lang, 'email')}
                        </label>
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="name@gmail.com"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                          {t(lang, 'mobileNumber')}
                        </label>
                        <input
                          type="tel"
                          required
                          value={mobileNumber}
                          onChange={(e) => setMobileNumber(e.target.value)}
                          placeholder="03001234567"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm font-mono-num focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                          {t(lang, 'password')}
                        </label>
                        <PasswordInput
                          lang={lang}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          className="w-full min-h-[44px] ps-3.5 pe-12 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                          {t(lang, 'confirmPassword')}
                        </label>
                        <PasswordInput
                          lang={lang}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full min-h-[44px] ps-3.5 pe-12 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1">
                        {t(lang, 'referralCodeOpt')}
                      </label>
                      <input
                        type="text"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        placeholder="PKR..."
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm font-mono-num focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>

                    {errorMsg && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? '...' : t(lang, 'registerBtn')}
                    </button>
                  </form>
                )}

                {authTab === 'forgot' && (
                  <form onSubmit={handleForgot} className="space-y-4">
                    <h2 className="font-display text-2xl font-bold text-[#252525]">
                      {t(lang, 'forgotTitle')}
                    </h2>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                        {t(lang, 'email')}
                      </label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    {errorMsg && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                        {errorMsg}
                      </div>
                    )}
                    {successMsg && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                        {successMsg}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? '...' : t(lang, 'sendResetBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthTab('login')}
                      className="w-full text-xs font-semibold text-[#B88E1E] hover:underline cursor-pointer"
                    >
                      {t(lang, 'backToLogin')}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Seven VIP PKR Plans Overview */}
      <section id="plans" className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="mb-8">
          <h2 className="font-display text-3xl font-bold text-[#252525]">{t(lang, 'plansTitle')}</h2>
          <p className="text-sm text-[#252525]/70 mt-1">{t(lang, 'plansSubtitle')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {displayPlans.map((plan) => (
            <div
              key={plan.id}
              className="bg-white border border-[#E8D5A3] rounded-2xl p-5 flex flex-col justify-between hover:border-[#D4AF37] transition-colors"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-[#B88E1E] font-semibold">
                  <span>{lang === 'ur' ? plan.name_ur : plan.name}</span>
                  <span>
                    {plan.duration_days} {t(lang, 'daysLabel')}
                  </span>
                </div>
                <div className="mt-2 font-mono-num text-2xl font-bold text-[#252525]">
                  {formatPkr(plan.price)}
                </div>
                <div className="mt-4 pt-4 border-t border-[#E8D5A3]/60 space-y-2 text-xs text-[#252525]/80">
                  <div className="flex justify-between">
                    <span>{t(lang, 'dailyAds')}</span>
                    <span className="font-mono-num font-semibold">{plan.daily_ads} / day</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t(lang, 'rewardPerAd')}</span>
                    <span className="font-mono-num font-semibold text-[#B88E1E]">
                      {formatPkr(plan.reward_per_ad)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t(lang, 'totalScheduledReward')}</span>
                    <span className="font-mono-num font-bold text-[#252525]">
                      {formatPkr(plan.total_scheduled_reward)}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToAuth('register')}
                className="mt-5 w-full min-h-[44px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm transition-all cursor-pointer"
              >
                {t(lang, 'buyNow')}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works & Payment Rails */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 rounded-3xl overflow-hidden border border-[#E8D5A3] bg-white">
            <img
              src="/src/assets/images/vip_white_gold_banner_1797843690390.jpg"
              alt="VIP White and Gold Executive Banking"
              referrerPolicy="no-referrer"
              className="w-full h-full min-h-[240px] object-cover"
            />
          </div>
          <div id="payments" className="lg:col-span-7 bg-white border border-[#E8D5A3] rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#252525]">
                {lang === 'ur' ? 'مکمل خودکار نظام کیسے کام کرتا ہے' : 'How the Live Platform Works'}
              </h2>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                  <Wallet className="w-5 h-5 text-[#D4AF37] mb-2" />
                  <h3 className="text-sm font-bold text-[#252525]">
                    {lang === 'ur' ? '1. تصدیق شدہ ڈپازٹ' : '1. Verified PKR Deposit'}
                  </h3>
                  <p className="text-xs text-[#252525]/70 mt-1">
                    {lang === 'ur'
                      ? 'ایزی پیسہ، جاز کیش یا بینک ٹرانسفر سے رقم جمع کروائیں اور رسید اپ لوڈ کریں۔'
                      : 'Submit your Easypaisa, JazzCash, or Bank Transfer receipt for owner verification.'}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                  <Crown className="w-5 h-5 text-[#D4AF37] mb-2" />
                  <h3 className="text-sm font-bold text-[#252525]">
                    {lang === 'ur' ? '2. پلان فعال کریں' : '2. Activate a 15-Day Plan'}
                  </h3>
                  <p className="text-xs text-[#252525]/70 mt-1">
                    {lang === 'ur'
                      ? 'اپنے ڈپازٹ بیلنس سے Rs 200 سے Rs 10,000 تک کوئی بھی پلان خریدیں۔'
                      : 'Choose any plan from Rs 200 to Rs 10,000 directly from your Deposit Balance.'}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                  <CheckCircle2 className="w-5 h-5 text-[#D4AF37] mb-2" />
                  <h3 className="text-sm font-bold text-[#252525]">
                    {lang === 'ur' ? '3. روزانہ اشتہار اور Claim Now' : '3. Daily Ad & Automatic Claim'}
                  </h3>
                  <p className="text-xs text-[#252525]/70 mt-1">
                    {lang === 'ur'
                      ? 'مقررہ وقت تک روزانہ 1 اشتہار دیکھیں اور Claim Now پر کلک کرتے ہی انعام حاصل کریں۔'
                      : 'Watch 1 daily ad for the required timer and click Claim Now for instant automatic credit.'}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E8D5A3]/70">
                  <Smartphone className="w-5 h-5 text-[#D4AF37] mb-2" />
                  <h3 className="text-sm font-bold text-[#252525]">
                    {lang === 'ur' ? '4. تیز ودڈرال' : '4. Saved Payout Withdrawals'}
                  </h3>
                  <p className="text-xs text-[#252525]/70 mt-1">
                    {lang === 'ur'
                      ? 'اپنے انعام بیلنس سے Rs 20 سے Rs 10,000 تک اپنے محفوظ شدہ اکاؤنٹ میں نکلوائیں۔'
                      : 'Withdraw Rs 20 to Rs 10,000 from your Reward Balance using saved payout details.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E8D5A3] bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#252525]/70">
          <div className="flex items-center gap-2">
            <VipLogo size={24} />
            <span className="font-semibold text-[#252525]">{t(lang, 'brandName')}</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#plans" className="hover:text-[#D4AF37]">
              {t(lang, 'navPlans')}
            </a>
            <button type="button" onClick={onOpenAdminLogin} className="hover:text-[#D4AF37] cursor-pointer">
              {t(lang, 'navAdminPortal')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
