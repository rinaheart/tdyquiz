interface TdyQuizLogoProps {
  className?: string;
  variant?: 'teal' | 'light';
}

export function TdyQuizLogo({
  className = 'h-8 w-8',
  variant = 'teal',
}: TdyQuizLogoProps) {
  const primaryColor = variant === 'teal' ? '#0B5D56' : '#FFFFFF';
  const contrastColor = variant === 'teal' ? '#FFFFFF' : '#0B5D56';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      className={`rounded-full ${className}`}
      aria-hidden="true"
    >
      <circle cx="50" cy="50" r="44" fill={contrastColor} />
      <circle
        cx="50"
        cy="50"
        r="47"
        fill="none"
        stroke={primaryColor}
        strokeWidth="6"
      />
      <circle cx="50" cy="50" r="39" fill={primaryColor} />
      <g
        fill="none"
        stroke={contrastColor}
        strokeWidth="5.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="40" cy="55" r="9.6" />
        <line x1="49.6" y1="34.4" x2="49.6" y2="64.6" />
        <polyline points="59,45.4 68.6,55 59,64.6" />
      </g>
    </svg>
  );
}
