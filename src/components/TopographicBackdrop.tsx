import React from 'react';

export const TopographicBackdrop: React.FC = () => {
  return (
    <div id="atlas-backdrop" className="atlas-topo-bg" aria-hidden="true">
      <svg viewBox="0 0 1440 900" fill="none" preserveAspectRatio="xMidYMid slice">
        <path
          d="M-60 150 C 210 55, 420 265, 710 175 C 990 85, 1210 270, 1510 140"
          strokeWidth="1.25"
        />
        <path
          d="M-60 225 C 240 135, 455 335, 745 245 C 1025 155, 1245 330, 1510 215"
          strokeWidth="1.05"
        />
        <path
          d="M-60 300 C 270 215, 490 400, 780 315 C 1060 230, 1280 385, 1510 290"
          strokeWidth="0.95"
        />
        <path
          d="M-60 640 C 230 560, 480 730, 810 615 C 1080 520, 1265 680, 1510 585"
          strokeWidth="1.2"
        />
        <path
          d="M-60 725 C 265 645, 515 805, 845 695 C 1115 605, 1300 755, 1510 675"
          strokeWidth="1"
        />
        <path
          d="M1040 -30 C 1110 170, 1295 220, 1490 145"
          strokeWidth="1.1"
        />
        <path
          d="M1155 -30 C 1210 120, 1355 165, 1490 105"
          strokeWidth="0.95"
        />
        <path
          d="M-40 820 C 120 750, 260 870, 430 810"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
};
