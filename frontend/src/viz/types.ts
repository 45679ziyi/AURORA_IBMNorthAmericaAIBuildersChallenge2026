/** Types for the showpiece visual projections (GET /viz/*). */

export interface FlowSignal {
  id: string
  feed: string
  minute: number
  at: string
  at_iso: string
  label: string
  outcome: 'decision' | 'handled' | 'filtered'
  reason: string
}

export interface FlowData {
  now: string
  now_iso: string
  feeds: string[]
  signals: FlowSignal[]
  counts: { processed: number; decision: number; handled: number; filtered: number }
  data_origin: string
}

export interface Building {
  id: string
  name: string
  kind: string
  x: number
  y: number
}

export interface MapSection {
  code: string
  room: string
  start: string
  end: string
  enrolled: number
}

export interface MapData {
  now: string
  now_iso: string
  clock: '12h' | '24h'
  time_zone: string
  buildings: Building[]
  walk: Record<string, number>
  covered: string[]
  wifi_zone: string[] | null
  rain: { from: string; to: string } | null
  sessions: { section: string; building: string; room: string; count: number }[]
  incident: { state: 'none' | 'active' | 'resolved'; building: string; room: string; at: string }
  wifi: { state: 'none' | 'active' | 'resolved' }
  move: { from: string; to: string; state: string } | null
  fair: { state: string; building?: string; window?: { from: string; to: string; when: string } }
  route: {
    legs: [string, string][]
    position: { b: string | null; x: number; y: number }
    label: string
    done: number
    leave_by: string
  }
  sections: Record<string, MapSection>
  data_origin: string
}

export interface SpineNode {
  id: string
  lane: number
  t: number
  at_iso: string
  time: string
  label: string
  sub: string
  kind: 'signal' | 'work' | 'decision' | 'notify' | 'denied' | 'done'
}

export interface SpineData {
  event_id: string
  canonical_id: string
  title: string
  status: string
  lanes: string[]
  nodes: SpineNode[]
  edges: [string, string][]
  denied: { node: string; reason_code: string; reason: string }[]
  window: { from: string; to: string }
  note: string
  actor_mode: string
  data_origin: string
}

export interface ImpactData {
  event_id: string
  incident: { room: string; building: string; state: string }
  total: number
  sections: { key: string; code: string; headcount: number; state: string; room: string }[]
  outcomes: {
    key: string
    label: string
    detail: string
    headcount: number
    state: string
    color: string
  }[]
  note: string
}

export interface ReachRow {
  role: string
  label: string
  notified: boolean
  count: number | string
  exact_count: number | null
  suppressed: boolean
  ack_ratio: number
  acknowledged: number
  notified_at: string
  color: string
}

export interface ReachData {
  event_id: string
  rows: ReachRow[]
  note: string
  acknowledgements: string
  staff_view: boolean
}

export interface DayBar {
  label: string
  sub?: string
  start: string
  end: string
  start_min: number
  end_min: number
  room?: string
  building?: string
  key?: string
}

export interface DayData {
  now: string
  now_min: number
  now_iso: string
  clock: '12h' | '24h'
  time_zone: string
  day_start: string
  day_end: string
  classes: DayBar[]
  blocks: DayBar[]
  events: DayBar[]
  window: (DayBar & { when: string; leave_by: string }) | null
  conflict: { start: string; end: string; start_min: number; end_min: number; label: string } | null
  deadline: { label: string; time: string; minute: number }
  note: string
  data_origin: string
}

export interface PortabilityTenant {
  id: string
  name: string
  short_name: string
  time_zone: string
  clock: '12h' | '24h'
  local_time: string
  term_system: string
  credit_unit: string
  week_start: string
  buildings: Building[]
}

export interface PortabilityData {
  tenants: PortabilityTenant[]
  data_origin: string
}

export interface HeatmapCell {
  building: string
  hour: number
  hour_label: string
  value: number
  anomaly: boolean
}

export interface HeatmapData {
  now: string
  metric: string
  unit: string
  hours: string[]
  buildings: { id: string; name: string }[]
  cells: HeatmapCell[]
  min: number
  max: number
  anomaly_label: string | null
  note: string
  data_origin: string
}

export interface WhyNode {
  id: string
  label: string
  kind: string
}

export interface WhyData {
  event_id: string
  nodes: WhyNode[]
  edges: [string, string][]
  edge_labels: string[]
  text: string
  note: string
  data_origin: string
}

export interface VerifyFact {
  label: string
  value: string
  status: 'verified' | 'rejected'
  source: string
}

export interface VerifyData {
  event_id: string
  model_text: string
  facts: VerifyFact[]
  rejected: { label: string; value: string; reason: string }[]
  fallback: string
  data_origin: string
}
