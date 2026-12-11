export interface PresetBanner {
  id: string;
  label: string;
  url: string;
  accentColor: string;
}

export const WELCOME_HERO_IMAGE = '/src/assets/images/app_welcome_hero_1796988275842.jpg';

export const PRESET_BANNERS: PresetBanner[] = [
  {
    id: 'emerald-dunes',
    label: 'كثبان زمردية',
    url: '/src/assets/images/banner_emerald_dunes_1796988276124.jpg',
    accentColor: '#0F766E',
  },
  {
    id: 'midnight-arch',
    label: 'أقواس معمارية',
    url: '/src/assets/images/banner_midnight_arch_1796988276267.jpg',
    accentColor: '#1E293B',
  },
  {
    id: 'botanical-mist',
    label: 'ظلال الزيتون',
    url: '/src/assets/images/banner_botanical_mist_1796988275459.jpg',
    accentColor: '#4D7C0F',
  },
  {
    id: 'celestial-waves',
    label: 'حرير ذهبي',
    url: '/src/assets/images/banner_celestial_waves_1796988276203.jpg',
    accentColor: '#115E59',
  },
];

export const BANNER_COLORS = [
  '#0F766E',
  '#065F46',
  '#1E293B',
  '#334155',
  '#7C2D12',
  '#1D4ED8',
  '#0E7490',
  '#3F6212',
];

export const STATUS_THEMES = [
  { id: 'emerald', label: 'زمردي', bg: '#065F46' },
  { id: 'slate', label: 'داكن', bg: '#1E293B' },
  { id: 'teal', label: 'تركواز', bg: '#0F766E' },
  { id: 'amber', label: 'عنبر', bg: '#92400E' },
  { id: 'ocean', label: 'بحري', bg: '#1E40AF' },
  { id: 'plum', label: 'أرجواني', bg: '#581C87' },
];

export const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '🙏', '🔥'];
