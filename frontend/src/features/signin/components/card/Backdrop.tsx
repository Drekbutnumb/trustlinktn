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
