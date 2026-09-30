/**
 * Scan input detection, shared by the hero (paste box) and the scan console.
 * `import { detect, formatPhoneInput, type ScanMode } from "@/lib/scan"`.
 */
export {
  detect,
  formatPhoneInput,
  isDetectedPlatform,
  NATIONAL_LENGTH,
  parseTunisianPhone,
  PLATFORM_CODES,
  PLATFORM_RULES,
  TUNISIA_COUNTRY_CODE,
  type DetectedKind,
  type DetectedPlatform,
  type Detection,
  type LinkPlatform,
  type ScanMode,
  type TunisianPhone,
} from "./detect";
