/**
 * The screens behind the links the backend sends (the website's public-links, api map 1 "Pages
 * the backend links to"): the e-mail confirmation (`/verify-email?token=`), a shared store report
 * (`/check/s/<code>`), a trust card (`/c/<slug>`), a receipt's QR code (`/r/<number>`) and the
 * WhatsApp order link (`/o/<token>`). A phone with the app opens them through the app's scheme
 * (Expo Router maps each path to its route). No drawing (docs/HANDOFF.md 3c): the look of the
 * drawn public pages.
 */
export { OrderLinkScreen } from "./components/OrderLinkScreen";
export { ReceiptScreen } from "./components/ReceiptScreen";
export { SharedReportScreen } from "./components/SharedReportScreen";
export { TrustCardScreen } from "./components/TrustCardScreen";
export { VerifyEmailScreen } from "./components/VerifyEmailScreen";
export { emailToken, routeParam } from "./logic";
