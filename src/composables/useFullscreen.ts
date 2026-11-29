import { onScopeDispose, ref } from 'vue'

/** Browser fullscreen for the whole page; `isFullscreen` follows the real state (also after Esc). */
export function useFullscreen() {
  const isSupported = typeof document !== 'undefined' && document.fullscreenEnabled === true
  const isFullscreen = ref(isSupported && document.fullscreenElement !== null)

  function sync() {
    isFullscreen.value = document.fullscreenElement !== null
  }

  async function exit() {
    if (document.fullscreenElement === null) return
    try {
      await document.exitFullscreen()
    } catch {
      // already left or refused: the state is re-read from the event
    }
  }

  async function toggle() {
    if (!isSupported) return
    try {
      if (document.fullscreenElement !== null) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      // refused by the browser (no user gesture, policy): nothing to do
    }
  }

  if (isSupported) {
    document.addEventListener('fullscreenchange', sync)
    onScopeDispose(() => {
      document.removeEventListener('fullscreenchange', sync)
      void exit()
    })
  }

  return { isSupported, isFullscreen, toggle, exit }
}
