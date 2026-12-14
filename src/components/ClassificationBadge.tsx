import React from 'react';
import type { MoveClassification } from '@/types/chess';
import { CLASSIFICATION_META } from '@/analysis/classifier';
import { VISUAL_ASSETS } from '@/theme/assets';

interface ClassificationBadgeProps {
  type: MoveClassification;
  variant: 'board' | 'inline' | 'stat';
  title?: string;
}

/**
 * Renders crisp Chess.com-style move classification markers for all 11 tiers
 * (Book, Brilliant, Great, Best, Excellent, Good, Forced, Inaccuracy, Mistake, Miss, Blunder)
 * with custom asset override support via `VISUAL_ASSETS.classificationBadges`.
 */
export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  type,
  variant,
  title,
}) => {
  const meta = CLASSIFICATION_META[type];
  const customUrl = VISUAL_ASSETS.classificationBadges[type];
  const className =
    variant === 'board'
      ? 'board-classification-badge'
      : variant === 'stat'
        ? 'move-badge-inline stat-badge'
        : 'move-badge-inline';

  const iconSize = variant === 'board' ? 13 : 11;

  const renderGlyph = () => {
    if (customUrl) {
      return (
        <img
          src={customUrl}
          alt={meta.label}
          style={{ width: '80%', height: '80%', objectFit: 'contain' }}
        />
      );
    }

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
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 2.2l2.9 6.2 6.8.8-5 4.7 1.3 6.8L12 17.4 6 20.7l1.3-6.8-5-4.7 6.8-.8z" />
          </svg>
        );
      case 'excellent':
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
        );
      case 'good':
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />
          </svg>
        );
      case 'forced':
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="M13 6l6 6-6 6" />
          </svg>
        );
      case 'miss':
        return (
          <svg
            width={iconSize}
            height={iconSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        );
      default:
        // Brilliant (!!), Great (!), Inaccuracy (?!), Mistake (?), Blunder (??)
        return <span>{meta.symbol}</span>;
    }
  };

  return (
    <span
      className={className}
      style={{
        backgroundColor: meta.bgColor,
        color: meta.textColor,
      }}
      title={title ?? `${meta.label}: ${meta.description}`}
      aria-label={meta.label}
    >
      {renderGlyph()}
    </span>
  );
};
