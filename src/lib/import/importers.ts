import * as XLSX from "xlsx";
import {
  CONTROL_SYSTEMS,
  DISCIPLINES,
  DOC_REVISIONS,
  DOC_STATUSES,
  EPC_PHASES,
  type ControlSystem,
  type DocRevision,
  type DocStatus,
  type EngineeringDiscipline,
  type EpcPhase,
} from "@/lib/types/edms";

export interface MdrImportItem {
  doc_code: string;
  title: string;
  discipline: EngineeringDiscipline;
  phase: EpcPhase;
  revision: DocRevision;
  status: DocStatus;
  responsible_name: string;
  planned_date: string;
  weight_pct: number;
  notes: string;
}

export interface InstrumentImportItem {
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
}

export interface ParsedImportRow<T> {
  rowNumber: number;
  keyLabel: string;
  summary: string;
  status: "valid" | "duplicate" | "error";
  reason?: string;
  data?: T;
}

function normalizeKey(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = normalizeKey(alias);
    for (const [k, v] of entries) {
      if (normalizeKey(k) === target && v !== undefined && v !== null && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
  }
  return "";
}

function matchEnum<T extends string>(raw: string, allowed: T[], fallback: T): T {
  if (!raw) return fallback;
  const norm = normalizeKey(raw);
  for (const candidate of allowed) {
    if (normalizeKey(candidate) === norm) return candidate;
  }
  // Partial aliases for Spanish engineering terms
  if (norm.includes("instrument") || norm === "i_c" || norm === "ic") {
    const found = allowed.find((a) => normalizeKey(a).includes("instrument"));
    if (found) return found;
  }
  if (norm.includes("seguridad") || norm === "sis" || norm === "hse") {
    const found = allowed.find((a) => normalizeKey(a).includes("seguridad"));
    if (found) return found;
  }
  if (norm.includes("tuber") || norm === "piping") {
    const found = allowed.find((a) => normalizeKey(a).includes("tuber"));
    if (found) return found;
  }
  if (norm.includes("basic") || norm === "feed") {
    const found = allowed.find((a) => normalizeKey(a).includes("basic"));
    if (found) return found;
  }
  if (norm.includes("comision") || norm.includes("comm")) {
    const found = allowed.find((a) => normalizeKey(a).includes("comision"));
    if (found) return found;
  }
  if (norm.includes("afc") || norm.includes("rev_0")) {
    const found = allowed.find((a) => normalizeKey(a).includes("afc"));
    if (found) return found;
  }
  if (norm.includes("ifa") || norm.includes("rev_b")) {
    const found = allowed.find((a) => normalizeKey(a).includes("ifa"));
    if (found) return found;
  }
  return fallback;
}

function formatExcelDate(raw: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const num = Number(raw);
  if (!Number.isNaN(num) && num > 20000 && num < 80000) {
    const utcDays = Math.floor(num - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

async function readSheetRows(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: "",
  });
}

export function downloadMdrTemplate() {
  const sample = [
    {
      "Código Documento": "RUB-100-INS-010",
      Título: "Especificación Técnica de Válvulas de Control y On/Off",
      Disciplina: "Instrumentación y Control",
      "Fase EPC": "Detalle",
      Revisión: "Rev. A",
      Estado: "Borrador",
      Responsable: "Ing. Laura Velásquez",
      "Fecha Planificada": "2026-12-28",
      "Peso (%)": 5,
      Notas: "Incluye anexos NACE MR0175 y requisitos de prueba PST.",
    },
    {
      "Código Documento": "RUB-100-ELE-005",
      Título: "Diagrama Unifilar Tablero de Instrumentación 24 VDC",
      Disciplina: "Eléctrica",
      "Fase EPC": "Detalle",
      Revisión: "Rev. A",
      Estado: "En Revisión",
      Responsable: "Ing. Felipe Pardo",
      "Fecha Planificada": "2026-12-30",
      "Peso (%)": 4,
      Notas: "Respaldo UPS 8 horas para BPCS y SIS.",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Plantilla_MDR");
  XLSX.writeFile(wb, "Plantilla_Carga_Masiva_MDR.xlsx");
}

export function downloadInstrumentTemplate() {
  const sample = [
    {
      Tag: "PIT-109A",
      Servicio: "Presión Descarga Bomba Transferencia P-101A",
      "Tipo de Instrumento": "Transmisor Presión Manométrica",
      "P&ID Ref": "PID-100-01",
      "Equipo / Línea": 'Línea 8"-P-109-A1A',
      Sistema: "BPCS",
      SIL: "N/A",
      "Área Clasificada": "Zona 1, Ex ia IIC T4",
      LRV: 0,
      URV: 40,
      Unidad: "bar g",
      "Rango Calibrado": "0 - 40 bar g",
      "Señal / Protocolo": "4-20 mA + HART 7",
      "Fase EPC": "Detalle",
    },
    {
      Tag: "TSH-109",
      Servicio: "Disparo Alta Temperatura Rodamiento Bomba P-101A",
      "Tipo de Instrumento": "Transmisor Temperatura RTD Pt100 SIL-2",
      "P&ID Ref": "PID-100-01",
      "Equipo / Línea": "Bomba P-101A",
      Sistema: "SIS",
      SIL: "SIL-2",
      "Área Clasificada": "Zona 1, Ex ia IIC T4",
      LRV: 0,
      URV: 120,
      Unidad: "°C",
      "Rango Calibrado": "0 - 120 °C",
      "Señal / Protocolo": "4-20 mA + HART 7",
      "Fase EPC": "Detalle",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Plantilla_Instrument_Index");
  XLSX.writeFile(wb, "Plantilla_Carga_Masiva_Tags_ISA51.xlsx");
}

export async function parseMdrImportFile(
  file: File,
  existingCodes: Set<string>,
  defaultResponsible: string
): Promise<ParsedImportRow<MdrImportItem>[]> {
  const rows = await readSheetRows(file);
  const seenInFile = new Set<string>();

  return rows.map((row, idx) => {
    const rowNumber = idx + 2;
    const code = pickField(row, ["Código Documento", "Codigo Documento", "doc_code", "codigo", "code"]).toUpperCase();
    const title = pickField(row, ["Título", "Titulo", "title", "nombre", "entregable", "descripcion"]);

    if (!code || !title) {
      return {
        rowNumber,
        keyLabel: code || `Fila ${rowNumber}`,
        summary: title || "(Sin título)",
        status: "error",
        reason: "Falta Código Documento o Título obligatorio.",
      };
    }

    if (existingCodes.has(code) || seenInFile.has(code)) {
      return {
        rowNumber,
        keyLabel: code,
        summary: title,
        status: "duplicate",
        reason: existingCodes.has(code)
          ? "Ya existe en el MDR del proyecto."
          : "Código repetido dentro del archivo.",
      };
    }

    seenInFile.add(code);

    const discipline = matchEnum<EngineeringDiscipline>(
      pickField(row, ["Disciplina", "discipline"]),
      DISCIPLINES,
      "Instrumentación y Control"
    );
    const phase = matchEnum<EpcPhase>(
      pickField(row, ["Fase EPC", "Fase", "phase"]),
      EPC_PHASES,
      "Detalle"
    );
    const revision = matchEnum<DocRevision>(
      pickField(row, ["Revisión", "Revision", "rev"]),
      DOC_REVISIONS,
      "Rev. A"
    );
    const status = matchEnum<DocStatus>(
      pickField(row, ["Estado", "status"]),
      DOC_STATUSES,
      "Borrador"
    );
    const responsible =
      pickField(row, ["Responsable", "responsible_name", "autor", "ingeniero"]) ||
      defaultResponsible;
    const plannedDate = formatExcelDate(
      pickField(row, ["Fecha Planificada", "planned_date", "fecha"])
    );
    const weightRaw = Number(pickField(row, ["Peso (%)", "Peso", "weight_pct"]));
    const weight = !Number.isNaN(weightRaw) && weightRaw > 0 ? Math.min(100, weightRaw) : 2;
    const notes = pickField(row, ["Notas", "notes", "observaciones"]);

    return {
      rowNumber,
      keyLabel: code,
      summary: `${title} · ${discipline} (${phase})`,
      status: "valid",
      data: {
        doc_code: code,
        title,
        discipline,
        phase,
        revision,
        status,
        responsible_name: responsible,
        planned_date: plannedDate,
        weight_pct: weight,
        notes,
      },
    };
  });
}

export async function parseInstrumentImportFile(
  file: File,
  existingTags: Set<string>
): Promise<ParsedImportRow<InstrumentImportItem>[]> {
  const rows = await readSheetRows(file);
  const seenInFile = new Set<string>();

  return rows.map((row, idx) => {
    const rowNumber = idx + 2;
    const tag = pickField(row, ["Tag", "tag_isa", "instrument_tag", "codigo"]).toUpperCase();
    const service = pickField(row, ["Servicio", "service", "descripcion", "description"]);

    if (!tag || !service) {
      return {
        rowNumber,
        keyLabel: tag || `Fila ${rowNumber}`,
        summary: service || "(Sin servicio)",
        status: "error",
        reason: "Falta Tag o Servicio obligatorio.",
      };
    }

    if (existingTags.has(tag) || seenInFile.has(tag)) {
      return {
        rowNumber,
        keyLabel: tag,
        summary: service,
        status: "duplicate",
        reason: existingTags.has(tag)
          ? "Tag ya existe en el Instrument Index."
          : "Tag repetido dentro del archivo.",
      };
    }

    seenInFile.add(tag);

    const system = matchEnum<ControlSystem>(
      pickField(row, ["Sistema", "system"]),
      CONTROL_SYSTEMS,
      "BPCS"
    );
    const phase = matchEnum<EpcPhase>(
      pickField(row, ["Fase EPC", "Fase", "phase"]),
      EPC_PHASES,
      "Detalle"
    );
    const revision = matchEnum<DocRevision>(
      pickField(row, ["Revisión", "Revision", "rev"]),
      DOC_REVISIONS,
      "Rev. A"
    );
    const lrvNum = Number(pickField(row, ["LRV", "lrv", "min"]));
    const urvNum = Number(pickField(row, ["URV", "urv", "max"]));
    const lrv = Number.isNaN(lrvNum) ? 0 : lrvNum;
    const urv = Number.isNaN(urvNum) ? 100 : urvNum;
    const engUnit = pickField(row, ["Unidad", "eng_unit", "unit"]) || "bar g";
    const calRange =
      pickField(row, ["Rango Calibrado", "calibrated_range", "rango"]) ||
      `${lrv} - ${urv} ${engUnit}`;

    return {
      rowNumber,
      keyLabel: tag,
      summary: `${service} · ${system} (${calRange})`,
      status: "valid",
      data: {
        tag,
        service,
        instrument_type:
          pickField(row, ["Tipo de Instrumento", "instrument_type", "tipo"]) ||
          "Instrumento de Campo",
        pid_ref: pickField(row, ["P&ID Ref", "PID", "pid_ref"]) || "PID-100-01",
        line_or_equipment:
          pickField(row, ["Equipo / Línea", "line_or_equipment", "equipo", "linea"]) ||
          "Por definir",
        system,
        sil_level: pickField(row, ["SIL", "sil_level"]) || (system === "SIS" ? "SIL-2" : "N/A"),
        hazardous_area:
          pickField(row, ["Área Clasificada", "Area Clasificada", "hazardous_area"]) ||
          "Zona 1, Ex ia IIC T4",
        calibrated_range: calRange,
        lrv,
        urv,
        eng_unit: engUnit,
        signal_protocol:
          pickField(row, ["Señal / Protocolo", "signal_protocol", "senal"]) ||
          "4-20 mA + HART 7",
        revision,
        phase,
      },
    };
  });
}
