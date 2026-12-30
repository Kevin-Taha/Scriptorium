import { create } from 'zustand';

export const useFocusStore = create<{ active: boolean }>()(() => ({ active: false }));

let ownsFullscreen = false;

export function toggleFocusMode(): void {
  if (useFocusStore.getState().active) {
    exitFocusMode();
    return;
  }
  useFocusStore.setState({ active: true });
  // Request fullscreen during the key press or click, while the user gesture is still active.
  void enterFullscreen();
}

async function enterFullscreen(): Promise<void> {
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  try {
    await root.requestFullscreen();
  } catch {
    return; // Focus mode still works when the browser denies fullscreen.
  }

  ownsFullscreen = true;
  if (useFocusStore.getState().active) document.addEventListener('fullscreenchange', onFullscreenChange);
  else exitFocusMode(); // The reader closed or focus mode ended while the request was pending.
}

function onFullscreenChange(): void {
  // The browser can take Esc without sending the reader a keydown.
  if (!document.fullscreenElement) exitFocusMode();
}

export function exitFocusMode(): void {
  useFocusStore.setState({ active: false });
  if (!ownsFullscreen) return;
  ownsFullscreen = false;
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  if (document.fullscreenElement === document.documentElement) {
    void document
      .exitFullscreen()
      .then(() => {
        // A quick second toggle can turn focus mode back on before the browser finishes exiting.
        if (useFocusStore.getState().active) void enterFullscreen();
      })
      .catch(() => {});
  }
}
