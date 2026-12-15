/** Caminhão simples (ícone da marca e marcador do medidor de gasto). */
export function Truck({ className, title }: { className?: string; title?: string }) {
  return (
    <svg className={className} viewBox="0 0 34 20" role={title ? "img" : "presentation"} aria-label={title} aria-hidden={title ? undefined : true}>
      <rect x="1" y="2" width="20" height="12" rx="2" fill="currentColor" />
      <path d="M22 6h5.2L32 10.2V14H22z" fill="currentColor" opacity="0.8" />
      <circle cx="8" cy="15.5" r="3" fill="var(--wheel-fill, #fff)" stroke="currentColor" strokeWidth="2" />
      <circle cx="26" cy="15.5" r="3" fill="var(--wheel-fill, #fff)" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
