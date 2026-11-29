/**
 * Human labels for raw identifiers that reach the UI.
 *
 * Showpiece brief, Appendix C: no raw identifiers in the UI. Visual
 * components look strings up here instead of shipping machine names, so the
 * same key always reads the same way across the seven visuals.
 */

export const LABEL_MAP: Readonly<Record<string, string>> = {
  'incident › wifi_degraded': 'Wi-Fi degraded in the library area',
  'svc-wifi': 'Campus Wi-Fi',
  'it_monitor': 'IT monitoring',
  'it_casey (human)': 'Casey, IT (by hand)',
  'record —': 'Not recorded',
  'actor_mode: autopilot': 'Automatic (demo actor)',
  'triage': 'Being assessed',
  'impact_assessed': 'Impact known',
  'fewer than 5': '<5 people',
  'fewer than 5 bar': '<5 people',
  'incident › hvac_fault': 'Cooling fault',
  'service_disruption': 'Service disruption',
  'event_change': 'Event change',
  'course_update': 'Course update',
  'room_change': 'Room change',
  'section_update': 'Section change',
}

/** Return the mapped label for `key`, or `key` unchanged when unmapped. */
export function humanize(key: string): string {
  return LABEL_MAP[key] ?? key
}

/**
 * Human label for a canonical event type. Accepts dotted (`incident.hvac_fault`)
 * and underscored (`service_disruption`) forms; falls back to Title Case with
 * no machine separators.
 */
export function humanEventType(type: string): string {
  const dotted = type.replace(/\./g, ' › ')
  if (LABEL_MAP[dotted]) return LABEL_MAP[dotted]
  if (LABEL_MAP[type]) return LABEL_MAP[type]
  const last = type.split('.').pop() ?? type
  return last
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
}
