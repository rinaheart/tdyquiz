interface TdyQuizLogoProps {
  className?: string;
  variant?: 'teal' | 'light';
}

export function TdyQuizLogo({
  className = 'h-8 w-8',
  variant = 'teal',
}: TdyQuizLogoProps) {
  const bgFill = variant === 'teal' ? '#00443E' : '#FFFFFF';
  const fgStroke = variant === 'teal' ? '#FFFFFF' : '#00443E';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
    >
      <rect width="100" height="100" rx="50" fill={bgFill} />
      <g transform="translate(6, 6) scale(0.88)">
        <circle
          cx="50"
          cy="50"
          r="47"
          fill="none"
          stroke={fgStroke}
          strokeWidth="6"
        />
        <g
          transform="translate(15, 18)"
          fill="none"
          stroke={fgStroke}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="24" cy="38" r="12" />
          <line x1="36" y1="14" x2="36" y2="50" />
          <polyline points="46,26 58,38 46,50" />
        </g>
      </g>
    </svg>
  );
}
