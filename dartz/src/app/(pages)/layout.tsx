import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "../globals.css";
import { UserProvider } from "../components/userProvider/userProvider";
import {
  ThemeApplier,
  ThemedToaster,
} from "../components/themeSwitcher/themeApplier";
import {
  THEME_COLORS,
  THEME_INIT_SCRIPT,
} from "../components/themeSwitcher/themeConstants";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Dartz",
  description: "Dartz by Timinz & xTazah",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Defaults for first paint; ThemeApplier overrides them once the user's
  // explicit preference is known.
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the inline script adds the theme class before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={inter.className}>
        <ThemeApplier />
        <ThemedToaster />
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
