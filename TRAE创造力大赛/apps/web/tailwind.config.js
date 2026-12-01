/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#14263D', 700: '#43566B', 500: '#607282' },
        blue: { 800: '#17385C', 100: '#E7EDF3' },
        paper: { 100: '#F5F3EC', 0: '#FFFDF8' },
        line: { 300: '#C7D0D7' },
        'signal-red': '#A83A2E',
        success: '#1E6B52',
        warning: '#946313',
        error: '#B42318',
      },
      fontFamily: {
        sans: ['"Noto Sans SC"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
