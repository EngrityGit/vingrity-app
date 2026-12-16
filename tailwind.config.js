/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./client/**/*.{js,ts,jsx,tsx,html}'],
  theme: {
    extend: {
      colors: {
        ink: '#1b1b1b',
        brand: {
          50: '#f2f8ff', 100: '#ecf0f8', 200: '#cee7ff', 300: '#9ccdff', 400: '#4a9cff',
          500: '#0071fe', 600: '#0062dc', 700: '#004fb4', 800: '#003c8a', 900: '#1b1b1b', 950: '#1b1b1b',
        },
        mist: '#ecf0f8',
        sky: '#cee7ff',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Arial', 'Helvetica', 'sans-serif'],
        mono: ['"Plus Jakarta Sans"', 'Arial', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Arial', 'sans-serif'],
      },
      animation: { 'fade-in': 'fadeIn 0.18s ease-out', 'slide-up': 'slideUp 0.22s ease-out', 'scale-in': 'scaleIn 0.14s ease-out' },
      keyframes: {
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        slideUp: { '0%': { transform: 'translateY(8px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        scaleIn: { '0%': { transform: 'scale(0.98)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
      },
    },
  },
  plugins: [],
};
