import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Globe,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Play,
  RefreshCw,
  Share2,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { Language, MemberDashboardData, PaymentMethod, Plan } from '../types';
import { t } from '../i18n/translations';
import {
  fileToBase64,
  formatDate,
  formatDateTime,
  formatPkr,
  getRemainingDays,
  getSafeHttpUrl,
} from '../lib/format';
import { apiFetch } from '../lib/supabaseClient';
import { PromoTicker } from './PromoTicker';
import { QrCodeDisplay, VipLogo } from './VipLogo';

type MemberTab =
  | 'dashboard'
  | 'deposit'
  | 'withdraw'
  | 'plans'
  | 'deposit_history'
  | 'withdrawal_history'
  | 'referrals'
  | 'support';

interface MemberPanelProps {
  lang: Language;
  onToggleLang: () => void;
  data: MemberDashboardData;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenAdmin?: () => void;
}

export function MemberPanel({
  lang,
  onToggleLang,
  data,
  onRefresh,
  onLogout,
  onOpenAdmin,
}: MemberPanelProps) {
  const [activeTab, setActiveTab] = useState<MemberTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Ad Watching State
  const [selectedAdId, setSelectedAdId] = useState<string>(data.advertisements[0]?.id || '');
  const [adWatchSession, setAdWatchSession] = useState<{
    adId: string;
    viewToken: string;
    durationSeconds: number;
    unlockAt: number;
    secondsLeft: number;
    rewardPerAd: number;
  } | null>(null);
  const [claimingAd, setClaimingAd] = useState(false);
  const [justClaimedAmount, setJustClaimedAmount] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  // Plans Purchase State
  const [buyingPlanId, setBuyingPlanId] = useState<number | null>(null);
  const [insufficientPlan, setInsufficientPlan] = useState<Plan | null>(null);

  // Deposit State
  const [depMethod, setDepMethod] = useState<PaymentMethod>('easypaisa');
  const [depAmount, setDepAmount] = useState('');
  const [depDetailsRevealed, setDepDetailsRevealed] = useState(false);
  const [depTxId, setDepTxId] = useState('');
  const [depReceiptUrl, setDepReceiptUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submittingDeposit, setSubmittingDeposit] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Withdrawal State
  const [wdAmount, setWdAmount] = useState('');
  const [wdMethod, setWdMethod] = useState<PaymentMethod>(
    data.profile.saved_withdraw_method || 'easypaisa'
  );
  const [wdHolderName, setWdHolderName] = useState(
    data.profile.saved_withdraw_name || data.profile.full_name || ''
  );
  const [wdMobile, setWdMobile] = useState(
    data.profile.saved_withdraw_mobile || data.profile.mobile_number || ''
  );
  const [wdSaveDetails, setWdSaveDetails] = useState(true);
  const [editingSavedWd, setEditingSavedWd] = useState(false);
  const [savingWdDetails, setSavingWdDetails] = useState(false);
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);

  // Referral Copy State
  const [copiedRef, setCopiedRef] = useState(false);

  // Support State
  const [supCategory, setSupCategory] = useState<
    'deposit' | 'withdrawal' | 'plan' | 'advertisement' | 'referral' | 'account' | 'other'
  >('deposit');
  const [supSubject, setSupSubject] = useState('');
  const [supMessage, setSupMessage] = useState('');
  const [supScreenshotUrl, setSupScreenshotUrl] = useState('');
  const [uploadingSupportImg, setUploadingSupportImg] = useState(false);
  const [submittingSupport, setSubmittingSupport] = useState(false);

  useEffect(() => {
    setWdMethod(data.profile.saved_withdraw_method || 'easypaisa');
    setWdHolderName(data.profile.saved_withdraw_name || data.profile.full_name || '');
    setWdMobile(data.profile.saved_withdraw_mobile || data.profile.mobile_number || '');
  }, [
    data.profile.id,
    data.profile.saved_withdraw_method,
    data.profile.saved_withdraw_name,
    data.profile.saved_withdraw_mobile,
    data.profile.full_name,
    data.profile.mobile_number,
  ]);

  useEffect(() => {
    if (!selectedAdId && data.advertisements.length > 0) {
      setSelectedAdId(data.advertisements[0].id);
    }
  }, [data.advertisements, selectedAdId]);

  useEffect(() => {
    if (!adWatchSession || adWatchSession.secondsLeft <= 0) return;
    timerRef.current = window.setTimeout(() => {
      const remaining = Math.max(0, Math.ceil((adWatchSession.unlockAt - Date.now()) / 1000));
      setAdWatchSession((prev) => (prev ? { ...prev, secondsLeft: remaining } : null));
    }, 250);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [adWatchSession]);

  function notify(type: 'ok' | 'err', msg: string) {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 5500);
  }

  async function triggerRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  const navItems: Array<{ id: MemberTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(lang, 'mDashboard'), icon: LayoutDashboard },
    { id: 'deposit', label: t(lang, 'mDeposit'), icon: ArrowDownToLine },
    { id: 'withdraw', label: t(lang, 'mWithdraw'), icon: ArrowUpFromLine },
    { id: 'plans', label: t(lang, 'mPlans'), icon: Crown },
    { id: 'deposit_history', label: t(lang, 'mDepositHistory'), icon: History },
    { id: 'withdrawal_history', label: t(lang, 'mWithdrawHistory'), icon: Wallet },
    { id: 'referrals', label: t(lang, 'mReferrals'), icon: Users },
    { id: 'support', label: t(lang, 'mSupport'), icon: LifeBuoy },
  ];

  const remainingDays = getRemainingDays(data.activePlan?.expires_at);
  const hasActivePendingWithdrawal = data.withdrawals.some((w) => w.status === 'pending');

  const referralLink = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?ref=${data.profile.referral_code}`;
  }, [data.profile.referral_code]);

  const totalCommissionReceived = useMemo(
    () => data.commissions.reduce((sum, c) => sum + Number(c.commission_amount || 0), 0),
    [data.commissions]
  );

  function openSupportForReferralSalary() {
    setSupCategory('referral');
    setSupSubject(
      lang === 'ur'
        ? '15 روزہ ریفرل سیلری کی تصدیق (10/10 اہل ریفرلز مکمل)'
        : '15-Day Referral Salary Verification (10/10 Qualifying Referrals Completed)'
    );
    setSupMessage(
      lang === 'ur'
        ? `میں نے اپنے پلان (${data.referralSalary?.planName || ''}) کے تحت 10/10 اہل ممبرز مکمل کر لیے ہیں۔ براہِ کرم تصدیق کر کے الگ 15 روزہ سیلری جاری فرمائیں۔`
        : `I have completed 10/10 qualifying referrals under my ${data.referralSalary?.planName || 'active'} plan. Please verify my referrals and process my separate 15-day referral salary.`
    );
    setActiveTab('support');
  }

  // Handlers
  async function handleStartAd() {
    const ad = data.advertisements.find((a) => a.id === selectedAdId) || data.advertisements[0];
    if (!ad) {
      notify('err', lang === 'ur' ? 'فی الحال کوئی فعال اشتہار دستیاب نہیں ہے۔' : 'No active advertisement available right now.');
      return;
    }
    try {
      const res = await apiFetch<{
        viewToken: string;
        durationSeconds: number;
        rewardPerAd: number;
      }>('/api/member/ads/start', {
        method: 'POST',
        body: { advertisementId: ad.id },
      });
      const unlockAt = Date.now() + res.durationSeconds * 1000 + 350;
      setAdWatchSession({
        adId: ad.id,
        viewToken: res.viewToken,
        durationSeconds: res.durationSeconds,
        unlockAt,
        secondsLeft: res.durationSeconds,
        rewardPerAd: res.rewardPerAd,
      });
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Unable to start advertisement');
    }
  }

  async function handleClaimAd() {
    if (!adWatchSession || adWatchSession.secondsLeft > 0 || claimingAd) return;
    if (Date.now() < adWatchSession.unlockAt) {
      const rem = Math.ceil((adWatchSession.unlockAt - Date.now()) / 1000);
      setAdWatchSession((prev) => (prev ? { ...prev, secondsLeft: Math.max(1, rem) } : null));
      return;
    }
    setClaimingAd(true);
    try {
      const res = await apiFetch<{ result: { reward_amount: number } }>('/api/member/ads/claim', {
        method: 'POST',
        body: {
          advertisementId: adWatchSession.adId,
          viewToken: adWatchSession.viewToken,
        },
      });
      setAdWatchSession(null);
      setJustClaimedAmount(Number(res.result.reward_amount));
      await onRefresh();
      notify(
        'ok',
        lang === 'ur'
          ? `مبارک! ${formatPkr(res.result.reward_amount)} خودکار طور پر آپ کے والیٹ بیلنس میں شامل ہو گئے۔`
          : `Reward credited automatically: ${formatPkr(res.result.reward_amount)} added to your Wallet Balance!`
      );
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to claim advertisement reward');
    } finally {
      setClaimingAd(false);
    }
  }

  async function handleBuyPlan(plan: Plan) {
    if (buyingPlanId !== null) return;
    setInsufficientPlan(null);
    setBuyingPlanId(plan.id);
    try {
      await apiFetch('/api/member/plans/purchase', {
        method: 'POST',
        body: { planId: plan.id },
      });
      await onRefresh();
      notify(
        'ok',
        lang === 'ur'
          ? `${plan.name_ur} کامیابی سے فعال ہو گیا!`
          : `${plan.name} activated successfully! Your daily advertisement is now unlocked.`
      );
      setActiveTab('dashboard');
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      if (e.code === 'INSUFFICIENT_DEPOSIT_BALANCE') {
        setInsufficientPlan(plan);
        notify(
          'err',
          lang === 'ur'
            ? 'آپ کا ڈپازٹ بیلنس ناکافی ہے۔ براہِ کرم پہلے ڈپازٹ کریں۔'
            : 'Insufficient Deposit Balance. Please deposit funds to activate this plan.'
        );
      } else {
        notify('err', e.message || 'Plan purchase failed');
      }
    } finally {
      setBuyingPlanId(null);
    }
  }

  async function handleFileUpload(
    e: ChangeEvent<HTMLInputElement>,
    folder: 'receipts' | 'support',
    onUploaded: (url: string) => void,
    setBusy: (b: boolean) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const payload = await fileToBase64(file);
      const res = await apiFetch<{ url: string }>('/api/member/upload', {
        method: 'POST',
        body: { ...payload, folder },
      });
      onUploaded(res.url);
      notify('ok', lang === 'ur' ? 'تصویر کامیابی سے اپ لوڈ ہو گئی۔' : 'Image uploaded successfully.');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleSubmitDeposit(e: FormEvent) {
    e.preventDefault();
    if (submittingDeposit) return;
    if (!isMethodConfigured) {
      notify(
        'err',
        lang === 'ur'
          ? 'یہ ادائیگی کا طریقہ ابھی ایڈمن کی جانب سے سیٹ اپ نہیں کیا گیا۔'
          : 'Selected payment method is not configured by the Admin yet.'
      );
      return;
    }
    const numericAmt = Number(depAmount.replace(/,/g, ''));
    if (!Number.isFinite(numericAmt) || numericAmt < 100) {
      notify('err', lang === 'ur' ? 'کم از کم 100 روپے ڈپازٹ درج کریں۔' : 'Enter a valid deposit amount (minimum Rs 100).');
      return;
    }
    if (!depReceiptUrl) {
      notify('err', lang === 'ur' ? 'براہِ کرم ادائیگی کی رسید اپ لوڈ کریں۔' : 'Please upload your payment receipt screenshot.');
      return;
    }
    setSubmittingDeposit(true);
    try {
      await apiFetch('/api/member/deposits', {
        method: 'POST',
        body: {
          method: depMethod,
          amount: numericAmt,
          transactionId: depTxId,
          receiptUrl: depReceiptUrl,
        },
      });
      setDepAmount('');
      setDepTxId('');
      setDepReceiptUrl('');
      setDepDetailsRevealed(false);
      await onRefresh();
      notify(
        'ok',
        lang === 'ur'
          ? 'ڈپازٹ درخواست جمع ہو گئی! ایڈمن کی تصدیق کے بعد بیلنس شامل ہو جائے گا۔'
          : 'Deposit request submitted! Your balance will be credited once approved by Admin.'
      );
      setActiveTab('deposit_history');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Deposit submission failed');
    } finally {
      setSubmittingDeposit(false);
    }
  }

  async function handleSaveWithdrawDetailsOnly(e: FormEvent) {
    e.preventDefault();
    setSavingWdDetails(true);
    try {
      await apiFetch('/api/member/withdrawal-details', {
        method: 'PUT',
        body: {
          accountHolderName: wdHolderName,
          mobileNumber: wdMobile,
          method: wdMethod,
        },
      });
      await onRefresh();
      setEditingSavedWd(false);
      notify(
        'ok',
        lang === 'ur' ? 'ودڈرال کی تفصیلات محفوظ ہو گئیں۔' : 'Withdrawal account details updated and saved.'
      );
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to save details');
    } finally {
      setSavingWdDetails(false);
    }
  }

  async function handleSubmitWithdrawal(e: FormEvent) {
    e.preventDefault();
    if (submittingWithdrawal) return;
    const numericAmt = Number(wdAmount.replace(/,/g, ''));
    if (!Number.isFinite(numericAmt) || numericAmt < minWithdrawal || numericAmt > maxWithdrawal) {
      notify(
        'err',
        lang === 'ur'
          ? `رقم ${minWithdrawal} سے ${maxWithdrawal.toLocaleString()} روپے کے درمیان ہونی چاہیے۔`
          : `Withdrawal amount must be between Rs ${minWithdrawal} and Rs ${maxWithdrawal.toLocaleString()}.`
      );
      return;
    }
    setSubmittingWithdrawal(true);
    try {
      await apiFetch('/api/member/withdrawals', {
        method: 'POST',
        body: {
          amount: numericAmt,
          method: wdMethod,
          accountHolderName: wdHolderName,
          mobileNumber: wdMobile,
          saveDetails: wdSaveDetails,
        },
      });
      setWdAmount('');
      await onRefresh();
      notify(
        'ok',
        lang === 'ur'
          ? 'ودڈرال درخواست کامیابی سے جمع ہو گئی اور رقم محفوظ کر لی گئی ہے۔'
          : 'Withdrawal request submitted and funds securely held for processing.'
      );
      setActiveTab('withdrawal_history');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Withdrawal failed');
    } finally {
      setSubmittingWithdrawal(false);
    }
  }

  async function handleSubmitSupport(e: FormEvent) {
    e.preventDefault();
    if (submittingSupport) return;
    setSubmittingSupport(true);
    try {
      await apiFetch('/api/member/support', {
        method: 'POST',
        body: {
          category: supCategory,
          subject: supSubject,
          message: supMessage,
          screenshotUrl: supScreenshotUrl || null,
        },
      });
      setSupSubject('');
      setSupMessage('');
      setSupScreenshotUrl('');
      await onRefresh();
      notify('ok', lang === 'ur' ? 'سپورٹ درخواست جمع ہو گئی۔' : 'Support ticket submitted successfully.');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to submit support request');
    } finally {
      setSubmittingSupport(false);
    }
  }

  async function handleCopyReferral() {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      notify('err', 'Could not copy to clipboard');
    }
  }

  async function handleShareReferral() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'PKR EARN PAKISTAN',
          text:
            lang === 'ur'
              ? `PKR EARN PAKISTAN پر میرا ریفرل کوڈ ${data.profile.referral_code} استعمال کریں:`
              : `Join PKR EARN PAKISTAN using my referral code ${data.profile.referral_code}:`,
          url: referralLink,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    handleCopyReferral();
  }

  function statusLabel(s: string) {
    const map: Record<string, { label: string; cls: string }> = {
      pending: { label: t(lang, 'pending'), cls: 'text-amber-700 bg-amber-50 border-amber-200' },
      approved: { label: t(lang, 'approved'), cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
      paid: { label: t(lang, 'paid'), cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
      rejected: { label: t(lang, 'rejected'), cls: 'text-red-700 bg-red-50 border-red-200' },
      open: { label: 'Open', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
      in_progress: { label: 'In Progress', cls: 'text-blue-700 bg-blue-50 border-blue-200' },
      resolved: { label: 'Resolved', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
      closed: { label: 'Closed', cls: 'text-[#252525]/70 bg-[#FAF9F6] border-[#E8D5A3]' },
    };
    const info = map[s] || { label: s, cls: 'text-[#252525] bg-[#FAF9F6] border-[#E8D5A3]' };
    return (
      <span className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-md border ${info.cls}`}>
        {info.label}
      </span>
    );
  }

  const activeAd =
    data.advertisements.find((a) => a.id === (adWatchSession?.adId || selectedAdId)) ||
    data.advertisements[0] ||
    null;

  const minWithdrawal = Math.max(20, Number(data.websiteSettings?.min_withdrawal ?? 20));
  const maxWithdrawal = Math.min(10000, Number(data.websiteSettings?.max_withdrawal ?? 10000));

  const ps = data.paymentSettings;
  const hasValidHolder = Boolean(
    ps?.account_holder_name?.trim() &&
      ps.account_holder_name.trim().toLowerCase() !== 'configure in admin panel'
  );
  const isMethodConfigured =
    hasValidHolder &&
    (depMethod === 'easypaisa'
      ? Boolean(ps?.easypaisa_number?.trim())
      : depMethod === 'jazzcash'
        ? Boolean(ps?.jazzcash_number?.trim())
        : Boolean(
            ps?.bank_name?.trim() && (ps?.bank_account_number?.trim() || ps?.iban_number?.trim())
          ));

  const qrSeedValue = !isMethodConfigured
    ? ''
    : depMethod === 'easypaisa'
      ? `Easypaisa:${ps?.easypaisa_number || ''}|Name:${ps?.account_holder_name || ''}|PKR:${depAmount}`
      : depMethod === 'jazzcash'
        ? `JazzCash:${ps?.jazzcash_number || ''}|Name:${ps?.account_holder_name || ''}|PKR:${depAmount}`
        : `IBAN:${ps?.iban_number || ps?.bank_account_number || ''}|Bank:${ps?.bank_name || ''}|PKR:${depAmount}`;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#252525] flex flex-col lg:flex-row pb-20 lg:pb-0">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:shrink-0 bg-white border-e border-[#E8D5A3] min-h-screen sticky top-0 h-screen">
        <div className="p-5 border-b border-[#E8D5A3] flex items-center gap-2.5">
          <VipLogo size={34} />
          <div className="min-w-0">
            <div className="font-display text-base font-bold text-[#252525] truncate">
              {t(lang, 'brandName')}
            </div>
            <div className="text-xs text-[#B88E1E] font-medium truncate">
              {data.profile.full_name}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'vip-gold-gradient text-[#252525] font-semibold shadow-sm'
                    : 'text-[#252525]/80 hover:bg-[#FAF9F6] hover:text-[#252525]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#252525]' : 'text-[#D4AF37]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E8D5A3] space-y-2">
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full min-h-[44px] px-3 rounded-xl vip-gold-gradient vip-gold-gradient-hover border border-[#B88E1E] text-[#252525] text-xs font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'adminPanelBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLang}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold text-[#252525] flex items-center justify-center gap-2 hover:border-[#D4AF37] cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#D4AF37]" />
            <span>{lang === 'en' ? 'اردو زبان' : 'English Language'}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[42px] px-3 rounded-xl border border-red-200 bg-red-50/60 text-xs font-semibold text-red-700 flex items-center justify-center gap-2 hover:bg-red-100 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(lang, 'logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar (Mobile + Desktop Header with visually separate Golden ADMIN PANEL button) */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E8D5A3] min-h-14 py-1.5 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden min-w-[40px] min-h-[40px] -ms-1.5 flex items-center justify-center text-[#252525] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden shrink-0">
              <VipLogo size={26} />
            </div>
            <h1 className="text-xs sm:text-base font-bold text-[#252525] truncate">
              {navItems.find((i) => i.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-3 text-xs font-mono-num pe-1">
              <span className="text-[#252525]/70">
                {t(lang, 'depositBalance')}:{' '}
                <strong className="text-[#252525]">{formatPkr(data.wallet.deposit_balance)}</strong>
              </span>
              <span aria-hidden="true" className="text-[#E8D5A3]">|</span>
              <span className="text-[#252525]/70">
                {t(lang, 'rewardBalance')}:{' '}
                <strong className="text-[#B88E1E]">{formatPkr(data.wallet.reward_balance)}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={triggerRefresh}
              aria-label="Refresh"
              className="min-w-[38px] min-h-[38px] px-2 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] flex items-center justify-center text-[#252525] hover:border-[#D4AF37] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="lg:hidden min-h-[38px] px-2.5 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold text-[#252525] cursor-pointer"
            >
              {lang === 'en' ? 'اردو' : 'EN'}
            </button>
            {onOpenAdmin && (
              <>
                <span aria-hidden="true" className="h-6 w-px bg-[#E8D5A3] mx-0.5" />
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover border border-[#B88E1E] text-[#252525] text-[11px] sm:text-xs font-extrabold tracking-wide shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>{t(lang, 'adminPanelBtn')}</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* VIP Bilingual Scrolling Promotional Ticker */}
        <PromoTicker lang={lang} settings={data.websiteSettings} />

        {/* Toast Banner */}
        {toast && (
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{toast.msg}</span>
              <button type="button" onClick={() => setToast(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active View Content */}
        <main className="max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-6">
          {/* 1. MY DASHBOARD */}
          {activeTab === 'dashboard' && (
            <>
              {/* Member Welcome & Balances */}
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-[#E8D5A3]/70">
                  <div>
                    <div className="text-xs text-[#B88E1E] font-semibold">
                      {t(lang, 'welcomeBack')} · {data.profile.referral_code}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#252525]">
                      {data.profile.full_name}
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('deposit')}
                      className="min-h-[42px] px-4 py-2 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] text-xs font-semibold cursor-pointer"
                    >
                      {t(lang, 'mDeposit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('withdraw')}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D4AF37] bg-[#FAF9F6] text-[#252525] text-xs font-semibold hover:bg-[#F3D778]/20 cursor-pointer"
                    >
                      {t(lang, 'mWithdraw')}
                    </button>
                  </div>
                </div>

                {/* Required Dashboard Metrics Grid */}
                <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'depositBalance')}</div>
                    <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold text-[#252525]">
                      {formatPkr(data.wallet.deposit_balance)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#D4AF37]">
                    <div className="text-xs text-[#B88E1E] font-semibold">{t(lang, 'rewardBalance')}</div>
                    <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold text-[#B88E1E]">
                      {formatPkr(data.wallet.reward_balance)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'activePlan')}</div>
                    <div className="mt-1 text-lg sm:text-xl font-bold text-[#252525] truncate">
                      {data.activePlan ? data.activePlan.plan_name : t(lang, 'noActivePlan')}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'remainingDays')}</div>
                    <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold text-[#252525]">
                      {data.activePlan ? `${remainingDays} ${t(lang, 'daysLabel')}` : '0'}
                    </div>
                  </div>
                </div>

                {/* Plan Dates & Ad Stats Row */}
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-[#E8D5A3]/60 text-xs">
                  <div>
                    <div className="text-[#252525]/60">{t(lang, 'purchaseDate')}</div>
                    <div className="font-semibold text-[#252525] mt-0.5 font-mono-num">
                      {data.activePlan ? formatDate(data.activePlan.purchased_at, lang) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#252525]/60">{t(lang, 'expiryDate')}</div>
                    <div className="font-semibold text-[#252525] mt-0.5 font-mono-num">
                      {data.activePlan ? formatDate(data.activePlan.expires_at, lang) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#252525]/60">{t(lang, 'dailyAdAllowance')}</div>
                    <div className="font-semibold text-[#252525] mt-0.5 font-mono-num">
                      {data.activePlan ? `${data.activePlan.daily_ads} / Day` : '0'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#252525]/60">{t(lang, 'adsCompleted')}</div>
                    <div className="font-semibold text-[#252525] mt-0.5 font-mono-num">
                      {data.activePlan ? data.activePlan.ads_completed : data.adClaimsHistory.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#252525]/60">{t(lang, 'rewardsReceived')}</div>
                    <div className="font-semibold text-[#B88E1E] mt-0.5 font-mono-num">
                      {formatPkr(
                        data.activePlan ? data.activePlan.rewards_received : data.wallet.total_earned
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Separated Earning Systems Overview (Daily Ad Earnings vs Wallet Balance vs Separate 15-Day Referral Salary) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 1. Daily Ad Earnings */}
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-[#252525]/65">
                      {t(lang, 'dailyAdEarnings')}
                    </div>
                    <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#252525]">
                      {formatPkr(data.dailyAdEarningsTotal)}
                    </div>
                    <p className="mt-1.5 text-xs text-[#252525]/70">
                      {data.activePlan
                        ? `${data.activePlan.plan_name}: ${formatPkr(data.activePlan.reward_per_ad)} / day (${data.activePlan.ads_completed} claimed)`
                        : t(lang, 'adNoPlanMsg')}
                    </p>
                  </div>
                </div>

                {/* 2. Withdrawable Wallet Balance */}
                <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-[#B88E1E]">
                      {t(lang, 'walletBalance')}
                    </div>
                    <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#B88E1E]">
                      {formatPkr(data.wallet.reward_balance)}
                    </div>
                    <p className="mt-1.5 text-xs text-[#252525]/70">
                      {t(lang, 'walletWithdrawableNote')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('withdraw')}
                    className="w-full min-h-[42px] px-4 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] text-xs font-bold cursor-pointer"
                  >
                    {t(lang, 'withdrawNow')}
                  </button>
                </div>

                {/* 3. Separate 15-Day Referral Salary Progress */}
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#252525]/75">
                        {t(lang, 'referralSalaryTitle')}
                      </span>
                    </div>
                    {data.referralSalary?.memberPlanId ? (
                      <>
                        <div className="mt-1.5 flex items-baseline justify-between gap-2">
                          <span className="font-mono-num text-2xl font-bold text-[#252525]">
                            {data.referralSalary.qualifyingCount}/{data.referralSalary.requiredCount}
                          </span>
                          <span className="text-xs font-semibold text-[#B88E1E]">
                            {t(lang, 'qualifyingMembersLabel')}
                          </span>
                        </div>
                        <div className="mt-2 w-full h-2.5 rounded-full bg-[#FAF9F6] border border-[#E8D5A3] overflow-hidden">
                          <div
                            className="h-full vip-gold-gradient transition-all duration-300"
                            style={{
                              width: `${Math.min(
                                100,
                                (data.referralSalary.qualifyingCount / data.referralSalary.requiredCount) * 100
                              )}%`,
                            }}
                          />
                        </div>
                        <div className="mt-2 text-[11px] text-[#252525]/75">
                          {data.referralSalary.planName} ({formatPkr(data.referralSalary.minQualifyingPlanPrice)} – Rs 10,000) ·{' '}
                          <span className="font-semibold text-[#252525]">
                            {data.referralSalary.status === 'paid'
                              ? t(lang, 'salaryStatusPaid')
                              : data.referralSalary.status === 'approved'
                                ? t(lang, 'salaryStatusApproved')
                                : data.referralSalary.status === 'rejected'
                                  ? t(lang, 'salaryStatusRejected')
                                  : data.referralSalary.qualifyingCount >= data.referralSalary.requiredCount
                                    ? t(lang, 'salaryStatusEligible')
                                    : t(lang, 'salaryStatusInProgress')}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-[#252525]/65">
                          {t(lang, 'referralSalarySeparateNote')}
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-xs text-[#252525]/70">{t(lang, 'adNoPlanMsg')}</p>
                    )}
                  </div>

                  {data.referralSalary?.memberPlanId &&
                    data.referralSalary.qualifyingCount >= data.referralSalary.requiredCount &&
                    data.referralSalary.status === 'eligible_contact_support' && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-[#D4AF37] space-y-2">
                        <p className="text-xs font-semibold text-[#252525]">
                          {t(lang, 'contactSupportForSalary')}
                        </p>
                        <button
                          type="button"
                          onClick={openSupportForReferralSalary}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-[#252525] text-[#F3D778] text-xs font-bold cursor-pointer"
                        >
                          {t(lang, 'contactSupportNow')}
                        </button>
                      </div>
                    )}

                  {data.referralSalary?.approvedSalaryAmount && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-0.5">
                      <div className="font-bold text-emerald-800">
                        {t(lang, 'approvedSalaryLabel')}: {formatPkr(data.referralSalary.approvedSalaryAmount)}
                      </div>
                      {data.referralSalary.paymentReference && (
                        <div className="text-emerald-700 font-mono-num">
                          {t(lang, 'salaryPaidRefLabel')}: {data.referralSalary.paymentReference}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Daily Advertisement Watch & Wallet Reward System */}
              <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E8D5A3]/70">
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#252525]">
                      {t(lang, 'dailyAdTitle')}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#252525]/70 mt-0.5">
                      {t(lang, 'adReadyDesc')}
                    </p>
                  </div>
                  {data.activePlan && (
                    <div className="text-xs sm:text-sm font-mono-num font-bold text-[#B88E1E] shrink-0">
                      {t(lang, 'rewardPerAd')}: {formatPkr(data.activePlan.reward_per_ad)}
                    </div>
                  )}
                </div>

                {justClaimedAmount !== null && (
                  <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-emerald-900">
                          +{formatPkr(justClaimedAmount)} — {t(lang, 'adRewardClaimedBanner')}
                        </div>
                        <div className="text-xs font-mono-num font-semibold text-emerald-800 mt-1">
                          {t(lang, 'walletBalance')}: {formatPkr(data.wallet.reward_balance)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('withdraw')}
                      className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {t(lang, 'withdrawNow')}
                    </button>
                  </div>
                )}

                {!data.activePlan ? (
                  <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-sm text-[#252525]/80">{t(lang, 'adNoPlanMsg')}</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('plans')}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t(lang, 'mPlans')}
                    </button>
                  </div>
                ) : data.claimedToday ? (
                  <div className="py-5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl mt-4">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <span className="text-sm font-semibold">{t(lang, 'adClaimedToday')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('withdraw')}
                      className="min-h-[40px] px-4 rounded-xl vip-gold-gradient text-[#252525] text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {t(lang, 'withdrawNow')} ({formatPkr(data.wallet.reward_balance)})
                    </button>
                  </div>
                ) : !activeAd ? (
                  <div className="py-6 text-sm text-[#252525]/70">
                    {lang === 'ur'
                      ? 'ایڈمن کی جانب سے ابھی کوئی فعال اشتہار شامل نہیں کیا گیا۔'
                      : 'No active advertisement is currently configured by the Admin.'}
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {data.advertisements.length > 1 && !adWatchSession && (
                      <div className="flex flex-wrap gap-2">
                        {data.advertisements.map((ad) => (
                          <button
                            key={ad.id}
                            type="button"
                            onClick={() => setSelectedAdId(ad.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                              activeAd.id === ad.id
                                ? 'bg-[#252525] text-[#F3D778] border-[#252525]'
                                : 'bg-[#FAF9F6] text-[#252525] border-[#E8D5A3]'
                            }`}
                          >
                            {lang === 'ur' && ad.title_ur ? ad.title_ur : ad.title}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="p-5 rounded-2xl bg-[#FAF9F6] border border-[#E8D5A3] space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h4 className="text-base font-bold text-[#252525]">
                          {lang === 'ur' && activeAd.title_ur ? activeAd.title_ur : activeAd.title}
                        </h4>
                        <span className="text-xs font-mono-num text-[#252525]/70">
                          {activeAd.duration_seconds}s
                        </span>
                      </div>

                      {getSafeHttpUrl(activeAd.media_url) && (
                        <div className="rounded-xl overflow-hidden border border-[#E8D5A3] bg-white max-h-72 flex items-center justify-center">
                          <img
                            src={getSafeHttpUrl(activeAd.media_url)!}
                            alt={activeAd.title}
                            referrerPolicy="no-referrer"
                            className="max-h-72 w-auto object-contain"
                          />
                        </div>
                      )}

                      <p className="text-sm text-[#252525]/80">
                        {lang === 'ur' && activeAd.description_ur
                          ? activeAd.description_ur
                          : activeAd.description}
                      </p>

                      {getSafeHttpUrl(activeAd.target_url) && (
                        <a
                          href={getSafeHttpUrl(activeAd.target_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B88E1E] hover:underline"
                        >
                          <span>{lang === 'ur' ? 'اشتہار لنک دیکھیں' : 'Visit Partner Link'}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                        {!adWatchSession ? (
                          <button
                            type="button"
                            onClick={handleStartAd}
                            className="min-h-[46px] px-6 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Play className="w-4 h-4" />
                            <span>{t(lang, 'startWatchingAd')}</span>
                          </button>
                        ) : adWatchSession.secondsLeft > 0 ? (
                          <div className="w-full space-y-3">
                            <div className="flex items-center justify-between text-xs font-semibold text-[#252525]">
                              <span>{t(lang, 'watchingCountdown')}...</span>
                              <span className="font-mono-num text-[#B88E1E]">
                                {adWatchSession.secondsLeft} {t(lang, 'secondsRemaining')}
                              </span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-white border border-[#E8D5A3] overflow-hidden">
                              <div
                                className="h-full vip-gold-gradient transition-all duration-300"
                                style={{
                                  width: `${
                                    ((adWatchSession.durationSeconds - adWatchSession.secondsLeft) /
                                      adWatchSession.durationSeconds) *
                                    100
                                  }%`,
                                }}
                              />
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span className="text-xs text-[#252525]/70">
                                {t(lang, 'adTimerDisabledHint')}
                              </span>
                              <button
                                type="button"
                                disabled
                                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#E8D5A3]/45 text-[#252525]/45 border border-[#E8D5A3] font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
                              >
                                <Award className="w-4 h-4" />
                                <span>
                                  {t(lang, 'claimNowUpper')} ({adWatchSession.secondsLeft}s)
                                </span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={claimingAd}
                            onClick={handleClaimAd}
                            className="w-full sm:w-auto min-h-[50px] px-8 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base tracking-wide flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60 cursor-pointer"
                          >
                            <Award className="w-5 h-5" />
                            <span>
                              {claimingAd
                                ? '...'
                                : `${t(lang, 'claimNowUpper')} (+${formatPkr(adWatchSession.rewardPerAd)})`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Transactions */}
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
                <h3 className="font-display text-xl font-bold text-[#252525] mb-4">
                  {t(lang, 'recentTransactions')}
                </h3>
                {data.transactions.length === 0 ? (
                  <p className="text-sm text-[#252525]/65 py-4">
                    {lang === 'ur' ? 'ابھی تک کوئی لین دین موجود نہیں ہے۔' : 'No transactions recorded yet.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E8D5A3] text-xs text-[#252525]/65 text-start">
                          <th className="py-2.5 pe-4 font-semibold text-start">{t(lang, 'date')}</th>
                          <th className="py-2.5 pe-4 font-semibold text-start">{t(lang, 'reference')}</th>
                          <th className="py-2.5 font-semibold text-end">{t(lang, 'amount')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8D5A3]/50">
                        {data.transactions.slice(0, 12).map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-3 pe-4 text-xs text-[#252525]/70 font-mono-num whitespace-nowrap">
                              {formatDateTime(tx.created_at)}
                            </td>
                            <td className="py-3 pe-4 text-xs sm:text-sm text-[#252525]">
                              {tx.description}
                            </td>
                            <td
                              className={`py-3 text-end font-mono-num font-semibold whitespace-nowrap ${
                                tx.amount >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {tx.amount >= 0 ? '+' : ''}
                              {formatPkr(tx.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* 2. DEPOSIT */}
          {activeTab === 'deposit' && (
            <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#252525]">{t(lang, 'depositTitle')}</h2>
                <p className="text-xs sm:text-sm text-[#252525]/70 mt-1">{t(lang, 'depositSubtitle')}</p>
              </div>

              {/* Step 1 & 2: Payment Method Selection */}
              <div>
                <div className="text-xs font-bold text-[#252525]/80 mb-2.5">{t(lang, 'selectMethod')}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { id: 'easypaisa', label: t(lang, 'easypaisa') },
                      { id: 'jazzcash', label: t(lang, 'jazzcash') },
                      { id: 'bank', label: t(lang, 'bankTransfer') },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDepMethod(m.id)}
                      className={`min-h-[48px] px-4 py-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                        depMethod === m.id
                          ? 'vip-gold-gradient border-[#D4AF37] text-[#252525] shadow-sm'
                          : 'bg-[#FAF9F6] border-[#E8D5A3] text-[#252525]/80 hover:border-[#D4AF37]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 3 & 4: Amount + Get Now */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-bold text-[#252525]/80 mb-1.5">
                    {t(lang, 'depositAmount')}
                  </label>
                  <input
                    type="number"
                    min={100}
                    step="1"
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    placeholder="1000"
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num text-base font-semibold focus:outline-none focus:border-[#D4AF37]"
                  />
                  {Number(depAmount) > 0 && (
                    <div className="mt-1.5 text-xs font-mono-num font-bold text-[#B88E1E]">
                      {formatPkr(Number(depAmount))}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (!Number(depAmount) || Number(depAmount) < 100) {
                        notify(
                          'err',
                          lang === 'ur'
                            ? 'کم از کم 100 روپے رقم درج کریں۔'
                            : 'Please enter a deposit amount of at least Rs 100.'
                        );
                        return;
                      }
                      setDepDetailsRevealed(true);
                    }}
                    className="w-full min-h-[46px] px-6 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm cursor-pointer"
                  >
                    {t(lang, 'getNow')}
                  </button>
                </div>
              </div>

              {/* Step 5: Owner Configured Payment Details & QR Code */}
              {depDetailsRevealed && (
                <div className="p-5 rounded-2xl bg-[#FAF9F6] border border-[#D4AF37] space-y-5">
                  {!isMethodConfigured && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs sm:text-sm font-semibold text-amber-900">
                      {lang === 'ur'
                        ? 'اس ادائیگی کے طریقے کی تفصیلات ابھی ایڈمن نے شامل نہیں کیں۔ براہِ کرم دوسرا طریقہ منتخب کریں یا کسٹمر سپورٹ سے رابطہ کریں۔'
                        : 'This payment method is not configured by the Admin yet. Please choose another configured method or contact Customer Support before sending funds.'}
                    </div>
                  )}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="space-y-3 flex-1">
                      <h3 className="font-display text-xl font-bold text-[#252525]">
                        {t(lang, 'paymentDetailsTitle')}
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                          <div className="text-xs text-[#252525]/60">{t(lang, 'accountHolderName')}</div>
                          <div className="font-bold text-[#252525] mt-0.5">
                            {ps?.account_holder_name || '—'}
                          </div>
                        </div>

                        {depMethod === 'easypaisa' && (
                          <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                            <div className="text-xs text-[#252525]/60">{t(lang, 'easypaisaNumber')}</div>
                            <div className="font-mono-num font-bold text-[#252525] mt-0.5">
                              {ps?.easypaisa_number || 'Not configured'}
                            </div>
                          </div>
                        )}

                        {depMethod === 'jazzcash' && (
                          <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                            <div className="text-xs text-[#252525]/60">{t(lang, 'jazzcashNumber')}</div>
                            <div className="font-mono-num font-bold text-[#252525] mt-0.5">
                              {ps?.jazzcash_number || 'Not configured'}
                            </div>
                          </div>
                        )}

                        {depMethod === 'bank' && (
                          <>
                            <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                              <div className="text-xs text-[#252525]/60">{t(lang, 'bankName')}</div>
                              <div className="font-bold text-[#252525] mt-0.5">
                                {ps?.bank_name || 'Not configured'}
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                              <div className="text-xs text-[#252525]/60">{t(lang, 'bankAccountNumber')}</div>
                              <div className="font-mono-num font-bold text-[#252525] mt-0.5">
                                {ps?.bank_account_number || 'Not configured'}
                              </div>
                            </div>
                          </>
                        )}

                        <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                          <div className="text-xs text-[#252525]/60">{t(lang, 'ibanNumber')}</div>
                          <div className="font-mono-num font-bold text-[#252525] mt-0.5 break-all">
                            {ps?.iban_number || '—'}
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-white border border-[#E8D5A3]">
                          <div className="text-xs text-[#252525]/60">{t(lang, 'amount')}</div>
                          <div className="font-mono-num font-bold text-[#B88E1E] mt-0.5">
                            {formatPkr(Number(depAmount))}
                          </div>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-white border border-[#E8D5A3] text-xs text-[#252525]/80">
                        <div className="font-bold text-[#252525] mb-1">{t(lang, 'instructionsLabel')}</div>
                        <p>
                          {lang === 'ur' && ps?.payment_instructions_ur
                            ? ps.payment_instructions_ur
                            : ps?.payment_instructions}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-center gap-2 shrink-0">
                      <QrCodeDisplay value={qrSeedValue} imageUrl={isMethodConfigured ? ps?.qr_code_url : ''} />
                      <span className="text-xs font-semibold text-[#252525]/70">
                        {t(lang, 'qrCodeLabel')}
                      </span>
                    </div>
                  </div>

                  {/* Step 6–8: Proof Submission */}
                  <form onSubmit={handleSubmitDeposit} className="pt-5 border-t border-[#E8D5A3] space-y-4">
                    <h4 className="text-sm font-bold text-[#252525]">{t(lang, 'submitProofTitle')}</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'transactionId')}
                        </label>
                        <input
                          type="text"
                          required
                          value={depTxId}
                          onChange={(e) => setDepTxId(e.target.value)}
                          placeholder="TRX123456789"
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-white font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'uploadReceipt')}
                        </label>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) =>
                            handleFileUpload(e, 'receipts', setDepReceiptUrl, setUploadingReceipt)
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E8D5A3] bg-white text-xs"
                        />
                        {uploadingReceipt && (
                          <div className="text-xs text-[#B88E1E] mt-1">Uploading receipt...</div>
                        )}
                        {depReceiptUrl && (
                          <div className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>Receipt uploaded</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!isMethodConfigured || submittingDeposit || uploadingReceipt}
                      className="min-h-[46px] px-6 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm disabled:opacity-60 cursor-pointer"
                    >
                      {submittingDeposit ? '...' : t(lang, 'submitDepositBtn')}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* 3. WITHDRAW */}
          {activeTab === 'withdraw' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#252525]">{t(lang, 'withdrawTitle')}</h2>
                  <p className="text-xs sm:text-sm text-[#252525]/70 mt-1">{t(lang, 'withdrawSubtitle')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#D4AF37]">
                    <div className="text-xs text-[#B88E1E] font-semibold">
                      {t(lang, 'eligibleRewardBalance')}
                    </div>
                    <div className="font-mono-num text-2xl font-bold text-[#252525] mt-1">
                      {formatPkr(data.wallet.reward_balance)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'heldBalance')}</div>
                    <div className="font-mono-num text-xl font-bold text-[#252525] mt-1">
                      {formatPkr(data.wallet.held_withdrawal_balance)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'depositBalance')}</div>
                    <div className="font-mono-num text-xl font-bold text-[#252525]/70 mt-1">
                      {formatPkr(data.wallet.deposit_balance)}
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3] text-xs text-[#252525]/80">
                  {t(lang, 'nonWithdrawableNote')}
                </div>

                {/* Edit Saved Withdrawal Details Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="text-xs text-[#252525]/75">
                    {data.profile.saved_withdraw_name
                      ? `${lang === 'ur' ? 'محفوظ شدہ تفصیلات:' : 'Saved Details:'} ${
                          data.profile.saved_withdraw_name
                        } (${data.profile.saved_withdraw_mobile})`
                      : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingSavedWd((v) => !v)}
                    className="text-xs font-semibold text-[#B88E1E] hover:underline cursor-pointer"
                  >
                    {t(lang, 'editSavedDetails')}
                  </button>
                </div>

                {editingSavedWd && (
                  <form
                    onSubmit={handleSaveWithdrawDetailsOnly}
                    className="p-4 rounded-xl bg-[#FAF9F6] border border-[#D4AF37] space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {t(lang, 'accountHolderName')}
                        </label>
                        <input
                          type="text"
                          required
                          value={wdHolderName}
                          onChange={(e) => setWdHolderName(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8D5A3] bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {t(lang, 'mobileOrAccount')}
                        </label>
                        <input
                          type="text"
                          required
                          value={wdMobile}
                          onChange={(e) => setWdMobile(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8D5A3] bg-white text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {t(lang, 'withdrawMethod')}
                        </label>
                        <select
                          value={wdMethod}
                          onChange={(e) => setWdMethod(e.target.value as PaymentMethod)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8D5A3] bg-white text-sm"
                        >
                          <option value="easypaisa">{t(lang, 'easypaisa')}</option>
                          <option value="jazzcash">{t(lang, 'jazzcash')}</option>
                          <option value="bank">{t(lang, 'bankTransfer')}</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingWdDetails}
                      className="min-h-[42px] px-5 py-2 rounded-xl vip-gold-gradient text-[#252525] text-xs font-bold cursor-pointer"
                    >
                      {savingWdDetails ? '...' : t(lang, 'saveDetailsBtn')}
                    </button>
                  </form>
                )}

                {hasActivePendingWithdrawal ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm font-semibold text-amber-800">
                    {t(lang, 'activeWithdrawalWarning')}
                  </div>
                ) : (
                  <form onSubmit={handleSubmitWithdrawal} className="space-y-4 pt-2 border-t border-[#E8D5A3]/70">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'withdrawAmount')}
                        </label>
                        <input
                          type="number"
                          min={minWithdrawal}
                          max={maxWithdrawal}
                          step="1"
                          required
                          value={wdAmount}
                          onChange={(e) => setWdAmount(e.target.value)}
                          placeholder="500"
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'withdrawMethod')}
                        </label>
                        <select
                          value={wdMethod}
                          onChange={(e) => setWdMethod(e.target.value as PaymentMethod)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm font-medium"
                        >
                          <option value="easypaisa">{t(lang, 'easypaisa')}</option>
                          <option value="jazzcash">{t(lang, 'jazzcash')}</option>
                          <option value="bank">{t(lang, 'bankTransfer')}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'accountHolderName')}
                        </label>
                        <input
                          type="text"
                          required
                          value={wdHolderName}
                          onChange={(e) => setWdHolderName(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                          {t(lang, 'mobileOrAccount')}
                        </label>
                        <input
                          type="text"
                          required
                          value={wdMobile}
                          onChange={(e) => setWdMobile(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num text-sm"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs font-medium text-[#252525] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wdSaveDetails}
                        onChange={(e) => setWdSaveDetails(e.target.checked)}
                        className="w-4 h-4 accent-[#D4AF37]"
                      />
                      <span>{t(lang, 'saveWithdrawDetails')}</span>
                    </label>

                    <button
                      type="submit"
                      disabled={submittingWithdrawal}
                      className="min-h-[46px] px-6 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm disabled:opacity-60 cursor-pointer"
                    >
                      {submittingWithdrawal ? '...' : t(lang, 'submitWithdrawBtn')}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* 4. SEVEN PKR PLANS */}
          {activeTab === 'plans' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#252525]">{t(lang, 'plansTitle')}</h2>
                  <p className="text-xs sm:text-sm text-[#252525]/70 mt-1">{t(lang, 'plansSubtitle')}</p>
                </div>
                <div className="text-sm font-mono-num">
                  <span className="text-[#252525]/70">{t(lang, 'depositBalance')}: </span>
                  <strong className="text-[#252525]">{formatPkr(data.wallet.deposit_balance)}</strong>
                </div>
              </div>

              {insufficientPlan && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm font-semibold text-amber-900">
                    {t(lang, 'insufficientBalance')} — {insufficientPlan.name} ({formatPkr(insufficientPlan.price)})
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('deposit')}
                    className="min-h-[42px] px-5 py-2 rounded-xl vip-gold-gradient text-[#252525] text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    {t(lang, 'goToDeposit')}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {data.plans.map((plan) => {
                  const isCurrentActive = data.activePlan?.plan_id === plan.id;
                  const canAfford = Number(data.wallet.deposit_balance) >= Number(plan.price);
                  return (
                    <div
                      key={plan.id}
                      className={`bg-white rounded-2xl p-6 border flex flex-col justify-between ${
                        isCurrentActive ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]' : 'border-[#E8D5A3]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-semibold text-[#B88E1E]">
                          <span>{lang === 'ur' ? plan.name_ur : plan.name}</span>
                          <span>
                            {plan.duration_days} {t(lang, 'daysLabel')}
                          </span>
                        </div>
                        <div className="mt-2 font-mono-num text-3xl font-bold text-[#252525]">
                          {formatPkr(plan.price)}
                        </div>
                        <div className="mt-4 pt-4 border-t border-[#E8D5A3]/60 space-y-2.5 text-xs sm:text-sm text-[#252525]/80">
                          <div className="flex justify-between">
                            <span>{t(lang, 'duration')}</span>
                            <span className="font-mono-num font-semibold">
                              {plan.duration_days} {t(lang, 'daysLabel')}
                            </span>
                          </div>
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

                      <div className="mt-6 space-y-2">
                        {isCurrentActive ? (
                          <div className="w-full min-h-[44px] rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center">
                            {t(lang, 'activeBadge')}
                          </div>
                        ) : canAfford ? (
                          <button
                            type="button"
                            disabled={buyingPlanId !== null || Boolean(data.activePlan)}
                            onClick={() => handleBuyPlan(plan)}
                            className="w-full min-h-[46px] rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm transition-all disabled:opacity-50 cursor-pointer"
                          >
                            {buyingPlanId === plan.id ? '...' : t(lang, 'buyNow')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setInsufficientPlan(plan);
                              setActiveTab('deposit');
                            }}
                            className="w-full min-h-[46px] rounded-xl border border-[#D4AF37] bg-[#FAF9F6] text-[#252525] font-semibold text-sm hover:bg-[#F3D778]/25 cursor-pointer"
                          >
                            {t(lang, 'goToDeposit')} ({formatPkr(plan.price)})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. DEPOSIT HISTORY */}
          {activeTab === 'deposit_history' && (
            <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4 mb-5">
                <h2 className="font-display text-2xl font-bold text-[#252525]">
                  {t(lang, 'depositHistoryTitle')}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('deposit')}
                  className="min-h-[40px] px-4 py-2 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                >
                  {t(lang, 'mDeposit')}
                </button>
              </div>
              {data.deposits.length === 0 ? (
                <p className="text-sm text-[#252525]/65 py-4">
                  {lang === 'ur' ? 'ابھی تک کوئی ڈپازٹ درخواست موجود نہیں ہے۔' : 'No deposit requests submitted yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E8D5A3] text-xs text-[#252525]/65">
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'date')}</th>
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'method')}</th>
                        <th className="py-2.5 pe-3 text-end">{t(lang, 'amount')}</th>
                        <th className="py-2.5 pe-3 text-start">TRX ID</th>
                        <th className="py-2.5 pe-3 text-start">Receipt</th>
                        <th className="py-2.5 text-start">{t(lang, 'status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8D5A3]/50">
                      {data.deposits.map((d) => (
                        <tr key={d.id}>
                          <td className="py-3 pe-3 text-xs font-mono-num whitespace-nowrap">
                            {formatDateTime(d.created_at)}
                          </td>
                          <td className="py-3 pe-3 text-xs font-semibold uppercase">{d.method}</td>
                          <td className="py-3 pe-3 text-end font-mono-num font-bold">
                            {formatPkr(d.amount)}
                          </td>
                          <td className="py-3 pe-3 font-mono-num text-xs">{d.transaction_id}</td>
                          <td className="py-3 pe-3">
                            {d.receipt_url ? (
                              <button
                                type="button"
                                onClick={() => setPreviewImageUrl(d.receipt_url)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B88E1E] hover:underline cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>View</span>
                              </button>
                            ) : (
                              <span className="text-xs text-[#252525]/45">—</span>
                            )}
                          </td>
                          <td className="py-3">
                            {statusLabel(d.status)}
                            {d.admin_note && (
                              <div className="text-xs text-[#252525]/65 mt-1">{d.admin_note}</div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 6. WITHDRAWAL HISTORY */}
          {activeTab === 'withdrawal_history' && (
            <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4 mb-5">
                <h2 className="font-display text-2xl font-bold text-[#252525]">
                  {t(lang, 'withdrawHistoryTitle')}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('withdraw')}
                  className="min-h-[40px] px-4 py-2 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                >
                  {t(lang, 'mWithdraw')}
                </button>
              </div>
              {data.withdrawals.length === 0 ? (
                <p className="text-sm text-[#252525]/65 py-4">
                  {lang === 'ur' ? 'ابھی تک کوئی ودڈرال درخواست موجود نہیں ہے۔' : 'No withdrawal requests submitted yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E8D5A3] text-xs text-[#252525]/65">
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'date')}</th>
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'method')}</th>
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'accountHolderName')}</th>
                        <th className="py-2.5 pe-3 text-end">{t(lang, 'amount')}</th>
                        <th className="py-2.5 pe-3 text-start">{t(lang, 'reference')}</th>
                        <th className="py-2.5 text-start">{t(lang, 'status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8D5A3]/50">
                      {data.withdrawals.map((w) => (
                        <tr key={w.id}>
                          <td className="py-3 pe-3 text-xs font-mono-num whitespace-nowrap">
                            {formatDateTime(w.created_at)}
                          </td>
                          <td className="py-3 pe-3 text-xs font-semibold uppercase">{w.method}</td>
                          <td className="py-3 pe-3 text-xs">
                            <div className="font-semibold">{w.account_holder_name}</div>
                            <div className="font-mono-num text-[#252525]/65">{w.mobile_number}</div>
                          </td>
                          <td className="py-3 pe-3 text-end font-mono-num font-bold">
                            {formatPkr(w.amount)}
                          </td>
                          <td className="py-3 pe-3 font-mono-num text-xs">
                            {w.payment_reference || '—'}
                          </td>
                          <td className="py-3">
                            {statusLabel(w.status)}
                            {w.admin_note && (
                              <div className="text-xs text-[#252525]/65 mt-1">{w.admin_note}</div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 7. REFERRAL COMMISSION */}
          {activeTab === 'referrals' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 space-y-5">
                <h2 className="font-display text-2xl font-bold text-[#252525]">
                  {t(lang, 'referralTitle')}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'yourRefCode')}</div>
                    <div className="font-mono-num text-xl font-bold text-[#B88E1E] mt-1">
                      {data.profile.referral_code}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                    <div className="text-xs text-[#252525]/70">{t(lang, 'totalRegistrations')}</div>
                    <div className="font-mono-num text-2xl font-bold text-[#252525] mt-1">
                      {data.referrals.length}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#D4AF37]">
                    <div className="text-xs text-[#B88E1E] font-semibold">
                      {t(lang, 'totalCommissionReceived')}
                    </div>
                    <div className="font-mono-num text-2xl font-bold text-[#252525] mt-1">
                      {formatPkr(totalCommissionReceived)}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3] space-y-3">
                  <div className="text-xs font-bold text-[#252525]">{t(lang, 'yourRefLink')}</div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={referralLink}
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E8D5A3] bg-white font-mono-num text-xs text-[#252525]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyReferral}
                      className="min-h-[44px] px-4 py-2 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                      <span>{copiedRef ? t(lang, 'copied') : t(lang, 'copyLink')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareReferral}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D4AF37] bg-white text-xs font-bold text-[#252525] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-[#D4AF37]" />
                      <span>{t(lang, 'shareLink')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Separate 15-Day Referral Salary Benefit Card */}
              <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#252525]">
                    {t(lang, 'referralSalaryTitle')}
                  </h3>
                  {data.referralSalary?.memberPlanId && (
                    <span className="font-mono-num text-lg font-bold text-[#B88E1E]">
                      {data.referralSalary.qualifyingCount} / {data.referralSalary.requiredCount}{' '}
                      {t(lang, 'qualifyingMembersLabel')}
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-[#252525]/80">{t(lang, 'qualifyingPlanRule')}</p>
                <p className="text-xs text-[#252525]/65">{t(lang, 'referralSalarySeparateNote')}</p>

                {data.referralSalary?.memberPlanId ? (
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#252525]">
                        {data.referralSalary.planName} ({formatPkr(data.referralSalary.minQualifyingPlanPrice)} – Rs 10,000)
                      </span>
                      <span className="font-semibold text-[#B88E1E]">
                        {data.referralSalary.status === 'paid'
                          ? t(lang, 'salaryStatusPaid')
                          : data.referralSalary.status === 'approved'
                            ? t(lang, 'salaryStatusApproved')
                            : data.referralSalary.status === 'rejected'
                              ? t(lang, 'salaryStatusRejected')
                              : data.referralSalary.qualifyingCount >= data.referralSalary.requiredCount
                                ? t(lang, 'salaryStatusEligible')
                                : t(lang, 'salaryStatusInProgress')}
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-white border border-[#E8D5A3] overflow-hidden">
                      <div
                        className="h-full vip-gold-gradient transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            (data.referralSalary.qualifyingCount / data.referralSalary.requiredCount) * 100
                          )}%`,
                        }}
                      />
                    </div>

                    {data.referralSalary.qualifyingCount >= data.referralSalary.requiredCount &&
                      data.referralSalary.status === 'eligible_contact_support' && (
                        <div className="p-4 rounded-xl bg-amber-50 border border-[#D4AF37] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs sm:text-sm font-semibold text-[#252525]">
                            {t(lang, 'contactSupportForSalary')}
                          </p>
                          <button
                            type="button"
                            onClick={openSupportForReferralSalary}
                            className="min-h-[42px] px-4 rounded-xl bg-[#252525] text-[#F3D778] text-xs font-bold shrink-0 cursor-pointer"
                          >
                            {t(lang, 'contactSupportNow')}
                          </button>
                        </div>
                      )}

                    {data.referralSalary.approvedSalaryAmount && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                        <div className="font-bold text-emerald-800">
                          {t(lang, 'approvedSalaryLabel')}: {formatPkr(data.referralSalary.approvedSalaryAmount)}
                        </div>
                        {data.referralSalary.paymentReference && (
                          <div className="font-mono-num text-emerald-700">
                            {t(lang, 'salaryPaidRefLabel')}: {data.referralSalary.paymentReference}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-[#252525]/70">{t(lang, 'adNoPlanMsg')}</div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <h3 className="font-display text-lg font-bold text-[#252525] mb-3">
                    {t(lang, 'referralHistory')}
                  </h3>
                  {data.referrals.length === 0 ? (
                    <p className="text-xs text-[#252525]/65">No registrations through your link yet.</p>
                  ) : (
                    <div className="divide-y divide-[#E8D5A3]/50 text-xs">
                      {data.referrals.map((r) => (
                        <div key={r.id} className="py-2.5 flex items-center justify-between">
                          <span className="font-semibold text-[#252525]">{r.full_name}</span>
                          <span className="font-mono-num text-[#252525]/65">
                            {formatDate(r.created_at, lang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <h3 className="font-display text-lg font-bold text-[#252525] mb-3">
                    {t(lang, 'commissionHistory')}
                  </h3>
                  {data.commissions.length === 0 ? (
                    <p className="text-xs text-[#252525]/65">No referral commissions received yet.</p>
                  ) : (
                    <div className="divide-y divide-[#E8D5A3]/50 text-xs">
                      {data.commissions.map((c) => (
                        <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#252525]">
                              {c.referred?.full_name || 'Member'} ({c.commission_rate}%)
                            </div>
                            <div className="text-[#252525]/60 font-mono-num">
                              {formatDateTime(c.created_at)}
                            </div>
                          </div>
                          <div className="font-mono-num font-bold text-emerald-700">
                            +{formatPkr(c.commission_amount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 8. CUSTOMER SUPPORT */}
          {activeTab === 'support' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
                <h2 className="font-display text-2xl font-bold text-[#252525] mb-4">
                  {t(lang, 'newTicket')}
                </h2>
                <form onSubmit={handleSubmitSupport} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                        {t(lang, 'category')}
                      </label>
                      <select
                        value={supCategory}
                        onChange={(e) =>
                          setSupCategory(
                            e.target.value as
                              | 'deposit'
                              | 'withdrawal'
                              | 'plan'
                              | 'advertisement'
                              | 'referral'
                              | 'account'
                              | 'other'
                          )
                        }
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                      >
                        <option value="deposit">Deposit</option>
                        <option value="withdrawal">Withdrawal</option>
                        <option value="plan">Plans</option>
                        <option value="advertisement">Advertisement &amp; Reward</option>
                        <option value="referral">Referral Commission</option>
                        <option value="account">Account</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                        {t(lang, 'subject')}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={supSubject}
                        onChange={(e) => setSupSubject(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                      {t(lang, 'message')}
                    </label>
                    <textarea
                      required
                      minLength={5}
                      rows={4}
                      value={supMessage}
                      onChange={(e) => setSupMessage(e.target.value)}
                      className="w-full p-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#252525]/80 mb-1.5">
                      {t(lang, 'optionalScreenshot')}
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) =>
                        handleFileUpload(e, 'support', setSupScreenshotUrl, setUploadingSupportImg)
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                    />
                    {supScreenshotUrl && (
                      <div className="text-xs text-emerald-700 font-semibold mt-1">
                        Screenshot attached
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={submittingSupport || uploadingSupportImg}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl vip-gold-gradient vip-gold-gradient-hover text-[#252525] font-bold text-sm disabled:opacity-60 cursor-pointer"
                  >
                    {submittingSupport ? '...' : t(lang, 'submitTicketBtn')}
                  </button>
                </form>
              </div>

              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6">
                <h3 className="font-display text-xl font-bold text-[#252525] mb-4">
                  {t(lang, 'previousRequests')}
                </h3>
                {data.tickets.length === 0 ? (
                  <p className="text-sm text-[#252525]/65">No support requests yet.</p>
                ) : (
                  <div className="space-y-4">
                    {data.tickets.map((tk) => (
                      <div key={tk.id} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-sm text-[#252525]">{tk.subject}</div>
                          {statusLabel(tk.status)}
                        </div>
                        <div className="text-xs text-[#252525]/60 font-mono-num">
                          {tk.category} · {formatDateTime(tk.created_at)}
                        </div>
                        <p className="text-xs sm:text-sm text-[#252525]/85">{tk.message}</p>
                        {tk.screenshot_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewImageUrl(tk.screenshot_url)}
                            className="text-xs font-semibold text-[#B88E1E] hover:underline cursor-pointer"
                          >
                            View attached screenshot
                          </button>
                        )}
                        {tk.admin_reply && (
                          <div className="p-3 rounded-xl bg-white border border-[#D4AF37] text-xs sm:text-sm">
                            <div className="font-bold text-[#B88E1E] mb-1">{t(lang, 'adminReply')}</div>
                            <p className="text-[#252525]">{tk.admin_reply}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Ergonomic Android Thumb Navigation) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E8D5A3] grid grid-cols-5 h-16">
        {(
          [
            { id: 'dashboard', label: t(lang, 'mDashboard'), icon: LayoutDashboard },
            { id: 'plans', label: t(lang, 'mPlans'), icon: Crown },
            { id: 'deposit', label: t(lang, 'mDeposit'), icon: ArrowDownToLine },
            { id: 'withdraw', label: t(lang, 'mWithdraw'), icon: ArrowUpFromLine },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer ${
                active ? 'text-[#B88E1E]' : 'text-[#252525]/65'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-[#252525]/65 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>{lang === 'ur' ? 'مزید' : 'More'}</span>
        </button>
      </nav>

      {/* Mobile Drawer for All 8 Options */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex">
          <div className="w-72 max-w-[85vw] bg-white h-full border-e border-[#E8D5A3] flex flex-col">
            <div className="p-4 border-b border-[#E8D5A3] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <VipLogo size={30} />
                <span className="font-display font-bold text-sm text-[#252525]">
                  {t(lang, 'brandName')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer ${
                      active ? 'vip-gold-gradient text-[#252525] font-bold' : 'text-[#252525]'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#D4AF37]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t border-[#E8D5A3] space-y-2">
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="w-full min-h-[44px] rounded-xl vip-gold-gradient vip-gold-gradient-hover border border-[#B88E1E] text-[#252525] text-xs font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'adminPanelBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[44px] rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
              >
                {t(lang, 'logout')}
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Receipt / Screenshot Lightbox Modal */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div
            className="bg-white rounded-2xl p-3 max-w-lg w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#FAF9F6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={previewImageUrl}
              alt="Uploaded proof"
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
