import "./globals.css"
import "./landing.css"
import "./market.css"
import "./transition.css"
import "./skeleton.css"
import { Providers } from "./providers"
import { ThemeProvider } from "next-themes"
import type { Metadata } from "next"
import localFont from "next/font/local"
import { APP_NAME } from "@/lib/site"

// Marcellus follows Roman inscription lettering, like the names carved on the
// plinths. Commissioner is a sans whose FLAR axis gives it similar flared strokes.
const sans = localFont({
  src: "../public/fonts/commissioner/files/commissioner-latin-flar-normal.woff2",
  weight: "100 900",
  variable: "--font-sans-ui",
})
// For the menu words as they change (navMorph.ts), which asks for the file once the header is up.
const greek = localFont({
  src: "../public/fonts/commissioner/files/commissioner-greek-flar-normal.woff2",
  weight: "100 900",
  variable: "--font-greek",
  declarations: [{ prop: "unicode-range", value: "U+0370-03FF" }],
  adjustFontFallback: false,
  preload: false,
})
const display = localFont({
  src: "../public/fonts/marcellus/files/marcellus-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-display",
  fallback: ["Georgia", "serif"],
})

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "An NFT marketplace: mint, list, bid and buy.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${greek.variable} ${display.variable}`} suppressHydrationWarning>
      <body className="h-dvh">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <div className="h-dvh w-full flex flex-col relative overflow-hidden transition-colors duration-300">
            <Providers>{children}</Providers>
          </div>
        </ThemeProvider>
      </body>
    </html>
  )
}
