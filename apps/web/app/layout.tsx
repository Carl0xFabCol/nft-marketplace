import "./globals.css"
import "./landing.css"
import "./market.css"
import { Providers } from "./providers"
import { ThemeProvider } from "next-themes"
import type { Metadata } from "next"
import localFont from "next/font/local"
import { APP_NAME } from "@/lib/site"

const sans = localFont({
  src: "../public/fonts/dm/files/dm-sans-latin-wght-normal.woff2",
  weight: "100 1000",
  variable: "--font-sans-ui",
})
const display = localFont({
  src: [
    { path: "../public/fonts/instrument/files/instrument-serif-latin-400-normal.woff2", style: "normal" },
    { path: "../public/fonts/instrument/files/instrument-serif-latin-400-italic.woff2", style: "italic" },
  ],
  variable: "--font-display",
  fallback: ["Georgia", "serif"],
})

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "An NFT marketplace: mint, list, bid and buy.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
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
