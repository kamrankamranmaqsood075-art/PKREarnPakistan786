import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getSupabaseAdmin, getSupabaseConfig, isSupabaseServerConfigured } from './supabaseAdmin.js';

let cachedDevAdTokenSecret: string | null = null;

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    (process.env.NETLIFY === 'true' && process.env.NETLIFY_DEV !== 'true') ||
    (process.env.VERCEL === '1' && process.env.VERCEL_ENV !== 'development')
  );
}

export function isAdTokenSecretConfigured(): boolean {
  const configuredSecret = (process.env.AD_TOKEN_SECRET || '').trim();
  return Boolean(configuredSecret && configuredSecret !== 'REPLACE_WITH_LONG_RANDOM_HEX_SECRET');
}

export function assertAdTokenSecretConfigured(): string {
  const configuredSecret = (process.env.AD_TOKEN_SECRET || '').trim();
  if (configuredSecret && configuredSecret !== 'REPLACE_WITH_LONG_RANDOM_HEX_SECRET') {
    return configuredSecret;
  }

  if (isProductionRuntime()) {
    const err = new Error(
      'AD_TOKEN_SECRET environment variable is required in production. Configure a strong random secret on the server.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'AD_TOKEN_SECRET_MISSING';
    throw err;
  }

  if (!cachedDevAdTokenSecret) {
    cachedDevAdTokenSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedDevAdTokenSecret;
}

interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  profile?: {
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
    saved_withdraw_method: 'easypaisa' | 'jazzcash' | 'bank' | null;
    created_at: string;
  };
}

function normalizeMobile(input: string): string {
  const cleaned = input.replace(/[\s\-()]/g, '').trim();
  if (cleaned.startsWith('+92')) {
    return '0' + cleaned.slice(3);
  }
  if (cleaned.startsWith('92') && cleaned.length === 12) {
    return '0' + cleaned.slice(2);
  }
  return cleaned;
}

function isValidPakMobile(mobile: string): boolean {
  return /^03\d{9}$/.test(mobile);
}

function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function escapeLikePattern(value: string): string {
  return value.replace(/([\\%_])/g, '\\$1');
}

function matchesImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return fallback;
}

const SIGNED_URL_TTL_SECONDS = 300;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_PATH_REGEX = /^(receipts|support|qr)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9._-]+$/i;

function isValidUuid(value: string | undefined | null): boolean {
  return Boolean(value && UUID_REGEX.test(String(value).trim()));
}

