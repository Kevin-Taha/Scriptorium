import { create } from 'zustand';

export const useColorKeyDialogStore = create<{ open: boolean }>()(() => ({ open: false }));

let opener: HTMLElement | null = null;

export function openColorKeyDialog(): void {
  if (useColorKeyDialogStore.getState().open) return;
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  useColorKeyDialogStore.setState({ open: true });
}

export function closeColorKeyDialog(): void {
  useColorKeyDialogStore.setState({ open: false });
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
}
