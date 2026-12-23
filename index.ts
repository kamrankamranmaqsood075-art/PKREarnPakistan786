export type Language = 'en' | 'ur';
export type PaymentMethod = 'easypaisa' | 'jazzcash' | 'bank';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string;
  role: 'member' | 'admin';
  status: 'active' | 'suspended';
  referral_code: string;
  referred_by: string | null;
  saved_withdraw_name: string | null;
  saved_withdraw_mobile: string | null;
  saved_withdraw_method: PaymentMethod | null;
  created_at: string;
  updated_at?: string;
}

export interface Wallet {
  user_id: string;
  deposit_balance: number;
  reward_balance: number;
  held_withdrawal_balance: number;
  total_deposited: number;
  total_earned: number;
  total_withdrawn: number;
  updated_at?: string;
}

export interface Plan {
  id: number;
  plan_number: number;
  name: string;
  name_ur: string;
  price: number;
  duration_days: number;
  daily_ads: number;
  reward_per_ad: number;
  total_scheduled_reward: number;
  is_active: boolean;
}

export interface MemberPlan {
  id: string;
  user_id: string;
  plan_id: number;
  plan_name: string;
  price: number;
  duration_days: number;
  daily_ads: number;
  reward_per_ad: number;
  total_scheduled_reward: number;
  purchased_at: string;
  expires_at: string;
  status: 'active' | 'expired' | 'cancelled';
  ads_completed: number;
  rewards_received: number;
}

export interface Advertisement {
  id: string;
  title: string;
  title_ur: string | null;
  description: string;
  description_ur: string | null;
  media_url: string | null;
  target_url: string | null;
  duration_seconds: number;
  is_active: boolean;
  created_at: string;
}

export interface Deposit {
  id: string;
  user_id: string;
  method: PaymentMethod;
  amount: number;
  transaction_id: string;
  receipt_url: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  member?: { id: string; full_name: string; email: string; mobile_number: string };
}

export interface Withdrawal {
  id: string;
  user_id: string;
  amount: number;
  method: PaymentMethod;
  account_holder_name: string;
  mobile_number: string;
  status: 'pending' | 'paid' | 'rejected';
  payment_reference: string | null;
  admin_note: string | null;
  processed_at: string | null;
  created_at: string;
  member?: { id: string; full_name: string; email: string; mobile_number: string };
}

export interface LedgerTransaction {
  id: string;
  user_id: string;
  type:
    | 'deposit'
    | 'plan_purchase'
    | 'ad_reward'
    | 'withdrawal_hold'
    | 'withdrawal_paid'
    | 'withdrawal_refund'
    | 'referral_commission'
    | 'admin_adjustment';
  wallet_type: 'deposit' | 'reward';
  amount: number;
  balance_after: number | null;
  description: string;
  created_at: string;
  member?: { full_name: string; email: string; mobile_number: string };
}

export interface ReferralCommission {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  deposit_id: string;
  deposit_amount: number;
  commission_rate: number;
  commission_amount: number;
  created_at: string;
  referred?: { full_name: string; email?: string };
  referrer?: { full_name: string; email?: string; referral_code?: string };
}

export interface SupportTicket {
  id: string;
  user_id: string;
  category: 'deposit' | 'withdrawal' | 'plan' | 'advertisement' | 'referral' | 'account' | 'other';
  subject: string;
  message: string;
  screenshot_url: string | null;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
  member?: { id: string; full_name: string; email: string; mobile_number: string };
}

export interface PaymentSettings {
  id: number;
  account_holder_name: string;
  easypaisa_number: string;
  jazzcash_number: string;
  bank_name: string;
  bank_account_number: string;
  iban_number: string;
  qr_code_url: string;
  payment_instructions: string;
  payment_instructions_ur: string;
  updated_at?: string;
}

export interface WebsiteSettings {
  id?: number;
  site_name: string;
  referral_commission_percent: number;
  min_withdrawal: number;
  max_withdrawal: number;
  support_whatsapp: string;
  support_email: string;
  announcement_en: string;
  announcement_ur: string;
  maintenance_mode: boolean;
}

export interface ReferralSalaryInfo {
  memberPlanId: string | null;
  planName: string | null;
  planPrice: number;
  minQualifyingPlanPrice: number;
  maxQualifyingPlanPrice: number;
  qualifyingCount: number;
  requiredCount: number;
  status: 'no_plan' | 'in_progress' | 'eligible_contact_support' | 'approved' | 'paid' | 'rejected';
  approvedSalaryAmount: number | null;
  paymentReference: string | null;
  adminNote: string | null;
  paidAt: string | null;
}

export interface MemberDashboardData {
  profile: Profile;
  wallet: Wallet;
  dailyAdEarningsTotal: number;
  referralSalary: ReferralSalaryInfo;
  plans: Plan[];
  activePlan: MemberPlan | null;
  planHistory: MemberPlan[];
  claimedToday: boolean;
  todayPkt: string;
  advertisements: Advertisement[];
  adClaimsHistory: Array<{
    id: string;
    claim_date: string;
    reward_amount: number;
    claimed_at: string;
    advertisement?: { title: string; title_ur: string | null };
  }>;
  deposits: Deposit[];
  withdrawals: Withdrawal[];
  transactions: LedgerTransaction[];
  referrals: Array<{ id: string; full_name: string; created_at: string; status: string }>;
  commissions: ReferralCommission[];
  tickets: SupportTicket[];
  paymentSettings: PaymentSettings | null;
  websiteSettings: WebsiteSettings | null;
}
