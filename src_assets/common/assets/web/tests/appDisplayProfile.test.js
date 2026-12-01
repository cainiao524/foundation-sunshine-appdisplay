import assert from 'node:assert/strict'
import test from 'node:test'

import { applyDisplayRule, displayRuleUi, normalizeAppDisplayProfile, validDisplayResolution, validDisplayRefreshRate } from '../utils/appDisplayProfile.js'

test('fixed host modes enforce the same bounds as the server', () => {
  assert.equal(validDisplayResolution('16384x16384'), true)
  assert.equal(validDisplayResolution('16385x1080'), false)
  assert.equal(validDisplayResolution('1920x1080junk'), false)
  for (const value of ['59.94', '119.88', '0.5', '1000']) assert.equal(validDisplayRefreshRate(value), true)
  for (const value of ['1001', '0', '59.94junk', '1.1234567']) assert.equal(validDisplayRefreshRate(value), false)
})

test('disconnect and dynamic follow survive save and are removed when scheme is disabled', () => {
  const app = { 'display-target': 'virtual', 'display-disconnect-action': 'restore', 'display-dynamic-resolution-follow-display': 'disabled' }
  const normalized = normalizeAppDisplayProfile(app)
  assert.equal(normalized['display-disconnect-action'], 'restore')
  assert.equal(normalized['display-dynamic-resolution-follow-display'], 'disabled')
  assert.deepEqual(normalizeAppDisplayProfile({ ...normalized, 'display-target': '' }), {})
})

test('app without a display scheme keeps no display fields at all', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Desktop',
    'display-target': '',
    'display-device-prep': 'ensure_only_display',
    'display-resolution-mode': 'no_operation',
    'display-obsolete-option': 'legacy',
  })

  assert.deepEqual(normalized, { name: 'Desktop' })
})

test('app display scheme fields are preserved', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'virtual',
    'display-device-prep': 'no_operation',
    'display-resolution-mode': 'client',
    'display-refresh-rate-mode': 'client',
  })

  assert.equal(normalized['display-target'], 'virtual')
  assert.equal(normalized['display-device-prep'], 'no_operation')
  assert.equal(normalized['display-resolution-mode'], 'client')
  assert.equal(normalized['display-refresh-rate-mode'], 'client')
})

test('invalid mode values are cleared', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'physical',
    'display-resolution-mode': 'bogus',
    'display-refresh-rate-mode': 'manual',
  })

  assert.equal(normalized['display-resolution-mode'], '')
  assert.equal(normalized['display-refresh-rate-mode'], '')
})

test('invalid display-target clears the whole profile', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'bogus',
    'display-device-prep': 'ensure_primary',
    'display-resolution-mode': 'client',
    'display-hdr': 'on',
  })

  assert.deepEqual(normalized, { name: 'Game' })
})

test('refresh rate no_operation remains independent of resolution', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'physical',
    'display-refresh-rate-mode': 'no_operation',
  })

  assert.equal(normalized['display-refresh-rate-mode'], 'no_operation')
})

test('invalid fixed values are cleared', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'virtual',
    'display-resolution': 'not-a-resolution',
    'display-refresh-rate': 'abc',
  })

  assert.equal(normalized['display-resolution'], '')
  assert.equal(normalized['display-refresh-rate'], '')
})

test('fixed values survive when well formed', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'virtual',
    'display-resolution': '2560x1440',
    'display-refresh-rate': '60',
  })

  assert.equal(normalized['display-resolution'], '2560x1440')
  assert.equal(normalized['display-refresh-rate'], '60')
})

test('fixed HDR state must be on/off', () => {
  const on = normalizeAppDisplayProfile({ name: 'G', 'display-target': 'virtual', 'display-hdr': 'on' })
  const off = normalizeAppDisplayProfile({ name: 'G', 'display-target': 'virtual', 'display-hdr': 'off' })
  const bad = normalizeAppDisplayProfile({ name: 'G', 'display-target': 'virtual', 'display-hdr': 'forced' })

  assert.equal(on['display-hdr'], 'on')
  assert.equal(off['display-hdr'], 'off')
  assert.equal(bad['display-hdr'], '')
})

test('display-output-name only kept for a physical target', () => {
  const physical = normalizeAppDisplayProfile({
    name: 'G',
    'display-target': 'physical',
    'display-output-name': '\\\\.\\DISPLAY1',
  })
  const virtual = normalizeAppDisplayProfile({
    name: 'G',
    'display-target': 'virtual',
    'display-output-name': '\\\\.\\DISPLAY1',
  })

  assert.equal(physical['display-output-name'], '\\\\.\\DISPLAY1')
  assert.equal(virtual['display-output-name'], undefined)
})


const DISPLAY_FIELDS = [
  'display-target',
  'display-device-prep',
  'display-resolution-mode',
  'display-refresh-rate-mode',
  'display-output-name',
  'display-resolution',
  'display-refresh-rate',
  'display-hdr',
  'display-disconnect-action',
  'display-dynamic-resolution-follow-display',
]

