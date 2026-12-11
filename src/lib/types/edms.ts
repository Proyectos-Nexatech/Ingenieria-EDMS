export type EpcPhase = "Conceptual" | "Básica" | "Detalle" | "Comisionamiento";
export type DocRevision = "Rev. A" | "Rev. B IFA" | "Rev. 0 AFC" | "As-Built";
export type ControlSystem = "BPCS" | "SIS" | "F&G" | "MEC";
export type ProjectRole = "admin" | "engineer" | "approver" | "commissioning" | "viewer";
export type CeAction = "X" | "A" | "O" | "S";
export type EngineeringDiscipline =
  | "Procesos"
  | "Mecánica"
  | "Eléctrica"
  | "Tuberías"
  | "Civil"
  | "Instrumentación y Control"
  | "Seguridad Funcional";
export type DocStatus =
  | "Borrador"
  | "En Revisión"
  | "Emitido IFR"
  | "Aprobado con Comentarios"
  | "Aprobado AFC"
  | "As-Built";
export type CrsSeverity = "Crítico" | "Mayor" | "Menor" | "Informativo";
export type CrsStatus = "Abierto" | "Respondido" | "Cerrado" | "Rechazado";
export type ReportPeriodicity = "Semanal" | "Quincenal" | "Mensual" | "Personalizado";

export const CRS_SEVERITIES: CrsSeverity[] = ["Crítico", "Mayor", "Menor", "Informativo"];
export const CRS_STATUSES: CrsStatus[] = ["Abierto", "Respondido", "Cerrado", "Rechazado"];
export const REPORT_PERIODICITIES: ReportPeriodicity[] = [
  "Semanal",
  "Quincenal",
  "Mensual",
  "Personalizado",
];

export const EPC_PHASES: EpcPhase[] = ["Conceptual", "Básica", "Detalle", "Comisionamiento"];
export const DOC_REVISIONS: DocRevision[] = ["Rev. A", "Rev. B IFA", "Rev. 0 AFC", "As-Built"];
export const CONTROL_SYSTEMS: ControlSystem[] = ["BPCS", "SIS", "F&G", "MEC"];
export const PROJECT_ROLES: ProjectRole[] = ["admin", "engineer", "approver", "commissioning", "viewer"];
export const DISCIPLINES: EngineeringDiscipline[] = [
  "Procesos",
  "Mecánica",
  "Eléctrica",
  "Tuberías",
  "Civil",
  "Instrumentación y Control",
  "Seguridad Funcional",
];
export const DOC_STATUSES: DocStatus[] = [
  "Borrador",
  "En Revisión",
  "Emitido IFR",
  "Aprobado con Comentarios",
  "Aprobado AFC",
  "As-Built",
];

export interface Project {
  id: string;
  code: string;
  name: string;
  client: string;
  active_phase: EpcPhase;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: ProjectRole;
  created_at: string;
}

export interface MdrDocumentRevision {
  id: string;
  document_id: string;
  revision: DocRevision;
  status: DocStatus;
  file_name: string;
  file_url?: string | null;
  change_summary: string;
  issued_by_name: string;
  created_at: string;
}

