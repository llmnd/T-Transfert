export function BrandMark() {
  return (
    <span className="brandSeal" aria-hidden="true">
      <svg viewBox="0 0 48 48" role="presentation">
        <circle cx="24" cy="24" r="21.5" fill="#fff" stroke="#252d61" strokeWidth="2.5" />
        <path d="M12 13h24v6h-9v17h-6V19h-9z" fill="#252d61" />
        <path d="M15 39h18" stroke="#fecb00" strokeLinecap="round" strokeWidth="3" />
      </svg>
    </span>
  );
}

export function ChadFlag() {
  return (
    <span className="chadFlag" role="img" aria-label="Drapeau du Tchad">
      <i />
      <i />
      <i />
    </span>
  );
}
