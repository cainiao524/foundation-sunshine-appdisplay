import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { normalizeAppDisplayProfile } from '../utils/appDisplayProfile.js'

const editor = readFileSync(new URL('../components/AppEditor.vue', import.meta.url), 'utf8')
const template = editor.slice(editor.indexOf('<template>'), editor.indexOf('<script setup>'))
const script = editor.slice(editor.indexOf('<script setup>'), editor.indexOf('</script>'))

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

test('the display-profile sections sit before the advanced gate and match the 2.0 main controls', () => {
  assert.ok(template.includes("t('apps.display_profile_title')"))
  assert.ok(template.includes('appDisplayOutput'))
  assert.ok(template.includes('MDisplayCards'))
  assert.ok(template.includes('MPrepSeg'))
  assert.ok(template.includes('MSeg'))
  assert.ok(template.includes('isPrepInherit'))
  assert.ok(template.includes("t('apps.display_profile_inherit')"))
  assert.ok(template.includes('displayCopy.prep.revert'))
  assert.ok(template.includes('displayCopy.sections.modes.policy'))
  assert.ok(template.includes('displayCopy.sections.hdr.system'))
  assert.ok(template.includes("t('config.dynamic_resolution_follow_display')"))
  assert.ok(template.includes("t('config.display_device_options_note_windows')"))
  assert.ok(!template.includes('fixedValuesEnabled'))
  assert.ok(!template.includes("t('apps.display_profile_advanced_title')"))
  assert.ok(!template.includes('DisplayPreparationPicker'))
  assert.ok(!template.includes('DisplayRuleRadioGroup'))
  assert.ok(!template.includes('NewDisplayOutputSelector'))
  assert.ok(!template.includes('MModeCard'))
  assert.ok(!template.includes('MModePicker'))
  assert.ok(!template.includes('capture_target'))
  assert.ok(!template.includes('variable_refresh_rate'))
  assert.ok(!template.includes('vdd_headless'))
  const sectionAt = template.indexOf("t('apps.display_profile_title')")
  const gateAt = template.indexOf('v-if="!showAdvanced"')
  assert.ok(sectionAt > 0 && sectionAt < gateAt)
  const policyAt = template.indexOf('displayCopy.sections.modes.policy')
  const hdrAt = template.indexOf('displayCopy.sections.hdr.system')
  assert.ok(policyAt > sectionAt && policyAt < gateAt)
  assert.ok(hdrAt > policyAt && hdrAt < gateAt)
  assert.ok(template.includes('appResolutionRule === \'manual\'') || template.includes('appResolutionRule === "manual"'))
})

test('every saved display-profile field is still bound and normalized on save', () => {
  for (const key of DISPLAY_FIELDS) {
    assert.ok(template.includes(`['${key}']`) || script.includes(`['${key}']`), `${key} is in the editor`)
  }
  assert.ok(script.includes('normalizeAppDisplayProfile(withoutCoverReport(formData.value))'))
  assert.ok(script.includes('displayProfileValid'))
})

test('clearing a scheme still drops every display field, and a bound scheme keeps its fields', () => {
  const bound = normalizeAppDisplayProfile({
    name: 'Game',
    'display-target': 'physical',
    'display-output-name': 'physical-monitor',
    'display-device-prep': 'ensure_primary',
    'display-resolution': '2560x1440',
    'display-refresh-rate': '59.94',
    'display-resolution-mode': 'no_operation',
    'display-refresh-rate-mode': 'client',
    'display-hdr': 'off',
    'display-disconnect-action': 'restore',
    'display-dynamic-resolution-follow-display': 'disabled',
  })
  assert.equal(bound['display-target'], 'physical')
  assert.equal(bound['display-output-name'], 'physical-monitor')
  assert.equal(bound['display-resolution'], '2560x1440')
  assert.equal(bound['display-refresh-rate'], '59.94')
  assert.equal(bound['display-hdr'], 'off')
  assert.deepEqual(normalizeAppDisplayProfile({ ...bound, 'display-target': '' }), { name: 'Game' })
})

const PREP_MODES = ['no_operation', 'ensure_active', 'ensure_primary', 'ensure_secondary', 'ensure_only_display']
const LOCALE_DIR = new URL('../public/assets/locale/', import.meta.url)

function flattenMessages(value, prefix = '') {
  const out = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      Object.assign(out, flattenMessages(child, prefix ? `${prefix}.${key}` : key))
    }
    return out
  }
  out[prefix] = value
  return out
}

function displayEditorKeys() {
  const source = `${template}\n${script}`
  const keys = new Set()
  for (const match of source.matchAll(/\bt\(\s*(['"`])([^'"`]+)\1/g)) {
    const key = match[2]
    if (
      key.startsWith('apps.display_profile_')
      || key.startsWith('config.display_device_')
      || key === 'config.output_name_windows'
      || key === 'config.dynamic_resolution_follow_display'
      || key === '_common.cancel'
    ) {
      if (key.includes('${mode}')) {
        for (const mode of PREP_MODES) keys.add(key.replace('${mode}', mode))
      } else {
        keys.add(key)
      }
    }
  }
  return [...keys].sort()
}

test('resolution and refresh segments use main policy labels plus inherit, not $tp or stored automatic/manual modes', () => {
  assert.ok(script.includes('displayCopy.value.policy.follow'))
  assert.ok(script.includes('displayCopy.value.policy.fixed'))
  assert.ok(script.includes('displayCopy.value.policy.manual'))
  assert.ok(script.includes("t('apps.display_profile_inherit')"))
  assert.ok(script.includes('displayRuleUi'))
  assert.ok(script.includes('applyDisplayRule'))
  assert.equal(script.includes("$tp('config.resolution_change_automatic')"), false)
  assert.equal(script.includes("$tp('config.refresh_rate_change_automatic')"), false)
  assert.equal(script.includes('$tp('), false)
  assert.equal(script.includes("'automatic'"), false)
})

test('every display-profile editor i18n key exists in all locales', () => {
  const keys = displayEditorKeys()
  assert.ok(keys.includes('apps.display_profile_follow_client'))
  assert.ok(keys.includes('config.display_device_prep_ensure_primary_desc_windows'))
  const locales = readdirSync(LOCALE_DIR).filter((name) => name.endsWith('.json')).sort()
  assert.equal(locales.length, 20)
  const missing = []
  for (const file of locales) {
    const catalog = flattenMessages(JSON.parse(readFileSync(new URL(file, LOCALE_DIR), 'utf8')))
    for (const key of keys) {
      if (!(key in catalog) || catalog[key] === '' || catalog[key] === key) {
        missing.push(`${file}: ${key}`)
      }
    }
  }
  assert.deepEqual(missing, [])
})
