/** The editor actions of the app bar: rail, add element, translucent mode, fullscreen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { content, inputCable, rail } from '@/domain/__tests__/helpers'
import { MAX_INPUT_CABLES, MAX_RAILS } from '@/domain/limits'
import { t } from '@/i18n'
import { fakeFullscreen } from '@/test/fullscreen'
import { resetViewport, setViewport } from '@/test/viewport'
import { mountEditor, openAddDialog, stubLayout } from './harness'

const q = (testid: string) =>
  document.body.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)
const withRail = () => content({ rails: [rail(10, 24, 150)] })
const trash = { deletedAt: '2026-02-01T00:00:00+00:00' }

let fs: ReturnType<typeof fakeFullscreen> | null = null

beforeEach(async () => {
  stubLayout()
  localStorage.clear()
  await setViewport(1400)
})
afterEach(async () => {
  await resetViewport()
  fs?.restore()
  fs = null
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('HeaderActions placement', () => {
  it('renders into #app-header-actions when the app bar provides it', async () => {
    const target = document.createElement('div')
    target.id = 'app-header-actions'
    document.body.append(target)
    const { wrapper } = await mountEditor(withRail(), { header: true })
    expect(target.querySelector('[data-testid="add-rail"]')).not.toBeNull()
    expect(target.querySelector('[data-testid="add-element-button"]')).not.toBeNull()
    expect(target.querySelector('[data-testid="translucent-toggle"]')).not.toBeNull()
    expect(wrapper.find('[data-testid=add-rail]').exists()).toBe(false)
  })

  it('renders in place when there is no target (a view mounted alone)', async () => {
    const { wrapper } = await mountEditor(withRail(), { header: true })
    expect(wrapper.find('[data-testid=add-rail]').exists()).toBe(true)
    expect(wrapper.find('[data-testid=add-element-button]').exists()).toBe(true)
  })

  it('is not rendered at all without the header option (the toolbar has no such buttons)', async () => {
    const { wrapper } = await mountEditor(withRail(), { toolbar: true })
    for (const id of ['add-rail', 'add-element-button', 'translucent-toggle']) {
      expect(wrapper.find(`[data-testid=${id}]`).exists()).toBe(false)
    }
  })
})

describe('HeaderActions rail and add buttons', () => {
  it('the rail button adds a rail as one undoable entry', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    q('add-rail')!.click()
    await flushPromises()
    expect(store.content!.rails).toHaveLength(2)
    store.undo()
    expect(store.content!.rails).toHaveLength(1)
  })

  it('the rail button is disabled at the rail limit with the reason', async () => {
    const full = content({
      rails: Array.from({ length: MAX_RAILS }, (_, i) => rail(10 + i, 24, 150)),
    })
    const { store } = await mountEditor(full, { header: true })
    expect(q('add-rail')!.disabled).toBe(true)
    expect(q('add-rail')!.title).toBe(t('editor.reason.railLimit', { max: MAX_RAILS }))
    q('add-rail')!.click()
    await flushPromises()
    expect(store.content!.rails).toHaveLength(MAX_RAILS)
  })

  it('in the trash the rail, cable and add buttons are disabled with the read-only reason', async () => {
    const { store } = await mountEditor(withRail(), { header: true, panel: trash })
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable', 'add-element-button']) {
      expect(q(id)!.disabled).toBe(true)
      expect(q(id)!.title).toBe(t('editor.readOnly'))
    }
    q('add-element-button')!.click()
    q('add-rail')!.click()
    await flushPromises()
    expect(document.body.querySelector('[data-testid="add-element-dialog"]')).toBeNull()
    expect(store.content!.rails).toHaveLength(1)
  })

  it('the green "+" opens the dialog on a live panel', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('add-element-button')!.disabled).toBe(false)
    await openAddDialog()
    expect(document.body.querySelector('[data-testid="add-element-dialog"]')).not.toBeNull()
  })
})

describe('HeaderActions translucent toggle', () => {
  it('flips ctx.translucent and aria-pressed in both directions', async () => {
    const { ctx } = await mountEditor(withRail(), { header: true })
    expect(q('translucent-toggle')!.getAttribute('aria-pressed')).toBe('false')
    expect(ctx.translucent.value).toBe(false)
    q('translucent-toggle')!.click()
    await flushPromises()
    expect(ctx.translucent.value).toBe(true)
    expect(q('translucent-toggle')!.getAttribute('aria-pressed')).toBe('true')
    q('translucent-toggle')!.click()
    await flushPromises()
    expect(ctx.translucent.value).toBe(false)
    expect(q('translucent-toggle')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('stays usable in the trash (it is a view setting, not an edit)', async () => {
    const { ctx } = await mountEditor(withRail(), { header: true, panel: trash })
    expect(q('translucent-toggle')!.disabled).toBe(false)
    q('translucent-toggle')!.click()
    await flushPromises()
    expect(ctx.translucent.value).toBe(true)
  })
})

describe('HeaderActions fullscreen button', () => {
  it('is hidden when the Fullscreen API is unsupported', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('fullscreen-toggle')).toBeNull()
  })

  it('is hidden when the browser disables fullscreen', async () => {
    fs = fakeFullscreen({ enabled: false })
    await mountEditor(withRail(), { header: true })
    expect(q('fullscreen-toggle')).toBeNull()
  })

  it('enters and leaves fullscreen and flips its label', async () => {
    fs = fakeFullscreen()
    await mountEditor(withRail(), { header: true })
    expect(q('fullscreen-toggle')!.getAttribute('aria-label')).toBe(t('editor.header.fullscreen'))
    q('fullscreen-toggle')!.click()
    await flushPromises()
    expect(fs.request).toHaveBeenCalledTimes(1)
    expect(q('fullscreen-toggle')!.getAttribute('aria-label')).toBe(
      t('editor.header.exitFullscreen'),
    )
    q('fullscreen-toggle')!.click()
    await flushPromises()
    expect(fs.exit).toHaveBeenCalledTimes(1)
    expect(q('fullscreen-toggle')!.getAttribute('aria-label')).toBe(t('editor.header.fullscreen'))
  })

  it('shows the real state after the browser leaves fullscreen on its own', async () => {
    fs = fakeFullscreen()
    await mountEditor(withRail(), { header: true })
    q('fullscreen-toggle')!.click()
    await flushPromises()
    fs.externalExit()
    await flushPromises()
    expect(q('fullscreen-toggle')!.getAttribute('aria-label')).toBe(t('editor.header.fullscreen'))
  })

  it('leaves fullscreen when the editor is unmounted (the panel page is left)', async () => {
    fs = fakeFullscreen()
    const { wrapper } = await mountEditor(withRail(), { header: true })
    q('fullscreen-toggle')!.click()
    await flushPromises()
    wrapper.unmount()
    expect(fs.exit).toHaveBeenCalledTimes(1)
  })

  it('does not call exit on unmount when it never entered fullscreen', async () => {
    fs = fakeFullscreen()
    const { wrapper } = await mountEditor(withRail(), { header: true })
    wrapper.unmount()
    expect(fs.exit).not.toHaveBeenCalled()
  })

  it('keeps the entering label when the browser refuses fullscreen', async () => {
    fs = fakeFullscreen()
    fs.request.mockRejectedValueOnce(new TypeError('denied'))
    await mountEditor(withRail(), { header: true })
    q('fullscreen-toggle')!.click()
    await flushPromises()
    expect(q('fullscreen-toggle')!.getAttribute('aria-label')).toBe(t('editor.header.fullscreen'))
  })
})

describe('HeaderActions accessibility and loading state', () => {
  it('the + button announces a dialog', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('add-element-button')!.getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('focus returns to the + button after the dialog is closed', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    document.body
      .querySelector<HTMLElement>(`[aria-label="${t('editor.addDialog.close')}"]`)!
      .click()
    await flushPromises()
    expect(document.activeElement).toBe(q('add-element-button'))
  })

  it('the rail button is labelled by the short header label, its title keeps the long text', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('add-rail')!.getAttribute('aria-label')).toBe(t('editor.header.addRail'))
    expect(q('add-rail')!.title).toBe(t('editor.toolbar.addRailTitle'))
  })

  it('while no panel is loaded +, rail and translucent are disabled with the not-loaded reason', async () => {
    await mountEditor(withRail(), { header: true, headerReady: false })
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable', 'add-element-button']) {
      expect(q(id)!.disabled).toBe(true)
      expect(q(id)!.title).toBe(t('editor.reason.notLoaded'))
    }
    expect(q('translucent-toggle')!.disabled).toBe(true)
  })

  it('a ready panel enables all three', async () => {
    await mountEditor(withRail(), { header: true })
    for (const id of [
      'add-rail',
      'add-input-cable',
      'add-output-cable',
      'add-element-button',
      'translucent-toggle',
    ]) {
      expect(q(id)!.disabled).toBe(false)
    }
  })
})

describe('HeaderActions cable buttons', () => {
  it('the input cable button adds a cable with two wires as one undoable entry', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    const before = store.content!.inputCables.length
    q('add-input-cable')!.click()
    await flushPromises()
    expect(store.content!.inputCables).toHaveLength(before + 1)
    store.undo()
    expect(store.content!.inputCables).toHaveLength(before)
  })

  it('the output cable button adds an output cable', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    q('add-output-cable')!.click()
    await flushPromises()
    expect(store.content!.outputCables).toHaveLength(1)
  })

  it('the buttons carry their short label in aria-label and the action title', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('add-input-cable')!.getAttribute('aria-label')).toBe(t('editor.header.addInputCable'))
    expect(q('add-output-cable')!.getAttribute('aria-label')).toBe(
      t('editor.header.addOutputCable'),
    )
    expect(q('add-input-cable')!.title).toBe(t('editor.history.addInputCable'))
  })

  it('at the cable limit the button is disabled with the limit reason and adds nothing', async () => {
    const many = content({
      rails: [rail(10, 24, 150)],
      inputCables: Array.from({ length: MAX_INPUT_CABLES }, (_, i) =>
        inputCable(100 + i * 10, [101 + i * 10]),
      ),
    })
    const { store } = await mountEditor(many, { header: true })
    expect(q('add-input-cable')!.disabled).toBe(true)
    expect(q('add-input-cable')!.title).toBe(
      t('editor.reason.cableLimit', { max: MAX_INPUT_CABLES }),
    )
    expect(q('add-output-cable')!.disabled).toBe(false)
    q('add-input-cable')!.click()
    await flushPromises()
    expect(store.content!.inputCables).toHaveLength(MAX_INPUT_CABLES)
  })

  it('are not part of the editor toolbar any more', async () => {
    const { wrapper } = await mountEditor(withRail(), { toolbar: true })
    expect(wrapper.find('[data-testid=add-input-cable]').exists()).toBe(false)
    const names = wrapper.findAll('button').map((b) => b.text())
    expect(names).not.toContain(t('editor.header.addInputCable'))
    expect(names).not.toContain(t('editor.header.addOutputCable'))
  })
})

describe('HeaderActions translucent icon toggle', () => {
  const icon = () => q('translucent-toggle')!.querySelector('svg path')!.getAttribute('d')

  it('swaps the eye icon with the state with a short label and an explanatory title', async () => {
    await mountEditor(withRail(), { header: true })
    const off = icon()
    expect(q('translucent-toggle')!.title).toBe(t('editor.toolbar.translucentTitle'))
    q('translucent-toggle')!.click()
    await flushPromises()
    expect(icon()).not.toBe(off)
    expect(q('translucent-toggle')!.getAttribute('aria-pressed')).toBe('true')
    expect(q('translucent-toggle')!.title).toBe(t('editor.toolbar.translucentTitle'))
    expect(q('translucent-toggle')!.getAttribute('aria-label')).toBe(
      t('editor.header.translucentShort'),
    )
    q('translucent-toggle')!.click()
    await flushPromises()
    expect(icon()).toBe(off)
  })

  it('is icon-only even on a wide window', async () => {
    await mountEditor(withRail(), { header: true })
    expect(q('translucent-toggle')!.textContent?.trim()).toBe('')
  })
})

describe('HeaderActions display modes', () => {
  const labelled = ['add-rail', 'add-input-cable', 'add-output-cable']

  it.each([1000, 1700])('%i px (md, xl): the add buttons show their text', async (width) => {
    await setViewport(width)
    await mountEditor(withRail(), { header: true })
    for (const id of labelled) expect(q(id)!.textContent?.trim()).not.toBe('')
    expect(q('header-overflow-button')).toBeNull()
  })

  it('lg: the add buttons are icon-only (the toolbar shares the bar) but labelled', async () => {
    await setViewport(1400)
    await mountEditor(withRail(), { header: true })
    for (const id of labelled) {
      expect(q(id)!.textContent?.trim()).toBe('')
      expect(q(id)!.getAttribute('aria-label')).toBeTruthy()
    }
    expect(q('header-overflow-button')).toBeNull()
  })

  it('sm: the add buttons are icon-only but still labelled', async () => {
    await setViewport(700)
    await mountEditor(withRail(), { header: true })
    for (const id of labelled) {
      expect(q(id)!.textContent?.trim()).toBe('')
      expect(q(id)!.getAttribute('aria-label')).toBeTruthy()
    }
    expect(q('header-overflow-button')).toBeNull()
  })

  it('xs: rail and cables move into an overflow menu, the rest stays outside', async () => {
    await setViewport(360)
    await mountEditor(withRail(), { header: true })
    for (const id of labelled) expect(q(id)).toBeNull()
    for (const id of ['add-element-button', 'translucent-toggle']) expect(q(id)).not.toBeNull()
    const more = q('header-overflow-button')!
    expect(more.getAttribute('aria-label')).toBe(t('editor.header.more'))
    more.click()
    await flushPromises()
    for (const id of labelled) expect(q(id)).not.toBeNull()
    // the menu holds only the three adders; + and translucent are not inside it
    const menu = document.body.querySelector('.v-overlay--active .v-list')!
    expect(menu.querySelectorAll('[data-testid]')).toHaveLength(3)
    expect(menu.querySelector('[data-testid=add-element-button]')).toBeNull()
  })

  it('xs: a menu item runs its action', async () => {
    await setViewport(360)
    const { store } = await mountEditor(withRail(), { header: true })
    q('header-overflow-button')!.click()
    await flushPromises()
    q('add-rail')!.click()
    await flushPromises()
    expect(store.content!.rails).toHaveLength(2)
  })

  it('xs: a disabled item shows its reason', async () => {
    await setViewport(360)
    const { store } = await mountEditor(withRail(), { header: true, panel: trash })
    q('header-overflow-button')!.click()
    await flushPromises()
    expect(q('add-rail')!.textContent).toContain(t('editor.readOnly'))
    q('add-rail')!.click()
    await flushPromises()
    expect(store.content!.rails).toHaveLength(1)
  })
})

describe('HeaderActions disabled reasons for assistive technology', () => {
  const reasonOf = (testid: string) => {
    const ref = q(testid)!.getAttribute('aria-describedby')!
    expect(ref).toBeTruthy()
    const el = document.getElementById(ref)!
    expect(el.classList.contains('sr-only')).toBe(true)
    return el.textContent?.trim()
  }

  it('rail, cables and + point to a screen-reader-only reason when disabled', async () => {
    await mountEditor(withRail(), { header: true, panel: trash })
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable', 'add-element-button']) {
      expect(reasonOf(id)).toBe(t('editor.readOnly'))
    }
  })

  it('uses the not-loaded reason while the panel loads', async () => {
    await mountEditor(withRail(), { header: true, headerReady: false })
    expect(reasonOf('add-rail')).toBe(t('editor.reason.notLoaded'))
    expect(reasonOf('add-element-button')).toBe(t('editor.reason.notLoaded'))
  })

  it('enabled buttons have no aria-describedby', async () => {
    await mountEditor(withRail(), { header: true })
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable', 'add-element-button']) {
      expect(q(id)!.hasAttribute('aria-describedby')).toBe(false)
    }
  })

  it('xs: overflow items carry no aria-label of their own (their title is the name)', async () => {
    await setViewport(360)
    await mountEditor(withRail(), { header: true })
    q('header-overflow-button')!.click()
    await flushPromises()
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable']) {
      expect(q(id)!.hasAttribute('aria-label')).toBe(false)
    }
  })
})
