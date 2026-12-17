import React from 'react';

export type CropIconKey =
  | 'wheat'
  | 'rye'
  | 'corn'
  | 'barley'
  | 'sunflower'
  | 'rapeseed'
  | 'soybean'
  | 'potato'
  | 'oil'
  | 'sugar'
  | 'cabbage'
  | 'onion'
  | 'carrot'
  | 'apple'
  | 'custom';

export function resolveCropIconKey(seriesId: string, cropGroupUk = ''): CropIconKey {
  const s = `${seriesId} ${cropGroupUk}`.toLowerCase();
  if (seriesId.startsWith('custom_') || s.includes('custom')) return 'custom';
  if (s.includes('sunflower_oil') || s.includes('олія')) return 'oil';
  if (s.includes('sunflower') || s.includes('соняш')) return 'sunflower';
  if (s.includes('rapeseed') || s.includes('ріпак')) return 'rapeseed';
  if (s.includes('soybean') || s.includes('соя')) return 'soybean';
  if (s.includes('corn') || s.includes('кукурудз')) return 'corn';
  if (s.includes('rye') || s.includes('жито')) return 'rye';
  if (s.includes('barley') || s.includes('oats') || s.includes('ячмін') || s.includes('овес')) {
    return 'barley';
  }
  if (s.includes('potato') || s.includes('картоп')) return 'potato';
  if (s.includes('sugar') || s.includes('цукор')) return 'sugar';
  if (s.includes('cabbage') || s.includes('капуст')) return 'cabbage';
  if (s.includes('onion') || s.includes('цибул')) return 'onion';
  if (s.includes('carrot') || s.includes('моркв')) return 'carrot';
  if (s.includes('apple') || s.includes('яблук')) return 'apple';
  return 'wheat';
}

interface CropIconProps {
  seriesId: string;
  cropGroupUk?: string;
  size?: number;
  className?: string;
}

/**
 * High-contrast Geometric Duotone flat botanical icons (zero thin wireframes, zero 3D shading).
 * Uses theme-responsive CSS variables: --icon-pine, --icon-gold, --icon-earth.
 */
