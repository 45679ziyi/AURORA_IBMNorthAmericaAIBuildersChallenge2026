import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Truthfulness gate: the visuals must read every value from the API.
 * No visual file may import a fixture, a pack file, or the visual reference.
 *
 * The guard scans its own directory rather than a hand-kept list, so a new
 * visual that reaches for sample data fails here without anyone remembering
 * to add it.
 */

const VIZ_DIR = dirname(fileURLToPath(import.meta.url))
const TEST_FILE = /\.test\.tsx?$/
const SOURCE_FILE = /\.tsx?$/

const FORBIDDEN = [
  'sample-data',
  'pack.json',
  'fixtures',
  'aurora_visual_reference',
]

function vizSources(): string[] {
  return readdirSync(VIZ_DIR)
    .filter(name => SOURCE_FILE.test(name) && !TEST_FILE.test(name))
    .sort()
}

describe('no fixture imports in viz', () => {
  it('finds source files to scan', () => {
    const files = vizSources()
    expect(files.length).toBeGreaterThan(0)
    expect(files).toContain('geometry.ts')
  })

  it('never imports or references fixtures or pack data', () => {
    const violations: string[] = []
    for (const name of vizSources()) {
      const text = readFileSync(join(VIZ_DIR, name), 'utf8')
      for (const token of FORBIDDEN) {
        if (text.includes(token)) violations.push(`${name}: ${token}`)
      }
    }
    expect(violations).toEqual([])
  })
})
