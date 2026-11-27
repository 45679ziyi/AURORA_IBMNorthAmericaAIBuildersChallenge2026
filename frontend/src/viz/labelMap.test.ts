import { describe, expect, it } from 'vitest'
import { LABEL_MAP, humanize } from './labelMap'

/** Every raw identifier the UI must never show (brief, Appendix C). */
const RAW_KEYS = [
  'incident › wifi_degraded',
  'svc-wifi',
  'it_monitor',
  'it_casey (human)',
  'record —',
  'actor_mode: autopilot',
  'triage',
  'impact_assessed',
  'fewer than 5',
  'fewer than 5 bar',
]

describe('LABEL_MAP', () => {
  it('maps every raw identifier to a non-empty human string', () => {
    for (const key of RAW_KEYS) {
      expect(
        Object.prototype.hasOwnProperty.call(LABEL_MAP, key),
        `missing label for ${key}`,
      ).toBe(true)
      const label = humanize(key)
      expect(typeof label, `label for ${key} should be a string`).toBe('string')
      expect(label.trim().length, `label for ${key} is empty`).toBeGreaterThan(0)
      expect(label, `label for ${key} still looks raw`).not.toBe(key)
    }
  })

  it('contains no empty labels', () => {
    for (const [key, label] of Object.entries(LABEL_MAP)) {
      expect(label.trim().length, `empty label for ${key}`).toBeGreaterThan(0)
    }
  })
})

describe('humanize', () => {
  it('returns the mapped label for known keys', () => {
    expect(humanize('svc-wifi')).toBe('Campus Wi-Fi')
    expect(humanize('it_casey (human)')).toBe('Casey, IT (by hand)')
    expect(humanize('fewer than 5')).toBe('<5 people')
  })

  it('passes unknown keys through unchanged', () => {
    expect(humanize('unknown')).toBe('unknown')
    expect(humanize('')).toBe('')
  })
})
