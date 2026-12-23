export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand-mark${small ? ' brand-mark--small' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <rect x="4.5" y="5.6" width="15" height="3.4" rx="1.7" fill="currentColor" />
        <rect
          x="4.5"
          y="10.6"
          width="9.5"
          height="3.4"
          rx="1.7"
          fill="currentColor"
          opacity="0.78"
        />
        <rect
          x="4.5"
          y="15.6"
          width="12.5"
          height="3.4"
          rx="1.7"
          fill="currentColor"
          opacity="0.52"
        />
      </svg>
    </span>
  );
}
