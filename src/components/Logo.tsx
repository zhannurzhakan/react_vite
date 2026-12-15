// Знак SAMGAU: два стреловидных крыла. Рисуется SVG-элементами React, без вставки разметки строкой
// (политика CSP и Trusted Types запрещают её). Большое крыло берёт цвет текста, малое всегда голубое:
// знак стоит на тёмно-синей шапке в обеих темах.
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path d="M4 25 18.5 7H28L13.5 25Z" fill="currentColor" />
      <path d="M12 28.5 21 18H27L18 28.5Z" fill="#4fb3f2" />
    </svg>
  )
}
