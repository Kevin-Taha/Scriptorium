import { figureBounds } from './FigureCapture';
import { useNoteFocusStore } from './noteFocus';
import { useNotesForPage } from './notesStore';

export function PageNoteMarkers({ page }: { page: number }) {
  const notes = useNotesForPage(page);
  const pulsingId = useNoteFocusStore((s) => s.pulsingId);
  return notes.map(
    (note) =>
      note.figure && (
        <span
          key={note.id}
          aria-hidden="true"
          className={`page-figure${pulsingId === note.id ? ' is-pulsing' : ''}`}
          data-note-color={note.color}
          style={figureBounds(note.figure)}
        />
      ),
  );
}
