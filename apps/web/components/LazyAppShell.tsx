"use client"

import dynamic from "next/dynamic"

/**
 * AppShell for app/not-found.tsx. Next.js ships the root not-found with every
 * route, so importing the shell there directly would add it to the landing.
 */
export const LazyAppShell = dynamic(() => import("./AppShell").then((m) => m.AppShell))
