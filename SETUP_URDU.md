# PKR EARN PAKISTAN — مکمل اردو سیٹ اپ اور تعیناتی گائیڈ

## 1. Supabase پروجیکٹ سیٹ اپ
1. [supabase.com](https://supabase.com) پر نیا پروجیکٹ بنائیں۔
2. **SQL Editor** کھولیں، `supabase/schema.sql` کا مکمل کوڈ پیسٹ کریں اور **Run** پر کلک کریں۔
   - اس سے تمام 15 ٹیبلز (بشمول `referral_salary_records`)، 7 PKR پلانز، Row-Level Security (RLS) پالیسیاں، اور خودکار مالیاتی فنکشنز بن جائیں گے۔
   - `uploads` نامی پرائیویٹ (Private) Storage Bucket بھی بن جائے گا جہاں ڈپازٹ رسیدیں اور سپورٹ اسکرین شاٹس صرف متعلقہ ممبر اور ایڈمن کے لیے محفوظ Signed URLs کے ذریعے دستیاب ہوں گے۔
3. **Authentication -> URL Configuration** میں جائیں:
   - **Site URL** میں اپنی Netlify ویب سائٹ کا لنک درج کریں (مثال: `https://your-site.netlify.app`)۔
   - **Redirect URLs** میں `https://your-site.netlify.app/**` شامل کریں تاکہ پاس ورڈ ری سیٹ لنک صحیح کام کرے۔

## 2. مالک (Admin) اکاؤنٹ بنانے کا طریقہ
1. پہلے عام ویب سائٹ کے **Register** فارم سے اپنا ذاتی ای میل اور موبائل نمبر رجسٹر کریں۔
2. اس کے بعد Supabase کے **SQL Editor** میں یہ کمانڈ چلائیں (اپنی ای میل لکھیں):
```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'your-owner-email@gmail.com';
```
3. اب آپ `/admin` پر جا کر اپنے پرائیویٹ اونر ایڈمن پینل میں لاگ ان کر سکتے ہیں۔

## 3. پیمنٹ سیٹنگز سیٹ اپ (Easypaisa / JazzCash / Bank / QR)
1. `/admin` میں لاگ ان کریں اور **Payment Settings** کھولیں۔
2. Account Holder Name، Easypaisa نمبر، JazzCash نمبر، بینک کا نام، اکاؤنٹ نمبر، IBAN اور QR کوڈ اپ لوڈ/درج کریں۔
3. **Save Payment Settings** پر کلک کریں — ممبرز کو ڈپازٹ کرتے وقت یہی تفصیلات نظر آئیں گی۔

## 4. Netlify پر لائیو شائع کرنے کا طریقہ
1. Netlify پر **Add new site** کھولیں اور پروجیکٹ اپ لوڈ کریں یا GitHub سے جوڑیں۔
2. **Site settings -> Environment variables** میں یہ 5 ویری ایبلز شامل کریں:
   - `VITE_SUPABASE_URL` = آپ کا Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = آپ کی Supabase Anon Key
   - `SUPABASE_URL` = آپ کا Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = آپ کی Supabase Service Role Key (یہ صرف سرور/فنکشنز میں محفوظ رہے گی)
   - `AD_TOKEN_SECRET` = کوئی بھی مضبوط خفیہ کوڈ (مثلاً 32 حروف کا رینڈم سٹرنگ)
3. Build command: `npm run build` اور Publish directory: `dist` (پہلے سے `netlify.toml` میں موجود ہے)۔
4. **Deploy site** پر کلک کریں۔
