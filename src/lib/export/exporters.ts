import * as XLSX from "xlsx";
import type {
  Cable,
  CeCause,
  CeEffect,
  CeIntersection,
  Instrument,
  LoopWiring,
  MdrComment,
  MdrDocument,
} from "@/lib/types/edms";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportMdrToExcel(docs: MdrDocument[], projectCode: string) {
  const rows = docs.map((d) => ({
    "Código Documento": d.doc_code,
    Título: d.title,
    Disciplina: d.discipline,
    "Fase EPC": d.phase,
    Revisión: d.revision,
    Estado: d.status,
    Responsable: d.responsible_name,
    "Fecha Planificada": d.planned_date,
    "Peso (%)": d.weight_pct,
    Archivo: d.file_name || "Sin archivo",
    "Aprobado Por": d.approved_by_name || "—",
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "MDR");
  XLSX.writeFile(wb, `${projectCode}_MDR_Entregables.xlsx`);
}

export function exportInstrumentsToExcel(instruments: Instrument[], projectCode: string) {
  const rows = instruments.map((i) => ({
    Tag: i.tag,
    Servicio: i.service,
    "Tipo de Instrumento": i.instrument_type,
    "P&ID Ref": i.pid_ref,
    "Equipo / Línea": i.line_or_equipment,
    Sistema: i.system,
    SIL: i.sil_level,
    "Área Clasificada": i.hazardous_area,
    "Rango Calibrado": i.calibrated_range,
    LRV: i.lrv,
    URV: i.urv,
    Unidad: i.eng_unit,
    "Señal / Protocolo": i.signal_protocol,
    "Fase EPC": i.phase,
    Revisión: i.revision,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Instrument_Index");
  XLSX.writeFile(wb, `${projectCode}_Instrument_Index_ISA51.xlsx`);
}

/**
 * Exporta tabla de variables lista para importar en Siemens TIA Portal / DCS.
 */
export function exportPlcTagTable(
  instruments: Instrument[],
  wirings: LoopWiring[],
  projectCode: string
) {
  const wiringByInst = new Map(wirings.map((w) => [w.instrument_id, w]));

  const rows = instruments.map((i) => {
    const w = wiringByInst.get(i.id);
    const isDiscrete =
      i.signal_protocol.toLowerCase().includes("24 vdc") ||
      i.signal_protocol.toLowerCase().includes("discreta") ||
      i.signal_protocol.toLowerCase().includes("on/off") ||
      i.signal_protocol.toLowerCase().includes("solenoide");
    return {
      Name: i.tag.replace(/[^A-Za-z0-9_]/g, "_"),
      Path: `${projectCode}/${i.system}`,
      "Data Type": isDiscrete ? "Bool" : "Int",
      "Logical Address": w?.plc_tag_address || "UNASSIGNED",
      "IO Card / Channel": w?.io_card_channel || "—",
      Controller: w?.controller_cabinet || "—",
      "LRV (Scale Min)": i.lrv,
      "URV (Scale Max)": i.urv,
      Unit: i.eng_unit,
      Comment: `${i.service} | ${i.pid_ref} | ${i.system} (${i.sil_level}) | ${i.revision}`,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "PLC_Tags_TIA_Portal");
  XLSX.writeFile(wb, `${projectCode}_PLC_Tags_TIA_Portal.xlsx`);
}

export function exportCableScheduleToExcel(cables: Cable[], projectCode: string) {
  const rows = cables.map((c) => ({
    "Tag Cable": c.cable_tag,
    Especificación: c.cable_spec,
    Desde: c.from_location,
    Hasta: c.to_location,
    "Longitud Estimada (m)": c.estimated_length_m,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cable_Schedule");
  XLSX.writeFile(wb, `${projectCode}_Cable_Schedule.xlsx`);
}

export function exportCauseEffectToExcel(
  causes: CeCause[],
  effects: CeEffect[],
  intersections: CeIntersection[],
  projectCode: string
) {
  const map = new Map<string, string>();
  intersections.forEach((it) => map.set(`${it.cause_id}:${it.effect_id}`, it.action));

  const rows = causes.map((c) => {
    const row: Record<string, string> = {
      "Causa Tag": c.cause_tag,
      Descripción: c.description,
      Setpoint: c.trip_setpoint,
      SIL: c.sil_rating,
    };
    effects.forEach((e) => {
      row[`${e.effect_tag} (${e.safe_state})`] = map.get(`${c.id}:${e.id}`) || "";
    });
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Matriz_Causa_Efecto");
  XLSX.writeFile(wb, `${projectCode}_Matriz_Causa_Efecto_SIS.xlsx`);
}

export function exportCrsToExcel(
  doc: MdrDocument,
  comments: MdrComment[],
  projectCode: string
) {
  const rows = comments.map((c) => ({
    "#": c.comment_no,
    "Código Documento": doc.doc_code,
    Revisión: c.revision,
    "Sección / Referencia": c.section_ref || "General",
    Severidad: c.severity,
    "Comentario / Observación": c.comment_text,
    "Emitido Por": c.author_name,
    "Respuesta Contratista": c.contractor_response || "Pendiente",
    "Respondido Por": c.responded_by_name || "—",
    Estado: c.status,
    "Cerrado Por": c.closed_by_name || "—",
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CRS_Comentarios");
  XLSX.writeFile(wb, `${projectCode}_CRS_${doc.doc_code}.xlsx`);
}

export function downloadSvgElement(svgElement: SVGSVGElement | null, filename: string) {
  if (!svgElement) return;
  const serializer = new XMLSerializer();
  let source = serializer.serializeToString(svgElement);
  if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
    source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
  downloadBlob(blob, filename);
}
