import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FilePlus,
  FolderOpen,
  HardDrive,
  LibraryBig,
  LoaderCircle,
  UploadCloud,
} from 'lucide-react';
import { navigate } from '@/app/router';
import { InstallButton } from '@/app/pwa/InstallButton';
import { ThemeMenu } from '@/app/ThemeMenu';
import { showToast } from '@/components/Toast';
import { ShortcutsButton } from '@/features/navigation/ShortcutsDialog';
import { linkLibraryFolder } from '@/features/settings/folderActions';
import { openLibraryStorageDialog } from '@/features/settings/storageDialogStore';
import { requestPersistenceQuietly } from '@/features/settings/storageStatus';
import { useSyncStore } from '@/features/sync/syncStore';
import {
  deleteDocument,
  getBookData,
  getLibraryLayout,
  getReadingState,
  listDocuments,
  resetBookProgress,
  updateLibraryLayout,
} from '@/lib/storage/repository';
import { EMPTY_LAYOUT, renameBook, withTitle } from '@/lib/libraryLayout';
import { onBookDataMerged, onLibraryLayoutMerged } from '@/lib/sync/apply';
import { currentDeviceId } from '@/lib/sync/device';
import type { DocId, LibraryDocument, LibraryLayout } from '@/lib/types';
import { debounce } from '@/lib/util';
import { isMissingFromFolder } from './BookCard';
import { ConfirmDialog } from './ConfirmDialog';
import { FolderStatusChip } from './FolderStatusChip';
import { importPdfFile } from './importPdf';
import { type LibraryEntry, LibraryShelves } from './LibraryShelves';
import { type AnnotationCounts, describeReset } from './libraryUtils';
import { NowReading } from './NowReading';
import { RenameBookDialog } from './RenameBookDialog';
import './library.css';

interface PendingReset {
  doc: LibraryDocument;
  counts: AnnotationCounts;
}

function isFileDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