function extractUploadsStoragePath(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed.includes('..')) return null;
  if (STORAGE_PATH_REGEX.test(trimmed)) {
    return trimmed;
  }
  const markerMatch = trimmed.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/uploads\/([^?#]+)/i);
  if (markerMatch && markerMatch[1]) {
    try {
      const decoded = decodeURIComponent(markerMatch[1]);
      if (!decoded.includes('..') && STORAGE_PATH_REGEX.test(decoded)) {
        return decoded;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function getStorageOwnerId(storagePath: string): string | null {
  const parts = storagePath.split('/');
  return parts.length === 3 ? parts[1] : null;
}

async function batchSignStorageValues(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  rawValues: Array<string | null | undefined>,
  expiresIn = SIGNED_URL_TTL_SECONDS
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const rawToPath = new Map<string, string>();
  const uniquePaths = new Set<string>();

  for (const val of rawValues) {
    if (!val) continue;
    const p = extractUploadsStoragePath(val);
    if (p) {
      rawToPath.set(val, p);
      uniquePaths.add(p);
    }
  }

  if (uniquePaths.size === 0) return result;
  const pathList = Array.from(uniquePaths);
  const { data, error } = await supabase.storage.from('uploads').createSignedUrls(pathList, expiresIn);
  if (error || !data) return result;

  const pathToSigned = new Map<string, string>();
  for (const item of data) {
    if (item.path && item.signedUrl) {
      pathToSigned.set(item.path, item.signedUrl);
    }
  }

  for (const [raw, p] of rawToPath.entries()) {
    const signed = pathToSigned.get(p);
    if (signed) {
      result.set(raw, signed);
    }
  }
  return result;
}

function signAdStartToken(userId: string, adId: string, startedAtMs: number, durationSeconds: number): string {
  const secret = assertAdTokenSecretConfigured();
  const payload = `${userId}.${adId}.${startedAtMs}.${durationSeconds}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdStartToken(token: string, userId: string, adId: string): { ok: boolean; reason?: string } {
  const parts = String(token || '').split('.');
  if (parts.length !== 5) return { ok: false, reason: 'Invalid ad viewing token' };
  const [tUser, tAd, tStartStr, tDurStr, tSig] = parts;
  if (tUser !== userId || tAd !== adId) {
    return { ok: false, reason: 'Ad viewing session mismatch' };
  }
  const secret = assertAdTokenSecretConfigured();
  const payload = `${tUser}.${tAd}.${tStartStr}.${tDurStr}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  if (tSig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(tSig), Buffer.from(expectedSig))) {
    return { ok: false, reason: 'Invalid ad viewing signature' };
  }
  const startedAt = Number(tStartStr);
  const durationSeconds = Number(tDurStr);
  if (!Number.isFinite(startedAt) || !Number.isFinite(durationSeconds)) {
    return { ok: false, reason: 'Corrupted ad viewing token' };
  }
  const elapsedSeconds = (Date.now() - startedAt) / 1000;
  // Strictly enforce full server-verified timer completion
  if (elapsedSeconds < durationSeconds) {
    return {
      ok: false,
      reason: `Please wait for the full ad timer to finish (${Math.ceil(durationSeconds - elapsedSeconds)}s remaining).`,
    };
  }
  if (elapsedSeconds > 3600) {
    return { ok: false, reason: 'Ad viewing session expired. Please open the advertisement again.' };
  }
  return { ok: true };
}

function generateReferralCode(fullName: string): string {
  const prefix = fullName
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'P');
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `PKR${prefix}${random}`;
}

function getPktDateString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function requireMember(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!isSupabaseServerConfigured()) {
      return res.status(503).json({
        error: 'Supabase is not configured yet. Please configure environment variables first.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    }

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userData.user.id)
      .single();

    if (profErr || !profile) {
      return res.status(403).json({ error: 'Member profile not found.' });
    }

    if (profile.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Please contact Customer Support.' });
    }

    req.userId = userData.user.id;
    req.userEmail = userData.user.email || profile.email;
    req.profile = profile;
    return next();
  } catch (err) {
    console.error('Auth error:', err);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireMember(req, res, () => {
    if (req.profile?.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied. Private Owner Admin privileges required.' });
    }
    return next();
  });
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '6mb' }));

  // Health & Configuration Status
  app.get('/api/health', (_req, res) => {
    const cfg = getSupabaseConfig();
    res.json({
      ok: true,
      service: 'PKR EARN PAKISTAN API',
      supabaseConfigured: isSupabaseServerConfigured(),
      supabaseClientConfigured: Boolean(cfg.url && cfg.anonKey),
      adTokenConfigured: isAdTokenSecretConfigured(),
    });
  });

  // Public Bootstrap (7 Plans + Website Settings)
  app.get('/api/public/bootstrap', async (_req, res) => {
    if (!isSupabaseServerConfigured()) {
      return res.status(503).json({
        error: 'Supabase connection not configured yet.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
    }
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: plans, error: plansErr }, { data: settings }] = await Promise.all([
        supabase.from('plans').select('*').eq('is_active', true).order('plan_number', { ascending: true }),
        supabase
          .from('website_settings')
          .select(
            'site_name, min_withdrawal, max_withdrawal, referral_commission_percent, support_whatsapp, support_email, announcement_en, announcement_ur, maintenance_mode'
          )
          .eq('id', 1)
          .maybeSingle(),
      ]);

      if (plansErr) throw plansErr;
      return res.json({ plans: plans || [], settings: settings || null });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load platform data') });
    }
  });

  // Member Registration (Unique Email + Unique Mobile + Referral Code + Supabase Auth)
  app.post('/api/auth/register', async (req, res) => {
    if (!isSupabaseServerConfigured()) {
      return res.status(503).json({
        error: 'Supabase is not configured. Please connect your Supabase project first.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
    }

    try {
      const { fullName, email, mobileNumber, password, confirmPassword, referralCode } = req.body || {};

      const cleanName = String(fullName || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanMobile = normalizeMobile(String(mobileNumber || ''));
      const rawPassword = String(password || '');
      const rawConfirm = String(confirmPassword || '');
      const cleanRef = String(referralCode || '').trim().toUpperCase();

      if (cleanName.length < 3 || cleanName.length > 80) {
        return res.status(400).json({ error: 'Please enter your valid full name (3–80 characters).' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: 'Please enter a valid Gmail or Email address.' });
      }
      if (!isValidPakMobile(cleanMobile)) {
        return res.status(400).json({
          error: 'Please enter a valid Pakistani mobile number (e.g., 03001234567).',
        });
      }
      if (rawPassword.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      }
      if (rawPassword !== rawConfirm) {
        return res.status(400).json({ error: 'Password and Confirm Password do not match.' });
      }

      const supabase = getSupabaseAdmin();

      // Check duplicate email
      const { data: existingEmail } = await supabase
        .from('profiles')
        .select('id')
        .ilike('email', escapeLikePattern(cleanEmail))
        .maybeSingle();
      if (existingEmail) {
        return res.status(409).json({ error: 'This email address is already registered.' });
      }

      // Check duplicate mobile number
      const { data: existingMobile } = await supabase
        .from('profiles')
        .select('id')
        .eq('mobile_number', cleanMobile)
        .maybeSingle();
      if (existingMobile) {
        return res.status(409).json({ error: 'This mobile number is already registered.' });
      }

      // Optional referral lookup
      let referrerId: string | null = null;
      if (cleanRef) {
        const { data: referrer } = await supabase
          .from('profiles')
          .select('id, status')
          .eq('referral_code', cleanRef)
          .maybeSingle();
        if (!referrer) {
          return res.status(400).json({ error: 'Invalid referral code. Leave empty or enter a valid code.' });
        }
        referrerId = referrer.id;
      }

      // Create user in Supabase Auth
      const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
        email: cleanEmail,
        password: rawPassword,
        email_confirm: true,
        user_metadata: {
          full_name: cleanName,
          mobile_number: cleanMobile,
        },
      });

      if (authErr || !authData.user) {
        const msg = authErr?.message || 'Registration failed.';
        if (msg.toLowerCase().includes('already')) {
          return res.status(409).json({ error: 'This email address is already registered.' });
        }
        return res.status(400).json({ error: msg });
      }

      const userId = authData.user.id;
      const myRefCode = generateReferralCode(cleanName);

      // Upsert profile (cooperates safely with handle_new_auth_user DB trigger)
      const { error: profErr } = await supabase.from('profiles').upsert(
        {
          id: userId,
          full_name: cleanName,
          email: cleanEmail,
          mobile_number: cleanMobile,
          role: 'member',
          status: 'active',
          referral_code: myRefCode,
          referred_by: referrerId,
          saved_withdraw_name: cleanName,
          saved_withdraw_mobile: cleanMobile,
        },
        { onConflict: 'id' }
      );

      if (profErr) {
        await supabase.auth.admin.deleteUser(userId);
        return res.status(400).json({ error: profErr.message });
      }

      // Ensure wallet exists (cooperates safely with handle_new_auth_user DB trigger)
      const { error: walletErr } = await supabase.from('wallets').upsert(
        {
          user_id: userId,
          deposit_balance: 0,
          reward_balance: 0,
          held_withdrawal_balance: 0,
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );

      if (walletErr) {
        await supabase.from('profiles').delete().eq('id', userId);
        await supabase.auth.admin.deleteUser(userId);
        return res.status(500).json({ error: 'Failed to initialize member wallet.' });
      }

      return res.status(201).json({
        ok: true,
        message: 'Registration successful! You can now log in.',
        referralCode: myRefCode,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Registration error';
      return res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // MEMBER ENDPOINTS (Authenticated, Scoped to Own User ID)
  // =========================================================================

  app.get('/api/member/dashboard', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const userId = req.userId!;

      // Expire outdated active plans automatically
      await supabase
        .from('member_plans')
        .update({ status: 'expired' })
        .eq('user_id', userId)
        .eq('status', 'active')
        .lte('expires_at', new Date().toISOString());

      const todayPkt = getPktDateString();

      const [
        { data: wallet },
        { data: plans },
        { data: activePlan },
        { data: planHistory },
        { data: ads },
        { data: deposits },
        { data: withdrawals },
        { data: transactions },
        { data: referrals },
        { data: commissions },
        { data: tickets },
        { data: paymentSettings },
        { data: websiteSettings },
      ] = await Promise.all([
        supabase.from('wallets').select('*').eq('user_id', userId).single(),
        supabase.from('plans').select('*').eq('is_active', true).order('plan_number', { ascending: true }),
        supabase
          .from('member_plans')
          .select('*')
          .eq('user_id', userId)
          .eq('status', 'active')
          .gt('expires_at', new Date().toISOString())
          .order('purchased_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('member_plans')
          .select('*')
          .eq('user_id', userId)
          .order('purchased_at', { ascending: false })
          .limit(20),
        supabase.from('advertisements').select('*').eq('is_active', true).order('created_at', { ascending: false }),
        supabase.from('deposits').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('withdrawals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
        supabase
          .from('profiles')
          .select('id, full_name, created_at, status')
          .eq('referred_by', userId)
          .order('created_at', { ascending: false }),
        supabase
          .from('referral_commissions')
          .select('*, referred:profiles!referral_commissions_referred_user_id_fkey(full_name)')
          .eq('referrer_id', userId)
          .order('created_at', { ascending: false }),
        supabase.from('support_tickets').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('payment_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('website_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      let claimedToday = false;
      if (activePlan) {
        const { count } = await supabase
          .from('ad_claims')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('member_plan_id', activePlan.id)
          .eq('claim_date', todayPkt);
        claimedToday = (count || 0) > 0;
      }

      const { data: adClaimsHistory } = await supabase
        .from('ad_claims')
        .select('*, advertisement:advertisements(title, title_ur)')
        .eq('user_id', userId)
        .order('claimed_at', { ascending: false })
        .limit(100);

      const dailyAdEarningsTotal = (adClaimsHistory || []).reduce(
        (sum, c) => sum + Number(c.reward_amount || 0),
        0
      );

      // Compute Separate 15-Day Referral Salary Progress (strictly separate from daily ad rewards; exclude cancelled plans)
      const targetPlan =
        activePlan || (planHistory || []).find((p) => p.status !== 'cancelled') || null;
      let referralSalary = {
        memberPlanId: targetPlan ? targetPlan.id : null,
        planName: targetPlan ? targetPlan.plan_name : null,
        planPrice: targetPlan ? Number(targetPlan.price) : 0,
        minQualifyingPlanPrice: targetPlan ? Number(targetPlan.price) : 0,
        maxQualifyingPlanPrice: 10000,
        qualifyingCount: 0,
        requiredCount: 10,
        status: (targetPlan ? 'in_progress' : 'no_plan') as
          | 'no_plan'
          | 'in_progress'
          | 'eligible_contact_support'
          | 'approved'
          | 'paid'
          | 'rejected',
        approvedSalaryAmount: null as number | null,
        paymentReference: null as string | null,
        adminNote: null as string | null,
        paidAt: null as string | null,
      };

      if (targetPlan) {
        const minPrice = Number(targetPlan.price);
        const referredIds = (referrals || []).map((r) => r.id);
        let qualifyingCount = 0;

        if (referredIds.length > 0) {
          const { data: refPlans } = await supabase
            .from('member_plans')
            .select('user_id, price, status')
            .in('user_id', referredIds)
            .in('status', ['active', 'expired'])
            .gte('price', minPrice)
            .lte('price', 10000);

          const distinctQualified = new Set((refPlans || []).map((rp) => rp.user_id));
          qualifyingCount = distinctQualified.size;
        }

        const autoStatus = qualifyingCount >= 10 ? 'eligible_contact_support' : 'in_progress';
        referralSalary.qualifyingCount = qualifyingCount;
        referralSalary.status = autoStatus;

        // Sync progress record in referral_salary_records without ever auto-crediting assumed amounts
        const { data: existingSalary, error: salReadErr } = await supabase
          .from('referral_salary_records')
          .select('*')
          .eq('member_plan_id', targetPlan.id)
          .maybeSingle();

        if (!salReadErr) {
          if (!existingSalary) {
            await supabase.from('referral_salary_records').insert({
              user_id: userId,
              member_plan_id: targetPlan.id,
              plan_id: targetPlan.plan_id,
              plan_name: targetPlan.plan_name,
              plan_price: minPrice,
              required_qualifying_referrals: 10,
              qualifying_referrals_count: qualifyingCount,
              status: autoStatus,
            });
          } else if (
            existingSalary.status === 'pending' ||
            existingSalary.status === 'in_progress' ||
            existingSalary.status === 'eligible_contact_support'
          ) {
            if (
              existingSalary.qualifying_referrals_count !== qualifyingCount ||
              existingSalary.status !== autoStatus
            ) {
              await supabase
                .from('referral_salary_records')
                .update({
                  qualifying_referrals_count: qualifyingCount,
                  status: autoStatus,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', existingSalary.id);
            }
          } else {
            // Admin already approved, paid, or rejected
            referralSalary.status = existingSalary.status;
            referralSalary.approvedSalaryAmount =
              existingSalary.approved_salary_amount !== null
                ? Number(existingSalary.approved_salary_amount)
                : null;
            referralSalary.paymentReference = existingSalary.payment_reference;
            referralSalary.adminNote = existingSalary.admin_note;
            referralSalary.paidAt = existingSalary.paid_at;
          }
        }
      }

      // Generate short-lived signed URLs for member's own private uploads and deposit QR
      const signedMap = await batchSignStorageValues(supabase, [
        ...(deposits || []).map((d) => d.receipt_url),
        ...(tickets || []).map((t) => t.screenshot_url),
        paymentSettings?.qr_code_url,
      ]);

      const signedDeposits = (deposits || []).map((d) => ({
        ...d,
        receipt_url: signedMap.get(d.receipt_url) || (extractUploadsStoragePath(d.receipt_url) ? '' : d.receipt_url),
      }));
      const signedTickets = (tickets || []).map((t) => ({
        ...t,
        screenshot_url: t.screenshot_url
          ? signedMap.get(t.screenshot_url) || (extractUploadsStoragePath(t.screenshot_url) ? null : t.screenshot_url)
          : null,
      }));
      const signedPaymentSettings = paymentSettings
        ? {
            ...paymentSettings,
            qr_code_url: paymentSettings.qr_code_url
              ? signedMap.get(paymentSettings.qr_code_url) ||
                (extractUploadsStoragePath(paymentSettings.qr_code_url) ? '' : paymentSettings.qr_code_url)
              : '',
          }
        : null;

      return res.json({
        profile: req.profile,
        wallet: wallet || {
          deposit_balance: 0,
          reward_balance: 0,
          held_withdrawal_balance: 0,
          total_deposited: 0,
          total_earned: 0,
          total_withdrawn: 0,
        },
        dailyAdEarningsTotal,
        referralSalary,
        plans: plans || [],
        activePlan: activePlan || null,
        planHistory: planHistory || [],
        claimedToday,
        todayPkt,
        advertisements: ads || [],
        adClaimsHistory: (adClaimsHistory || []).slice(0, 30),
        deposits: signedDeposits,
        withdrawals: withdrawals || [],
        transactions: transactions || [],
        referrals: referrals || [],
        commissions: commissions || [],
        tickets: signedTickets,
        paymentSettings: signedPaymentSettings,
        websiteSettings: websiteSettings || null,
      });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load dashboard') });
    }
  });

  // Purchase Plan (Atomic RPC)
  app.post('/api/member/plans/purchase', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const planId = Number(req.body?.planId);
      if (!Number.isInteger(planId) || planId <= 0) {
        return res.status(400).json({ error: 'Invalid plan selected.' });
      }
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc('purchase_plan_atomic', {
        p_user_id: req.userId!,
        p_plan_id: planId,
      });

      if (error) {
        if (error.message.includes('INSUFFICIENT_DEPOSIT_BALANCE')) {
          return res.status(400).json({
            error: 'Insufficient deposit balance. Please deposit funds first.',
            code: 'INSUFFICIENT_DEPOSIT_BALANCE',
          });
        }
        return res.status(400).json({ error: error.message });
      }

      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Plan purchase failed';
      return res.status(500).json({ error: msg });
    }
  });

  // Start Watching Advertisement (Issues Signed Timing Token)
  app.post('/api/member/ads/start', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const advertisementId = String(req.body?.advertisementId || '').trim();
      if (!isValidUuid(advertisementId)) {
        return res.status(400).json({ error: 'Valid Advertisement ID is required.' });
      }

      const supabase = getSupabaseAdmin();
      const todayPkt = getPktDateString();

      // Check active plan
      const { data: activePlan } = await supabase
        .from('member_plans')
        .select('*')
        .eq('user_id', req.userId!)
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .order('purchased_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activePlan) {
        return res.status(400).json({ error: 'You need an active plan to watch advertisements.' });
      }

      const { count } = await supabase
        .from('ad_claims')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', req.userId!)
        .eq('member_plan_id', activePlan.id)
        .eq('claim_date', todayPkt);

      if ((count || 0) > 0) {
        return res.status(400).json({ error: 'Daily advertisement already claimed for today.' });
      }

      const { data: ad } = await supabase
        .from('advertisements')
        .select('*')
        .eq('id', advertisementId)
        .eq('is_active', true)
        .maybeSingle();

      if (!ad) {
        return res.status(404).json({ error: 'Advertisement not found or inactive.' });
      }

      const startedAtMs = Date.now();
      const token = signAdStartToken(req.userId!, ad.id, startedAtMs, ad.duration_seconds);
      return res.json({
        ok: true,
        viewToken: token,
        durationSeconds: ad.duration_seconds,
        startedAt: startedAtMs,
        rewardPerAd: activePlan.reward_per_ad,
      });
    } catch (err: unknown) {
      const typedErr = err as { statusCode?: number; code?: string };
      const status = typeof typedErr?.statusCode === 'number' ? typedErr.statusCode : 500;
      return res.status(status).json({
        error: getErrorMessage(err, 'Could not start advertisement'),
        ...(typedErr?.code ? { code: typedErr.code } : {}),
      });
    }
  });

  // Claim Daily Advertisement Reward (Verifies Watch Duration + Calls Atomic RPC)
  app.post('/api/member/ads/claim', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const advertisementId = String(req.body?.advertisementId || '').trim();
      const viewToken = String(req.body?.viewToken || '').trim();

      if (!isValidUuid(advertisementId) || !viewToken) {
        return res.status(400).json({ error: 'Please watch the advertisement first before claiming.' });
      }

      const verification = verifyAdStartToken(viewToken, req.userId!, advertisementId);
      if (!verification.ok) {
        return res.status(400).json({ error: verification.reason });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc('claim_ad_reward_atomic', {
        p_user_id: req.userId!,
        p_advertisement_id: advertisementId,
      });

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const typedErr = err as { statusCode?: number; code?: string };
      const status = typeof typedErr?.statusCode === 'number' ? typedErr.statusCode : 500;
      return res.status(status).json({
        error: getErrorMessage(err, 'Ad claim failed'),
        ...(typedErr?.code ? { code: typedErr.code } : {}),
      });
    }
  });

  // Secure Private File Upload (Deposit Receipt, Support Screenshot, Admin QR Code)
  app.post('/api/member/upload', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const { fileName, mimeType, base64Data, folder } = req.body || {};
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowedMimes.includes(String(mimeType))) {
        return res.status(400).json({ error: 'Only JPG, PNG, and WebP images are allowed.' });
      }

      const cleanBase64 = String(base64Data || '').replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image size must be under 4 MB.' });
      }
      if (!matchesImageMagicBytes(buffer, String(mimeType))) {
        return res.status(400).json({ error: 'Uploaded file is not a valid JPG, PNG, or WebP image.' });
      }

      const safeFolder = ['receipts', 'support', 'qr'].includes(String(folder)) ? String(folder) : 'receipts';
      if (safeFolder === 'qr' && req.profile?.role !== 'admin') {
        return res.status(403).json({ error: 'Only authorized admins can upload payment QR codes.' });
      }

      const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      const safeName = String(fileName || 'upload').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'img';
      const storagePath = `${safeFolder}/${req.userId}/${Date.now()}_${safeName}.${ext}`;

      const supabase = getSupabaseAdmin();
      const { error: uploadErr } = await supabase.storage.from('uploads').upload(storagePath, buffer, {
        contentType: String(mimeType),
        upsert: false,
      });

      if (uploadErr) {
        return res.status(400).json({ error: 'File upload failed: ' + uploadErr.message });
      }

      const { data: signedData, error: signErr } = await supabase.storage
        .from('uploads')
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

      if (signErr || !signedData?.signedUrl) {
        return res.status(500).json({ error: 'Could not generate secure preview URL.' });
      }

      return res.json({
        ok: true,
        path: storagePath,
        url: signedData.signedUrl,
        expiresIn: SIGNED_URL_TTL_SECONDS,
      });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Upload failed') });
    }
  });

  // Authorized Short-Lived Signed URL Retrieval for Private Uploads
  app.get('/api/files/signed-url', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const rawPath = String(req.query.path || '').trim();
      const storagePath = extractUploadsStoragePath(rawPath);
      if (!storagePath) {
        return res.status(400).json({ error: 'Invalid private file reference.' });
      }

      const ownerId = getStorageOwnerId(storagePath);
      const isQr = storagePath.startsWith('qr/');
      const isAdmin = req.profile?.role === 'admin';
      if (!isQr && !isAdmin && ownerId !== req.userId) {
        return res.status(403).json({ error: 'Access denied: You do not have permission to view this private file.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.storage
        .from('uploads')
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

      if (error || !data?.signedUrl) {
        return res.status(404).json({ error: 'Private file not found or unavailable.' });
      }

      return res.json({ ok: true, url: data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to authorize private file') });
    }
  });

  // Submit Deposit Request
  app.post('/api/member/deposits', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const { method, amount, transactionId, receiptUrl } = req.body || {};
      if (!['easypaisa', 'jazzcash', 'bank'].includes(String(method))) {
        return res.status(400).json({ error: 'Please select Easypaisa, JazzCash, or Bank Transfer.' });
      }
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount < 100 || numAmount > 10000000) {
        return res.status(400).json({ error: 'Deposit amount must be between Rs 100 and Rs 10,000,000.' });
      }
      const cleanTx = String(transactionId || '').trim();
      if (cleanTx.length < 4 || cleanTx.length > 80) {
        return res.status(400).json({ error: 'Please enter a valid Transaction ID (TRX ID).' });
      }
      const rawReceipt = String(receiptUrl || '').trim();
      const storagePath = extractUploadsStoragePath(rawReceipt);
      if (storagePath) {
        if (!storagePath.startsWith('receipts/') || (getStorageOwnerId(storagePath) !== req.userId && req.profile?.role !== 'admin')) {
          return res.status(403).json({ error: 'Unauthorized receipt file reference.' });
        }
      } else {
        return res.status(400).json({ error: 'Please upload your payment receipt screenshot.' });
      }

      const supabase = getSupabaseAdmin();

      // Verify selected payment method is configured by Admin (no deposits to placeholder/empty accounts)
      const { data: payCfg } = await supabase.from('payment_settings').select('*').eq('id', 1).maybeSingle();
      const holder = String(payCfg?.account_holder_name || '').trim();
      const methodConfigured =
        Boolean(holder && holder.toLowerCase() !== 'configure in admin panel') &&
        (method === 'easypaisa'
          ? Boolean(payCfg?.easypaisa_number?.trim())
          : method === 'jazzcash'
            ? Boolean(payCfg?.jazzcash_number?.trim())
            : Boolean(
                payCfg?.bank_name?.trim() &&
                  (payCfg?.bank_account_number?.trim() || payCfg?.iban_number?.trim())
              ));
      if (!methodConfigured) {
        return res.status(400).json({
          error: 'Selected payment method is not configured by Admin yet. Please check back later or contact Support.',
        });
      }

      // Prevent duplicate pending or approved TRX ID reuse
      const { data: existingTx } = await supabase
        .from('deposits')
        .select('id, status')
        .ilike('transaction_id', escapeLikePattern(cleanTx))
        .in('status', ['pending', 'approved'])
        .limit(1)
        .maybeSingle();
      if (existingTx) {
        return res.status(409).json({
          error: 'This Transaction ID (TRX ID) has already been submitted.',
        });
      }

      const { data, error } = await supabase
        .from('deposits')
        .insert({
          user_id: req.userId!,
          method: String(method),
          amount: Math.round(numAmount * 100) / 100,
          transaction_id: cleanTx,
          receipt_url: storagePath,
          status: 'pending',
        })
        .select('*')
        .single();

      if (error) {
        return res.status(400).json({ error: error.message });
      }
      return res.status(201).json({ ok: true, deposit: data });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to submit deposit request') });
    }
  });

  // Submit Withdrawal Request (Atomic Hold)
  app.post('/api/member/withdrawals', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const { amount, method, accountHolderName, mobileNumber, saveDetails } = req.body || {};
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount < 20 || numAmount > 10000) {
        return res.status(400).json({ error: 'Withdrawal amount must be between Rs 20 and Rs 10,000.' });
      }
      if (!['easypaisa', 'jazzcash', 'bank'].includes(String(method))) {
        return res.status(400).json({ error: 'Please select a valid withdrawal method.' });
      }
      const cleanHolder = String(accountHolderName || '').trim();
      if (cleanHolder.length < 2 || cleanHolder.length > 80) {
        return res.status(400).json({ error: 'Please enter the Account Holder Name.' });
      }
      const cleanMobile = String(mobileNumber || '').trim();
      if (cleanMobile.length < 8 || cleanMobile.length > 34) {
        return res.status(400).json({ error: 'Please enter a valid mobile or account number.' });
      }

      const supabase = getSupabaseAdmin();
      const { data: webCfg } = await supabase
        .from('website_settings')
        .select('min_withdrawal, max_withdrawal')
        .eq('id', 1)
        .maybeSingle();
      const minW = Math.max(20, Number(webCfg?.min_withdrawal ?? 20));
      const maxW = Math.min(10000, Number(webCfg?.max_withdrawal ?? 10000));
      if (numAmount < minW || numAmount > maxW) {
        return res.status(400).json({
          error: `Withdrawal amount must be between Rs ${minW} and Rs ${maxW}.`,
        });
      }

      const { data, error } = await supabase.rpc('create_withdrawal_atomic', {
        p_user_id: req.userId!,
        p_amount: Math.round(numAmount * 100) / 100,
        p_method: String(method),
        p_holder_name: cleanHolder,
        p_mobile: cleanMobile,
        p_save_details: Boolean(saveDetails),
      });

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      return res.status(201).json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Withdrawal request failed';
      return res.status(500).json({ error: msg });
    }
  });

  // Save / Update Withdrawal Details Separately
  app.put('/api/member/withdrawal-details', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const { accountHolderName, mobileNumber, method } = req.body || {};
      const cleanHolder = String(accountHolderName || '').trim();
      const cleanMobile = String(mobileNumber || '').trim();
      const cleanMethod = String(method || '').trim();

      if (cleanHolder.length < 2 || cleanMobile.length < 8) {
        return res.status(400).json({ error: 'Valid Account Holder Name and Mobile Number are required.' });
      }
      if (cleanMethod && !['easypaisa', 'jazzcash', 'bank'].includes(cleanMethod)) {
        return res.status(400).json({ error: 'Invalid payment method.' });
      }

      const supabase = getSupabaseAdmin();
      const { error } = await supabase
        .from('profiles')
        .update({
          saved_withdraw_name: cleanHolder,
          saved_withdraw_mobile: cleanMobile,
          saved_withdraw_method: cleanMethod || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', req.userId!);

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not update withdrawal details';
      return res.status(500).json({ error: msg });
    }
  });

  // Create Customer Support Ticket
  app.post('/api/member/support', requireMember, async (req: AuthenticatedRequest, res) => {
    try {
      const { category, subject, message, screenshotUrl } = req.body || {};
      const allowedCats = ['deposit', 'withdrawal', 'plan', 'advertisement', 'referral', 'account', 'other'];
      if (!allowedCats.includes(String(category))) {
        return res.status(400).json({ error: 'Please select a valid support category.' });
      }
      const cleanSubject = String(subject || '').trim();
      const cleanMessage = String(message || '').trim();
      if (cleanSubject.length < 3 || cleanSubject.length > 200 || cleanMessage.length < 5 || cleanMessage.length > 4000) {
        return res.status(400).json({ error: 'Please enter a valid subject (3–200 chars) and message (5–4000 chars).' });
      }
      let storedScreenshot: string | null = null;
      if (screenshotUrl) {
        const storagePath = extractUploadsStoragePath(String(screenshotUrl));
        if (!storagePath || !storagePath.startsWith('support/') || (getStorageOwnerId(storagePath) !== req.userId && req.profile?.role !== 'admin')) {
          return res.status(403).json({ error: 'Unauthorized screenshot file reference.' });
        }
        storedScreenshot = storagePath;
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('support_tickets')
        .insert({
          user_id: req.userId!,
          category: String(category),
          subject: cleanSubject,
          message: cleanMessage,
          screenshot_url: storedScreenshot,
          status: 'open',
        })
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });
      return res.status(201).json({ ok: true, ticket: data });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to create support request') });
    }
  });

  // =========================================================================
  // PRIVATE OWNER ADMIN ENDPOINTS (Strict Role = 'admin')
  // =========================================================================

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [
        { data: profiles },
        { data: deposits },
        { data: withdrawals },
        { data: memberPlans },
        { data: ads },
        { data: commissions },
        { data: tickets },
        { data: auditLogs },
      ] = await Promise.all([
        supabase.from('profiles').select('id, status, role, created_at'),
        supabase.from('deposits').select('id, amount, status'),
        supabase.from('withdrawals').select('id, amount, status'),
        supabase.from('member_plans').select('id, status, expires_at'),
        supabase.from('advertisements').select('id, is_active'),
        supabase.from('referral_commissions').select('id, commission_amount'),
        supabase.from('support_tickets').select('id, status'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(10),
      ]);

      const allMembers = (profiles || []).filter((p) => p.role !== 'admin');
      const nowIso = new Date().toISOString();

      const kpis = {
        totalMembers: allMembers.length,
        newMembers: allMembers.filter((p) => p.created_at >= sevenDaysAgo).length,
        activeMembers: allMembers.filter((p) => p.status === 'active').length,
        suspendedMembers: allMembers.filter((p) => p.status === 'suspended').length,
        totalDepositsCount: (deposits || []).length,
        totalDepositsAmount: (deposits || [])
          .filter((d) => d.status === 'approved')
          .reduce((s, d) => s + Number(d.amount || 0), 0),
        pendingDepositsCount: (deposits || []).filter((d) => d.status === 'pending').length,
        approvedDepositsCount: (deposits || []).filter((d) => d.status === 'approved').length,
        rejectedDepositsCount: (deposits || []).filter((d) => d.status === 'rejected').length,
        pendingWithdrawalsCount: (withdrawals || []).filter((w) => w.status === 'pending').length,
        pendingWithdrawalsAmount: (withdrawals || [])
          .filter((w) => w.status === 'pending')
          .reduce((s, w) => s + Number(w.amount || 0), 0),
        paidWithdrawalsCount: (withdrawals || []).filter((w) => w.status === 'paid').length,
        paidWithdrawalsAmount: (withdrawals || [])
          .filter((w) => w.status === 'paid')
          .reduce((s, w) => s + Number(w.amount || 0), 0),
        activePlansCount: (memberPlans || []).filter((mp) => mp.status === 'active' && mp.expires_at > nowIso).length,
        advertisementsCount: (ads || []).length,
        activeAdvertisementsCount: (ads || []).filter((a) => a.is_active).length,
        totalReferralsCommissionCount: (commissions || []).length,
        totalReferralsCommissionAmount: (commissions || []).reduce(
          (s, c) => s + Number(c.commission_amount || 0),
          0
        ),
        openSupportCount: (tickets || []).filter((t) => t.status === 'open' || t.status === 'in_progress').length,
        totalSupportCount: (tickets || []).length,
      };

      return res.json({ kpis, recentAuditLogs: auditLogs || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load admin overview';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Members List & Search
  app.get('/api/admin/members', requireAdmin, async (req, res) => {
    try {
      const search = String(req.query.q || '').trim().toLowerCase();
      const supabase = getSupabaseAdmin();

      const { data: members, error } = await supabase
        .from('profiles')
        .select('*, wallet:wallets(*)')
        .order('created_at', { ascending: false });

      if (error) throw error;

      let list = members || [];
      if (search) {
        list = list.filter(
          (m) =>
            m.full_name.toLowerCase().includes(search) ||
            m.email.toLowerCase().includes(search) ||
            m.mobile_number.toLowerCase().includes(search) ||
            m.referral_code.toLowerCase().includes(search)
        );
      }

      return res.json({ members: list });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load members';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Full Member Profile Detail
  app.get('/api/admin/members/:id', requireAdmin, async (req, res) => {
    try {
      const memberId = String(req.params.id || '').trim();
      if (!isValidUuid(memberId)) {
        return res.status(400).json({ error: 'Invalid member ID.' });
      }
      const supabase = getSupabaseAdmin();

      const [
        { data: member },
        { data: wallet },
        { data: deposits },
        { data: withdrawals },
        { data: memberPlans },
        { data: referrals },
        { data: commissions },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', memberId).single(),
        supabase.from('wallets').select('*').eq('user_id', memberId).maybeSingle(),
        supabase.from('deposits').select('*').eq('user_id', memberId).order('created_at', { ascending: false }),
        supabase.from('withdrawals').select('*').eq('user_id', memberId).order('created_at', { ascending: false }),
        supabase.from('member_plans').select('*').eq('user_id', memberId).order('purchased_at', { ascending: false }),
        supabase.from('profiles').select('id, full_name, email, mobile_number, created_at, status').eq('referred_by', memberId),
        supabase.from('referral_commissions').select('*').eq('referrer_id', memberId).order('created_at', { ascending: false }),
      ]);

      if (!member) return res.status(404).json({ error: 'Member not found' });

      const signedMap = await batchSignStorageValues(
        supabase,
        (deposits || []).map((d) => d.receipt_url)
      );

      return res.json({
        member,
        wallet,
        deposits: (deposits || []).map((d) => ({
          ...d,
          receipt_url: signedMap.get(d.receipt_url) || (extractUploadsStoragePath(d.receipt_url) ? '' : d.receipt_url),
        })),
        withdrawals: withdrawals || [],
        memberPlans: memberPlans || [],
        referrals: referrals || [],
        commissions: commissions || [],
      });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load member profile') });
    }
  });

  // Admin: Suspend or Reactivate Member
  app.patch('/api/admin/members/:id/status', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const memberId = String(req.params.id || '').trim();
      if (!isValidUuid(memberId)) {
        return res.status(400).json({ error: 'Invalid member ID.' });
      }
      const status = String(req.body?.status || '');
      if (!['active', 'suspended'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      if (memberId === req.userId) {
        return res.status(400).json({ error: 'You cannot suspend your own admin account.' });
      }

      const supabase = getSupabaseAdmin();
      const { error } = await supabase
        .from('profiles')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', memberId);

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: status === 'suspended' ? 'SUSPEND_MEMBER' : 'REACTIVATE_MEMBER',
        target_type: 'profile',
        target_id: memberId,
        details: { status },
      });

      return res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update member status';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Deposits
  app.get('/api/admin/deposits', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('deposits')
        .select('*, member:profiles!deposits_user_id_fkey(id, full_name, email, mobile_number)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const signedMap = await batchSignStorageValues(
        supabase,
        (data || []).map((d) => d.receipt_url)
      );
      const signedDeposits = (data || []).map((d) => ({
        ...d,
        receipt_url: signedMap.get(d.receipt_url) || (extractUploadsStoragePath(d.receipt_url) ? '' : d.receipt_url),
      }));
      return res.json({ deposits: signedDeposits });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load deposits') });
    }
  });

  app.post('/api/admin/deposits/:id/approve', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const depositId = String(req.params.id || '').trim();
      if (!isValidUuid(depositId)) {
        return res.status(400).json({ error: 'Invalid deposit ID.' });
      }
      const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim() : null;
      const supabase = getSupabaseAdmin();

      const { data, error } = await supabase.rpc('approve_deposit_atomic', {
        p_deposit_id: depositId,
        p_admin_id: req.userId!,
        p_admin_note: adminNote,
      });

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Approval failed';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/deposits/:id/reject', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const depositId = String(req.params.id || '').trim();
      if (!isValidUuid(depositId)) {
        return res.status(400).json({ error: 'Invalid deposit ID.' });
      }
      const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim() : 'Rejected by admin';
      const supabase = getSupabaseAdmin();

      const { data, error } = await supabase.rpc('reject_deposit_atomic', {
        p_deposit_id: depositId,
        p_admin_id: req.userId!,
        p_admin_note: adminNote,
      });

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Rejection failed';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Withdrawals
  app.get('/api/admin/withdrawals', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('withdrawals')
        .select('*, member:profiles!withdrawals_user_id_fkey(id, full_name, email, mobile_number)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return res.json({ withdrawals: data || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load withdrawals';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/withdrawals/:id/pay', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const withdrawalId = String(req.params.id || '').trim();
      if (!isValidUuid(withdrawalId)) {
        return res.status(400).json({ error: 'Invalid withdrawal ID.' });
      }
      const paymentReference = String(req.body?.paymentReference || '').trim();
      const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim().slice(0, 500) : null;

      if (paymentReference.length < 3 || paymentReference.length > 120) {
        return res.status(400).json({ error: 'Please enter a valid payment transaction reference (3–120 characters).' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc('pay_withdrawal_atomic', {
        p_withdrawal_id: withdrawalId,
        p_admin_id: req.userId!,
        p_payment_ref: paymentReference,
        p_admin_note: adminNote,
      });

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to mark withdrawal as paid';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/withdrawals/:id/reject', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const withdrawalId = String(req.params.id || '').trim();
      if (!isValidUuid(withdrawalId)) {
        return res.status(400).json({ error: 'Invalid withdrawal ID.' });
      }
      const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim() : 'Rejected by admin';

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc('reject_withdrawal_atomic', {
        p_withdrawal_id: withdrawalId,
        p_admin_id: req.userId!,
        p_admin_note: adminNote,
      });

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true, result: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reject withdrawal';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Plan Management
  app.get('/api/admin/plans', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: plans }, { data: purchases }] = await Promise.all([
        supabase.from('plans').select('*').order('plan_number', { ascending: true }),
        supabase
          .from('member_plans')
          .select('*, member:profiles!member_plans_user_id_fkey(full_name, email, mobile_number)')
          .order('purchased_at', { ascending: false })
          .limit(100),
      ]);
      return res.json({ plans: plans || [], purchases: purchases || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load plans';
      return res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/admin/plans/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const planId = Number(req.params.id);
      if (!Number.isInteger(planId) || planId <= 0) {
        return res.status(400).json({ error: 'Invalid plan ID.' });
      }
      const { price, durationDays, dailyAds, rewardPerAd, totalScheduledReward, isActive } = req.body || {};
      const supabase = getSupabaseAdmin();

      const updatePayload: Record<string, unknown> = {};
      if (price !== undefined) {
        const val = Number(price);
        if (!Number.isFinite(val) || val <= 0) return res.status(400).json({ error: 'Plan price must be greater than 0.' });
        updatePayload.price = val;
      }
      if (durationDays !== undefined) {
        const val = Number(durationDays);
        if (!Number.isInteger(val) || val <= 0) return res.status(400).json({ error: 'Duration days must be a positive integer.' });
        updatePayload.duration_days = val;
      }
      if (dailyAds !== undefined) {
        const val = Number(dailyAds);
        if (!Number.isInteger(val) || val <= 0) return res.status(400).json({ error: 'Daily ads must be a positive integer.' });
        updatePayload.daily_ads = val;
      }
      if (rewardPerAd !== undefined) {
        const val = Number(rewardPerAd);
        if (!Number.isFinite(val) || val <= 0) return res.status(400).json({ error: 'Reward per ad must be greater than 0.' });
        updatePayload.reward_per_ad = val;
      }
      if (totalScheduledReward !== undefined) {
        const val = Number(totalScheduledReward);
        if (!Number.isFinite(val) || val <= 0) return res.status(400).json({ error: 'Total scheduled reward must be greater than 0.' });
        updatePayload.total_scheduled_reward = val;
      }
      if (isActive !== undefined) updatePayload.is_active = Boolean(isActive);

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: 'No plan fields provided to update.' });
      }

      const { data, error } = await supabase
        .from('plans')
        .update(updatePayload)
        .eq('id', planId)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: 'UPDATE_PLAN',
        target_type: 'plan',
        target_id: String(planId),
        details: updatePayload,
      });

      return res.json({ ok: true, plan: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update plan';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Advertisement Management (No manual reward settings — strictly automatic from plan!)
  app.get('/api/admin/advertisements', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.from('advertisements').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return res.json({ advertisements: data || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load advertisements';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/advertisements', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const { title, titleUr, description, descriptionUr, mediaUrl, targetUrl, durationSeconds, isActive } =
        req.body || {};
      const cleanTitle = String(title || '').trim();
      const cleanDesc = String(description || '').trim();
      const dur = Number(durationSeconds || 15);

      if (cleanTitle.length < 3 || cleanTitle.length > 200 || cleanDesc.length < 5 || cleanDesc.length > 2000) {
        return res.status(400).json({ error: 'Advertisement title (3–200 chars) and description (5–2000 chars) are required.' });
      }
      if (!Number.isInteger(dur) || dur < 5 || dur > 120) {
        return res.status(400).json({ error: 'Viewing duration must be between 5 and 120 seconds.' });
      }
      if (!isSafeHttpUrl(mediaUrl) || !isSafeHttpUrl(targetUrl)) {
        return res.status(400).json({ error: 'Media and target URLs must use http:// or https://.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('advertisements')
        .insert({
          title: cleanTitle,
          title_ur: titleUr ? String(titleUr).trim() : null,
          description: cleanDesc,
          description_ur: descriptionUr ? String(descriptionUr).trim() : null,
          media_url: mediaUrl ? String(mediaUrl).trim() : null,
          target_url: targetUrl ? String(targetUrl).trim() : null,
          duration_seconds: dur,
          is_active: isActive !== false,
        })
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: 'CREATE_ADVERTISEMENT',
        target_type: 'advertisement',
        target_id: data.id,
        details: { title: cleanTitle, duration_seconds: dur },
      });

      return res.status(201).json({ ok: true, advertisement: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create advertisement';
      return res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/admin/advertisements/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const adId = String(req.params.id || '').trim();
      if (!isValidUuid(adId)) {
        return res.status(400).json({ error: 'Invalid advertisement ID.' });
      }
      const { title, titleUr, description, descriptionUr, mediaUrl, targetUrl, durationSeconds, isActive } =
        req.body || {};

      if (!isSafeHttpUrl(mediaUrl) || !isSafeHttpUrl(targetUrl)) {
        return res.status(400).json({ error: 'URLs must use http:// or https://' });
      }

      const updates: Record<string, unknown> = {};
      if (title !== undefined) {
        const clean = String(title).trim();
        if (clean.length < 3) return res.status(400).json({ error: 'Title must be at least 3 characters.' });
        updates.title = clean;
      }
      if (titleUr !== undefined) updates.title_ur = String(titleUr).trim() || null;
      if (description !== undefined) {
        const clean = String(description).trim();
        if (clean.length < 5) return res.status(400).json({ error: 'Description must be at least 5 characters.' });
        updates.description = clean;
      }
      if (descriptionUr !== undefined) updates.description_ur = String(descriptionUr).trim() || null;
      if (mediaUrl !== undefined) updates.media_url = String(mediaUrl).trim() || null;
      if (targetUrl !== undefined) updates.target_url = String(targetUrl).trim() || null;
      if (durationSeconds !== undefined) {
        const dur = Number(durationSeconds);
        if (!Number.isInteger(dur) || dur < 5 || dur > 120) {
          return res.status(400).json({ error: 'Duration must be 5–120 seconds.' });
        }
        updates.duration_seconds = dur;
      }
      if (isActive !== undefined) updates.is_active = Boolean(isActive);

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No advertisement fields provided to update.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('advertisements')
        .update(updates)
        .eq('id', adId)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true, advertisement: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update advertisement';
      return res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/admin/advertisements/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const adId = String(req.params.id || '').trim();
      if (!isValidUuid(adId)) {
        return res.status(400).json({ error: 'Invalid advertisement ID.' });
      }
      const supabase = getSupabaseAdmin();
      const { error } = await supabase.from('advertisements').delete().eq('id', adId);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete advertisement';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Wallet and Reward Management (Read-only overview + automatic ad claims log)
  app.get('/api/admin/wallets', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: wallets }, { data: claims }] = await Promise.all([
        supabase
          .from('wallets')
          .select('*, member:profiles!wallets_user_id_fkey(full_name, email, mobile_number, status)')
          .order('reward_balance', { ascending: false }),
        supabase
          .from('ad_claims')
          .select(
            '*, member:profiles!ad_claims_user_id_fkey(full_name, email), plan:member_plans!ad_claims_member_plan_id_fkey(plan_name), ad:advertisements!ad_claims_advertisement_id_fkey(title)'
          )
          .order('claimed_at', { ascending: false })
          .limit(100),
      ]);
      return res.json({ wallets: wallets || [], claims: claims || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load wallets';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Referral Management
  app.get('/api/admin/referrals', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: referredProfiles }, { data: commissions }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, email, mobile_number, referral_code, referred_by, created_at, referrer:profiles!profiles_referred_by_fkey(full_name, email, referral_code)')
          .not('referred_by', 'is', null)
          .order('created_at', { ascending: false }),
        supabase
          .from('referral_commissions')
          .select(
            '*, referrer:profiles!referral_commissions_referrer_id_fkey(full_name, email, referral_code), referred:profiles!referral_commissions_referred_user_id_fkey(full_name, email)'
          )
          .order('created_at', { ascending: false }),
      ]);
      return res.json({
        referredProfiles: referredProfiles || [],
        commissions: commissions || [],
      });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load referrals') });
    }
  });

  // Admin: Separate 15-Day Referral Salary Verification & Payout Management
  app.get('/api/admin/referral-salaries', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: memberPlans }, { data: allPlanPrices }, { data: profiles }, { data: salaryRecords }] = await Promise.all([
        supabase
          .from('member_plans')
          .select('*, member:profiles!member_plans_user_id_fkey(id, full_name, email, mobile_number, referral_code)')
          .in('status', ['active', 'expired'])
          .order('purchased_at', { ascending: false })
          .limit(200),
        supabase
          .from('member_plans')
          .select('user_id, price, status')
          .in('status', ['active', 'expired']),
        supabase.from('profiles').select('id, referred_by'),
        supabase.from('referral_salary_records').select('*'),
      ]);

      const recordMap = new Map((salaryRecords || []).map((r) => [r.member_plan_id, r]));

      // Build map: referrerId -> array of referred userIds
      const referredByMap = new Map<string, string[]>();
      for (const p of profiles || []) {
        if (p.referred_by) {
          const arr = referredByMap.get(p.referred_by) || [];
          arr.push(p.id);
          referredByMap.set(p.referred_by, arr);
        }
      }

      // Build map: userId -> all activated plan prices (<= 10000) across full history
      const userActivatedPrices = new Map<string, number[]>();
      for (const mp of allPlanPrices || []) {
        if (mp.status === 'active' || mp.status === 'expired') {
          const arr = userActivatedPrices.get(mp.user_id) || [];
          arr.push(Number(mp.price));
          userActivatedPrices.set(mp.user_id, arr);
        }
      }

      const items = (memberPlans || []).map((mp) => {
        const minPrice = Number(mp.price);
        const refs = referredByMap.get(mp.user_id) || [];
        let qualifyingCount = 0;
        for (const rId of refs) {
          const prices = userActivatedPrices.get(rId) || [];
          if (prices.some((pr) => pr >= minPrice && pr <= 10000)) {
            qualifyingCount += 1;
          }
        }
        const rec = recordMap.get(mp.id);
        const status =
          rec?.status && ['approved', 'paid', 'rejected'].includes(rec.status)
            ? rec.status
            : qualifyingCount >= 10
              ? 'eligible_contact_support'
              : 'in_progress';

        return {
          memberPlanId: mp.id,
          userId: mp.user_id,
          member: mp.member,
          planName: mp.plan_name,
          planPrice: minPrice,
          qualifyingCount,
          requiredCount: 10,
          status,
          approvedSalaryAmount: rec?.approved_salary_amount ?? null,
          paymentReference: rec?.payment_reference ?? null,
          adminNote: rec?.admin_note ?? null,
          paidAt: rec?.paid_at ?? null,
          purchasedAt: mp.purchased_at,
        };
      });

      return res.json({ salaries: items });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load referral salaries') });
    }
  });

  app.post('/api/admin/referral-salaries/:memberPlanId/process', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const memberPlanId = String(req.params.memberPlanId || '').trim();
      if (!isValidUuid(memberPlanId)) {
        return res.status(400).json({ error: 'Invalid member plan ID.' });
      }
      const { action, approvedSalaryAmount, paymentReference, adminNote } = req.body || {};

      if (!['approve', 'pay', 'reject'].includes(String(action))) {
        return res.status(400).json({ error: 'Invalid action. Use approve, pay, or reject.' });
      }

      const numSalary =
        approvedSalaryAmount !== undefined && approvedSalaryAmount !== '' && approvedSalaryAmount !== null
          ? Number(approvedSalaryAmount)
          : null;
      if (numSalary !== null && (!Number.isFinite(numSalary) || numSalary <= 0)) {
        return res.status(400).json({ error: 'Approved salary amount (PKR) must be greater than 0.' });
      }
      if (action === 'pay' && String(paymentReference || '').trim().length < 3) {
        return res.status(400).json({ error: 'Payment transaction reference is required when marking salary as Paid.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc('process_referral_salary_atomic', {
        p_member_plan_id: memberPlanId,
        p_admin_id: req.userId!,
        p_action: String(action),
        p_approved_salary_amount: numSalary,
        p_payment_reference: paymentReference ? String(paymentReference).trim() : null,
        p_admin_note: adminNote ? String(adminNote).trim() : null,
      });

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      return res.json({ ok: true, salary: data });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to process referral salary') });
    }
  });

  // Admin: Payment Settings
  app.get('/api/admin/payment-settings', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.from('payment_settings').select('*').eq('id', 1).single();
      if (error) throw error;
      const signedMap = await batchSignStorageValues(supabase, [data?.qr_code_url]);
      const signedData = data
        ? {
            ...data,
            qr_code_url: data.qr_code_url
              ? signedMap.get(data.qr_code_url) || (extractUploadsStoragePath(data.qr_code_url) ? '' : data.qr_code_url)
              : '',
          }
        : data;
      return res.json({ paymentSettings: signedData });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load payment settings') });
    }
  });

  app.put('/api/admin/payment-settings', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        accountHolderName,
        easypaisaNumber,
        jazzcashNumber,
        bankName,
        bankAccountNumber,
        ibanNumber,
        qrCodeUrl,
        paymentInstructions,
        paymentInstructionsUr,
      } = req.body || {};

      const rawQr = String(qrCodeUrl || '').trim();
      const qrStoragePath = extractUploadsStoragePath(rawQr);
      if (rawQr && !qrStoragePath && !isSafeHttpUrl(rawQr)) {
        return res.status(400).json({ error: 'QR Code URL must be a valid http/https image link or uploaded QR.' });
      }

      const cleanHolder = String(accountHolderName || '').trim();
      if (cleanHolder.length < 2 || cleanHolder.length > 120) {
        return res.status(400).json({ error: 'Account Holder Name is required (2–120 characters).' });
      }

      const supabase = getSupabaseAdmin();
      const payload = {
        account_holder_name: cleanHolder,
        easypaisa_number: String(easypaisaNumber || '').trim(),
        jazzcash_number: String(jazzcashNumber || '').trim(),
        bank_name: String(bankName || '').trim(),
        bank_account_number: String(bankAccountNumber || '').trim(),
        iban_number: String(ibanNumber || '').trim(),
        qr_code_url: qrStoragePath || rawQr,
        payment_instructions: String(paymentInstructions || '').trim(),
        payment_instructions_ur: String(paymentInstructionsUr || '').trim(),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('payment_settings')
        .update(payload)
        .eq('id', 1)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: 'UPDATE_PAYMENT_SETTINGS',
        target_type: 'payment_settings',
        target_id: '1',
        details: { account_holder_name: payload.account_holder_name },
      });

      const signedMap = await batchSignStorageValues(supabase, [data?.qr_code_url]);
      return res.json({
        ok: true,
        paymentSettings: {
          ...data,
          qr_code_url: data.qr_code_url
            ? signedMap.get(data.qr_code_url) || (extractUploadsStoragePath(data.qr_code_url) ? '' : data.qr_code_url)
            : '',
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to update payment settings') });
    }
  });

  // Admin: Customer Support
  app.get('/api/admin/support', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('support_tickets')
        .select('*, member:profiles!support_tickets_user_id_fkey(id, full_name, email, mobile_number)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const signedMap = await batchSignStorageValues(
        supabase,
        (data || []).map((t) => t.screenshot_url)
      );
      const signedTickets = (data || []).map((t) => ({
        ...t,
        screenshot_url: t.screenshot_url
          ? signedMap.get(t.screenshot_url) || (extractUploadsStoragePath(t.screenshot_url) ? null : t.screenshot_url)
          : null,
      }));
      return res.json({ tickets: signedTickets });
    } catch (err: unknown) {
      return res.status(500).json({ error: getErrorMessage(err, 'Failed to load support tickets') });
    }
  });

  app.patch('/api/admin/support/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const ticketId = String(req.params.id || '').trim();
      if (!isValidUuid(ticketId)) {
        return res.status(400).json({ error: 'Invalid support ticket ID.' });
      }
      const { adminReply, status } = req.body || {};
      if (!['open', 'in_progress', 'resolved', 'closed'].includes(String(status))) {
        return res.status(400).json({ error: 'Invalid ticket status.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('support_tickets')
        .update({
          admin_reply: adminReply !== undefined ? String(adminReply).trim() : undefined,
          status: String(status),
          replied_by: req.userId,
          replied_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', ticketId)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: 'REPLY_SUPPORT_TICKET',
        target_type: 'support_ticket',
        target_id: ticketId,
        details: { status },
      });

      return res.json({ ok: true, ticket: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update support ticket';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Transaction History
  app.get('/api/admin/transactions', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('transactions')
        .select('*, member:profiles!transactions_user_id_fkey(full_name, email, mobile_number)')
        .order('created_at', { ascending: false })
        .limit(250);
      if (error) throw error;
      return res.json({ transactions: data || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load transactions';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Reports and Analytics
  app.get('/api/admin/reports', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const [{ data: deposits }, { data: withdrawals }, { data: memberPlans }, { data: claims }, { data: commissions }] =
        await Promise.all([
          supabase.from('deposits').select('amount, method, status, created_at'),
          supabase.from('withdrawals').select('amount, method, status, created_at'),
          supabase.from('member_plans').select('plan_name, price, rewards_received, status'),
          supabase.from('ad_claims').select('reward_amount, claim_date'),
          supabase.from('referral_commissions').select('commission_amount, created_at'),
        ]);

      const approvedDeposits = (deposits || []).filter((d) => d.status === 'approved');
      const paidWithdrawals = (withdrawals || []).filter((w) => w.status === 'paid');

      const byMethod = {
        easypaisa: approvedDeposits.filter((d) => d.method === 'easypaisa').reduce((s, d) => s + Number(d.amount), 0),
        jazzcash: approvedDeposits.filter((d) => d.method === 'jazzcash').reduce((s, d) => s + Number(d.amount), 0),
        bank: approvedDeposits.filter((d) => d.method === 'bank').reduce((s, d) => s + Number(d.amount), 0),
      };

      const totalApprovedDepositAmount = approvedDeposits.reduce((s, d) => s + Number(d.amount), 0);
      const totalPaidWithdrawalAmount = paidWithdrawals.reduce((s, w) => s + Number(w.amount), 0);
      const totalPlanSales = (memberPlans || []).reduce((s, mp) => s + Number(mp.price), 0);
      const totalAdRewardsCredited = (claims || []).reduce((s, c) => s + Number(c.reward_amount), 0);
      const totalReferralCommissions = (commissions || []).reduce((s, c) => s + Number(c.commission_amount), 0);

      const planCounts: Record<string, { count: number; revenue: number }> = {};
      for (const mp of memberPlans || []) {
        if (!planCounts[mp.plan_name]) planCounts[mp.plan_name] = { count: 0, revenue: 0 };
        planCounts[mp.plan_name].count += 1;
        planCounts[mp.plan_name].revenue += Number(mp.price);
      }

      return res.json({
        summary: {
          totalApprovedDepositAmount,
          totalPaidWithdrawalAmount,
          netCashflow: totalApprovedDepositAmount - totalPaidWithdrawalAmount,
          totalPlanSales,
          totalAdRewardsCredited,
          totalReferralCommissions,
        },
        byMethod,
        planBreakdown: Object.entries(planCounts).map(([planName, stats]) => ({
          planName,
          count: stats.count,
          revenue: stats.revenue,
        })),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load reports';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Audit Logs
  app.get('/api/admin/audit-logs', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return res.json({ logs: data || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load audit logs';
      return res.status(500).json({ error: msg });
    }
  });

  // Admin: Website Settings
  app.get('/api/admin/website-settings', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.from('website_settings').select('*').eq('id', 1).single();
      if (error) throw error;
      return res.json({ websiteSettings: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load website settings';
      return res.status(500).json({ error: msg });
    }
  });

  app.put('/api/admin/website-settings', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        siteName,
        referralCommissionPercent,
        minWithdrawal,
        maxWithdrawal,
        supportWhatsapp,
        supportEmail,
        announcementEn,
        announcementUr,
        maintenanceMode,
      } = req.body || {};

      const rate = Number(referralCommissionPercent);
      const minW = Number(minWithdrawal);
      const maxW = Number(maxWithdrawal);
      if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
        return res.status(400).json({ error: 'Referral commission percent must be between 0% and 50%.' });
      }
      if (!Number.isFinite(minW) || minW < 20 || !Number.isFinite(maxW) || maxW > 10000 || maxW < minW) {
        return res.status(400).json({ error: 'Withdrawal limits must stay within Rs 20 to Rs 10,000.' });
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('website_settings')
        .update({
          site_name: String(siteName || 'PKR EARN PAKISTAN').trim(),
          referral_commission_percent: rate,
          min_withdrawal: minW,
          max_withdrawal: maxW,
          support_whatsapp: String(supportWhatsapp || '').trim(),
          support_email: String(supportEmail || '').trim(),
          announcement_en: String(announcementEn || '').trim(),
          announcement_ur: String(announcementUr || '').trim(),
          maintenance_mode: Boolean(maintenanceMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)
        .select('*')
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from('audit_logs').insert({
        actor_id: req.userId,
        actor_email: req.userEmail,
        action: 'UPDATE_WEBSITE_SETTINGS',
        target_type: 'website_settings',
        target_id: '1',
        details: { referral_commission_percent: rate, maintenance_mode: Boolean(maintenanceMode) },
      });

      return res.json({ ok: true, websiteSettings: data });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update website settings';
      return res.status(500).json({ error: msg });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const typedErr = err as { status?: number; statusCode?: number; type?: string };
    const status =
      typeof typedErr?.statusCode === 'number'
        ? typedErr.statusCode
        : typeof typedErr?.status === 'number'
          ? typedErr.status
          : 500;
    const message =
      typedErr?.type === 'entity.parse.failed'
        ? 'Invalid JSON request body.'
        : getErrorMessage(err, 'Internal server error.');
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  return app;
}
