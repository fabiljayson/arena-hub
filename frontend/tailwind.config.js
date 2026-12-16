/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Outfit', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      colors: {
        gold: {
          300: '#FCD34D',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
        },
        arena: {
          bg: '#070B14',
          card: '#0F1624',
          elevated: '#162033',
          border: 'rgba(255, 255, 255, 0.08)',
          accent: '#6366F1',
          neon: '#10B981',
          gold: '#F59E0B',
        },
      },
    },
  },
  plugins: [],
};
