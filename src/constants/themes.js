export const THEME_STORAGE_KEY = 'teampulse_active_theme';
export const DEFAULT_THEME_KEY = 'emerald';

export const APP_THEMES = [
  {
    key: 'emerald',
    id: 1,
    name: 'Emerald Mint',
    shortName: 'Emerald',
    primary: '#10B981',
    secondary: '#047857',
    gradient: 'linear-gradient(135deg, #10B981 0%, #047857 100%)'
  },
  {
    key: 'sapphire',
    id: 2,
    name: 'Ocean Sapphire',
    shortName: 'Sapphire',
    primary: '#2563EB',
    secondary: '#0284C7',
    gradient: 'linear-gradient(135deg, #2563EB 0%, #0284C7 100%)'
  },
  {
    key: 'sunset',
    id: 3,
    name: 'Sunset Coral',
    shortName: 'Sunset',
    primary: '#F97316',
    secondary: '#E11D48',
    gradient: 'linear-gradient(135deg, #F97316 0%, #E11D48 100%)'
  }
];

export function isValidThemeKey(key) {
  return APP_THEMES.some((t) => t.key === key);
}
