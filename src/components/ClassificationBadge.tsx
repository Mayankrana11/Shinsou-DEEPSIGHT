import React, { useState } from 'react';
import type { MoveClassification } from '@/types/chess';
import { CLASSIFICATION_META } from '@/analysis/classifier';
import { VISUAL_ASSETS } from '@/theme/assets';

interface ClassificationBadgeProps {
  type: MoveClassification;
  variant: 'board' | 'inline' | 'stat';
  title?: string;
  style?: React.CSSProperties;
}

/**
 * Renders Chess.com-style circular move classification badges using the PNG assets
 * in `public/moves/{type}.png` (wired via `VISUAL_ASSETS.classificationBadges`),
 * with automatic vector fallback if an image fails to load.
 */
export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  type,
  variant,
  title,
  style,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = CLASSIFICATION_META[type];
  const customUrl = VISUAL_ASSETS.classificationBadges[type];
  const tooltip = title ?? `${meta.label}: ${meta.description}`;

  // Primary path: crisp PNG icon from public/moves/{type}.png (full-bleed circle, no extra border/bg)
  if (customUrl && !imgFailed) {
    const className =
      variant === 'board'
        ? 'board-classification-badge board-badge-img'
        : variant === 'stat'
          ? 'move-badge-img stat-badge-img'
          : 'move-badge-img';

    return (
      <span
        className={className}
        style={style}
        title={tooltip}
        aria-label={meta.label}
      >
        <img
          src={customUrl}
          alt={meta.label}
          draggable={false}
          onError={() => setImgFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            objectFit: 'contain',
          }}
        />
      </span>
    );
  }

  // Fallback vector badge if PNG asset is unavailable
  const className =
    variant === 'board'
      ? 'board-classification-badge'
      : variant === 'stat'
        ? 'move-badge-inline stat-badge'
        : 'move-badge-inline';

  const iconSize = variant === 'board' ? 14 : 11;

  const renderFallbackGlyph = () => {
    switch (type) {
      case 'book':
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v18H4.5A2.5 2.5 0 0 1 2 18.5z" />
            <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v18h7.5a2.5 2.5 0 0 0 2.5-2.5z" />
          </svg>
        );
      case 'best':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2.2l2.9 6.2 6.8.8-5 4.7 1.3 6.8L12 17.4 6 20.7l1.3-6.8-5-4.7 6.8-.8z" />
          </svg>
        );
      case 'excellent':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        );
      case 'good':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="5" fill="currentColor" />
          </svg>
        );
      case 'forced':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="M13 6l6 6-6 6" />
          </svg>
        );
      case 'miss':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        );
      default:
        return <span>{meta.symbol}</span>;
    }
  };

  return (
    <span
      className={className}
      style={{
        backgroundColor: meta.bgColor,
        color: meta.textColor,
        ...style,
      }}
      title={tooltip}
      aria-label={meta.label}
    >
      {renderFallbackGlyph()}
    </span>
  );
};