export function LibraryView() {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [layout, setLayout] = useState<LibraryLayout>(EMPTY_LAYOUT);
  const [loadError, setLoadError] = useState(false);
  const [renamingId, setRenamingId] = useState<DocId | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState<LibraryDocument | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState<PendingReset | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const importLock = useRef(false);
  const dragDepth = useRef(0);
  const loadVersion = useRef(0);
  const dialogOpener = useRef<HTMLButtonElement | null>(null);
  const syncStatus = useSyncStore((s) => s.status);
  const canLinkLocal = useSyncStore((s) => s.canLinkLocal);
  const folder = useSyncStore((s) => s.folder);
  const libraryRevision = useSyncStore((s) => s.libraryRevision);
  const firstRevision = useRef(libraryRevision);
  const [linkingFolder, setLinkingFolder] = useState(false);

  const refresh = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const [docs, stored] = await Promise.all([listDocuments(), getLibraryLayout()]);
      const next = await Promise.all(
        docs.map(async (doc) => ({ doc, reading: await getReadingState(doc.id) })),
      );
      if (version === loadVersion.current) {
        setEntries(next);
        setLayout(stored ?? EMPTY_LAYOUT);
        setLoadError(false);
      }
    } catch {
      if (version === loadVersion.current) setLoadError(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const versionCounter = loadVersion;
    void Promise.resolve().then(() => {
      if (active) void refresh();
    });
    const onFocus = () => {
      void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      versionCounter.current++;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  // Books arriving from the linked folder, or progress merged from another device or a
  // backup, show up without waiting for the next focus; bursts are coalesced.
  const scheduleRefresh = useMemo(() => debounce(() => void refresh(), 250), [refresh]);
  useEffect(() => {
    const stops = [onBookDataMerged(scheduleRefresh), onLibraryLayoutMerged(scheduleRefresh)];
    return () => {
      for (const stop of stops) stop();
      scheduleRefresh.cancel();
    };
  }, [scheduleRefresh]);
  useEffect(() => {
    if (libraryRevision !== firstRevision.current) scheduleRefresh();
  }, [libraryRevision, scheduleRefresh]);

  const importFiles = useCallback(
    async (files: File[]) => {
      if (!files.length || importLock.current) return;
      importLock.current = true;
      setImporting(true);
      let added = 0;
      let duplicates = 0;
      let errors = 0;
      let singleResult: Awaited<ReturnType<typeof importPdfFile>> | undefined;
      try {
        for (const file of files) {
          try {
            const result = await importPdfFile(file);
            if (result.isNew) added++;
            else duplicates++;
            if (files.length === 1) singleResult = result;
          } catch (error) {
            errors++;
            showToast(
              error instanceof Error ? error.message : 'That file couldn’t be opened. Nothing was added.',
              { tone: 'error' },
            );
          }
        }
        await refresh();
        if (added + duplicates > 0) requestPersistenceQuietly();
        if (singleResult) {
          const { title } = withTitle(singleResult.doc, await getLibraryLayout());
          showToast(singleResult.isNew ? `Added “${title}”` : `“${title}” is already in your library`);
          navigate({ name: 'reader', docId: singleResult.doc.id });
        } else if (files.length > 1 && added > 0) {
          showToast(`Added ${added} ${added === 1 ? 'book' : 'books'}`);
        } else if (files.length > 1 && duplicates > 0 && errors === 0) {
          showToast('These books are already in your library');
        }
      } finally {
        importLock.current = false;
        setImporting(false);
      }
    },
    [refresh],
  );

  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      dragDepth.current++;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const resetDrag = () => {
      dragDepth.current = 0;
      setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      resetDrag();
      void importFiles(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('blur', resetDrag);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('blur', resetDrag);
    };
  }, [importFiles]);

  const closeDialog = () => {
    setRemoving(null);
    setResetting(null);
    requestAnimationFrame(() => dialogOpener.current?.focus());
  };
  const confirmRemoval = async () => {
    if (!removing || deleting) return;
    setDeleting(true);
    try {
      await deleteDocument(removing.id);
      setRemoving(null);
      await refresh();
      requestAnimationFrame(() => openButton.current?.focus());
      showToast(`Removed “${removing.title}”`);
    } catch {
      showToast('Couldn’t remove this book. Please try again.', { tone: 'error' });
    } finally {
      setDeleting(false);
    }
  };
  const askReset = async (doc: LibraryDocument, opener: HTMLButtonElement | null) => {
    dialogOpener.current = opener;
    try {
      const { notes, highlights, bookmarks, colorKey } = await getBookData(doc.id);
      setResetting({
        doc,
        counts: {
          notes: notes.length,
          highlights: highlights.length,
          bookmarks: bookmarks.length,
          ownColorKey: Object.keys(colorKey?.meanings ?? {}).length > 0,
        },
      });
    } catch {
      showToast('Couldn’t read this book’s notes. Please try again.', { tone: 'error' });
    }
  };
  const confirmReset = async () => {
    if (!resetting || resetBusy) return;
    const { doc } = resetting;
    setResetBusy(true);
    try {
      await resetBookProgress(doc.id, currentDeviceId());
      setResetting(null);
      await refresh();
      requestAnimationFrame(() => dialogOpener.current?.focus());
      showToast(`Reset “${doc.title}”`);
    } catch {
      showToast('Couldn’t reset this book. Please try again.', { tone: 'error' });
    } finally {
      setResetBusy(false);
    }
  };
  // Shown at once, then saved; a refresh already on its way would bring back the old arrangement.
  const editLayout = (update: (current: LibraryLayout) => LibraryLayout) => {
    loadVersion.current++;
    setLayout(update);
    // Reload either way: the refresh set aside above may also have carried new books or a merge.
    void updateLibraryLayout(update)
      .catch(() => {
        showToast('Couldn’t save that change to your library. Please try again.', { tone: 'error' });
      })
      .then(refresh);
  };
  const openPicker = () => fileInput.current?.click();
  const openBook = (doc: LibraryDocument) => {
    if (isMissingFromFolder(doc)) {
      showToast(
        `“${doc.title}” isn’t in your library folder right now. Put the file back to read it — your notes are safe.`,
      );
      return;
    }
    navigate({ name: 'reader', docId: doc.id });
  };
  const linkFolder = async () => {
    setLinkingFolder(true);
    const message = await linkLibraryFolder();
    setLinkingFolder(false);
    if (message) showToast(message, { tone: 'error' });
  };
  // Books go by the reader's names for them everywhere on this screen.
  const shown = useMemo(
    () => entries?.map((entry) => ({ ...entry, doc: withTitle(entry.doc, layout) })),
    [entries, layout],
  );
  const renaming = entries?.find((entry) => entry.doc.id === renamingId)?.doc;
  const closeRename = () => {
    setRenamingId(null);
    requestAnimationFrame(() => dialogOpener.current?.focus());
  };
  const recent = shown?.find((entry) => entry.doc.lastOpenedAt > 0 && !isMissingFromFolder(entry.doc));
  const folderLinked = folder !== null;

  return (
    <main className="library">
      <div className="library__topline">
        <div className="library__brand">
          <BookOpen aria-hidden="true" />
          <span>Scriptorium</span>
        </div>
        <div className="library__topline-actions">
          <InstallButton />
          <ShortcutsButton />
          <button
            type="button"
            className="btn btn--ghost btn--icon tooltip tooltip--below"
            data-tooltip="Library & storage"
            aria-label="Library and storage"
            aria-haspopup="dialog"
            onClick={(event) => openLibraryStorageDialog(event.currentTarget)}
          >
            <HardDrive />
          </button>
          <ThemeMenu />
        </div>
      </div>
      <header className={`library__header ${folderLinked ? 'library__header--with-status' : ''}`}>
        <h1>Library</h1>
        <button
          type="button"
          ref={openButton}
          className="btn btn--primary library__open"
          onClick={openPicker}
          disabled={importing}
        >
          {importing ? (
            <LoaderCircle className="library__spinner" aria-hidden="true" />
          ) : (
            <FilePlus aria-hidden="true" />
          )}
          {importing ? 'Importing…' : 'Open PDF'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="visually-hidden"
          tabIndex={-1}
          aria-label="Choose PDFs to import"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void importFiles(files);
          }}
        />
      </header>
      <FolderStatusChip />

      {loadError && (
        <div className="library__error" role="alert">
          Couldn’t load your library.{' '}
          <button type="button" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}
      {!entries && !loadError && (
        <p className="library__loading" role="status">
          Opening your library…
        </p>
      )}
      {entries?.length === 0 && !loadError && (
        <section
          className={`dropzone library__empty ${dragging ? 'is-dragover' : ''}`}
          aria-labelledby="library-empty-title"
        >
          <div className="empty-state">
            <div className="library__empty-illustration" aria-hidden="true">
              <span className="library__empty-paper library__empty-paper--back" />
              <span className="library__empty-paper library__empty-paper--front">
                <BookOpen />
              </span>
            </div>
            <div className="library__empty-copy">
              <h2 className="empty-state__title" id="library-empty-title">
                Begin your library
              </h2>
              <div className="empty-state__actions">
                <button type="button" className="btn btn--primary" onClick={openPicker} disabled={importing}>
                  {importing ? (
                    <LoaderCircle className="library__spinner" aria-hidden="true" />
                  ) : (
                    <FilePlus aria-hidden="true" />
                  )}
                  {importing ? 'Importing…' : 'Open PDF'}
                </button>
                {syncStatus === 'unlinked' && canLinkLocal && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void linkFolder()}
                    disabled={linkingFolder}
                  >
                    <FolderOpen aria-hidden="true" />
                    Link a folder…
                  </button>
                )}
              </div>
              {syncStatus === 'unlinked' && canLinkLocal && (
                <p className="library__empty-hint">Works with OneDrive and Google Drive folders too.</p>
              )}
            </div>
          </div>
        </section>
      )}
      {shown && shown.length > 0 && (
        <>
          {recent && (
            <section aria-labelledby="continue-heading" className="library__continue">
              <h2 id="continue-heading" className="visually-hidden">
                Pick up where you left off
              </h2>
              <NowReading doc={recent.doc} reading={recent.reading} onContinue={() => openBook(recent.doc)} />
            </section>
          )}
          <LibraryShelves
            entries={shown}
            layout={layout}
            onEdit={editLayout}
            onOpen={openBook}
            onRename={(doc, opener) => {
              dialogOpener.current = opener;
              setRenamingId(doc.id);
            }}
            onReset={(doc, opener) => void askReset(doc, opener)}
            onRemove={(doc, opener) => {
              dialogOpener.current = opener;
              setRemoving(doc);
            }}
          />
        </>
      )}
      {dragging && (
        <div className="library__drop-overlay" aria-hidden="true">
          <div className="dropzone is-dragover library__drop-message">
            <UploadCloud />
            <strong>Drop your PDFs here</strong>
            <span>They’ll stay on this device.</span>
          </div>
        </div>
      )}
      {renaming && (
        <RenameBookDialog
          title={withTitle(renaming, layout).title}
          originalTitle={renaming.title}
          onCancel={closeRename}
          onSave={(name) => {
            editLayout((current) => renameBook(current, renaming.id, name, renaming.title));
            closeRename();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove “${removing.title}”?`}
          description="This deletes the book and its notes, bookmarks and reading progress from this device."
          busy={deleting}
          onCancel={closeDialog}
          onConfirm={() => void confirmRemoval()}
        />
      )}
      {resetting && (
        <ConfirmDialog
          title={`Reset “${resetting.doc.title}”?`}
          description={describeReset(resetting.counts, folderLinked)}
          confirmLabel="Reset"
          busyLabel="Resetting…"
          busy={resetBusy}
          onCancel={closeDialog}
          onConfirm={() => void confirmReset()}
        />
      )}
      <span className="visually-hidden" aria-live="polite">
        {importing ? 'Importing PDFs' : ''}
      </span>
      <span className="library__footer">
        <LibraryBig aria-hidden="true" />{' '}
        {folderLinked
          ? 'Synced through your own folder — no account needed'
          : 'Your books stay on this device'}
      </span>
    </main>
  );
}
