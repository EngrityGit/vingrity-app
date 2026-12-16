import React, { useState } from 'react';

/**
 * Brand logo. Loads /logo.svg (full logo) or /icon.svg (square icon) from the public folder.
 * If the file is missing, falls back to a simple text mark so the layout never breaks.
 */
export function Logo({ height = 30, name = 'Vingrity', variant = 'logo', onDark = false }: { height?: number; name?: string; variant?: 'logo' | 'icon'; onDark?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <span style={{ fontSize: height * 0.6, fontWeight: 600, color: onDark ? '#fff' : '#1b1b1b', letterSpacing: '-0.01em' }}>{name.replace(/\s*(NDT.*|Inc\.?)$/i, '') || name}</span>;
  }
  return (
    <img src={variant === 'icon' ? '/icon.svg' : '/logo.svg'} alt={name} onError={() => setFailed(true)}
      style={{ height, width: 'auto', maxWidth: 220, display: 'block', filter: onDark ? 'brightness(0) invert(1)' : undefined }} />
  );
}
