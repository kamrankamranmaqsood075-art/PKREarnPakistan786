import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Check,
  Crown,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MonitorPlay,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Advertisement,
  Deposit,
  Language,
  LedgerTransaction,
  MemberPlan,
  PaymentSettings,
  Plan,
  Profile,
  ReferralCommission,
  SupportTicket,
  WebsiteSettings,
  Withdrawal,
} from '../types';
import { t } from '../i18n/translations';
import { fileToBase64, formatDate, formatDateTime, formatPkr } from '../lib/format';
import { apiFetch } from '../lib/supabaseClient';
import { QrCodeDisplay, VipLogo } from './VipLogo';

type AdminTab =
  | 'dashboard'
  | 'members'
  | 'deposits'
  | 'withdrawals'
  | 'plans'
  | 'advertisements'
  | 'wallets'
  | 'referrals'
  | 'payment_settings'
  | 'support'
  | 'transactions'
  | 'reports'
  | 'audit_logs'
  | 'website_settings';

interface AdminPanelProps {
  lang: Language;
  onToggleLang: () => void;
  adminProfile: Profile;
  onBackToMember: () => void;
  onLogout: () => Promise<void>;
}

interface OverviewKpis {
  totalMembers: number;
  newMembers: number;
  activeMembers: number;
  suspendedMembers: number;
  totalDepositsCount: number;
  totalDepositsAmount: number;
  pendingDepositsCount: number;
  approvedDepositsCount: number;
  rejectedDepositsCount: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: number;
  paidWithdrawalsCount: number;
  paidWithdrawalsAmount: number;
  activePlansCount: number;
  advertisementsCount: number;
  activeAdvertisementsCount: number;
  totalReferralsCommissionCount: number;
  totalReferralsCommissionAmount: number;
  openSupportCount: number;
  totalSupportCount: number;
}

