import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { fakeFullscreen } from '@/test/fullscreen'
import { useFullscreen } from '../useFullscreen'

let fake: ReturnType<typeof fakeFullscreen> | null = null
let scope: EffectScope | null = null

function setup(opts: { enabled?: boolean } = {}) {
  fake = fakeFullscreen(opts)
  scope = effectScope()
  const api = scope.run(() => useFullscreen())!
  return { fake, api }
}

afterEach(() => {
  scope?.stop()
  scope = null
  fake?.restore()
  fake = null
  vi.restoreAllMocks()
})

describe('useFullscreen support', () => {
  it('is supported when the browser allows fullscreen', () => {
    const { api } = setup()
    expect(api.isSupported).toBe(true)
    expect(api.isFullscreen.value).toBe(false)
  })

  it('is unsupported when fullscreen is not enabled and toggle does nothing', async () => {
    const { api, fake } = setup({ enabled: false })
    expect(api.isSupported).toBe(false)
    await api.toggle()
    expect(fake.request).not.toHaveBeenCalled()
    expect(api.isFullscreen.value).toBe(false)
  })

  it('is unsupported when the Fullscreen API is missing altogether', () => {
    scope = effectScope()
    const api = scope.run(() => useFullscreen())!
    expect(api.isSupported).toBe(false)
  })

  it('starts as fullscreen when the page already is', () => {
    fake = fakeFullscreen()
    fake.externalEnter()
    scope = effectScope()
    expect(scope.run(() => useFullscreen())!.isFullscreen.value).toBe(true)
  })
})

describe('useFullscreen toggle', () => {
  it('enters fullscreen on the document element and follows the change event', async () => {
    const { api, fake } = setup()
    await api.toggle()
    expect(fake.request).toHaveBeenCalledTimes(1)
    expect(api.isFullscreen.value).toBe(true)
  })

  it('exits when toggled while in fullscreen', async () => {
    const { api, fake } = setup()
    await api.toggle()
    await api.toggle()
    expect(fake.exit).toHaveBeenCalledTimes(1)
    expect(api.isFullscreen.value).toBe(false)
  })

  it('follows an exit made by the browser (Esc) without calling exitFullscreen', async () => {
    const { api, fake } = setup()
    await api.toggle()
    fake.externalExit()
    expect(api.isFullscreen.value).toBe(false)
    expect(fake.exit).not.toHaveBeenCalled()
  })

  it('follows an enter made by the browser (F11)', () => {
    const { api, fake } = setup()
    fake.externalEnter()
    expect(api.isFullscreen.value).toBe(true)
  })

  it('catches a refused request and stays out of fullscreen', async () => {
    const { api, fake } = setup()
    fake.request.mockRejectedValueOnce(new TypeError('Permissions check failed'))
    await expect(api.toggle()).resolves.toBeUndefined()
    expect(api.isFullscreen.value).toBe(false)
  })

  it('catches a failing exit and keeps the real state', async () => {
    const { api, fake } = setup()
    await api.toggle()
    fake.exit.mockRejectedValueOnce(new TypeError('Document not active'))
    await expect(api.toggle()).resolves.toBeUndefined()
    expect(api.isFullscreen.value).toBe(true)
  })
})

describe('useFullscreen exit() and disposal', () => {
  it('exit() leaves fullscreen and is a no-op when not in fullscreen', async () => {
    const { api, fake } = setup()
    await api.exit()
    expect(fake.exit).not.toHaveBeenCalled()
    await api.toggle()
    await api.exit()
    expect(fake.exit).toHaveBeenCalledTimes(1)
    expect(api.isFullscreen.value).toBe(false)
  })

  it('exit() swallows a rejection', async () => {
    const { api, fake } = setup()
    await api.toggle()
    fake.exit.mockRejectedValueOnce(new TypeError('nope'))
    await expect(api.exit()).resolves.toBeUndefined()
  })

  it('disposing the scope removes the listener and leaves fullscreen', async () => {
    const { api, fake } = setup()
    const remove = vi.spyOn(document, 'removeEventListener')
    await api.toggle()
    scope!.stop()
    scope = null
    expect(remove).toHaveBeenCalledWith('fullscreenchange', expect.any(Function))
    expect(fake.exit).toHaveBeenCalledTimes(1)
    // no listener any more: the ref is no longer updated by later changes
    fake.externalEnter()
    fake.externalExit()
    expect(api.isFullscreen.value).toBe(true)
  })

  it('disposing outside fullscreen does not call exitFullscreen', () => {
    const { fake } = setup()
    scope!.stop()
    scope = null
    expect(fake.exit).not.toHaveBeenCalled()
  })
})
