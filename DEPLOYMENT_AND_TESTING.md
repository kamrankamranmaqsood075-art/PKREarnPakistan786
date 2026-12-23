# PKR EARN PAKISTAN — Deployment Instructions & Live Testing Checklist

## 1. Environment Variables Required
Configure these in `.env` (for local/Node hosting) and in **Netlify -> Site Configuration -> Environment Variables**:
- `VITE_SUPABASE_URL` — Supabase Project URL (`https://xxxx.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Supabase Public `anon` key
- `SUPABASE_URL` — Same Supabase Project URL (used by server/Netlify Functions)
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase `service_role` secret key (**server-only; never prefix with `VITE_`**)
- `AD_TOKEN_SECRET` — Random 64-char hex secret for signing ad viewing timers

## 2. Database & Security Setup
1. Open Supabase **SQL Editor** and run the full contents of `supabase/schema.sql`.
2. Verify all 15 tables (`profiles`, `wallets`, `plans`, `member_plans`, `advertisements`, `ad_claims`, `deposits`, `withdrawals`, `referral_commissions`, `referral_salary_records`, `transactions`, `support_tickets`, `payment_settings`, `website_settings`, `audit_logs`) and the private `uploads` storage bucket (`public = false`) were created.
3. Verify the 7 PKR plans (`Rs 200` through `Rs 10,000`) exist in `public.plans`.
4. Register your owner account on the live site, then promote it in Supabase SQL Editor:
   ```sql
   UPDATE public.profiles SET role = 'admin' WHERE email = 'owner@gmail.com';
   ```

## 3. Netlify Deployment Steps
1. Build command: `npm run build`
2. Publish directory: `dist`
3. Functions directory: `netlify/functions` (pre-configured in `netlify.toml`)
4. Deploy via Netlify CLI (`netlify deploy --prod`) or Git integration.
5. In Supabase **Authentication -> URL Configuration**, set Site URL to your Netlify URL and add `https://your-site.netlify.app/**` to Redirect URLs.

## 4. End-to-End Live Verification Checklist
- [ ] **Member Registration**: Register with Full Name, Email, Mobile Number, Password, Confirm Password, optional Referral Code. Verify duplicate email and duplicate mobile number are rejected, and all password fields support Show/Hide eye toggles.
- [ ] **Member Login & Password Reset**: Sign in via Supabase Auth, test Forgot Password email link, sign out.
- [ ] **Admin Login & Visibility**: Click the golden **ADMIN PANEL** button or visit `/admin`, sign in with promoted owner account; verify ordinary member accounts are denied access.
- [ ] **Private Storage & Receipts**: Verify `uploads` bucket is private (`public = false`) and deposit/support images load strictly via short-lived server-verified signed URLs (`GET /api/files/signed-url` returns `403` for another member's receipt).
- [ ] **Payment Settings**: In Admin -> Payment Settings, configure Account Holder Name, Easypaisa, JazzCash, Bank, IBAN, QR code, and instructions.
- [ ] **Deposit Flow**: Member selects Easypaisa/JazzCash/Bank, enters amount (e.g. `200000` -> `Rs 200,000`), clicks **Get Now**, inspects owner details & QR code, submits TRX ID + receipt screenshot.
- [ ] **Admin Deposit Approval**: Admin inspects receipt and clicks Approve -> Member Deposit Balance is credited automatically (and Referrer receives commission in Reward Balance).
- [ ] **Plan Purchase**: Member clicks **Buy Now** on one of the 7 plans -> Deposit Balance deducts exact price, Plan activates for 15 days, repeated clicks are blocked. Insufficient balance redirects to Deposit.
- [ ] **Daily Advertisement & Automatic Claim**: Member opens daily ad, waits full duration timer, clicks **Claim Now** -> exact plan reward (`reward_per_ad`) is credited automatically to Reward Balance; second claim on same PKT day is blocked.
- [ ] **Separate 15-Day Referral Salary**: Invite 10 distinct qualifying members with an equal or higher active/expired plan; verify progress reaches `10/10` without auto-crediting wallet, member contacts Support, and Admin verifies/marks Paid separately.
- [ ] **Withdrawal Flow**: Member enters Rs 20–Rs 10,000 from Reward Balance, confirms/saves/edits Account Holder Name and Mobile Number, submits. Only 1 pending withdrawal allowed at a time. Admin enters Payment Reference and marks Paid (or Rejects to refund held amount once).
- [ ] **Customer Support**: Member submits ticket + optional screenshot; Admin replies and updates status.
- [ ] **Bilingual Ticker & Mobile RTL/LTR**: Verify the slow bilingual Urdu + English promotional ticker scrolls smoothly on both the public landing page and Member Panel, configurable in Admin -> Website Settings, and test Android portrait layout in English (LTR) and Urdu (RTL).
