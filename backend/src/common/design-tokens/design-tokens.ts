/**
 * KALYA Design Tokens
 * Source of truth for brand colors, typography, spacing.
 * Shared between backend (API responses, emails) and frontend.
 * PRD §3: Editorial Ivory & Burgundy (light) / Dusk Rose & Deep Wine (dark)
 */

export const designTokens = {
  // ---- Colors ----
  colors: {
    light: {
      canvas: '#FBF5F1',
      primary: '#6A2035',      // burgundy
      surface: '#FFFFFF',
      secondarySurface: '#F5E6E5',
      textPrimary: '#2A2026',
      textSecondary: '#65555F',
      border: '#DCCBD0',
      danger: '#B23445',
      focus: '#8B3D59',
    },
    dark: {
      canvas: '#2C0F1D',       // deep wine
      primary: '#EAA8B6',      // rose
      surface: '#432132',
      secondarySurface: '#53293B',
      textPrimary: '#FFF0E8',
      textSecondary: '#DCC5CE',
      border: '#745163',
      danger: '#F08C98',
      focus: '#FFD0D9',
    },
  },

  // ---- Typography ----
  typography: {
    wordmark: 'Commissioned KALYA display lettering',
    display: 'Playfair Display',
    ui: 'Inter, Poppins',
    sizes: {
      mobileBody: '16px',
      mobileLabel: '13px',
      sectionHeading: '22-28px',
      hero: '34-48px',
    },
    lineHeight: '1.4-1.6',
  },

  // ---- Spacing ----
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '32px',
    '2xl': '48px',
  },

  // ---- Radius ----
  radius: {
    primaryCta: '14-18px',
    profileCard: '22-28px',
    chatBubble: '18px',
  },

  // ---- Breakpoints ----
  breakpoints: {
    compact: 600,    // < 600px
    medium: 1024,    // 600-1023px
    expanded: 1600,  // 1024-1599px
    large: 1600,     // >= 1600px
  },

  // ---- Animation ----
  animation: {
    transition: '150-250ms',
    pointerTarget: '44x44px',
  },
} as const;

export type Theme = 'light' | 'dark';
export type { designTokens as DesignTokens };
