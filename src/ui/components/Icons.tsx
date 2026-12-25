import React from 'react';

export type IconName =
  | 'star'
  | 'play'
  | 'pause'
  | 'retry'
  | 'chevronUp'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'first'
  | 'last'
  | 'flip'
  | 'gear'
  | 'close'
  | 'volume'
  | 'mute'
  | 'review'
  | 'analysis'
  | 'book'
  | 'games'
  | 'paste'
  | 'copy'
  | 'graph'
  | 'arrowLeft'
  | 'arrowRight'
  | 'starCircle'
  | 'expand'
  | 'collapse'
  | 'heart'
  | 'heartFilled'
  | 'share'
  | 'reviewMag'
  | 'bulb'
  | 'bulbPlain'
  | 'clock'
  | 'question'
  | 'solution'
  | 'bolt'
  | 'timer'
  | 'survival';

/** Original 24×24 UI icons (filled, rounded) sized to sit next to 13–17 px text. */
export const Icon: React.FC<{ name: IconName; size?: number; className?: string }> = ({
  name,
  size = 20,
  className,
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    className,
    'aria-hidden': true as const,
    style: { display: 'block', flexShrink: 0 } as React.CSSProperties,
  };
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (name) {
    case 'bulb':
      return (
        <svg {...common}>
          <path d="M12 5.2a5.6 5.6 0 0 0-3.4 10c.7.6 1 1.2 1 2h4.8c0-.8.3-1.4 1-2a5.6 5.6 0 0 0-3.4-10z" fill="currentColor" />
          <path d="M10 19.4h4M12 .8v1.6M3.6 4.3l1.2 1.2M20.4 4.3l-1.2 1.2M1.6 11.4h1.7M20.7 11.4h1.7" {...stroke} strokeWidth={2} />
          <path d="M10.4 21.6h3.2" {...stroke} strokeWidth={2} />
        </svg>
      );
    case 'bulbPlain':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M12 1.8a7 7 0 0 0-4.3 12.5c.8.64 1.3 1.5 1.3 2.5v.4h6v-.4c0-1 .5-1.86 1.3-2.5A7 7 0 0 0 12 1.8z" />
          <path fill="currentColor" d="M9 18.7h6v1.6c0 1-.8 1.9-1.9 1.9h-2.2c-1 0-1.9-.9-1.9-1.9z" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" {...stroke} strokeWidth={2.4} />
          <path {...stroke} strokeWidth={2.4} d="M12 6.8V12l3.6 2.1" />
        </svg>
      );
    case 'question':
      return (
        <svg {...common}>
          <path
            fillRule="evenodd"
            d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.4 12.3v-.5c0-1.4.6-2.2 1.7-2.9.8-.5 1.1-.9 1.1-1.4 0-.7-.5-1.1-1.4-1.1-.8 0-1.4.4-1.7 1.3l-2.4-.9C8.5 7 9.9 6 12.1 6c2.4 0 4 1.3 4 3.3 0 1.5-.8 2.3-1.9 3-.8.5-1.1.9-1.1 1.6v.4zm1.3 3.7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"
            fill="currentColor"
          />
        </svg>
      );
    case 'solution':
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="7" {...stroke} />
          <path d="M16 16l5 5M7.6 10.6l2.1 2.1 3.8-4" {...stroke} />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...common}>
          <path d="M7.2 1.8h9.6l-3 6.8h5.4L8.4 22.4l2.2-9H5z" fill="currentColor" />
        </svg>
      );
    case 'timer':
      return (
        <svg {...common}>
          <circle cx="12" cy="13.6" r="7.8" {...stroke} />
          <path d="M12 9.4v4.4M9.4 2.2h5.2" {...stroke} />
        </svg>
      );
    case 'survival':
      return (
        <svg {...common}>
          <path d="M5 5l14 14M19 5L5 19" {...stroke} strokeWidth={3.2} />
          <path d="M3.2 7.6l4.4-4.4M16.4 3.2l4.4 4.4M3.2 16.4l4.4 4.4M16.4 20.8l4.4-4.4" {...stroke} />
        </svg>
      );
    case 'star':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.85l-5.5 2.9 1.05-6.12L3.1 9.3l6.15-.9z" />
        </svg>
      );
    case 'play':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M7 4.6c0-1 1.1-1.62 1.96-1.1l11.1 6.9a1.3 1.3 0 0 1 0 2.2l-11.1 6.9A1.3 1.3 0 0 1 7 18.4z" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...common}>
          <rect x="5.5" y="4" width="4.6" height="16" rx="1.3" fill="currentColor" />
          <rect x="13.9" y="4" width="4.6" height="16" rx="1.3" fill="currentColor" />
        </svg>
      );
    case 'retry':
      return (
        <svg {...common}>
          <path {...stroke} d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
          <path fill="currentColor" d="M3.6 3.4l.4 6.4 6.2-1.7z" />
        </svg>
      );
    case 'chevronUp':
      return (
        <svg {...common}>
          <path {...stroke} d="M6 15l6-6 6 6" />
        </svg>
      );
    case 'chevronDown':
      return (
        <svg {...common}>
          <path {...stroke} d="M6 9l6 6 6-6" />
        </svg>
      );
    case 'chevronLeft':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={3} d="M15 5l-7 7 7 7" />
        </svg>
      );
    case 'chevronRight':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={3} d="M9 5l7 7-7 7" />
        </svg>
      );
    case 'first':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={3} d="M6 5v14M17 5l-7 7 7 7" />
        </svg>
      );
    case 'last':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={3} d="M18 5v14M7 5l7 7-7 7" />
        </svg>
      );
    case 'flip':
      return (
        <svg {...common}>
          <path {...stroke} d="M7 4v15M3.5 15.5L7 19l3.5-3.5M17 20V5M13.5 8.5L17 5l3.5 3.5" />
        </svg>
      );
    case 'gear':
      return (
        <svg {...common}>
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M10.3 2h3.4l.55 2.6c.6.22 1.16.55 1.66.95l2.53-.84 1.7 2.94-1.98 1.78c.1.63.1 1.27 0 1.9l1.98 1.78-1.7 2.94-2.53-.84c-.5.4-1.06.73-1.66.95L13.7 22h-3.4l-.55-2.6a6.5 6.5 0 0 1-1.66-.95l-2.53.84-1.7-2.94 1.98-1.78a6.4 6.4 0 0 1 0-1.9L3.86 10.9l1.7-2.94 2.53.84c.5-.4 1.06-.73 1.66-.95zM12 15.3a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z"
          />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2.8} d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case 'volume':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M3 9.2h3.6L11.4 5c.6-.5 1.6-.1 1.6.75v12.5c0 .85-1 1.25-1.6.75L6.6 14.8H3z" />
          <path {...stroke} strokeWidth={2.1} d="M16 9a4.5 4.5 0 0 1 0 6M18.6 6.4a8 8 0 0 1 0 11.2" />
        </svg>
      );
    case 'mute':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M3 9.2h3.6L11.4 5c.6-.5 1.6-.1 1.6.75v12.5c0 .85-1 1.25-1.6.75L6.6 14.8H3z" />
          <path {...stroke} strokeWidth={2.1} d="M16.2 9.4l5 5.2M21.2 9.4l-5 5.2" />
        </svg>
      );
    case 'expand':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2.2} d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
        </svg>
      );
    case 'collapse':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2.2} d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7" />
        </svg>
      );
    case 'heart':
      return (
        <svg {...common}>
          <path
            {...stroke}
            strokeWidth={2.1}
            d="M12 20.2s-7.6-4.6-7.6-10.2A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.6 10c0 5.6-7.6 10.2-7.6 10.2z"
          />
        </svg>
      );
    case 'heartFilled':
      return (
        <svg {...common}>
          <path
            fill="currentColor"
            d="M12 20.9s-8.6-5-8.6-11.1a5 5 0 0 1 8.6-3.4 5 5 0 0 1 8.6 3.4c0 6.1-8.6 11.1-8.6 11.1z"
          />
        </svg>
      );
    case 'arrowLeft':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2.6} d="M20 12H5.5M11 5.5L4.5 12l6.5 6.5" />
        </svg>
      );
    case 'arrowRight':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2.6} d="M4 12h14.5M13 5.5l6.5 6.5-6.5 6.5" />
        </svg>
      );
    case 'starCircle':
      return (
        <svg {...common}>
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 3.9l1.86 3.77 4.16.6-3.01 2.94.71 4.14L12 15.4l-3.72 1.95.71-4.14-3.01-2.94 4.16-.6z"
          />
        </svg>
      );
    case 'review':
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="7" {...stroke} />
          <path {...stroke} strokeWidth={3} d="M15.8 15.8l5 5" />
          <path fill="currentColor" d="M10.5 6.4l1.25 2.55 2.8.4-2.03 1.98.48 2.8-2.5-1.32-2.5 1.32.48-2.8-2.03-1.98 2.8-.4z" />
        </svg>
      );
    case 'analysis':
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="7" {...stroke} />
          <path {...stroke} strokeWidth={3} d="M15.8 15.8l5 5" />
          <path {...stroke} strokeWidth={2} d="M6.8 12.2l2.4-2.6 2.2 1.8 2.7-3.2" />
        </svg>
      );
    case 'book':
      return (
        <svg {...common}>
          <path fill="currentColor" d="M3 5.2c3.3-.7 6.3-.1 8 1.4v13c-1.8-1.3-4.7-1.8-8-1.2zM21 5.2c-3.3-.7-6.3-.1-8 1.4v13c1.8-1.3 4.7-1.8 8-1.2z" />
        </svg>
      );
    case 'games':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
          <rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
          <rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
        </svg>
      );
    case 'paste':
      return (
        <svg {...common}>
          <rect x="5" y="4.5" width="14" height="17" rx="2.2" {...stroke} strokeWidth={2.2} />
          <rect x="8.5" y="2.5" width="7" height="4" rx="1.2" fill="currentColor" />
          <path {...stroke} strokeWidth={2} d="M8.8 11.5h6.4M8.8 15.5h4.4" />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <rect x="8" y="8" width="12" height="13" rx="2" {...stroke} strokeWidth={2.2} />
          <path {...stroke} strokeWidth={2.2} d="M16 5.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h.5" />
        </svg>
      );
    case 'reviewMag':
      // Game Review's mark: a magnifier whose lens is a green disc with a white star.
      return (
        <svg {...common}>
          <path d="M16.2 16.2l4.6 4.6" stroke="#c9c8c7" strokeWidth={3.4} strokeLinecap="round" />
          <circle cx="10.2" cy="10.2" r="8" fill="#c9c8c7" />
          <circle cx="10.2" cy="10.2" r="6.3" fill="#81b64c" />
          <path
            fill="#ffffff"
            d="M10.2 5.9l1.27 2.58 2.85.41-2.06 2.01.49 2.84-2.55-1.34-2.55 1.34.49-2.84-2.06-2.01 2.85-.41z"
          />
        </svg>
      );
    case 'share':
      return (
        <svg {...common}>
          <path {...stroke} strokeWidth={2} d="M18 5.2L6.2 12 18 18.8" />
          <g fill="currentColor">
            <circle cx="18.3" cy="5" r="3" />
            <circle cx="5.7" cy="12" r="3" />
            <circle cx="18.3" cy="19" r="3" />
          </g>
        </svg>
      );
    case 'graph':
      return (
        <svg {...common}>
          <path {...stroke} d="M3.5 16.5l5-6 4 3.5 7.5-9" />
          <path {...stroke} strokeWidth={2} d="M3 21h18" />
        </svg>
      );
  }
};
