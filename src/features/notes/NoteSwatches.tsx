import { Check } from 'lucide-react';
import { NOTE_COLORS, type NoteColor } from '@/lib/types';
import { useColorMeanings } from './colorKeyStore';
import { colorLabel } from './markIcons';
import { ColorMark } from './ColorMark';
import './notes.css';

interface NoteSwatchesProps {
  value: NoteColor;
  onChange(color: NoteColor): void;
  className?: string;
  /** Accessible name of the group. */
  label?: string;
}

/**
 * Row of colour choices. A colour with an icon shows it; otherwise the selected one carries a check,
 * so colour is never the only signal.
 */
export function NoteSwatches({ value, onChange, className, label = 'Note colour' }: NoteSwatchesProps) {
  const meanings = useColorMeanings();
  return (
    <div className={className ? `swatches ${className}` : 'swatches'} role="group" aria-label={label}>
      {NOTE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className="swatch"
          data-note-color={color}
          aria-label={colorLabel(color, meanings[color])}
          title={meanings[color] ? colorLabel(color, meanings[color]) : undefined}
          data-marked={meanings[color]?.icon ? true : undefined}
          aria-pressed={value === color}
          // Keep focus where it is so choosing a colour never ends editing.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(color)}
        >
          <ColorMark color={color} fallback={value === color && <Check aria-hidden="true" />} />
        </button>
      ))}
    </div>
  );
}