export const CropIcon: React.FC<CropIconProps> = ({
  seriesId,
  cropGroupUk = '',
  size = 20,
  className = '',
}) => {
  const key = resolveCropIconKey(seriesId, cropGroupUk);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {key === 'wheat' && (
        <>
          <rect x="14.9" y="7" width="2.2" height="21.5" rx="1.1" fill="var(--icon-pine)" />
          <path d="M15.4 11.2c-4-.2-6-2.4-6-6 3.5 0 5.8 2 6 6Z" fill="var(--icon-gold)" />
          <path d="M16.6 11.2c4-.2 6-2.4 6-6-3.5 0-5.8 2-6 6Z" fill="var(--icon-gold)" opacity="0.78" />
          <path d="M15.4 17.1c-4.2-.2-6.3-2.5-6.3-6.2 3.7 0 6 2.1 6.3 6.2Z" fill="var(--icon-gold)" />
          <path d="M16.6 17.1c4.2-.2 6.3-2.5 6.3-6.2-3.7 0-6 2.1-6.3 6.2Z" fill="var(--icon-gold)" opacity="0.78" />
          <path d="M15.4 23c-4.2-.2-6.3-2.5-6.3-6.2 3.7 0 6 2.1 6.3 6.2Z" fill="var(--icon-gold)" />
          <path d="M16.6 23c4.2-.2 6.3-2.5 6.3-6.2-3.7 0-6 2.1-6.3 6.2Z" fill="var(--icon-gold)" opacity="0.78" />
        </>
      )}

      {key === 'corn' && (
        <>
          <path
            d="M16 4.5c-3.5 0-5.4 4-5.4 10.2 0 4.6 2 8.2 5.4 9.8 3.4-1.6 5.4-5.2 5.4-9.8C21.4 8.5 19.5 4.5 16 4.5Z"
            fill="var(--icon-gold)"
          />
          <rect x="13" y="9" width="2.2" height="2.6" rx="0.9" fill="var(--icon-pine)" opacity="0.22" />
          <rect x="16.8" y="9" width="2.2" height="2.6" rx="0.9" fill="var(--icon-pine)" opacity="0.22" />
          <rect x="13" y="13.5" width="2.2" height="2.6" rx="0.9" fill="var(--icon-pine)" opacity="0.22" />
          <rect x="16.8" y="13.5" width="2.2" height="2.6" rx="0.9" fill="var(--icon-pine)" opacity="0.22" />
          <path d="M11.5 14C7.2 15.6 5.8 21 7.6 26.8c4.4-.6 7.4-2.8 8.4-5.8-2.6-1.4-4-4-4.5-7Z" fill="var(--icon-pine)" />
          <path d="M20.5 14c4.3 1.6 5.7 7 3.9 12.8-4.4-.6-7.4-2.8-8.4-5.8 2.6-1.4 4-4 4.5-7Z" fill="var(--icon-pine)" opacity="0.86" />
        </>
      )}

      {key === 'sunflower' && (
        <>
          <rect x="14.8" y="19" width="2.4" height="9.5" rx="1.2" fill="var(--icon-pine)" />
          <path d="M16 25.8c-3.5 0-5.8-1.6-6.2-4.4 3.1-.3 5.3 1 6.2 4.4Z" fill="var(--icon-pine)" opacity="0.88" />
          <path
            d="M16 3.5 18.6 6.8 22.8 5.8 22.6 10 26.5 11.8 24 15.3 26.5 18.8 22.6 20.4 22.2 24.4 18.2 22.8 16 25.5 13.8 22.8 9.8 24.4 9.4 20.4 5.5 18.8 8 15.3 5.5 11.8 9.4 10 9.2 5.8 13.4 6.8Z"
            fill="var(--icon-gold)"
          />
          <circle cx="16" cy="14.5" r="5" fill="var(--icon-pine)" />
        </>
      )}

      {key === 'rapeseed' && (
        <>
          <path d="M16 28V11.5M16 22l-5.5-4.2M16 17.8l5.5-4.2" stroke="var(--icon-pine)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="16" cy="7.5" r="4" fill="var(--icon-gold)" />
          <circle cx="9.8" cy="16.5" r="3.5" fill="var(--icon-gold)" opacity="0.92" />
          <circle cx="22.2" cy="12.5" r="3.5" fill="var(--icon-gold)" opacity="0.92" />
          <circle cx="16" cy="7.5" r="1.4" fill="var(--icon-pine)" />
          <circle cx="9.8" cy="16.5" r="1.2" fill="var(--icon-pine)" />
          <circle cx="22.2" cy="12.5" r="1.2" fill="var(--icon-pine)" />
        </>
      )}

      {key === 'rye' && (
        <>
          <path d="M11.5 27.5 13.4 6" stroke="var(--icon-pine)" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M20.5 27.5 21.8 9.5" stroke="var(--icon-pine)" strokeWidth="2.3" strokeLinecap="round" />
          <ellipse cx="11.2" cy="11.5" rx="2.7" ry="5.5" transform="rotate(14 11.2 11.5)" fill="var(--icon-pine)" />
          <ellipse cx="20.8" cy="14.5" rx="2.6" ry="5.2" transform="rotate(-12 20.8 14.5)" fill="var(--icon-gold)" />
          <path d="M13 6.2 11.5 3.2M21.8 9.5 23.2 6.5" stroke="var(--icon-gold)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {key === 'barley' && (
        <>
          <path d="M16 27.5V7" stroke="var(--icon-pine)" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M15.4 13c-4.4-.5-6.6-3.2-6-7 3.6.4 5.8 2.8 6 7Z" fill="var(--icon-gold)" />
          <path d="M16.6 13c4.4-.5 6.6-3.2 6-7-3.6.4-5.8 2.8-6 7Z" fill="var(--icon-pine)" opacity="0.88" />
          <path d="M15.4 19.5c-4.4-.5-6.6-3.2-6-7 3.6.4 5.8 2.8 6 7Z" fill="var(--icon-gold)" />
          <path d="M16.6 19.5c4.4-.5 6.6-3.2 6-7-3.6.4-5.8 2.8-6 7Z" fill="var(--icon-pine)" opacity="0.88" />
          <path d="M16 7V3.5M12 6.2 10 3.2M20 6.2 22 3.2" stroke="var(--icon-gold)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {key === 'soybean' && (
        <>
          <path
            d="M5.5 24C6.2 13.8 14 6.2 25.8 5.5c.8 10.8-6.8 19.8-20.3 18.5Z"
            fill="var(--icon-pine)"
          />
          <circle cx="11.5" cy="18.6" r="2.7" fill="var(--icon-gold)" />
          <circle cx="16.8" cy="14" r="2.7" fill="var(--icon-gold)" />
          <circle cx="21.5" cy="9.7" r="2.3" fill="var(--icon-gold)" />
        </>
      )}

      {key === 'potato' && (
        <>
          <path
            d="M9.6 10.8c3.9-4.4 11.8-5 15.4-.9 3.6 4.1 2 11.5-3.2 15.2-5.2 3.6-12.8 3-15.9-1.4-3.1-4.4.1-8.7 3.7-12.9Z"
            fill="var(--icon-earth)"
          />
          <path d="M10.8 10.2C9.2 7.5 6.8 6 4.6 6.4c.3 2.4 2.1 4.2 5.1 4.8Z" fill="var(--icon-pine)" />
          <circle cx="14.5" cy="14.5" r="1.2" fill="#FFF7EB" opacity="0.78" />
          <circle cx="20.2" cy="17.2" r="1.2" fill="#FFF7EB" opacity="0.78" />
          <circle cx="13" cy="21" r="1.2" fill="#FFF7EB" opacity="0.78" />
        </>
      )}

      {key === 'oil' && (
        <>
          <path
            d="M16 4.5C11.5 11.5 8 15.5 8 20.5a8 8 0 0 0 16 0c0-5-3.5-9-8-16Z"
            fill="var(--icon-gold)"
          />
          <path d="M12.5 21a4 4 0 0 0 4 3.5" stroke="var(--icon-pine)" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="16" cy="17.5" r="2.5" fill="var(--icon-pine)" />
        </>
      )}

      {key === 'sugar' && (
        <>
          <path d="M16 12.2 24.5 17v9L16 30.8 7.5 26v-9L16 12.2Z" fill="var(--icon-gold)" />
          <path d="M16 12.2 24.5 17 16 21.5 7.5 17 16 12.2Z" fill="var(--icon-pine)" opacity="0.88" />
          <path d="M16 21.5V30.8" stroke="#FFF8ED" strokeWidth="1.6" opacity="0.75" />
          <path d="M16 10.5c-2.8-1-4.5-3.2-4-6.2 2.4.2 4 2.2 4 6.2Z" fill="var(--icon-pine)" />
        </>
      )}

      {key === 'cabbage' && (
        <>
          <circle cx="16" cy="17" r="10.2" fill="var(--icon-pine)" />
          <path d="M16 7.5c4.5 1.8 7.5 5.6 7.5 10.5-3.5-1.2-6-3.8-7.5-10.5Z" fill="var(--icon-gold)" opacity="0.78" />
          <path d="M9 17.5c0-3.8 2.4-7 6-8.4-1 4.2-3 6.8-6 8.4Z" fill="#FFF8ED" opacity="0.45" />
        </>
      )}

      {key === 'onion' && (
        <>
          <path d="M16 4.5v5" stroke="var(--icon-pine)" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M16 8.5c-2 2.6-8 6-8 11.8A8 8 0 0 0 24 20.3c0-5.8-6-9.2-8-11.8Z"
            fill="var(--icon-earth)"
          />
          <path d="M16 9.5c-1.5 3-3.5 6-3.5 10.8 0 3.2 1.4 5.8 3.5 7.2" stroke="var(--icon-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
        </>
      )}

      {key === 'carrot' && (
        <>
          <path d="M19.5 10.5c2.2-1.8 3-4.6 2-7-2.4-.2-4.8 1.2-5.8 4" fill="var(--icon-pine)" />
          <path d="M21 12.5c2.5-.6 4.8-2.4 5.4-5-2.2-.8-4.8-.2-6.4 2" fill="var(--icon-pine)" opacity="0.82" />
          <path d="M14.2 10.2c2.8-2.4 6.6-1.8 8.2 1 1.4 2.5-.2 5.4-3.4 8L8 27.6c-1.3 1-2.8-.5-1.8-1.8l8-15.6Z" fill="var(--icon-earth)" />
        </>
      )}

      {key === 'apple' && (
        <>
          <path
            d="M16 9.8c-2.6-1.6-7.4-.5-9 3.6-1.6 4.2.8 11.6 4.6 13.8 1.7 1 3 .4 4.4.4s2.7.6 4.4-.4c3.8-2.2 6.2-9.6 4.6-13.8-1.6-4.1-6.4-5.2-9-3.6Z"
            fill="var(--icon-earth)"
          />
          <path d="M16 8.8c-1.2-2.8-3.8-4.2-6.4-3.6.2 2.7 2.4 4.5 6.4 3.6Z" fill="var(--icon-pine)" />
          <rect x="15.2" y="4.2" width="1.8" height="5.5" rx="0.9" fill="var(--icon-pine)" />
        </>
      )}

      {key === 'custom' && (
        <>
          <rect x="6" y="7" width="20" height="19" rx="4" fill="var(--icon-pine)" opacity="0.86" />
          <path d="M11 19l3.5-4.5 3.2 2.8L21.5 12" stroke="var(--icon-gold)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="21.5" cy="12" r="2.2" fill="var(--icon-gold)" />
        </>
      )}
    </svg>
  );
};