export interface MdrDocument {
  id: string;
  project_id: string;
  doc_code: string;
  title: string;
  discipline: EngineeringDiscipline;
  phase: EpcPhase;
  revision: DocRevision;
  status: DocStatus;
  responsible_name: string;
  planned_date: string;
  weight_pct: number;
  file_name?: string | null;
  file_url?: string | null;
  approved_by?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Instrument {
  id: string;
  project_id: string;
  tag: string;
  service: string;
  instrument_type: string;
  pid_ref: string;
  line_or_equipment: string;
  system: ControlSystem;
  sil_level: string;
  hazardous_area: string;
  calibrated_range: string;
  lrv: number;
  urv: number;
  eng_unit: string;
  signal_protocol: string;
  revision: DocRevision;
  phase: EpcPhase;
  created_at: string;
  updated_at: string;
}

export interface InstrumentDatasheet {
  id: string;
  instrument_id: string;
  doc_number: string;
  fluid_name: string;
  fluid_state: string;
  op_pressure_min: string;
  op_pressure_norm: string;
  op_pressure_max: string;
  design_pressure: string;
  op_temp_norm: string;
  design_temp: string;
  density_viscosity: string;
  wetted_parts_material: string;
  process_connection: string;
  enclosure_rating: string;
  fail_action: string;
  accessories: string;
  manufacturer_model: string;
  notes: string;
  updated_at: string;
}

export interface JunctionBox {
  id: string;
  project_id: string;
  jb_tag: string;
  location: string;
  hazardous_area: string;
  system: ControlSystem;
}

export interface Cable {
  id: string;
  project_id: string;
  cable_tag: string;
  cable_spec: string;
  from_location: string;
  to_location: string;
  estimated_length_m: number;
}

export interface LoopWiring {
  id: string;
  instrument_id: string;
  field_cable_id: string | null;
  junction_box_id: string | null;
  jb_terminals: string;
  multicore_cable_id: string | null;
  marshalling_cabinet: string;
  barrier_model: string;
  controller_cabinet: string;
  io_card_channel: string;
  plc_tag_address: string;
  updated_at: string;
}

export interface CeCause {
  id: string;
  project_id: string;
  instrument_id: string | null;
  cause_tag: string;
  description: string;
  trip_setpoint: string;
  sil_rating: string;
  row_order: number;
}

export interface CeEffect {
  id: string;
  project_id: string;
  instrument_id: string | null;
  effect_tag: string;
  description: string;
  safe_state: string;
  col_order: number;
}

export interface CeIntersection {
  cause_id: string;
  effect_id: string;
  action: CeAction;
}

export interface LoopCheck {
  id: string;
  instrument_id: string;
  chk_mechanical_mounting: boolean;
  chk_atex_certification: boolean;
  chk_continuity_megger: boolean;
  chk_tubing_leak_test: boolean;
  point_0_ma: number | null;
  point_25_ma: number | null;
  point_50_ma: number | null;
  point_75_ma: number | null;
  point_100_ma: number | null;
  max_error_pct: number | null;
  test_equipment: string;
  engineer_name: string;
  signature_url: string | null;
  is_certified: boolean;
  certified_at: string | null;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  project_id: string;
  table_name: string;
  record_id: string;
  record_label: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  changed_by_name: string;
  changed_by_role: ProjectRole;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface MdrComment {
  id: string;
  document_id: string;
  project_id: string;
  revision: DocRevision;
  comment_no: number;
  section_ref: string;
  severity: CrsSeverity;
  comment_text: string;
  author_name: string;
  author_role: ProjectRole;
  contractor_response: string;
  responded_by_name?: string | null;
  responded_at?: string | null;
  status: CrsStatus;
  closed_by_name?: string | null;
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PeriodicReport {
  id: string;
  project_id: string;
  report_code: string;
  periodicity: ReportPeriodicity;
  period_start: string;
  period_end: string;
  phase_scope: string;
  discipline_scope: string;
  weighted_progress_pct: number;
  total_docs: number;
  afc_asbuilt_docs: number;
  changes_count: number;
  executive_notes: string;
  generated_by_name: string;
  generated_by_role: ProjectRole;
  snapshot_data?: Record<string, unknown> | null;
  created_at: string;
}

export interface EdmsDatabase {
  projects: Project[];
  project_members: ProjectMember[];
  mdr_documents: MdrDocument[];
  mdr_document_revisions: MdrDocumentRevision[];
  mdr_comments: MdrComment[];
  periodic_reports: PeriodicReport[];
  instruments: Instrument[];
  instrument_datasheets: InstrumentDatasheet[];
  junction_boxes: JunctionBox[];
  cables: Cable[];
  loop_wirings: LoopWiring[];
  ce_causes: CeCause[];
  ce_effects: CeEffect[];
  ce_intersections: CeIntersection[];
  loop_checks: LoopCheck[];
  audit_logs: AuditLog[];
}
