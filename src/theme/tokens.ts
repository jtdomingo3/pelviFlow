export interface ThemeTokens {
  isDark: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceElevated: string;
    surfaceSage: string;
    surfaceSoft: string;
    primary: string;
    primaryStrong: string;
    primaryOnDark: string;
    accent: string; // Warm Amber/Gold
    accentSoft: string;
    flare: string; // Calm muted terracotta
    flareSoft: string;
    success: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    textOnPrimary: string;
    border: string;
    borderStrong: string;
    overlay: string;
    chartPain: string;
    chartButtock: string;
    chartLibido: string;
    chartComfort: string;
    mat: string;
    matEdge: string;
    figureBody: string;
    figureLimbBack: string;
    figureHead: string;
    figureAccent: string;
    arrow: string;
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
  };
  typography: {
    hero: number;
    title: number;
    heading: number;
    body: number;
    label: number;
    caption: number;
  };
}

const baseSpacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
const baseRadius = { sm: 10, md: 14, lg: 20, xl: 28, full: 999 };
const baseTypography = { hero: 30, title: 24, heading: 18, body: 15, label: 13, caption: 12 };

export const lightTheme: ThemeTokens = {
  isDark: false,
  colors: {
    background: '#F8FAF9',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSage: '#D8F3DC',
    surfaceSoft: '#ECF4EE',
    primary: '#1B4332',
    primaryStrong: '#143326',
    primaryOnDark: '#D8F3DC',
    accent: '#E9C46A',
    accentSoft: '#FBF2DA',
    flare: '#B85D43',
    flareSoft: '#F9EAE4',
    success: '#2D6A4F',
    text: '#1E2923',
    textSecondary: '#4A5D52',
    textMuted: '#6E8276',
    textOnPrimary: '#F8FAF9',
    border: '#DCE6DF',
    borderStrong: '#C1D2C7',
    overlay: 'rgba(17, 24, 21, 0.48)',
    chartPain: '#B85D43',
    chartButtock: '#D98A4E',
    chartLibido: '#1B4332',
    chartComfort: '#2D6A4F',
    mat: '#B7E4C7',
    matEdge: '#74C69D',
    figureBody: '#1B4332',
    figureLimbBack: '#407A60',
    figureHead: '#2D6A4F',
    figureAccent: '#E9C46A',
    arrow: '#D4A035',
  },
  spacing: baseSpacing,
  radius: baseRadius,
  typography: baseTypography,
};

export const darkTheme: ThemeTokens = {
  isDark: true,
  colors: {
    background: '#111815',
    surface: '#19231F',
    surfaceElevated: '#202D28',
    surfaceSage: '#1E352A',
    surfaceSoft: '#16201C',
    primary: '#52B788',
    primaryStrong: '#1B4332',
    primaryOnDark: '#D8F3DC',
    accent: '#E9C46A',
    accentSoft: '#342E1D',
    flare: '#E08E73',
    flareSoft: '#33221C',
    success: '#74C69D',
    text: '#F1F6F3',
    textSecondary: '#B8C9BF',
    textMuted: '#7F9689',
    textOnPrimary: '#0E1713',
    border: '#2A3A32',
    borderStrong: '#3B5246',
    overlay: 'rgba(0, 0, 0, 0.65)',
    chartPain: '#E08E73',
    chartButtock: '#E9A86A',
    chartLibido: '#74C69D',
    chartComfort: '#E9C46A',
    mat: '#234234',
    matEdge: '#40916C',
    figureBody: '#95D5B2',
    figureLimbBack: '#52B788',
    figureHead: '#B7E4C7',
    figureAccent: '#E9C46A',
    arrow: '#E9C46A',
  },
  spacing: baseSpacing,
  radius: baseRadius,
  typography: baseTypography,
};
