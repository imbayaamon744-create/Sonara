import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';
import plugin from 'tailwindcss/plugin';

/** Colours resolve to CSS variables in src/styles/tokens.css (RGB channels for alpha support). */
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem' },
    extend: {
      colors: {
        background: token('background'),
        surface: token('surface'),
        elevated: token('elevated'),
        border: token('border'),
        foreground: token('foreground'),
        muted: token('muted'),
        accent: {
          DEFAULT: token('accent'),
          to: token('accent-to'),
          foreground: token('accent-foreground'),
          text: token('accent-text'),
        },
        danger: token('danger'),
        ring: token('ring'),
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          'Inter',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        display: [
          '"Plus Jakarta Sans Variable"',
          '"Plus Jakarta Sans"',
          '"Inter Variable"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        lg: '0.5rem',
        xl: '0.75rem',
        '2xl': '1rem',
      },
      boxShadow: {
        soft: '0 8px 24px -8px rgb(0 0 0 / 0.45)',
        lift: '0 16px 40px -12px rgb(0 0 0 / 0.6)',
      },
      backgroundImage: {
        'accent-gradient': 'linear-gradient(135deg, rgb(var(--accent)), rgb(var(--accent-to)))',
      },
      keyframes: {
        eq: {
          '0%, 100%': { transform: 'scaleY(0.3)' },
          '50%': { transform: 'scaleY(1)' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        eq: 'eq 0.9s ease-in-out infinite',
        'fade-up': 'fade-up 0.25s ease-out both',
      },
      height: { dvh: '100dvh' },
      minHeight: { dvh: '100dvh' },
      spacing: {
        'safe-t': 'env(safe-area-inset-top)',
        'safe-b': 'env(safe-area-inset-bottom)',
        'safe-l': 'env(safe-area-inset-left)',
        'safe-r': 'env(safe-area-inset-right)',
      },
    },
  },
  plugins: [
    animate,
    plugin((api) => {
      // Precise pointer that can hover (mouse/trackpad): use for hover-reveal affordances.
      api.addVariant('can-hover', '@media (hover: hover) and (pointer: fine)');
      // Touch-first devices: reveal what desktop shows on hover.
      api.addVariant('touch', '@media (hover: none), (pointer: coarse)');
    }),
  ],
} satisfies Config;
