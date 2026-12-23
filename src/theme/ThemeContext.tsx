import React, { createContext, useContext } from 'react';
import { darkTheme, lightTheme, ThemeTokens } from './tokens';

interface ThemeContextValue {
  theme: ThemeTokens;
  toggleDarkMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: lightTheme,
  toggleDarkMode: () => {},
});

export const ThemeProvider: React.FC<{
  darkMode: boolean;
  onToggleDarkMode: () => void;
  children: React.ReactNode;
}> = ({ darkMode, onToggleDarkMode, children }) => {
  return (
    <ThemeContext.Provider
      value={{
        theme: darkMode ? darkTheme : lightTheme,
        toggleDarkMode: onToggleDarkMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  return useContext(ThemeContext);
}
