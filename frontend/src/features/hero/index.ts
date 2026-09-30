/**
 * Hero feature — public surface: what the landing page imports, and nothing else.
 *
 * <Hero onScan={...} />                the left column of the landing hero
 * <ScanModeProvider> + useScanMode()   mode + query shared with the scan console
 *
 * The paste box (`ScanBox`) and the lists (`data.ts`) are internal. The input detection
 * (detect(), formatPhoneInput(), ScanMode, Detection...) is shared with the console and
 * comes from "@/lib/scan", not from here.
 */
export { Hero, type HeroProps } from "./components/Hero";
export { ScanModeProvider, useScanMode } from "./hooks/useScanMode";
export type { ScanInput } from "./types";
