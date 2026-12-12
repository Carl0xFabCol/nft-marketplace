import "./globals.css"
import { Providers } from "./providers"
import { ThemeProvider } from "next-themes"
import type { Metadata } from "next"
import { APP_NAME } from "@/lib/site"

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "An NFT marketplace: mint, list, bid and buy.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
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