const LEGACY_SAVED = Object.freeze({
  name: 'Legacy Game',
  'display-target': 'physical',
  'display-output-name': 'physical-monitor',
  'display-device-prep': 'ensure_primary',
  'display-resolution-mode': 'client',
  'display-refresh-rate-mode': 'no_operation',
  'display-resolution': '2560x1440',
  'display-refresh-rate': '120',
  'display-hdr': 'off',
  'display-disconnect-action': 'restore',
  'display-dynamic-resolution-follow-display': 'disabled',
})

function editorLoadAndSave(app) {
  const form = { ...app }
  for (const key of DISPLAY_FIELDS) {
    if (form[key] === undefined) form[key] = ''
  }
  return normalizeAppDisplayProfile(form)
}

test('displayRuleUi maps stored modes and treats a filled fixed value as 自定义', () => {
  assert.equal(displayRuleUi('', ''), 'inherit')
  assert.equal(displayRuleUi('client', ''), 'follow_client')
  assert.equal(displayRuleUi('no_operation', ''), 'no_operation')
  assert.equal(displayRuleUi('client', '2560x1440'), 'manual')
  assert.equal(displayRuleUi('', '2560x1440'), 'manual')
  assert.equal(displayRuleUi('no_operation', '1920x1080'), 'manual')
  assert.equal(displayRuleUi('automatic', ''), 'inherit')
  assert.equal(displayRuleUi('manual', ''), 'inherit')
})

test('applyDisplayRule never writes automatic or manual into the stored mode', () => {
  const kept = applyDisplayRule('manual', 'client', '2560x1440')
  assert.equal(kept.mode, 'client')
  assert.equal(kept.fixed, '2560x1440')
  const fromInherit = applyDisplayRule('manual', '', '')
  assert.equal(fromInherit.mode, '')
  assert.equal(fromInherit.fixed, '')
  const follow = applyDisplayRule('follow_client', 'no_operation', '2560x1440')
  assert.equal(follow.mode, 'client')
  assert.equal(follow.fixed, '')
  const hold = applyDisplayRule('no_operation', 'client', '60')
  assert.equal(hold.mode, 'no_operation')
  assert.equal(hold.fixed, '')
  const inherit = applyDisplayRule('inherit', 'client', '2560x1440')
  assert.equal(inherit.mode, '')
  assert.equal(inherit.fixed, '')
  for (const ui of ['manual', 'follow_client', 'no_operation', 'inherit']) {
    const next = applyDisplayRule(ui, 'client', '2560x1440')
    assert.equal(['', 'no_operation', 'client'].includes(next.mode), true, ui)
    assert.notEqual(next.mode, 'automatic')
    assert.notEqual(next.mode, 'manual')
  }
})

test('a legacy saved profile with client mode plus advanced fixed values round-trips unchanged', () => {
  const loaded = editorLoadAndSave(LEGACY_SAVED)
  for (const key of DISPLAY_FIELDS) {
    assert.equal(loaded[key], LEGACY_SAVED[key], key)
  }
  assert.equal(displayRuleUi(loaded['display-resolution-mode'], loaded['display-resolution']), 'manual')
  assert.equal(displayRuleUi(loaded['display-refresh-rate-mode'], loaded['display-refresh-rate']), 'manual')
  const stillManual = applyDisplayRule('manual', loaded['display-resolution-mode'], loaded['display-resolution'])
  assert.equal(stillManual.mode, 'client')
  assert.equal(stillManual.fixed, '2560x1440')
  const stillRefresh = applyDisplayRule('manual', loaded['display-refresh-rate-mode'], loaded['display-refresh-rate'])
  assert.equal(stillRefresh.mode, 'no_operation')
  assert.equal(stillRefresh.fixed, '120')
  const resaved = normalizeAppDisplayProfile({
    ...loaded,
    'display-resolution-mode': stillManual.mode,
    'display-resolution': stillManual.fixed,
    'display-refresh-rate-mode': stillRefresh.mode,
    'display-refresh-rate': stillRefresh.fixed,
  })
  for (const key of DISPLAY_FIELDS) {
    assert.equal(resaved[key], LEGACY_SAVED[key], key)
  }
})

test('follow-client without a fixed value stays client, not automatic', () => {
  const app = {
    name: 'Follow',
    'display-target': 'virtual',
    'display-resolution-mode': 'client',
    'display-refresh-rate-mode': 'client',
  }
  const loaded = editorLoadAndSave(app)
  assert.equal(displayRuleUi(loaded['display-resolution-mode'], loaded['display-resolution']), 'follow_client')
  assert.equal(loaded['display-resolution-mode'], 'client')
  const applied = applyDisplayRule('follow_client', loaded['display-resolution-mode'], loaded['display-resolution'])
  assert.equal(applied.mode, 'client')
  assert.equal(applied.fixed, '')
  const resaved = normalizeAppDisplayProfile({ ...loaded, 'display-resolution-mode': applied.mode, 'display-resolution': applied.fixed })
  assert.equal(resaved['display-resolution-mode'], 'client')
})

test('automatic is not a stored mode and is cleared on normalize', () => {
  const normalized = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'virtual',
    'display-resolution-mode': 'automatic',
    'display-refresh-rate-mode': 'automatic',
  })
  assert.equal(normalized['display-resolution-mode'], '')
  assert.equal(normalized['display-refresh-rate-mode'], '')
  assert.equal(displayRuleUi(normalized['display-resolution-mode'], normalized['display-resolution']), 'inherit')
})
