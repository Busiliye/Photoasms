/** Single source of truth for brand values. Rename the product here. */
export const brand = {
  name: 'PHOTOASMS',
  wordmark: { main: 'PhotoA', accent: 'SMS' },
  colors: {
    navy: '#01326A',
    navy900: '#011E40',
    navy50: '#E8EEF6',
    orange: '#FD6A03',
    orange700: '#C2410C',
    orange50: '#FFF1E6',
    success: '#15803D',
    warning: '#B45309',
    error: '#B91C1C',
    text: '#111827',
    textMuted: '#4B5563',
    white: '#FFFFFF',
  },
  logos: {
    horizontalLight: '/brand/PHOTOASMS_logo_horizontal_transparent_light-bg.png',
    horizontalDark: '/brand/PHOTOASMS_logo_horizontal_transparent_dark-bg.png',
    square: '/brand/PHOTOASMS_logo_square_navy.png',
    iconLight: '/brand/PHOTOASMS_icon_mark_light-bg.png',
    iconDark: '/brand/PHOTOASMS_icon_mark_dark-bg.png',
  },
  timezone: 'Africa/Dar_es_Salaam',
  country: 'TZ',
} as const;

export type Brand = typeof brand;
