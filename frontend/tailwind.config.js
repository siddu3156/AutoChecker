module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // AutoEval dealt design system — white-mint-tiles + sage lit ground
        'ae-white':          '#FFFFFF',
        'ae-bg':             '#F3F3F3',
        'ae-surface':        '#F3F3F3',
        'ae-text':           '#232323',
        'ae-muted':          '#686868',
        'ae-border':         '#E5E5E5',
        // Accent — Mint (#A1FFCB) with deep ink (#232323) and accessible emerald ink (#145A38)
        'ae-mint':           '#A1FFCB',
        'ae-mint-soft':      '#E9FFF3',
        'ae-mint-border':    '#6BE3A4',
        'ae-mint-ink':       '#145A38',
        'ae-ink':            '#232323',
        'ae-sage':           '#CDD6C6',
        // Backwards-compatible aliases mapped cleanly (zero violet/lavender)
        'ae-magenta':        '#232323',
        'ae-magenta-dark':   '#141414',
        'ae-magenta-light':  '#E9FFF3',
        'ae-magenta-text':   '#FFFFFF',
        'ae-accent':         '#145A38',
        // Status
        'ae-success':        '#145A38',
        'ae-warning':        '#B45309',
        'ae-error':          '#B91C1C',
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', 'sans-serif'],
        mono: ['Geist Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        'card':       '0 1px 2px 0 rgba(35,35,35,0.04)',
        'card-hover': '0 10px 24px -10px rgba(35,35,35,0.10)',
        'panel':      '0 14px 36px -16px rgba(35,35,35,0.14)',
      },
      borderRadius: {
        'sm':  '0.5rem',
        'md':  '0.75rem',
        'lg':  '1.25rem',
        'xl':  '0.75rem',
        '2xl': '1.25rem',
        '3xl': '1.25rem',
      },
    },
  },
  plugins: [],
};
