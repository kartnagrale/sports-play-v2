import styles from "./ResultStamp.module.css";

export function ResultStamp({sold}: {sold:boolean}) {
  return <div className={styles.result} data-sold={sold}>
    <svg viewBox="0 0 160 82" width="160" height="82" aria-hidden="true">
      <g fill="currentColor">
        <rect x="45" y="72" width="70" height="9" rx="4"/>
        <rect x="52" y="66" width="56" height="7" rx="3"/>
        <g className={styles.gavel}>
          <rect x="79" y="36" width="74" height="10" rx="5"/>
          <rect x="122" y="33" width="36" height="16" rx="8"/>
          <rect x="60" y="19" width="40" height="44" rx="6"/>
          <rect x="55" y="16" width="50" height="10" rx="4"/>
          <rect x="55" y="56" width="50" height="10" rx="4"/>
          <path d="M61 29h38M61 53h38" stroke="white" strokeOpacity=".6" strokeWidth="3"/>
        </g>
      </g>
      <path className={styles.rays} d="M42 60l-16 -6m22 -4l-9 -12m79 22l16 -6m-22 -4l9 -12" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/>
    </svg>
    <strong className={sold ? "sold-stamp" : "unsold-stamp"}>{sold ? "SOLD" : "UNSOLD"}</strong>
  </div>;
}
