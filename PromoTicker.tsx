import { Megaphone } from 'lucide-react';
import type { Language, WebsiteSettings } from '../types';

export const DEFAULT_PROMO_UR =
  'اپنے پلان کے برابر یا اس سے بڑے پلان والے 10 ممبرز شامل کریں اور 15 دن کی تنخواہ حاصل کرنے کے لیے کسٹمر سپورٹ سے رابطہ کریں!';

export const DEFAULT_PROMO_EN =
  'Invite 10 members with an equal or higher plan and contact Customer Support to claim your 15-day salary benefit!';

interface PromoTickerProps {
  lang: Language;
  settings?: WebsiteSettings | null;
}

export function PromoTicker({ lang, settings }: PromoTickerProps) {
  const urText = settings?.announcement_ur?.trim() || DEFAULT_PROMO_UR;
  const enText = settings?.announcement_en?.trim() || DEFAULT_PROMO_EN;

  const badgeLabel = lang === 'ur' ? 'وی آئی پی آفر' : 'VIP OFFER';

  return (
    <div
      role="region"
      aria-label={lang === 'ur' ? 'پروموشنل اعلان' : 'Promotional Announcement'}
      className="bg-gradient-to-r from-[#FAF9F6] via-[#FFFFFF] to-[#FAF9F6] border-b border-[#D4AF37]/60 text-[#252525] overflow-hidden"
    >
      <div className="max-w-7xl mx-auto flex items-center">
        <div className="shrink-0 vip-gold-gradient text-[#252525] px-2.5 sm:px-3.5 py-2 flex items-center gap-1.5 border-e border-[#B88E1E]/40 z-10">
          <Megaphone className="w-3.5 h-3.5 shrink-0 text-[#252525]" />
          <span className="text-[10px] sm:text-xs font-extrabold tracking-wide whitespace-nowrap">
            {badgeLabel}
          </span>
        </div>

        {/* Keep marquee wrapper LTR so right-to-left continuous translation works identically in both LTR and RTL pages */}
        <div dir="ltr" className="flex-1 min-w-0 overflow-hidden py-2">
          <div className="vip-marquee-track flex w-max items-center text-xs sm:text-sm font-medium">
            {[0, 1].map((copyIdx) => (
              <div
                key={copyIdx}
                aria-hidden={copyIdx === 1}
                className="flex items-center shrink-0 whitespace-nowrap"
              >
                <span
                  dir="rtl"
                  lang="ur"
                  className="px-4 font-semibold text-[#252525] inline-block"
                >
                  {urText}
                </span>
                <span aria-hidden="true" className="text-[#D4AF37] font-bold px-2">
                  ◆
                </span>
                <span
                  dir="ltr"
                  lang="en"
                  className="px-4 font-semibold text-[#B88E1E] inline-block"
                >
                  {enText}
                </span>
                <span aria-hidden="true" className="text-[#D4AF37] font-bold px-4">
                  ◆
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
