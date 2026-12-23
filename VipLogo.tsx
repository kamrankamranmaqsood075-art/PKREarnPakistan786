import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function VipLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="vipGoldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3D778" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#B88E1E" />
        </linearGradient>
      </defs>
      {/* Protective VIP Shield */}
      <path
        d="M32 6L54 14V31C54 44.5 44.6 54.2 32 58.5C19.4 54.2 10 44.5 10 31V14L32 6Z"
        fill="#FFFFFF"
        stroke="url(#vipGoldGrad)"
        strokeWidth="3"
      />
      <path
        d="M32 10.5L49.5 17V30.8C49.5 41.8 41.9 49.8 32 53.6C22.1 49.8 14.5 41.8 14.5 30.8V17L32 10.5Z"
        fill="#FAF9F6"
        stroke="#E8D5A3"
        strokeWidth="1.2"
      />
      {/* Royal Crown */}
      <path
        d="M20 35L22.5 23L28.5 28.5L32 21L35.5 28.5L41.5 23L44 35H20Z"
        fill="url(#vipGoldGrad)"
      />
      <rect x="20" y="37" width="24" height="3.2" rx="1.6" fill="url(#vipGoldGrad)" />
      <circle cx="22.5" cy="21.2" r="1.7" fill="#D4AF37" />
      <circle cx="32" cy="19.2" r="2" fill="#D4AF37" />
      <circle cx="41.5" cy="21.2" r="1.7" fill="#D4AF37" />
    </svg>
  );
}

export function QrCodeDisplay({
  value,
  imageUrl,
  alt = 'Payment QR Code',
}: {
  value: string;
  imageUrl?: string | null;
  alt?: string;
}) {
  const [generatedDataUrl, setGeneratedDataUrl] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    if (!imageUrl && value) {
      QRCode.toDataURL(value, {
        width: 220,
        margin: 2,
        color: { dark: '#252525', light: '#FFFFFF' },
      })
        .then((url) => {
          if (mounted) setGeneratedDataUrl(url);
        })
        .catch(() => {
          if (mounted) setGeneratedDataUrl('');
        });
    } else {
      setGeneratedDataUrl('');
    }
    return () => {
      mounted = false;
    };
  }, [value, imageUrl]);

  const src = imageUrl || generatedDataUrl;
  if (!src) {
    return (
      <div className="w-44 h-44 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] flex items-center justify-center text-xs text-[#252525]/60 text-center p-4">
        QR Code pending configuration
      </div>
    );
  }

  return (
    <div className="inline-flex p-3 rounded-2xl bg-white border border-[#E8D5A3]">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        className="w-40 h-40 object-contain rounded-lg"
      />
    </div>
  );
}
