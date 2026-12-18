import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { MEANING_NAME_MAX } from '@/lib/colorKey';
import {
  type ColorMeaning,
  type ColorMeanings,
  MARK_ICONS,
  type MarkIcon,
  NOTE_COLORS,
  type NoteColor,
} from '@/lib/types';
import { closeColorKeyDialog, useColorKeyDialogStore } from './colorKeyDialogStore';
import { bookHasOwnKey, hasAnyMeaning, useColorKeyStore, useColorMeanings } from './colorKeyStore';
import { COMMON_MARKS, MARKS } from './markIcons';
import { NOTE_COLOR_LABELS } from './noteColors';
import './colorKey.css';

const SUGGESTED: ColorMeanings = {
  amber: { icon: 'important', name: MARKS.important.label },
  sage: { icon: 'example', name: MARKS.example.label },
  sky: { icon: 'term', name: MARKS.term.label },
  rose: { icon: 'question', name: MARKS.question.label },
  lavender: { icon: 'idea', name: MARKS.idea.label },
};

/** What each note colour means. Mounted once by the reader screen; edits save as they're made. */
export function ColorKeyDialog() {
  const open = useColorKeyDialogStore((s) => s.open);
  return open ? <Dialog /> : null;
}

function Dialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const own = useColorKeyStore(bookHasOwnKey);
  const meanings = useColorMeanings();
  const [picking, setPicking] = useState<NoteColor | null>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="color-key"
      aria-labelledby="color-key-title"
      onClose={closeColorKeyDialog}
      onCancel={(event) => {
        // Esc closes the icon choices first, then the dialog.
        if (!picking) return;
        event.preventDefault();
        setPicking(null);
      }}
    >
      <header className="color-key__header">
        <div>
          <h2 id="color-key-title">Colour key</h2>
          <p>Give your highlight and note colours a meaning.</p>
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm"
          aria-label="Close colour key"
          // biome-ignore lint/a11y/noAutofocus: focus moves into the modal when it opens
          autoFocus
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </header>

      <div className="color-key__scope">
        <div className="segmented segmented--full" role="radiogroup" aria-label="This book uses">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              role="radio"
              className="segmented__item"
              aria-checked={own === value}
              onClick={() => useColorKeyStore.getState().setOwnKey(value)}
            >
              {value ? 'This book’s own key' : 'Shared key'}
            </button>
          ))}
        </div>
        <p className="color-key__hint">
          {own
            ? 'Changes here apply to this book only.'
            : 'Changes here apply to every book without a key of its own.'}
        </p>
      </div>

      <ul className="color-key__rows">
        {NOTE_COLORS.map((color) => (
          <ColorRow
            key={color}
            color={color}
            meaning={meanings[color]}
            picking={picking === color}
            onPick={(open) => setPicking(open ? color : null)}
          />
        ))}
      </ul>

      {!hasAnyMeaning(meanings) && (
        <div className="color-key__start">
          <button
            type="button"
            className="btn"
            onClick={() => useColorKeyStore.getState().setMeanings(SUGGESTED)}
          >
            Use a suggested key
          </button>
          <span>You can change any of it afterwards.</span>
        </div>
      )}
    </dialog>
  );
}

interface ColorRowProps {
  color: NoteColor;
  meaning: ColorMeaning | undefined;
  picking: boolean;
  onPick(open: boolean): void;
}

function ColorRow({ color, meaning, picking, onPick }: ColorRowProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const colorName = NOTE_COLOR_LABELS[color];
  const Icon = meaning?.icon ? MARKS[meaning.icon].Icon : null;

  const choose = (icon: MarkIcon | undefined) => {
    // An unnamed colour, or one still carrying the old icon's name, takes the new icon's.
    const borrowed = !meaning?.name || (meaning.icon && meaning.name === MARKS[meaning.icon].label);
    const name = borrowed ? icon && MARKS[icon].label : meaning.name;
    useColorKeyStore.getState().setMeaning(color, { icon, name });
    onPick(false);
    trigger.current?.focus();
  };

  return (
    <li className="color-key__row" data-note-color={color}>
      <div className="color-key__line">
        <button
          ref={trigger}
          type="button"
          className="color-key__icon"
          aria-label={`${colorName} icon: ${meaning?.icon ? MARKS[meaning.icon].label : 'none'}`}
          aria-expanded={picking}
          onClick={() => onPick(!picking)}
        >
          {Icon ? <Icon aria-hidden="true" /> : <Plus aria-hidden="true" />}
        </button>
        <input
          className="input color-key__name"
          aria-label={`Meaning of ${colorName.toLowerCase()}`}
          placeholder={`What does ${colorName.toLowerCase()} mean?`}
          maxLength={MEANING_NAME_MAX}
          value={meaning?.name ?? ''}
          onChange={(event) =>
            useColorKeyStore.getState().setMeaning(color, { icon: meaning?.icon, name: event.target.value })
          }
        />
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm color-key__clear"
          aria-label={`Clear ${colorName.toLowerCase()} meaning`}
          disabled={!meaning}
          onClick={() => useColorKeyStore.getState().setMeaning(color, {})}
        >
          <X />
        </button>
      </div>

      {picking && (
        <div className="color-key__picker" role="group" aria-label={`Icon for ${colorName.toLowerCase()}`}>
          <div className="color-key__common">
            {COMMON_MARKS.map((id) => (
              <IconChoice key={id} id={id} selected={meaning?.icon === id} onChoose={choose} labelled />
            ))}
          </div>
          <div className="color-key__more">
            {MARK_ICONS.filter((id) => !COMMON_MARKS.includes(id)).map((id) => (
              <IconChoice key={id} id={id} selected={meaning?.icon === id} onChoose={choose} />
            ))}
          </div>
          {meaning?.icon && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => choose(undefined)}>
              No icon
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function IconChoice({
  id,
  selected,
  labelled = false,
  onChoose,
}: {
  id: MarkIcon;
  selected: boolean;
  labelled?: boolean;
  onChoose(id: MarkIcon): void;
}) {
  const { label, Icon } = MARKS[id];
  return (
    <button
      type="button"
      className={labelled ? 'color-key__choice color-key__choice--labelled' : 'color-key__choice'}
      aria-label={label}
      title={labelled ? undefined : label}
      aria-pressed={selected}
      onClick={() => onChoose(id)}
    >
      <Icon aria-hidden="true" />
      {labelled && <span>{label}</span>}
    </button>
  );
}
