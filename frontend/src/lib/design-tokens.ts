/**
 * KALYA Design Tokens
 * Source of truth for brand colors, typography, spacing.
 * Ruby & Pearl
 */

export const designTokens = {
  colors: {
    light: {
      canvas: '#FFF6EF',
      primary: '#960525',
      surface: '#FFFAF6',
      secondarySurface: '#FFE4DD',
      textPrimary: '#36150E',
      textSecondary: '#735048',
      border: '#E8C8BE',
      danger: '#A32035',
      focus: '#AE002F',
    },
    dark: {
      canvas: '#2B1922',
      primary: '#FFB6B6',
      surface: '#40252F',
      secondarySurface: '#653541',
      textPrimary: '#FFF6EF',
      textSecondary: '#F5D5CC',
      border: '#86585E',
      danger: '#FFACAA',
      focus: '#FFD6CC',
    },
  },

  typography: {
    display: "'Playfair Display', serif",
    ui: "'DM Sans', Arial, sans-serif",
    sizes: {
      mobileBody: '16px',
      mobileLabel: '13px',
      sectionHeading: '24px',
      hero: '42px',
    },
    lineHeight: 1.5,
  },

  spacing: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '32px',
    '2xl': '48px',
  },

  radius: {
    primaryCta: '999px',
    profileCard: '26px',
    chatBubble: '18px',
  },

  breakpoints: {
    compact: 600,
    medium: 1024,
    expanded: 1600,
  },

  animation: {
    transition: '200ms',
    pointerTarget: '44px',
  },
} as const;

export type Theme = 'light' | 'dark';
export { designTokens as DesignTokens };
