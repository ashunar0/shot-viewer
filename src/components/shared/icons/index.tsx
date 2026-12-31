import type { ReactNode } from "react";
import { Icon } from "@design-css/react";

type LineIconProps = { viewBox?: string; size?: "xl"; children: ReactNode };

function LineIcon({ viewBox = "0 0 16 16", size, children }: LineIconProps) {
  return (
    <Icon size={size}>
      <svg viewBox={viewBox} fill="none" stroke="currentColor">
        {children}
      </svg>
    </Icon>
  );
}

export const FocusIcon = () => (
  <LineIcon>
    <circle cx="8" cy="8" r="6.5" />
    <path d="M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4" />
  </LineIcon>
);

/** オフの間は、斜線を重ねる */
export const StrobeIcon = ({ isOn }: { isOn: boolean }) => (
  <LineIcon>
    <path d="M9.5 1.5 3.5 9H8l-1.5 5.5 6-7.5H8z" />
    {!isOn && <path d="m2 2 12 12" />}
  </LineIcon>
);

export const DiffIcon = () => (
  <LineIcon>
    <path d="M4.5 1.5h10v10h-10zM11.5 11.5v3h-10v-10h3M6.5 7.5l4-4M7 9.5l5.5-5.5M9.5 9.5l3-3" />
  </LineIcon>
);

export const SwitchIcon = () => (
  <LineIcon>
    <path d="M1.5 5.5h13l-3-3M14.5 10.5h-13l3 3" />
  </LineIcon>
);

export const WidthIcon = () => (
  <LineIcon>
    <path d="M1.5 3.5h11v11h-11zM3.5 1.5h11v11M4 6.5h6v5.5" />
  </LineIcon>
);

export const PreviousIcon = () => (
  <LineIcon>
    <path d="M10 3 5 8l5 5" />
  </LineIcon>
);

export const NextIcon = () => (
  <LineIcon>
    <path d="m6 3 5 5-5 5" />
  </LineIcon>
);

export const BackToListIcon = () => (
  <LineIcon viewBox="0 -5 26 26" size="xl">
    <path d="M5 4 1.5 8 5 12M10.5 3.5h1M14.5 3.5h10M10.5 8h1M14.5 8h10M10.5 12.5h1M14.5 12.5h10" />
  </LineIcon>
);
