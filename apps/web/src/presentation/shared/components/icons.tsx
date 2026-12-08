import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const base = (size: number) => ({
  fill: "none",
  height: size,
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 2,
  viewBox: "0 0 24 24",
  width: size,
});

export const LogoIcon = ({ size = 22, ...rest }: IconProps) => (
  <svg {...base(size)} stroke="var(--accent)" {...rest} aria-hidden="true">
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="12" r="2.5" />
    <path d="M6 8.5v7M8.5 6h4a3 3 0 0 1 3 3v.5" />
  </svg>
);
export const MoonIcon = ({ size = 18, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);
export const SunIcon = ({ size = 18, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
export const FileIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
    <path d="M14 3v6h6" />
  </svg>
);
export const ChevronLeft = ({ size = 18, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="m15 18-6-6 6-6" />
  </svg>
);
export const ChevronRight = ({ size = 18, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
);
export const SparkIcon = ({ size = 16, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </svg>
);
export const ExternalIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);
export const CheckIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} strokeWidth={2.5} {...rest} aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const CrossIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} strokeWidth={2.5} {...rest} aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const MinusIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} strokeWidth={2.5} {...rest} aria-hidden="true">
    <path d="M6 12h12" />
  </svg>
);
export const AlertIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <path d="M12 3.5 2.5 20h19z" />
    <path d="M12 10v4.5M12 17.5v.01" />
  </svg>
);
export const DotIcon = ({ size = 14, ...rest }: IconProps) => (
  <svg {...base(size)} {...rest} aria-hidden="true">
    <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
  </svg>
);
