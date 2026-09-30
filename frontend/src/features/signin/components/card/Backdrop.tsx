/**
 * The sign-in page's background (docs/design/signin-desktop.dc.html): the red glow drifting
 * slowly behind the card and the big faint crescent bottom right. The dot grid and the fixed
 * glow are the page's own background (signin.module.css `.page`); the crescent's mouse
 * parallax reads `--si-mx` / `--si-my`, written by the page (SigninPage).
 */
import { Crescent } from "./Crescent";
import styles from "../../signin.module.css";

export function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className={styles.drift} />
      <Crescent
        size={620}
        fill="var(--si-moon-fill)"
        ring="var(--si-moon)"
        className={styles.moon}
        data-slot="moon"
      />
    </div>
  );
}