export function AdminPanel({
  lang,
  onToggleLang,
  adminProfile,
  onBackToMember,
  onLogout,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Dashboard
  const [kpis, setKpis] = useState<OverviewKpis | null>(null);

  // Members
  const [memberSearch, setMemberSearch] = useState('');
  const [members, setMembers] = useState<Array<Profile & { wallet?: { deposit_balance: number; reward_balance: number } }>>([]);
  const [selectedMemberDetail, setSelectedMemberDetail] = useState<{
    member: Profile;
    wallet: { deposit_balance: number; reward_balance: number; held_withdrawal_balance: number; total_deposited: number; total_earned: number; total_withdrawn: number } | null;
    deposits: Deposit[];
    withdrawals: Withdrawal[];
    memberPlans: MemberPlan[];
    referrals: Array<{ id: string; full_name: string; email: string; mobile_number: string; created_at: string; status: string }>;
    commissions: ReferralCommission[];
  } | null>(null);

  // Deposits & Withdrawals
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [depositNotes, setDepositNotes] = useState<Record<string, string>>({});
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [wdRefs, setWdRefs] = useState<Record<string, string>>({});
  const [wdNotes, setWdNotes] = useState<Record<string, string>>({});

  // Plans
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planPurchases, setPlanPurchases] = useState<Array<MemberPlan & { member?: { full_name: string; email: string } }>>([]);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  // Ads
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [adTitle, setAdTitle] = useState('');
  const [adTitleUr, setAdTitleUr] = useState('');
  const [adDesc, setAdDesc] = useState('');
  const [adDescUr, setAdDescUr] = useState('');
  const [adMediaUrl, setAdMediaUrl] = useState('');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adDuration, setAdDuration] = useState('15');

  // Wallets
  const [wallets, setWallets] = useState<Array<{
    user_id: string;
    deposit_balance: number;
    reward_balance: number;
    held_withdrawal_balance: number;
    total_deposited: number;
    total_earned: number;
    total_withdrawn: number;
    member?: { full_name: string; email: string; mobile_number: string };
  }>>([]);
  const [adClaims, setAdClaims] = useState<Array<{
    id: string;
    claim_date: string;
    reward_amount: number;
    claimed_at: string;
    member?: { full_name: string; email: string };
    plan?: { plan_name: string };
    ad?: { title: string };
  }>>([]);

  // Referrals
  const [referredProfiles, setReferredProfiles] = useState<Array<{
    id: string;
    full_name: string;
    email: string;
    mobile_number: string;
    created_at: string;
    referrer?: { full_name: string; email: string; referral_code: string };
  }>>([]);
  const [commissions, setCommissions] = useState<ReferralCommission[]>([]);
  const [referralSalaries, setReferralSalaries] = useState<Array<{
    memberPlanId: string;
    userId: string;
    member?: { id: string; full_name: string; email: string; mobile_number: string; referral_code: string };
    planName: string;
    planPrice: number;
    qualifyingCount: number;
    requiredCount: number;
    status: 'in_progress' | 'eligible_contact_support' | 'approved' | 'paid' | 'rejected';
    approvedSalaryAmount: number | null;
    paymentReference: string | null;
    adminNote: string | null;
    paidAt: string | null;
    purchasedAt: string;
  }>>([]);
  const [salaryInputs, setSalaryInputs] = useState<Record<string, { amount: string; ref: string; note: string }>>({});

  // Payment Settings
  const [paySettings, setPaySettings] = useState<PaymentSettings>({
    id: 1,
    account_holder_name: '',
    easypaisa_number: '',
    jazzcash_number: '',
    bank_name: '',
    bank_account_number: '',
    iban_number: '',
    qr_code_url: '',
    payment_instructions: '',
    payment_instructions_ur: '',
  });
  const [uploadingQr, setUploadingQr] = useState(false);

  // Support
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [replyStatuses, setReplyStatuses] = useState<Record<string, string>>({});

  // Transactions, Reports, Audit Logs, Website Settings
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [reports, setReports] = useState<{
    summary: {
      totalApprovedDepositAmount: number;
      totalPaidWithdrawalAmount: number;
      netCashflow: number;
      totalPlanSales: number;
      totalAdRewardsCredited: number;
      totalReferralCommissions: number;
    };
    byMethod: { easypaisa: number; jazzcash: number; bank: number };
    planBreakdown: Array<{ planName: string; count: number; revenue: number }>;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{
    id: string;
    actor_email: string | null;
    action: string;
    target_type: string;
    target_id: string | null;
    details: Record<string, unknown> | null;
    created_at: string;
  }>>([]);
  const [webSettings, setWebSettings] = useState<WebsiteSettings>({
    site_name: 'PKR EARN PAKISTAN',
    referral_commission_percent: 5,
    min_withdrawal: 20,
    max_withdrawal: 10000,
    support_whatsapp: '',
    support_email: '',
    announcement_en: '',
    announcement_ur: '',
    maintenance_mode: false,
  });

  function notify(type: 'ok' | 'err', msg: string) {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((c) => (c?.msg === msg ? null : c));
    }, 5000);
  }

  async function loadTabData(targetTab: AdminTab) {
    setLoading(true);
    try {
      if (targetTab === 'dashboard') {
        const res = await apiFetch<{ kpis: OverviewKpis }>('/api/admin/overview');
        setKpis(res.kpis);
      } else if (targetTab === 'members') {
        const res = await apiFetch<{ members: typeof members }>(
          `/api/admin/members?q=${encodeURIComponent(memberSearch)}`
        );
        setMembers(res.members);
      } else if (targetTab === 'deposits') {
        const res = await apiFetch<{ deposits: Deposit[] }>('/api/admin/deposits');
        setDeposits(res.deposits);
      } else if (targetTab === 'withdrawals') {
        const res = await apiFetch<{ withdrawals: Withdrawal[] }>('/api/admin/withdrawals');
        setWithdrawals(res.withdrawals);
      } else if (targetTab === 'plans') {
        const res = await apiFetch<{ plans: Plan[]; purchases: typeof planPurchases }>('/api/admin/plans');
        setPlans(res.plans);
        setPlanPurchases(res.purchases);
      } else if (targetTab === 'advertisements') {
        const res = await apiFetch<{ advertisements: Advertisement[] }>('/api/admin/advertisements');
        setAds(res.advertisements);
      } else if (targetTab === 'wallets') {
        const res = await apiFetch<{ wallets: typeof wallets; claims: typeof adClaims }>('/api/admin/wallets');
        setWallets(res.wallets);
        setAdClaims(res.claims);
      } else if (targetTab === 'referrals') {
        const [refRes, salRes] = await Promise.all([
          apiFetch<{
            referredProfiles: typeof referredProfiles;
            commissions: ReferralCommission[];
          }>('/api/admin/referrals'),
          apiFetch<{ salaries: typeof referralSalaries }>('/api/admin/referral-salaries'),
        ]);
        setReferredProfiles(refRes.referredProfiles);
        setCommissions(refRes.commissions);
        setReferralSalaries(salRes.salaries || []);
      } else if (targetTab === 'payment_settings') {
        const res = await apiFetch<{ paymentSettings: PaymentSettings }>('/api/admin/payment-settings');
        if (res.paymentSettings) setPaySettings(res.paymentSettings);
      } else if (targetTab === 'support') {
        const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/admin/support');
        setTickets(res.tickets);
      } else if (targetTab === 'transactions') {
        const res = await apiFetch<{ transactions: LedgerTransaction[] }>('/api/admin/transactions');
        setTransactions(res.transactions);
      } else if (targetTab === 'reports') {
        const res = await apiFetch<NonNullable<typeof reports>>('/api/admin/reports');
        setReports(res);
      } else if (targetTab === 'audit_logs') {
        const res = await apiFetch<{ logs: typeof auditLogs }>('/api/admin/audit-logs');
        setAuditLogs(res.logs);
      } else if (targetTab === 'website_settings') {
        const res = await apiFetch<{ websiteSettings: WebsiteSettings }>('/api/admin/website-settings');
        if (res.websiteSettings) setWebSettings(res.websiteSettings);
      }
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTabData(tab);
  }, [tab]);

  const adminNav: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(lang, 'adminDashboard'), icon: LayoutDashboard },
    { id: 'members', label: t(lang, 'adminMembers'), icon: Users },
    { id: 'deposits', label: t(lang, 'adminDeposits'), icon: ArrowDownToLine },
    { id: 'withdrawals', label: t(lang, 'adminWithdrawals'), icon: ArrowUpFromLine },
    { id: 'plans', label: t(lang, 'adminPlans'), icon: Crown },
    { id: 'advertisements', label: t(lang, 'adminAds'), icon: MonitorPlay },
    { id: 'wallets', label: t(lang, 'adminWallets'), icon: Wallet },
    { id: 'referrals', label: t(lang, 'adminReferrals'), icon: Users },
    { id: 'payment_settings', label: t(lang, 'adminPaymentSettings'), icon: Sliders },
    { id: 'support', label: t(lang, 'adminSupport'), icon: LifeBuoy },
    { id: 'transactions', label: t(lang, 'adminTransactions'), icon: History },
    { id: 'reports', label: t(lang, 'adminReports'), icon: BarChart3 },
    { id: 'audit_logs', label: t(lang, 'adminAuditLogs'), icon: FileText },
    { id: 'website_settings', label: t(lang, 'adminWebsiteSettings'), icon: Settings },
  ];

  // Action Handlers
  async function handleInspectMember(id: string) {
    try {
      const detail = await apiFetch<NonNullable<typeof selectedMemberDetail>>(`/api/admin/members/${id}`);
      setSelectedMemberDetail(detail);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to fetch member details');
    }
  }

  async function handleToggleMemberStatus(id: string, currentStatus: 'active' | 'suspended') {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/admin/members/${id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      notify('ok', `Member status changed to ${nextStatus}.`);
      await loadTabData('members');
      if (selectedMemberDetail?.member.id === id) {
        await handleInspectMember(id);
      }
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Status update failed');
    }
  }

  async function handleApproveDeposit(id: string) {
    try {
      await apiFetch(`/api/admin/deposits/${id}/approve`, {
        method: 'POST',
        body: { adminNote: depositNotes[id] || 'Approved' },
      });
      notify('ok', 'Deposit approved! Balance & referral commission credited automatically.');
      await loadTabData('deposits');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Approval failed');
    }
  }

  async function handleRejectDeposit(id: string) {
    try {
      await apiFetch(`/api/admin/deposits/${id}/reject`, {
        method: 'POST',
        body: { adminNote: depositNotes[id] || 'Rejected' },
      });
      notify('ok', 'Deposit rejected.');
      await loadTabData('deposits');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Rejection failed');
    }
  }

  async function handlePayWithdrawal(id: string) {
    const ref = (wdRefs[id] || '').trim();
    if (ref.length < 3) {
      notify('err', 'Please enter the actual payment transaction reference first.');
      return;
    }
    try {
      await apiFetch(`/api/admin/withdrawals/${id}/pay`, {
        method: 'POST',
        body: { paymentReference: ref, adminNote: wdNotes[id] || 'Paid' },
      });
      notify('ok', 'Withdrawal marked as Paid.');
      await loadTabData('withdrawals');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to pay withdrawal');
    }
  }

  async function handleRejectWithdrawal(id: string) {
    try {
      await apiFetch(`/api/admin/withdrawals/${id}/reject`, {
        method: 'POST',
        body: { adminNote: wdNotes[id] || 'Rejected — Refunded to Reward Balance' },
      });
      notify('ok', 'Withdrawal rejected and held funds refunded to member.');
      await loadTabData('withdrawals');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to reject withdrawal');
    }
  }

  async function handleSavePlan(e: FormEvent) {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      await apiFetch(`/api/admin/plans/${editingPlan.id}`, {
        method: 'PATCH',
        body: {
          price: editingPlan.price,
          durationDays: editingPlan.duration_days,
          dailyAds: editingPlan.daily_ads,
          rewardPerAd: editingPlan.reward_per_ad,
          totalScheduledReward: editingPlan.total_scheduled_reward,
          isActive: editingPlan.is_active,
        },
      });
      setEditingPlan(null);
      notify('ok', 'Plan updated successfully.');
      await loadTabData('plans');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Plan update failed');
    }
  }

  async function handleCreateAd(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/advertisements', {
        method: 'POST',
        body: {
          title: adTitle,
          titleUr: adTitleUr,
          description: adDesc,
          descriptionUr: adDescUr,
          mediaUrl: adMediaUrl,
          targetUrl: adTargetUrl,
          durationSeconds: Number(adDuration),
          isActive: true,
        },
      });
      setAdTitle('');
      setAdTitleUr('');
      setAdDesc('');
      setAdDescUr('');
      setAdMediaUrl('');
      setAdTargetUrl('');
      setAdDuration('15');
      notify('ok', 'Advertisement created.');
      await loadTabData('advertisements');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to create advertisement');
    }
  }

  async function handleToggleAd(ad: Advertisement) {
    try {
      await apiFetch(`/api/admin/advertisements/${ad.id}`, {
        method: 'PATCH',
        body: { isActive: !ad.is_active },
      });
      await loadTabData('advertisements');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to update advertisement');
    }
  }

  async function handleDeleteAd(id: string) {
    try {
      await apiFetch(`/api/admin/advertisements/${id}`, { method: 'DELETE' });
      notify('ok', 'Advertisement deleted.');
      await loadTabData('advertisements');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to delete advertisement');
    }
  }

  async function handleUploadQrImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    try {
      const payload = await fileToBase64(file);
      const res = await apiFetch<{ url: string }>('/api/member/upload', {
        method: 'POST',
        body: { ...payload, folder: 'qr' },
      });
      setPaySettings((p) => ({ ...p, qr_code_url: res.url }));
      notify('ok', 'QR Code uploaded. Click Save Payment Settings to apply.');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'QR upload failed');
    } finally {
      setUploadingQr(false);
    }
  }

  async function handleSavePaymentSettings(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ paymentSettings?: PaymentSettings }>('/api/admin/payment-settings', {
        method: 'PUT',
        body: {
          accountHolderName: paySettings.account_holder_name,
          easypaisaNumber: paySettings.easypaisa_number,
          jazzcashNumber: paySettings.jazzcash_number,
          bankName: paySettings.bank_name,
          bankAccountNumber: paySettings.bank_account_number,
          ibanNumber: paySettings.iban_number,
          qrCodeUrl: paySettings.qr_code_url,
          paymentInstructions: paySettings.payment_instructions,
          paymentInstructionsUr: paySettings.payment_instructions_ur,
        },
      });
      if (res.paymentSettings) {
        setPaySettings(res.paymentSettings);
      }
      notify('ok', 'Payment settings saved and live for all members.');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to save payment settings');
    }
  }

  async function handleReplySupport(ticket: SupportTicket) {
    const targetStatus =
      replyStatuses[ticket.id] || (ticket.status === 'open' ? 'resolved' : ticket.status);
    try {
      await apiFetch(`/api/admin/support/${ticket.id}`, {
        method: 'PATCH',
        body: {
          adminReply: replyTexts[ticket.id] ?? ticket.admin_reply ?? '',
          status: targetStatus,
        },
      });
      notify('ok', 'Support reply saved.');
      await loadTabData('support');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to reply to ticket');
    }
  }

  async function handleProcessReferralSalary(
    item: (typeof referralSalaries)[number],
    action: 'approve' | 'pay' | 'reject'
  ) {
    const inputs = salaryInputs[item.memberPlanId] || { amount: '', ref: '', note: '' };
    const amountVal = inputs.amount || (item.approvedSalaryAmount ? String(item.approvedSalaryAmount) : '');
    const refVal = inputs.ref || item.paymentReference || '';
    const noteVal = inputs.note || item.adminNote || '';
    try {
      await apiFetch(`/api/admin/referral-salaries/${item.memberPlanId}/process`, {
        method: 'POST',
        body: {
          action,
          approvedSalaryAmount: amountVal ? Number(amountVal) : undefined,
          paymentReference: refVal || undefined,
          adminNote: noteVal || undefined,
        },
      });
      notify(
        'ok',
        action === 'pay'
          ? 'Separate 15-day referral salary marked as Paid.'
          : action === 'approve'
            ? 'Referral salary verified and approved separately.'
            : 'Referral salary claim rejected.'
      );
      setSalaryInputs((prev) => {
        const next = { ...prev };
        delete next[item.memberPlanId];
        return next;
      });
      await loadTabData('referrals');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to process referral salary');
    }
  }

  async function handleSaveWebsiteSettings(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/website-settings', {
        method: 'PUT',
        body: {
          siteName: webSettings.site_name,
          referralCommissionPercent: webSettings.referral_commission_percent,
          minWithdrawal: webSettings.min_withdrawal,
          maxWithdrawal: webSettings.max_withdrawal,
          supportWhatsapp: webSettings.support_whatsapp,
          supportEmail: webSettings.support_email,
          announcementEn: webSettings.announcement_en,
          announcementUr: webSettings.announcement_ur,
          maintenanceMode: webSettings.maintenance_mode,
        },
      });
      notify('ok', 'Website settings updated.');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to update website settings');
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#252525] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 bg-white border-e border-[#E8D5A3] min-h-screen sticky top-0 h-screen">
        <div className="p-5 border-b border-[#E8D5A3] flex items-center gap-2.5">
          <VipLogo size={34} />
          <div className="min-w-0">
            <div className="font-display text-base font-bold text-[#252525] truncate">
              {t(lang, 'adminTitle')}
            </div>
            <div className="text-xs text-[#B88E1E] font-medium truncate">
              {adminProfile.email}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {adminNav.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'vip-gold-gradient text-[#252525] font-bold shadow-sm'
                    : 'text-[#252525]/80 hover:bg-[#FAF9F6]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#252525]' : 'text-[#D4AF37]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E8D5A3] space-y-2">
          <button
            type="button"
            onClick={onBackToMember}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold text-[#252525] flex items-center justify-center gap-2 hover:border-[#D4AF37] cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#D4AF37]" />
            <span>{t(lang, 'backToSite')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-white text-xs font-semibold text-[#252525] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#D4AF37]" />
            <span>{lang === 'en' ? 'اردو' : 'English'}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[42px] px-3 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(lang, 'logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E8D5A3] h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open admin menu"
              className="lg:hidden min-w-[44px] min-h-[44px] -ms-2 flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Shield className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <h1 className="text-sm sm:text-base font-bold text-[#252525] truncate">
              {adminNav.find((n) => n.id === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadTabData(tab)}
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="lg:hidden min-h-[40px] px-2.5 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold cursor-pointer"
            >
              {lang === 'en' ? 'اردو' : 'EN'}
            </button>
          </div>
        </header>

        {toast && (
          <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{toast.msg}</span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
          {/* 1. DASHBOARD */}
          {tab === 'dashboard' && kpis && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Members', val: kpis.totalMembers },
                { label: 'New Members (7d)', val: kpis.newMembers },
                { label: 'Active Members', val: kpis.activeMembers },
                { label: 'Suspended Members', val: kpis.suspendedMembers },
                { label: 'Total Deposits', val: `${kpis.totalDepositsCount} (${formatPkr(kpis.totalDepositsAmount)})` },
                { label: 'Pending Deposits', val: kpis.pendingDepositsCount, highlight: kpis.pendingDepositsCount > 0 },
                { label: 'Approved Deposits', val: kpis.approvedDepositsCount },
                { label: 'Rejected Deposits', val: kpis.rejectedDepositsCount },
                { label: 'Pending Withdrawals', val: `${kpis.pendingWithdrawalsCount} (${formatPkr(kpis.pendingWithdrawalsAmount)})`, highlight: kpis.pendingWithdrawalsCount > 0 },
                { label: 'Paid Withdrawals', val: `${kpis.paidWithdrawalsCount} (${formatPkr(kpis.paidWithdrawalsAmount)})` },
                { label: 'Active Plans', val: kpis.activePlansCount },
                { label: 'Advertisements', val: `${kpis.activeAdvertisementsCount} / ${kpis.advertisementsCount}` },
                { label: 'Referral Commissions', val: `${kpis.totalReferralsCommissionCount} (${formatPkr(kpis.totalReferralsCommissionAmount)})` },
                { label: 'Support Requests', val: `${kpis.openSupportCount} open / ${kpis.totalSupportCount}` },
              ].map((card) => (
                <div
                  key={card.label}
                  className={`bg-white rounded-2xl p-4 border ${
                    card.highlight ? 'border-[#D4AF37]' : 'border-[#E8D5A3]'
                  }`}
                >
                  <div className="text-xs text-[#252525]/70">{card.label}</div>
                  <div className="mt-1.5 font-mono-num text-lg sm:text-xl font-bold text-[#252525]">
                    {card.val}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. MEMBER MANAGEMENT */}
          {tab === 'members' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadTabData('members');
                }}
                className="bg-white border border-[#E8D5A3] rounded-2xl p-4 flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#252525]/50 absolute start-3.5 top-3.5" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search by full name, email, or mobile number..."
                    className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                >
                  Search Members
                </button>
              </form>

              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-4 sm:p-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E8D5A3] text-xs text-[#252525]/65">
                      <th className="py-2.5 pe-3 text-start">Member</th>
                      <th className="py-2.5 pe-3 text-start">Mobile</th>
                      <th className="py-2.5 pe-3 text-end">Deposit Bal</th>
                      <th className="py-2.5 pe-3 text-end">Reward Bal</th>
                      <th className="py-2.5 pe-3 text-start">Status</th>
                      <th className="py-2.5 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D5A3]/50">
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 pe-3">
                          <div className="font-bold text-[#252525]">{m.full_name}</div>
                          <div className="text-xs text-[#252525]/65">{m.email}</div>
                        </td>
                        <td className="py-3 pe-3 font-mono-num text-xs">{m.mobile_number}</td>
                        <td className="py-3 pe-3 text-end font-mono-num font-semibold">
                          {formatPkr(m.wallet?.deposit_balance || 0)}
                        </td>
                        <td className="py-3 pe-3 text-end font-mono-num font-semibold text-[#B88E1E]">
                          {formatPkr(m.wallet?.reward_balance || 0)}
                        </td>
                        <td className="py-3 pe-3 text-xs font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded border ${
                              m.status === 'active'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                          >
                            {m.status}
                          </span>
                        </td>
                        <td className="py-3 text-end whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => handleInspectMember(m.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold cursor-pointer"
                          >
                            Profile
                          </button>
                          {m.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleToggleMemberStatus(m.id, m.status)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                m.status === 'active'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {m.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedMemberDetail && (
                <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8D5A3] pb-3">
                    <div>
                      <h3 className="font-display text-xl font-bold">{selectedMemberDetail.member.full_name}</h3>
                      <div className="text-xs text-[#252525]/70">
                        {selectedMemberDetail.member.email} · {selectedMemberDetail.member.mobile_number} · Code:{' '}
                        {selectedMemberDetail.member.referral_code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMemberDetail(null)}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#FAF9F6] cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                      <div>Deposit Balance</div>
                      <div className="font-mono-num font-bold text-base mt-1">
                        {formatPkr(selectedMemberDetail.wallet?.deposit_balance || 0)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                      <div>Reward Balance</div>
                      <div className="font-mono-num font-bold text-base text-[#B88E1E] mt-1">
                        {formatPkr(selectedMemberDetail.wallet?.reward_balance || 0)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                      <div>Plan Purchases</div>
                      <div className="font-mono-num font-bold text-base mt-1">
                        {selectedMemberDetail.memberPlans.length}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E8D5A3]">
                      <div>Referrals</div>
                      <div className="font-mono-num font-bold text-base mt-1">
                        {selectedMemberDetail.referrals.length}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div>
                      <div className="font-bold mb-2">Deposits ({selectedMemberDetail.deposits.length})</div>
                      {selectedMemberDetail.deposits.map((d) => (
                        <div key={d.id} className="py-1.5 border-b border-[#E8D5A3]/50 flex justify-between">
                          <span>
                            {d.method.toUpperCase()} · {d.transaction_id} ({d.status})
                          </span>
                          <span className="font-mono-num font-bold">{formatPkr(d.amount)}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="font-bold mb-2">Withdrawals ({selectedMemberDetail.withdrawals.length})</div>
                      {selectedMemberDetail.withdrawals.map((w) => (
                        <div key={w.id} className="py-1.5 border-b border-[#E8D5A3]/50 flex justify-between">
                          <span>
                            {w.method.toUpperCase()} · {w.mobile_number} ({w.status})
                          </span>
                          <span className="font-mono-num font-bold">{formatPkr(w.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. DEPOSIT MANAGEMENT */}
          {tab === 'deposits' && (
            <div className="space-y-4">
              {deposits.length === 0 ? (
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-6 text-sm text-[#252525]/70">
                  No deposit requests yet.
                </div>
              ) : (
                deposits.map((d) => (
                  <div
                    key={d.id}
                    className="bg-white border border-[#E8D5A3] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 text-xs sm:text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base text-[#252525]">
                          {d.member?.full_name || 'Member'}
                        </span>
                        <span className="text-[#252525]/65">({d.member?.mobile_number})</span>
                        <span className="font-mono-num font-bold text-[#B88E1E]">{formatPkr(d.amount)}</span>
                      </div>
                      <div className="text-xs text-[#252525]/75 font-mono-num">
                        {d.method.toUpperCase()} · TRX: {d.transaction_id} · {formatDateTime(d.created_at)}
                      </div>
                      <div className="flex items-center gap-3 pt-1">
                        {d.receipt_url ? (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(d.receipt_url)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B88E1E] hover:underline cursor-pointer"
                          >
                            <ImageIcon className="w-4 h-4" />
                            <span>Inspect Payment Receipt</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#252525]/50">Receipt unavailable</span>
                        )}
                        <span className="text-xs font-bold uppercase">{d.status}</span>
                      </div>
                    </div>

                    {d.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={depositNotes[d.id] || ''}
                          onChange={(e) => setDepositNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                          placeholder="Optional admin note"
                          className="min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleApproveDeposit(d.id)}
                          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectDeposit(d.id)}
                          className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 4. WITHDRAWAL MANAGEMENT */}
          {tab === 'withdrawals' && (
            <div className="space-y-4">
              {withdrawals.length === 0 ? (
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-6 text-sm text-[#252525]/70">
                  No withdrawal requests yet.
                </div>
              ) : (
                withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="bg-white border border-[#E8D5A3] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs sm:text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base">{w.member?.full_name || w.account_holder_name}</span>
                        <span className="font-mono-num font-bold text-[#B88E1E]">{formatPkr(w.amount)}</span>
                        <span className="text-xs font-bold uppercase">{w.status}</span>
                      </div>
                      <div className="text-xs text-[#252525]/75">
                        Pay To: <strong>{w.account_holder_name}</strong> ·{' '}
                        <span className="font-mono-num">{w.mobile_number}</span> ({w.method.toUpperCase()})
                      </div>
                      <div className="text-xs font-mono-num text-[#252525]/60">
                        {formatDateTime(w.created_at)}
                        {w.payment_reference ? ` · Ref: ${w.payment_reference}` : ''}
                      </div>
                    </div>

                    {w.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={wdRefs[w.id] || ''}
                          onChange={(e) => setWdRefs((prev) => ({ ...prev, [w.id]: e.target.value }))}
                          placeholder="Payment TX Reference *"
                          className="min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-mono-num"
                        />
                        <input
                          type="text"
                          value={wdNotes[w.id] || ''}
                          onChange={(e) => setWdNotes((prev) => ({ ...prev, [w.id]: e.target.value }))}
                          placeholder="Note (optional)"
                          className="min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handlePayWithdrawal(w.id)}
                          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectWithdrawal(w.id)}
                          className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          Reject &amp; Refund
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 5. PLAN MANAGEMENT */}
          {tab === 'plans' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {plans.map((p) => (
                  <div key={p.id} className="bg-white border border-[#E8D5A3] rounded-2xl p-5 space-y-3">
                    <div className="flex justify-between text-xs font-bold text-[#B88E1E]">
                      <span>{p.name}</span>
                      <span>{p.is_active ? 'Active' : 'Disabled'}</span>
                    </div>
                    <div className="font-mono-num text-2xl font-bold">{formatPkr(p.price)}</div>
                    <div className="text-xs space-y-1 text-[#252525]/80">
                      <div>Duration: {p.duration_days} days</div>
                      <div>Daily Ads: {p.daily_ads}</div>
                      <div>Reward / Ad: {formatPkr(p.reward_per_ad)}</div>
                      <div>Total Reward: {formatPkr(p.total_scheduled_reward)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingPlan(p)}
                      className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#FAF9F6] text-xs font-bold cursor-pointer"
                    >
                      Edit Plan
                    </button>
                  </div>
                ))}
              </div>

              {editingPlan && (
                <form
                  onSubmit={handleSavePlan}
                  className="bg-white border border-[#D4AF37] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex justify-between items-center">
                    <h3 className="font-display text-xl font-bold">Edit {editingPlan.name}</h3>
                    <button type="button" onClick={() => setEditingPlan(null)} className="cursor-pointer">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Price (PKR)</label>
                      <input
                        type="number"
                        value={editingPlan.price}
                        onChange={(e) => setEditingPlan({ ...editingPlan, price: Number(e.target.value) })}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Duration (Days)</label>
                      <input
                        type="number"
                        value={editingPlan.duration_days}
                        onChange={(e) =>
                          setEditingPlan({ ...editingPlan, duration_days: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Daily Ads</label>
                      <input
                        type="number"
                        value={editingPlan.daily_ads}
                        onChange={(e) =>
                          setEditingPlan({ ...editingPlan, daily_ads: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Reward / Ad</label>
                      <input
                        type="number"
                        value={editingPlan.reward_per_ad}
                        onChange={(e) =>
                          setEditingPlan({ ...editingPlan, reward_per_ad: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Total Reward</label>
                      <input
                        type="number"
                        value={editingPlan.total_scheduled_reward}
                        onChange={(e) =>
                          setEditingPlan({
                            ...editingPlan,
                            total_scheduled_reward: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E8D5A3]"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={editingPlan.is_active}
                      onChange={(e) => setEditingPlan({ ...editingPlan, is_active: e.target.checked })}
                    />
                    <span>Plan Active</span>
                  </label>
                  <button
                    type="submit"
                    className="min-h-[42px] px-5 rounded-xl vip-gold-gradient text-xs font-bold cursor-pointer"
                  >
                    Save Plan Changes
                  </button>
                </form>
              )}

              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
                <h3 className="font-display text-lg font-bold mb-3">Recent Plan Purchases</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                      <th className="py-2 text-start">Member</th>
                      <th className="py-2 text-start">Plan</th>
                      <th className="py-2 text-end">Price</th>
                      <th className="py-2 text-end">Ads Done</th>
                      <th className="py-2 text-start">Expires</th>
                      <th className="py-2 text-start">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D5A3]/50">
                    {planPurchases.map((mp) => (
                      <tr key={mp.id}>
                        <td className="py-2.5">{mp.member?.full_name || 'Member'}</td>
                        <td className="py-2.5 font-semibold">{mp.plan_name}</td>
                        <td className="py-2.5 text-end font-mono-num">{formatPkr(mp.price)}</td>
                        <td className="py-2.5 text-end font-mono-num">{mp.ads_completed}</td>
                        <td className="py-2.5 font-mono-num">{formatDate(mp.expires_at)}</td>
                        <td className="py-2.5 uppercase font-semibold">{mp.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. ADVERTISEMENT MANAGEMENT */}
          {tab === 'advertisements' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                <h2 className="font-display text-xl font-bold mb-1">Add New Advertisement</h2>
                <p className="text-xs text-[#252525]/70 mb-4">
                  Rewards are calculated automatically from each member&apos;s active plan after watching the full ad duration and clicking Claim Now.
                </p>
                <form onSubmit={handleCreateAd} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder="Advertisement Title (English) *"
                      className="min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                    <input
                      type="text"
                      value={adTitleUr}
                      onChange={(e) => setAdTitleUr(e.target.value)}
                      placeholder="Advertisement Title (Urdu - Optional)"
                      className="min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                    <input
                      type="url"
                      value={adMediaUrl}
                      onChange={(e) => setAdMediaUrl(e.target.value)}
                      placeholder="Banner Image URL (https://...)"
                      className="min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                    <input
                      type="url"
                      value={adTargetUrl}
                      onChange={(e) => setAdTargetUrl(e.target.value)}
                      placeholder="Destination Link URL (https://...)"
                      className="min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={adDesc}
                      onChange={(e) => setAdDesc(e.target.value)}
                      placeholder="Description (English) *"
                      className="sm:col-span-2 min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                    />
                    <input
                      type="number"
                      min={5}
                      max={120}
                      required
                      value={adDuration}
                      onChange={(e) => setAdDuration(e.target.value)}
                      placeholder="Duration (seconds)"
                      className="min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm font-mono-num"
                    />
                  </div>
                  <input
                    type="text"
                    value={adDescUr}
                    onChange={(e) => setAdDescUr(e.target.value)}
                    placeholder="Description (Urdu - Optional)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-6 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                  >
                    Publish Advertisement
                  </button>
                </form>
              </div>

              <div className="space-y-3">
                {ads.map((ad) => (
                  <div
                    key={ad.id}
                    className="bg-white border border-[#E8D5A3] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="font-bold text-sm">{ad.title}</div>
                      <div className="text-xs text-[#252525]/70 mt-0.5">{ad.description}</div>
                      <div className="text-xs font-mono-num text-[#B88E1E] mt-1">
                        Viewing Duration: {ad.duration_seconds}s · {ad.is_active ? 'Active' : 'Paused'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleAd(ad)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#E8D5A3] bg-[#FAF9F6] text-xs font-semibold cursor-pointer"
                      >
                        {ad.is_active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAd(ad.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. WALLET & REWARD MANAGEMENT */}
          {tab === 'wallets' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
                <h2 className="font-display text-xl font-bold mb-3">Member Wallets</h2>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                      <th className="py-2 text-start">Member</th>
                      <th className="py-2 text-end">Deposit Bal</th>
                      <th className="py-2 text-end">Reward Bal</th>
                      <th className="py-2 text-end">Held</th>
                      <th className="py-2 text-end">Total Earned</th>
                      <th className="py-2 text-end">Withdrawn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D5A3]/50">
                    {wallets.map((w) => (
                      <tr key={w.user_id}>
                        <td className="py-2.5">
                          <div className="font-bold">{w.member?.full_name || 'Member'}</div>
                          <div className="text-[#252525]/60">{w.member?.email}</div>
                        </td>
                        <td className="py-2.5 text-end font-mono-num">{formatPkr(w.deposit_balance)}</td>
                        <td className="py-2.5 text-end font-mono-num font-bold text-[#B88E1E]">
                          {formatPkr(w.reward_balance)}
                        </td>
                        <td className="py-2.5 text-end font-mono-num">{formatPkr(w.held_withdrawal_balance)}</td>
                        <td className="py-2.5 text-end font-mono-num">{formatPkr(w.total_earned)}</td>
                        <td className="py-2.5 text-end font-mono-num">{formatPkr(w.total_withdrawn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
                <h3 className="font-display text-lg font-bold mb-3">Automatic Advertisement Reward Claims</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                      <th className="py-2 text-start">Time</th>
                      <th className="py-2 text-start">Member</th>
                      <th className="py-2 text-start">Plan</th>
                      <th className="py-2 text-end">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8D5A3]/50">
                    {adClaims.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 font-mono-num">{formatDateTime(c.claimed_at)}</td>
                        <td className="py-2.5">{c.member?.full_name}</td>
                        <td className="py-2.5">{c.plan?.plan_name}</td>
                        <td className="py-2.5 text-end font-mono-num font-bold text-emerald-700">
                          +{formatPkr(c.reward_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 8. REFERRAL MANAGEMENT */}
          {tab === 'referrals' && (
            <div className="space-y-6">
              {/* Separate 15-Day Referral Salary Verification & Payouts */}
              <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#252525]">
                    Separate 15-Day Referral Salary Verification (10 Qualifying Referrals)
                  </h2>
                  <p className="text-xs text-[#252525]/70 mt-1">
                    Completely separate from daily ad earnings &amp; wallet balances. Verify qualifying referrals (members who activated a plan equal to or higher than the referrer&apos;s plan, up to Rs 10,000) and enter the approved plan-level salary manually.
                  </p>
                </div>

                {referralSalaries.length === 0 ? (
                  <p className="text-xs text-[#252525]/65">No active or past member plans found yet.</p>
                ) : (
                  <div className="space-y-3">
                    {referralSalaries.map((item) => {
                      const inp = salaryInputs[item.memberPlanId] || {
                        amount: item.approvedSalaryAmount ? String(item.approvedSalaryAmount) : '',
                        ref: item.paymentReference || '',
                        note: item.adminNote || '',
                      };
                      const eligible = item.qualifyingCount >= item.requiredCount;
                      return (
                        <div
                          key={item.memberPlanId}
                          className={`p-4 rounded-xl border space-y-3 ${
                            item.status === 'eligible_contact_support'
                              ? 'bg-amber-50/70 border-[#D4AF37]'
                              : 'bg-[#FAF9F6] border-[#E8D5A3]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-sm text-[#252525]">
                                {item.member?.full_name || 'Member'} ·{' '}
                                <span className="font-mono-num text-[#B88E1E]">
                                  {item.member?.referral_code}
                                </span>
                              </div>
                              <div className="text-xs text-[#252525]/70">
                                {item.member?.email} · {item.member?.mobile_number} · Plan:{' '}
                                <strong>{item.planName}</strong> ({formatPkr(item.planPrice)})
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-end">
                                <div className="font-mono-num text-sm font-bold text-[#252525]">
                                  {item.qualifyingCount} / {item.requiredCount} qualifying
                                </div>
                                <div className="text-[11px] text-[#252525]/65">
                                  Min {formatPkr(item.planPrice)} – Rs 10,000
                                </div>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-md text-xs font-bold uppercase border ${
                                  item.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : item.status === 'approved'
                                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                                      : item.status === 'eligible_contact_support'
                                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                                        : item.status === 'rejected'
                                          ? 'bg-red-50 text-red-700 border-red-200'
                                          : 'bg-white text-[#252525]/75 border-[#E8D5A3]'
                                }`}
                              >
                                {item.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                            <input
                              type="number"
                              min={1}
                              disabled={item.status === 'approved' || item.status === 'paid'}
                              placeholder="Approved Salary (PKR)"
                              value={inp.amount}
                              onChange={(e) =>
                                setSalaryInputs((p) => ({
                                  ...p,
                                  [item.memberPlanId]: { ...inp, amount: e.target.value },
                                }))
                              }
                              className="min-h-[40px] px-3 rounded-lg border border-[#E8D5A3] bg-white text-xs font-mono-num disabled:opacity-60"
                            />
                            <input
                              type="text"
                              disabled={item.status !== 'approved'}
                              placeholder="Payment Reference (for Paid)"
                              value={inp.ref}
                              onChange={(e) =>
                                setSalaryInputs((p) => ({
                                  ...p,
                                  [item.memberPlanId]: { ...inp, ref: e.target.value },
                                }))
                              }
                              className="min-h-[40px] px-3 rounded-lg border border-[#E8D5A3] bg-white text-xs font-mono-num disabled:opacity-60"
                            />
                            <input
                              type="text"
                              disabled={item.status === 'paid'}
                              placeholder="Admin Verification Note"
                              value={inp.note}
                              onChange={(e) =>
                                setSalaryInputs((p) => ({
                                  ...p,
                                  [item.memberPlanId]: { ...inp, note: e.target.value },
                                }))
                              }
                              className="min-h-[40px] px-3 rounded-lg border border-[#E8D5A3] bg-white text-xs sm:col-span-2 disabled:opacity-60"
                            />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={
                                !eligible ||
                                !['in_progress', 'eligible_contact_support'].includes(item.status)
                              }
                              onClick={() => handleProcessReferralSalary(item, 'approve')}
                              className="min-h-[38px] px-3.5 rounded-lg border border-[#D4AF37] bg-white text-xs font-bold text-[#252525] disabled:opacity-45 cursor-pointer"
                            >
                              Verify &amp; Approve Salary
                            </button>
                            <button
                              type="button"
                              disabled={!eligible || item.status !== 'approved'}
                              onClick={() => handleProcessReferralSalary(item, 'pay')}
                              className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
                            >
                              Mark Paid Separately
                            </button>
                            <button
                              type="button"
                              disabled={item.status === 'paid' || item.status === 'rejected'}
                              onClick={() => handleProcessReferralSalary(item, 'reject')}
                              className="min-h-[38px] px-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold disabled:opacity-45 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
                  <h2 className="font-display text-xl font-bold mb-3">Referred Registrations</h2>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                        <th className="py-2 text-start">Member</th>
                        <th className="py-2 text-start">Referred By</th>
                        <th className="py-2 text-start">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8D5A3]/50">
                      {referredProfiles.map((rp) => (
                        <tr key={rp.id}>
                          <td className="py-2.5">
                            <div className="font-bold">{rp.full_name}</div>
                            <div className="text-[#252525]/60">{rp.mobile_number}</div>
                          </td>
                          <td className="py-2.5">
                            <div>{rp.referrer?.full_name}</div>
                            <div className="font-mono-num text-[#B88E1E]">{rp.referrer?.referral_code}</div>
                          </td>
                          <td className="py-2.5 font-mono-num">{formatDate(rp.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
                  <h2 className="font-display text-xl font-bold mb-3">Commission History</h2>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                        <th className="py-2 text-start">Referrer</th>
                        <th className="py-2 text-start">From Member</th>
                        <th className="py-2 text-end">Deposit</th>
                        <th className="py-2 text-end">Commission</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8D5A3]/50">
                      {commissions.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 font-bold">{c.referrer?.full_name}</td>
                          <td className="py-2.5">{c.referred?.full_name}</td>
                          <td className="py-2.5 text-end font-mono-num">{formatPkr(c.deposit_amount)}</td>
                          <td className="py-2.5 text-end font-mono-num font-bold text-emerald-700">
                            +{formatPkr(c.commission_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 9. PAYMENT SETTINGS */}
          {tab === 'payment_settings' && (
            <form
              onSubmit={handleSavePaymentSettings}
              className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <h2 className="font-display text-2xl font-bold">{t(lang, 'adminPaymentSettings')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-bold mb-1">Account Holder Name</label>
                  <input
                    type="text"
                    required
                    value={paySettings.account_holder_name}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, account_holder_name: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Easypaisa Number</label>
                  <input
                    type="text"
                    value={paySettings.easypaisa_number}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, easypaisa_number: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">JazzCash Number</label>
                  <input
                    type="text"
                    value={paySettings.jazzcash_number}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, jazzcash_number: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={paySettings.bank_name}
                    onChange={(e) => setPaySettings({ ...paySettings, bank_name: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Bank Account Number</label>
                  <input
                    type="text"
                    value={paySettings.bank_account_number}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, bank_account_number: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">IBAN Number</label>
                  <input
                    type="text"
                    value={paySettings.iban_number}
                    onChange={(e) => setPaySettings({ ...paySettings, iban_number: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="space-y-2">
                  <label className="block text-xs font-bold">QR Code Image URL or Upload</label>
                  <input
                    type="url"
                    value={paySettings.qr_code_url}
                    onChange={(e) => setPaySettings({ ...paySettings, qr_code_url: e.target.value })}
                    placeholder="https://... (Leave blank to auto-generate QR)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                  />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadQrImage}
                    className="w-full text-xs"
                  />
                  {uploadingQr && <div className="text-xs text-[#B88E1E]">Uploading QR...</div>}
                </div>
                <div className="flex justify-center">
                  <QrCodeDisplay
                    value={
                      paySettings.easypaisa_number ||
                      paySettings.jazzcash_number ||
                      paySettings.iban_number ||
                      'PKR EARN PAKISTAN'
                    }
                    imageUrl={paySettings.qr_code_url}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1">Instructions (English)</label>
                  <textarea
                    rows={3}
                    value={paySettings.payment_instructions}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, payment_instructions: e.target.value })
                    }
                    className="w-full p-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Instructions (Urdu)</label>
                  <textarea
                    rows={3}
                    dir="rtl"
                    value={paySettings.payment_instructions_ur}
                    onChange={(e) =>
                      setPaySettings({ ...paySettings, payment_instructions_ur: e.target.value })
                    }
                    className="w-full p-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="min-h-[46px] px-6 rounded-xl vip-gold-gradient text-sm font-bold text-[#252525] cursor-pointer"
              >
                Save Payment Settings
              </button>
            </form>
          )}

          {/* 10. CUSTOMER SUPPORT */}
          {tab === 'support' && (
            <div className="space-y-4">
              {tickets.length === 0 ? (
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-6 text-sm text-[#252525]/70">
                  No support tickets yet.
                </div>
              ) : (
                tickets.map((tk) => (
                  <div key={tk.id} className="bg-white border border-[#E8D5A3] rounded-2xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-base">{tk.subject}</div>
                        <div className="text-xs text-[#252525]/65">
                          {tk.member?.full_name} ({tk.member?.email} · {tk.member?.mobile_number}) ·{' '}
                          {tk.category}
                        </div>
                      </div>
                      <span className="text-xs font-bold uppercase px-2.5 py-1 rounded bg-[#FAF9F6] border border-[#E8D5A3]">
                        {tk.status}
                      </span>
                    </div>
                    <p className="text-sm text-[#252525]/85">{tk.message}</p>
                    {tk.screenshot_url && (
                      <button
                        type="button"
                        onClick={() => setPreviewImg(tk.screenshot_url)}
                        className="text-xs font-bold text-[#B88E1E] hover:underline cursor-pointer"
                      >
                        View Member Screenshot
                      </button>
                    )}
                    <div className="pt-3 border-t border-[#E8D5A3]/70 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replyTexts[tk.id] ?? tk.admin_reply ?? ''}
                        onChange={(e) => setReplyTexts((p) => ({ ...p, [tk.id]: e.target.value }))}
                        placeholder="Write reply to member..."
                        className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                      />
                      <select
                        value={replyStatuses[tk.id] || (tk.status === 'open' ? 'resolved' : tk.status)}
                        onChange={(e) => setReplyStatuses((p) => ({ ...p, [tk.id]: e.target.value }))}
                        className="min-h-[42px] px-3 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleReplySupport(tk)}
                        className="min-h-[42px] px-4 rounded-xl vip-gold-gradient text-xs font-bold text-[#252525] cursor-pointer"
                      >
                        Send Reply
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 11. TRANSACTION HISTORY */}
          {tab === 'transactions' && (
            <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
              <h2 className="font-display text-xl font-bold mb-4">{t(lang, 'adminTransactions')}</h2>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                    <th className="py-2 text-start">Time</th>
                    <th className="py-2 text-start">Member</th>
                    <th className="py-2 text-start">Type</th>
                    <th className="py-2 text-start">Description</th>
                    <th className="py-2 text-end">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8D5A3]/50">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 font-mono-num whitespace-nowrap">{formatDateTime(tx.created_at)}</td>
                      <td className="py-2.5">{tx.member?.full_name || 'Member'}</td>
                      <td className="py-2.5 uppercase font-semibold">{tx.type}</td>
                      <td className="py-2.5">{tx.description}</td>
                      <td
                        className={`py-2.5 text-end font-mono-num font-bold ${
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

          {/* 12. REPORTS & ANALYTICS */}
          {tab === 'reports' && reports && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <div className="text-xs text-[#252525]/70">Approved Deposits</div>
                  <div className="font-mono-num text-2xl font-bold mt-1">
                    {formatPkr(reports.summary.totalApprovedDepositAmount)}
                  </div>
                </div>
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <div className="text-xs text-[#252525]/70">Paid Withdrawals</div>
                  <div className="font-mono-num text-2xl font-bold mt-1">
                    {formatPkr(reports.summary.totalPaidWithdrawalAmount)}
                  </div>
                </div>
                <div className="bg-white border border-[#D4AF37] rounded-2xl p-5">
                  <div className="text-xs text-[#B88E1E] font-semibold">Net Cashflow</div>
                  <div className="font-mono-num text-2xl font-bold mt-1">
                    {formatPkr(reports.summary.netCashflow)}
                  </div>
                </div>
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <div className="text-xs text-[#252525]/70">Total Plan Sales</div>
                  <div className="font-mono-num text-xl font-bold mt-1">
                    {formatPkr(reports.summary.totalPlanSales)}
                  </div>
                </div>
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <div className="text-xs text-[#252525]/70">Automatic Ad Rewards Credited</div>
                  <div className="font-mono-num text-xl font-bold mt-1">
                    {formatPkr(reports.summary.totalAdRewardsCredited)}
                  </div>
                </div>
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <div className="text-xs text-[#252525]/70">Referral Commissions Paid</div>
                  <div className="font-mono-num text-xl font-bold mt-1">
                    {formatPkr(reports.summary.totalReferralCommissions)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <h3 className="font-display text-lg font-bold mb-3">Approved Deposits by Method</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Easypaisa</span>
                      <span className="font-mono-num font-bold">{formatPkr(reports.byMethod.easypaisa)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>JazzCash</span>
                      <span className="font-mono-num font-bold">{formatPkr(reports.byMethod.jazzcash)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bank Transfer</span>
                      <span className="font-mono-num font-bold">{formatPkr(reports.byMethod.bank)}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5">
                  <h3 className="font-display text-lg font-bold mb-3">Plan Sales Breakdown</h3>
                  <div className="space-y-2 text-sm">
                    {reports.planBreakdown.length === 0 ? (
                      <div className="text-xs text-[#252525]/65">No plans purchased yet.</div>
                    ) : (
                      reports.planBreakdown.map((pb) => (
                        <div key={pb.planName} className="flex justify-between">
                          <span>
                            {pb.planName} ({pb.count})
                          </span>
                          <span className="font-mono-num font-bold">{formatPkr(pb.revenue)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 13. AUDIT LOGS */}
          {tab === 'audit_logs' && (
            <div className="bg-white border border-[#E8D5A3] rounded-2xl p-5 overflow-x-auto">
              <h2 className="font-display text-xl font-bold mb-4">{t(lang, 'adminAuditLogs')}</h2>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E8D5A3] text-[#252525]/65">
                    <th className="py-2 text-start">Time</th>
                    <th className="py-2 text-start">Action</th>
                    <th className="py-2 text-start">Target</th>
                    <th className="py-2 text-start">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8D5A3]/50">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 font-mono-num whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                      <td className="py-2.5 font-bold">{l.action}</td>
                      <td className="py-2.5 font-mono-num">
                        {l.target_type} ({l.target_id})
                      </td>
                      <td className="py-2.5 font-mono-num text-[#252525]/75">
                        {l.details ? JSON.stringify(l.details) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 14. WEBSITE SETTINGS */}
          {tab === 'website_settings' && (
            <form
              onSubmit={handleSaveWebsiteSettings}
              className="bg-white border border-[#E8D5A3] rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <h2 className="font-display text-2xl font-bold">{t(lang, 'adminWebsiteSettings')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-bold mb-1">Website Name</label>
                  <input
                    type="text"
                    required
                    value={webSettings.site_name}
                    onChange={(e) => setWebSettings({ ...webSettings, site_name: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Referral Commission Rate (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={50}
                    required
                    value={webSettings.referral_commission_percent}
                    onChange={(e) =>
                      setWebSettings({
                        ...webSettings,
                        referral_commission_percent: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Minimum Withdrawal (PKR)</label>
                  <input
                    type="number"
                    min={20}
                    max={10000}
                    required
                    value={webSettings.min_withdrawal}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, min_withdrawal: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Maximum Withdrawal (PKR)</label>
                  <input
                    type="number"
                    min={20}
                    max={10000}
                    required
                    value={webSettings.max_withdrawal}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, max_withdrawal: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Support WhatsApp</label>
                  <input
                    type="text"
                    value={webSettings.support_whatsapp}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, support_whatsapp: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Support Email</label>
                  <input
                    type="email"
                    value={webSettings.support_email}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, support_email: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Promotional Ticker Banner (English)
                  </label>
                  <input
                    type="text"
                    value={webSettings.announcement_en}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, announcement_en: e.target.value })
                    }
                    placeholder="Invite 10 members with an equal or higher plan..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Promotional Ticker Banner (Urdu)
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={webSettings.announcement_ur}
                    onChange={(e) =>
                      setWebSettings({ ...webSettings, announcement_ur: e.target.value })
                    }
                    placeholder="اپنے پلان کے برابر یا اس سے بڑے پلان والے 10 ممبرز شامل کریں..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-xs"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#252525]/65">
                Both English and Urdu promotional messages scroll together slowly in the VIP White &amp; Gold ticker on the public website and inside the Member Panel.
              </p>
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={webSettings.maintenance_mode}
                  onChange={(e) =>
                    setWebSettings({ ...webSettings, maintenance_mode: e.target.checked })
                  }
                />
                <span>Maintenance Mode</span>
              </label>
              <button
                type="submit"
                className="min-h-[46px] px-6 rounded-xl vip-gold-gradient text-sm font-bold text-[#252525] cursor-pointer"
              >
                Save Website Settings
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Mobile Admin Drawer */}
      {mobileMenu && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex">
          <div className="w-72 max-w-[85vw] bg-white h-full border-e border-[#E8D5A3] flex flex-col">
            <div className="p-4 border-b border-[#E8D5A3] flex items-center justify-between">
              <span className="font-display font-bold text-sm">{t(lang, 'adminTitle')}</span>
              <button
                type="button"
                onClick={() => setMobileMenu(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {adminNav.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMenu(false);
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium cursor-pointer ${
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
              <button
                type="button"
                onClick={() => {
                  setMobileMenu(false);
                  onBackToMember();
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#E8D5A3] text-xs font-bold cursor-pointer"
              >
                {t(lang, 'backToSite')}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[42px] rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
              >
                {t(lang, 'logout')}
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      {/* Lightbox */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="bg-white rounded-2xl p-3 max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#FAF9F6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={previewImg}
              alt="Receipt"
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
