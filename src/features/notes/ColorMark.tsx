import type { NoteColor } from '@/lib/types';
import { useColorMeaning } from './colorKeyStore';
import { meaningName } from './markIcons';
import { MARKS } from './markIcons';
import './colorKey.css';

/** The icon given to a colour, or `fallback` (usually a dot) when it has none. Decorative. */
export function ColorMark({ color, fallback = null }: { color: NoteColor; fallback?: React.ReactNode }) {
  const icon = useColorMeaning(color)?.icon;
  if (!icon) return fallback;
  const { Icon } = MARKS[icon];
  return <Icon className="color-mark" data-mark={icon} data-note-color={color} aria-hidden="true" />;
}

/** "★ Key term" above a note or passage; nothing when the colour has no meaning. */
export function ColorMeaningLabel({ color }: { color: NoteColor }) {
  const name = meaningName(useColorMeaning(color));
  if (!name) return null;
  return (
    <p className="color-meaning" data-note-color={color}>
      <ColorMark color={color} fallback={<span className="color-meaning__dot" aria-hidden="true" />} />
      {name}
    </p>
  );
}
