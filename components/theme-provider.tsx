"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

// next-themes sets the `dark` class before the first paint, so a dark page never flashes white.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
