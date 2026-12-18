import { create } from 'zustand';

export const useColorKeyDialogStore = create<{ open: boolean }>()(() => ({ open: false }));

let opener: HTMLElement | null = null;
/** The page text that was selected, which the modal would otherwise drop. */
let selected: Range | null = null;

export function openColorKeyDialog(): void {
  if (useColorKeyDialogStore.getState().open) return;
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = window.getSelection();
  selected = selection && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
  useColorKeyDialogStore.setState({ open: true });
}

export function closeColorKeyDialog(): void {
  useColorKeyDialogStore.setState({ open: false });
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
  if (selected?.startContainer.isConnected) {
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(selected);
  }
  selected = null;
}
