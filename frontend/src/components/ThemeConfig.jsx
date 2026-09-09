// Theme presets and utilities
export const themePresets = {
  default: {
    name: 'Default PKAG', animation: 'none',
    colors: { primary: '#002B5C', secondary: '#E31937', accent: '#FFD700', background: '#f5f5f5', surface: '#ffffff', text: '#1e293b', textMuted: '#64748b' }
  },
  christmas: {
    name: 'Christmas', animation: 'snow',
    colors: { primary: '#165B33', secondary: '#BB2528', accent: '#FFD700', background: '#f0f5f0', surface: '#ffffff', text: '#1e293b', textMuted: '#64748b' }
  },
  newyear: {
    name: 'New Year', animation: 'fireworks',
    colors: { primary: '#1a1a2e', secondary: '#FFD700', accent: '#E94560', background: '#0f0f1a', surface: '#1a1a2e', text: '#ffffff', textMuted: '#a0aec0' }
  },
  celebration: {
    name: 'Celebration', animation: 'confetti',
    colors: { primary: '#6B21A8', secondary: '#EC4899', accent: '#F59E0B', background: '#faf5ff', surface: '#ffffff', text: '#1e293b', textMuted: '#64748b' }
  },
  ocean: {
    name: 'Ocean', animation: 'none',
    colors: { primary: '#0369a1', secondary: '#06b6d4', accent: '#fbbf24', background: '#f0f9ff', surface: '#ffffff', text: '#0c4a6e', textMuted: '#64748b' }
  },
  sunset: {
    name: 'Sunset', animation: 'none',
    colors: { primary: '#c2410c', secondary: '#f97316', accent: '#fbbf24', background: '#fff7ed', surface: '#ffffff', text: '#431407', textMuted: '#78716c' }
  }
};

export const defaultColors = { primary: '#002B5C', secondary: '#E31937', accent: '#FFD700', background: '#f5f5f5', surface: '#ffffff', text: '#1e293b', textMuted: '#64748b' };

export const colorLabels = {
  primary: 'Warna Utama', secondary: 'Warna Sekunder', accent: 'Warna Aksen',
  background: 'Latar Belakang', surface: 'Surface/Card', text: 'Teks', textMuted: 'Teks Sekunder'
};

export const animationOptions = [
  { value: 'none', label: 'Tanpa Animasi' },
  { value: 'snow', label: '❄️ Salju (Christmas)' },
  { value: 'confetti', label: '🎉 Confetti (Celebration)' },
  { value: 'fireworks', label: '🎆 Kembang Api (New Year)' }
];

// Apply theme as CSS variables
export function applyTheme(colors) {
  if (!colors) return;
  const root = document.documentElement;
  Object.entries(colors).forEach(([key, value]) => {
    root.style.setProperty(`--theme-${key}`, value);
  });
}

// Parse theme from settings
export function parseThemeSettings(settings) {
  if (!settings.theme_colors) {
    const preset = settings.theme_preset || 'default';
    return { preset, colors: themePresets[preset]?.colors || defaultColors, animation: themePresets[preset]?.animation || 'none' };
  }
  try {
    const colors = typeof settings.theme_colors === 'string' ? JSON.parse(settings.theme_colors) : settings.theme_colors;
    return { preset: 'custom', colors: { ...defaultColors, ...colors }, animation: settings.theme_animation || 'none' };
  } catch { return { preset: 'default', colors: defaultColors, animation: 'none' }; }
}
