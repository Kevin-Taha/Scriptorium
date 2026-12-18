import { Tags } from 'lucide-react';
import { openColorKeyDialog } from './colorKeyDialogStore';

/** The way into the color key from wherever a color is being picked. */
export function ColorKeyButton({ className, onOpen }: { className: string; onOpen?(): void }) {
  return (
    <button
      type="button"
      className={`${className} tooltip`}
      data-tooltip="Color key"
      aria-label="Edit color key"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onOpen?.();
        openColorKeyDialog();
      }}
    >
      <Tags aria-hidden="true" />
    </button>
  );
}
