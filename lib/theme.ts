export const APP_THEME_SETTING_KEY = "app_theme";

export const APP_THEME_KEYS = [
  "merah",
  "forest",
  "biru",
  "indigo",
  "kopi",
] as const;

export type AppThemeKey = (typeof APP_THEME_KEYS)[number];

export const DEFAULT_APP_THEME: AppThemeKey = "merah";

export type AppThemePreset = {
  label: string;
  description: string;
  swatchBrand: string;
  swatchAccent: string;
  swatchCanvas: string;
};

export const APP_THEME_PRESETS: Record<AppThemeKey, AppThemePreset> = {
  merah: {
    label: "Merah Marun",
    description: "Burgundy tegas & emas lembut",
    swatchBrand: "#5C141E",
    swatchAccent: "#F5D9A8",
    swatchCanvas: "#FAF7F6",
  },
  forest: {
    label: "Hijau Hutan",
    description: "Emerald gelap & lime segar",
    swatchBrand: "#0E2F24",
    swatchAccent: "#C7EA9B",
    swatchCanvas: "#F7F7F5",
  },
  biru: {
    label: "Biru Samudra",
    description: "Navy bersih & mint langit",
    swatchBrand: "#0C2D48",
    swatchAccent: "#9DE5EE",
    swatchCanvas: "#F6F8FA",
  },
  indigo: {
    label: "Ungu Indigo",
    description: "Indigo dalam & lavender lembut",
    swatchBrand: "#2E1A5F",
    swatchAccent: "#E4D4FF",
    swatchCanvas: "#F7F6FA",
  },
  kopi: {
    label: "Kopi Hangat",
    description: "Espresso hangat & krem lembut",
    swatchBrand: "#5A2D0C",
    swatchAccent: "#F8D8A0",
    swatchCanvas: "#FAF8F5",
  },
};

export function isValidAppTheme(raw: string): raw is AppThemeKey {
  return (APP_THEME_KEYS as readonly string[]).includes(raw);
}

export function normalizeAppTheme(raw: unknown): AppThemeKey {
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (isValidAppTheme(trimmed)) {
      return trimmed;
    }
  }
  return DEFAULT_APP_THEME;
}
