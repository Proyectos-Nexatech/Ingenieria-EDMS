"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Printer,
  Save,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  DisciplineBadge,
  FeedbackBanner,
  Input,
  PhaseBadge,
  RevisionBadge,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import {
  exportPeriodicReportToExcel,
  type PeriodicReportDocRow,
  type PeriodicReportTraceRow,
} from "@/lib/export/exporters";
import {
  canDeleteRecords,
  getRevisionProgressPct,
} from "@/lib/rules/engineering";
import {
  DISCIPLINES,
  DOC_REVISIONS,
  REPORT_PERIODICITIES,
  type PeriodicReport,
  type ReportPeriodicity,
} from "@/lib/types/edms";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

const BAR_COLORS = [
  "#0f766e",
  "#475569",
  "#ca8a04",
  "#ea580c",
  "#78716c",
  "#1d4ed8",
  "#e11d48",
];

function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getDateWindow(periodicity: ReportPeriodicity): { start: string; end: string } {
  const end = new Date();
  const start = new Date(end);
  if (periodicity === "Semanal") {
    start.setDate(end.getDate() - 7);
  } else if (periodicity === "Quincenal") {
    start.setDate(end.getDate() - 15);
  } else if (periodicity === "Mensual") {
    start.setDate(end.getDate() - 30);
  } else {
    start.setMonth(0, 1);
  }
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

function formatReadableDiff(
  action: string,
  oldData: Record<string, unknown> | null,
  newData: Record<string, unknown> | null
): string {
  if (action === "INSERT" && newData) {
    const parts = Object.entries(newData)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${String(v)}`);
    return parts.length ? `Creado (${parts.join(" · ")})` : "Registro creado";
  }
  if (action === "DELETE" && oldData) {
    const parts = Object.entries(oldData)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${String(v)}`);
    return parts.length ? `Eliminado (${parts.join(" · ")})` : "Registro eliminado";
  }
  if (oldData && newData) {
    const keys = Array.from(new Set([...Object.keys(oldData), ...Object.keys(newData)]));
    const diffs: string[] = [];
    for (const k of keys) {
      const prev = oldData[k];
      const next = newData[k];
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        diffs.push(`${k}: ${prev ?? "—"} → ${next ?? "—"}`);
      }
    }
    return diffs.length > 0 ? diffs.join(" | ") : "Metadatos actualizados";
  }
  return "Cambio registrado";
}

interface UnifiedTraceEvent {
  id: string;
  timestamp: string;
  source: "Revisión MDR" | "Auditoría MDR" | "Auditoría CRS" | "Ingeniería";
  action: string;
  recordLabel: string;
  documentId?: string;
  userName: string;
  userRole: string;
  detail: string;
}

export default function PeriodicReportsPage() {
  const {
    db,
    activeProject,
    activeProjectId,
    activePhaseFilter,
    activeRole,
    activeUserName,
    savePeriodicReport,
    deletePeriodicReport,
  } = useEdms();

  const [periodicity, setPeriodicity] = useState<ReportPeriodicity>("Mensual");
  const initialWindow = useMemo(() => getDateWindow("Mensual"), []);
  const [periodStart, setPeriodStart] = useState<string>(initialWindow.start);
  const [periodEnd, setPeriodEnd] = useState<string>(initialWindow.end);
  const [disciplineFilter, setDisciplineFilter] = useState<string>("Todas");
  const [traceScope, setTraceScope] = useState<"mdr" | "all">("all");
  const [userFilter, setUserFilter] = useState<string>("Todos");
  const [docFilter, setDocFilter] = useState<string>("Todos");
  const [reportCode, setReportCode] = useState<string>("");
  const [executiveNotes, setExecutiveNotes] = useState<string>("");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const projectHistory = useMemo(
    () => (db.periodic_reports ?? []).filter((r) => r.project_id === activeProjectId),
    [db.periodic_reports, activeProjectId]
  );

  useEffect(() => {
    const prefix =
      periodicity === "Semanal"
        ? "SEM"
        : periodicity === "Quincenal"
          ? "QUI"
          : periodicity === "Mensual"
            ? "MEN"
            : "PER";
    const nextNum = String(projectHistory.length + 1).padStart(2, "0");
    setReportCode(`INF-${activeProject.code}-${prefix}-${nextNum}`);
  }, [activeProject.code, periodicity, projectHistory.length]);

  const handleSelectPeriodicity = (p: ReportPeriodicity) => {
    setPeriodicity(p);
    if (p !== "Personalizado") {
      const win = getDateWindow(p);
      setPeriodStart(win.start);
      setPeriodEnd(win.end);
    }
  };

  const handleFullHistoryRange = () => {
    setPeriodicity("Personalizado");
    setPeriodStart("2026-01-01");
    setPeriodEnd(toIsoDate(new Date()));
  };

  // Documentos filtrados por proyecto, fase global y disciplina
  const projectDocs = useMemo(
    () => db.mdr_documents.filter((d) => d.project_id === activeProjectId),
    [db.mdr_documents, activeProjectId]
  );

  const filteredDocs = useMemo(() => {
    return projectDocs.filter((d) => {
      if (activePhaseFilter !== "Todas" && d.phase !== activePhaseFilter) return false;
      if (disciplineFilter !== "Todas" && d.discipline !== disciplineFilter) return false;
      return true;
    });
  }, [projectDocs, activePhaseFilter, disciplineFilter]);

  const docById = useMemo(
    () => new Map(projectDocs.map((d) => [d.id, d])),
    [projectDocs]
  );
  const filteredDocIds = useMemo(
    () => new Set(filteredDocs.map((d) => d.id)),
    [filteredDocs]
  );

  // Construir línea de tiempo unificada de trazabilidad (Revisiones MDR + Audit Logs)
  const allProjectTraceEvents = useMemo<UnifiedTraceEvent[]>(() => {
    const events: UnifiedTraceEvent[] = [];

    // 1. Emisiones / promociones en mdr_document_revisions
    for (const rev of db.mdr_document_revisions) {
      const doc = docById.get(rev.document_id);
      if (!doc) continue;
      events.push({
        id: `rev_${rev.id}`,
        timestamp: rev.created_at,
        source: "Revisión MDR",
        action: `EMISIÓN ${rev.revision}`,
        recordLabel: doc.doc_code,
        documentId: doc.id,
        userName: rev.issued_by_name || "Sistema",
        userRole: "MDR",
        detail: `${rev.status}: ${rev.change_summary}${rev.file_name ? ` [${rev.file_name}]` : ""}`,
      });
    }

    // 2. Registros de audit_logs del proyecto
    for (const log of db.audit_logs) {
      if (log.project_id !== activeProjectId) continue;
      if (log.table_name === "periodic_reports") continue;
      const isMdr = log.table_name === "mdr_documents";
      const isCrs = log.table_name === "mdr_comments";
      events.push({
        id: `aud_${log.id}`,
        timestamp: log.created_at,
        source: isMdr ? "Auditoría MDR" : isCrs ? "Auditoría CRS" : "Ingeniería",
        action: `${log.action} (${log.table_name})`,
        recordLabel: log.record_label || log.record_id,
        documentId: isMdr ? log.record_id : undefined,
        userName: log.changed_by_name || "Sistema",
        userRole: log.changed_by_role,
        detail: formatReadableDiff(log.action, log.old_data, log.new_data),
      });
    }

    events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return events;
  }, [activeProjectId, db.audit_logs, db.mdr_document_revisions, docById]);

  const availableUsers = useMemo(() => {
    const set = new Set<string>();
    allProjectTraceEvents.forEach((e) => set.add(e.userName));
    return Array.from(set).sort();
  }, [allProjectTraceEvents]);

  // Eventos filtrados al rango de fechas, alcance, usuario y documento
  const periodEvents = useMemo(() => {
    const startMs = new Date(`${periodStart}T00:00:00Z`).getTime();
    const endMs = new Date(`${periodEnd}T23:59:59.999Z`).getTime();

    return allProjectTraceEvents.filter((ev) => {
      const ts = new Date(ev.timestamp).getTime();
      if (!Number.isNaN(startMs) && ts < startMs) return false;
      if (!Number.isNaN(endMs) && ts > endMs) return false;
      if (traceScope === "mdr" && ev.source === "Ingeniería") return false;
      if (userFilter !== "Todos" && ev.userName !== userFilter) return false;
      if (docFilter !== "Todos") {
        if (ev.documentId !== docFilter && ev.recordLabel !== docById.get(docFilter)?.doc_code) {
          return false;
        }
      }
      if (
        (disciplineFilter !== "Todas" || activePhaseFilter !== "Todas") &&
        ev.documentId &&
        !filteredDocIds.has(ev.documentId)
      ) {
        return false;
      }
      return true;
    });
  }, [
    allProjectTraceEvents,
    periodStart,
    periodEnd,
    traceScope,
    userFilter,
    docFilter,
    docById,
    disciplineFilter,
    activePhaseFilter,
    filteredDocIds,
  ]);

  // Conteo de cambios en período y CRS abiertos por documento
  const changesByDocCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of periodEvents) {
      map.set(ev.recordLabel, (map.get(ev.recordLabel) ?? 0) + 1);
    }
    return map;
  }, [periodEvents]);

  const openCrsByDocId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of db.mdr_comments ?? []) {
      if (c.status === "Abierto" || c.status === "Respondido") {
        map.set(c.document_id, (map.get(c.document_id) ?? 0) + 1);
      }
    }
    return map;
  }, [db.mdr_comments]);

  // KPIs
  const weightedProgress = useMemo(() => {
    const totalWeight = filteredDocs.reduce((acc, d) => acc + (d.weight_pct || 1), 0);
    if (totalWeight === 0) return 0;
    const earned = filteredDocs.reduce(
      (acc, d) => acc + (d.weight_pct || 1) * (getRevisionProgressPct(d.revision) / 100),
      0
    );
    return Math.round((earned / totalWeight) * 100);
  }, [filteredDocs]);

  const afcAsBuiltCount = useMemo(
    () =>
      filteredDocs.filter((d) => d.revision === "Rev. 0 AFC" || d.revision === "As-Built").length,
    [filteredDocs]
  );

  const docsUpdatedInPeriod = useMemo(() => {
    const startMs = new Date(`${periodStart}T00:00:00Z`).getTime();
    const endMs = new Date(`${periodEnd}T23:59:59.999Z`).getTime();
    return filteredDocs.filter((d) => {
      const ts = new Date(d.updated_at).getTime();
      return (ts >= startMs && ts <= endMs) || (changesByDocCode.get(d.doc_code) ?? 0) > 0;
    }).length;
  }, [filteredDocs, periodStart, periodEnd, changesByDocCode]);

  const revisionDistribution = useMemo(() => {
    return DOC_REVISIONS.map((rev) => ({
      revision: rev,
      count: filteredDocs.filter((d) => d.revision === rev).length,
      pct:
        filteredDocs.length === 0
          ? 0
          : Math.round(
              (filteredDocs.filter((d) => d.revision === rev).length / filteredDocs.length) * 100
            ),
    }));
  }, [filteredDocs]);

  const disciplineBreakdown = useMemo(() => {
    return DISCIPLINES.map((disc) => {
      const docs = filteredDocs.filter((d) => d.discipline === disc);
      if (docs.length === 0) return null;
      const totalW = docs.reduce((acc, d) => acc + (d.weight_pct || 1), 0);
      const earned = docs.reduce(
        (acc, d) => acc + (d.weight_pct || 1) * (getRevisionProgressPct(d.revision) / 100),
        0
      );
      return {
        name:
          disc === "Instrumentación y Control"
            ? "I&C"
            : disc === "Seguridad Funcional"
              ? "Seg. Func."
              : disc,
        fullName: disc,
        avance: Math.round((earned / totalW) * 100),
        total: docs.length,
        afc: docs.filter((d) => d.revision === "Rev. 0 AFC" || d.revision === "As-Built").length,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [filteredDocs]);

  // Resumen de contribuciones por usuario en el período
  const userContributions = useMemo(() => {
    const map = new Map<string, { count: number; role: string }>();
    for (const ev of periodEvents) {
      const prev = map.get(ev.userName);
      map.set(ev.userName, {
        count: (prev?.count ?? 0) + 1,
        role: ev.userRole,
      });
    }
    return Array.from(map.entries())
      .map(([name, info]) => ({ name, ...info }))
      .sort((a, b) => b.count - a.count);
  }, [periodEvents]);

  const todayIso = toIsoDate(new Date());

  const handleSaveSnapshot = () => {
    const res = savePeriodicReport({
      report_code: reportCode || `INF-${activeProject.code}`,
      periodicity,
      period_start: periodStart,
      period_end: periodEnd,
      phase_scope: activePhaseFilter,
      discipline_scope: disciplineFilter,
      weighted_progress_pct: weightedProgress,
      total_docs: filteredDocs.length,
      afc_asbuilt_docs: afcAsBuiltCount,
      changes_count: periodEvents.length,
      executive_notes: executiveNotes,
      snapshot_data: {
        revision_distribution: revisionDistribution,
        discipline_breakdown: disciplineBreakdown,
        contributors: userContributions,
      },
    });
    setFeedback(res);
  };

  const handleExportExcel = () => {
    const docRows: PeriodicReportDocRow[] = filteredDocs.map((d) => ({
      codigo: d.doc_code,
      titulo: d.title,
      disciplina: d.discipline,
      fase: d.phase,
      revision: d.revision,
      estado: d.status,
      avance_pct: getRevisionProgressPct(d.revision),
      peso_pct: d.weight_pct,
      responsable: d.responsible_name,
      fecha_planificada: formatDate(d.planned_date),
      crs_abiertos: openCrsByDocId.get(d.id) ?? 0,
      cambios_periodo: changesByDocCode.get(d.doc_code) ?? 0,
      actualizado_en: formatDateTime(d.updated_at),
    }));

    const traceRows: PeriodicReportTraceRow[] = periodEvents.map((ev) => ({
      fecha: formatDateTime(ev.timestamp),
      origen: ev.source,
      accion: ev.action,
      documento: ev.recordLabel,
      usuario: ev.userName,
      rol: ev.userRole,
      detalle: ev.detail,
    }));

    exportPeriodicReportToExcel({
      reportCode: reportCode || `INF-${activeProject.code}`,
      projectCode: activeProject.code,
      projectName: activeProject.name,
      periodicity,
      periodStart,
      periodEnd,
      weightedProgressPct: weightedProgress,
      afcAsBuiltCount,
      totalDocs: filteredDocs.length,
      executiveNotes,
      generatedBy: activeUserName,
      docRows,
      traceRows,
    });
  };

  const handleLoadHistoricalReport = (rep: PeriodicReport) => {
    setPeriodicity(rep.periodicity);
    setPeriodStart(rep.period_start);
    setPeriodEnd(rep.period_end);
    setDisciplineFilter(rep.discipline_scope || "Todas");
    setExecutiveNotes(rep.executive_notes || "");
    setFeedback({
      ok: true,
      message: `Período del corte histórico ${rep.report_code} (${rep.period_start} a ${rep.period_end}) cargado en pantalla.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls (No Print) */}
      <div className="no-print space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Informes Periódicos de Avance y Trazabilidad
            </h1>
            <p className="mt-0.5 text-sm text-slate-600">
              Genera reportes <strong>semanales, quincenales o mensuales</strong> del estado de terminación documental y el histórico exacto de quién realizó cada cambio.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleExportExcel}>
              <Download className="h-4 w-4" /> Excel (3 Hojas)
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Imprimir / PDF
            </Button>
            {activeRole !== "viewer" && (
              <Button onClick={handleSaveSnapshot}>
                <Save className="h-4 w-4" /> Guardar Corte
              </Button>
            )}
          </div>
        </div>

        <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

        {/* Configuration Card */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Calendar className="h-4 w-4 text-blue-700" />
                Configuración del Período de Corte y Filtros de Trazabilidad
              </div>
              <Button size="sm" variant="ghost" onClick={handleFullHistoryRange}>
                <History className="h-3.5 w-3.5" /> Ver Todo el Historial del Proyecto
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Periodicity Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Periodicidad:
              </span>
              {REPORT_PERIODICITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSelectPeriodicity(p)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    periodicity === p
                      ? "border-blue-700 bg-blue-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Desde</label>
                <Input
                  type="date"
                  value={periodStart}
                  onChange={(e) => {
                    setPeriodStart(e.target.value);
                    setPeriodicity("Personalizado");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Hasta</label>
                <Input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => {
                    setPeriodEnd(e.target.value);
                    setPeriodicity("Personalizado");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Disciplina</label>
                <Select
                  value={disciplineFilter}
                  onChange={(e) => setDisciplineFilter(e.target.value)}
                >
                  <option value="Todas">Todas las disciplinas</option>
                  {DISCIPLINES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Alcance Trazabilidad
                </label>
                <Select
                  value={traceScope}
                  onChange={(e) => setTraceScope(e.target.value as "mdr" | "all")}
                >
                  <option value="all">MDR + CRS + Ingeniería</option>
                  <option value="mdr">Solo Documentos MDR y CRS</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Filtrar por Usuario
                </label>
                <Select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                >
                  <option value="Todos">Todos los usuarios</option>
                  {availableUsers.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Código del Informe
                </label>
                <Input
                  value={reportCode}
                  onChange={(e) => setReportCode(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Notas Ejecutivas / Hitos del Período
                </label>
                <Textarea
                  rows={1}
                  value={executiveNotes}
                  onChange={(e) => setExecutiveNotes(e.target.value)}
                  placeholder="Ej: Cierre de comentarios CRS en disciplina Eléctrica y emisión a Rev. 0 AFC de entregables de Detalle..."
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ===================================================================== */}
      {/* PRINTABLE PERIODIC REPORT BODY                                        */}
      {/* ===================================================================== */}
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 print:border-0 print:p-0 print:shadow-none">
        {/* Report Title Block */}
        <div className="flex flex-col gap-3 border-b-2 border-slate-900 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded bg-blue-700 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-white">
              <BarChart3 className="h-3.5 w-3.5" /> INFORME PERIÓDICO {periodicity.toUpperCase()}
            </div>
            <h2 className="mt-2 text-xl font-extrabold text-slate-950">
              {activeProject.code} — {activeProject.name}
            </h2>
            <p className="text-xs text-slate-600">
              Cliente: <strong>{activeProject.client}</strong> · Fase:{" "}
              <strong>{activePhaseFilter}</strong> · Disciplina: <strong>{disciplineFilter}</strong>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs">
            <div className="font-bold text-slate-900">{reportCode}</div>
            <div className="text-slate-600">
              Corte: {formatDate(periodStart)} → {formatDate(periodEnd)}
            </div>
            <div className="text-slate-500">Emitido por: {activeUserName}</div>
          </div>
        </div>

        {executiveNotes.trim() && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs text-slate-800">
            <strong className="text-blue-900">Resumen Ejecutivo del Período:</strong>{" "}
            {executiveNotes}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Avance Ponderado MDR
            </div>
            <div className="mt-1 text-3xl font-extrabold text-blue-800">{weightedProgress}%</div>
            <div className="mt-1 text-xs text-slate-600">
              Sobre {filteredDocs.length} entregable(s)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Terminados (AFC / As-Built)
            </div>
            <div className="mt-1 text-3xl font-extrabold text-emerald-700">
              {afcAsBuiltCount}
              <span className="text-base font-normal text-slate-400">
                {" "}
                / {filteredDocs.length}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {filteredDocs.length > 0
                ? `${Math.round((afcAsBuiltCount / filteredDocs.length) * 100)}% del alcance`
                : "0%"}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Docs con Movimiento
            </div>
            <div className="mt-1 text-3xl font-extrabold text-slate-900">
              {docsUpdatedInPeriod}
            </div>
            <div className="mt-1 text-xs text-slate-600">Actualizados en este corte</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Cambios Auditados
            </div>
            <div className="mt-1 text-3xl font-extrabold text-indigo-700">
              {periodEvents.length}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Por {userContributions.length} usuario(s)
            </div>
          </div>
        </div>

        {/* Distribution & Discipline Chart */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-4 lg:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Avance Ponderado de Terminación por Disciplina (%)
            </h3>
            {disciplineBreakdown.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-500">
                Sin documentos en el alcance seleccionado.
              </div>
            ) : (
              <div className="mt-3 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={disciplineBreakdown}
                    margin={{ top: 8, right: 12, left: -14, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      formatter={(value: number) => [`${value}%`, "Avance Ponderado"]}
                      labelFormatter={(label, payload) =>
                        payload?.[0]?.payload?.fullName || String(label)
                      }
                    />
                    <Bar dataKey="avance" radius={[5, 5, 0, 0]} maxBarSize={40}>
                      {disciplineBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Distribución por Revisión EPC
              </h3>
              <div className="mt-3 space-y-2.5">
                {revisionDistribution.map((r) => (
                  <div key={r.revision} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <RevisionBadge revision={r.revision} />
                      <span className="font-mono font-semibold text-slate-800">
                        {r.count} ({r.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          r.revision === "As-Built"
                            ? "bg-emerald-600"
                            : r.revision === "Rev. 0 AFC"
                              ? "bg-blue-600"
                              : r.revision === "Rev. B IFA"
                                ? "bg-amber-500"
                                : "bg-slate-400"
                        )}
                        style={{ width: `${r.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {userContributions.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                  <UserCheck className="h-3.5 w-3.5 text-blue-700" />
                  Actividad por Responsable
                </h3>
                <div className="mt-2 space-y-1.5 text-xs">
                  {userContributions.slice(0, 5).map((u) => (
                    <div key={u.name} className="flex items-center justify-between">
                      <span className="truncate text-slate-700">{u.name}</span>
                      <Badge className="border-slate-200 bg-slate-100 font-mono text-[10px] text-slate-800">
                        {u.count} cambio(s)
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* TABLE 1: Document Completion Status */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <FileText className="h-4 w-4 text-blue-700" />
              1. Estado de Terminación de Documentos ({filteredDocs.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              Rev. A: 35% · Rev. B IFA: 65% · Rev. 0 AFC: 90% · As-Built: 100%
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                  <th className="px-2.5 py-2">Código / Entregable</th>
                  <th className="px-2.5 py-2">Disciplina / Fase</th>
                  <th className="px-2.5 py-2">Revisión / Estado</th>
                  <th className="px-2.5 py-2">Terminación</th>
                  <th className="px-2.5 py-2">Responsable / Plan</th>
                  <th className="px-2.5 py-2 text-center">Actividad Período</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDocs.map((d) => {
                  const pct = getRevisionProgressPct(d.revision);
                  const changesInWin = changesByDocCode.get(d.doc_code) ?? 0;
                  const openCrs = openCrsByDocId.get(d.id) ?? 0;
                  const isLate =
                    d.planned_date &&
                    d.planned_date < todayIso &&
                    d.revision !== "Rev. 0 AFC" &&
                    d.revision !== "As-Built";

                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="max-w-xs px-2.5 py-2">
                        <div className="font-mono font-bold text-blue-900">{d.doc_code}</div>
                        <div className="font-medium text-slate-900">{d.title}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <DisciplineBadge discipline={d.discipline} />
                          <PhaseBadge phase={d.phase} />
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <RevisionBadge revision={d.revision} />
                          <StatusBadge status={d.status} />
                        </div>
                      </td>
                      <td className="w-32 px-2.5 py-2">
                        <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                          <span>{pct}%</span>
                          <span className="text-slate-400">Peso {d.weight_pct}%</span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              pct >= 90
                                ? "bg-emerald-600"
                                : pct >= 65
                                  ? "bg-blue-600"
                                  : "bg-amber-500"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-slate-700">
                        <div className="font-medium">{d.responsible_name}</div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <span>Plan: {formatDate(d.planned_date)}</span>
                          {isLate && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800">
                              <AlertCircle className="h-3 w-3" /> Atrasado
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {changesInWin > 0 ? (
                            <Badge className="border-blue-200 bg-blue-50 font-mono text-[10px] font-bold text-blue-800">
                              {changesInWin} cambio(s)
                            </Badge>
                          ) : (
                            <span className="text-[11px] text-slate-400">Sin cambios</span>
                          )}
                          {openCrs > 0 && (
                            <Badge className="border-amber-200 bg-amber-50 text-[10px] text-amber-900">
                              {openCrs} CRS abierto(s)
                            </Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* TABLE 2: Historical Change Traceability */}
        <section className="dossier-page-break space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-indigo-700" />
              2. Trazabilidad Histórica de Cambios ({periodEvents.length})
            </h3>
            <div className="no-print flex items-center gap-2">
              <Select
                value={docFilter}
                onChange={(e) => setDocFilter(e.target.value)}
                className="h-8 w-52 text-xs"
              >
                <option value="Todos">Todos los documentos</option>
                {filteredDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.doc_code}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {periodEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
              <p>
                No se registraron cambios entre <strong>{formatDate(periodStart)}</strong> y{" "}
                <strong>{formatDate(periodEnd)}</strong> con los filtros actuales.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={handleFullHistoryRange}
                className="no-print mt-3"
              >
                <Clock className="h-3.5 w-3.5" /> Ampliar al historial completo del proyecto
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                    <th className="px-2.5 py-2">Fecha / Hora (UTC)</th>
                    <th className="px-2.5 py-2">Origen / Acción</th>
                    <th className="px-2.5 py-2">Documento / Registro</th>
                    <th className="px-2.5 py-2">Realizado Por</th>
                    <th className="px-2.5 py-2">Detalle del Cambio (Histórico)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {periodEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px] text-slate-600">
                        {formatDateTime(ev.timestamp)}
                      </td>
                      <td className="px-2.5 py-2">
                        <Badge
                          className={cn(
                            "font-mono text-[10px]",
                            ev.source === "Revisión MDR"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : ev.source === "Auditoría MDR"
                                ? "border-blue-200 bg-blue-50 text-blue-800"
                                : ev.source === "Auditoría CRS"
                                  ? "border-amber-200 bg-amber-50 text-amber-900"
                                  : "border-slate-200 bg-slate-100 text-slate-700"
                          )}
                        >
                          {ev.source}
                        </Badge>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {ev.action}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-slate-900">
                        {ev.recordLabel}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold text-slate-900">{ev.userName}</div>
                        <div className="text-[10px] uppercase text-slate-400">{ev.userRole}</div>
                      </td>
                      <td className="max-w-md px-2.5 py-2 text-slate-700">{ev.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Historical Saved Report Cuts (No Print) */}
      <Card className="no-print">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Histórico de Informes Periódicos Emitidos ({projectHistory.length})
              </h2>
              <p className="text-xs text-slate-500">
                Cortes semanales, quincenales y mensuales congelados para comparar la evolución del proyecto.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {projectHistory.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Aún no hay cortes guardados. Haz clic en <strong>Guardar Corte</strong> para archivar este informe.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {projectHistory.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-col gap-2 px-4 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-blue-800">{rep.report_code}</span>
                      <Badge className="border-indigo-200 bg-indigo-50 text-indigo-800">
                        {rep.periodicity}
                      </Badge>
                      <Badge className="border-emerald-200 bg-emerald-50 font-mono font-bold text-emerald-800">
                        <CheckCircle2 className="mr-1 h-3 w-3" /> {rep.weighted_progress_pct}%
                      </Badge>
                      <span className="font-mono text-slate-500">
                        {formatDate(rep.period_start)} → {formatDate(rep.period_end)}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      AFC/As-Built: <strong>{rep.afc_asbuilt_docs}/{rep.total_docs}</strong> ·
                      Cambios: <strong>{rep.changes_count}</strong> · Emitido por:{" "}
                      <strong>{rep.generated_by_name}</strong> ({formatDateTime(rep.created_at)})
                    </div>
                    {rep.executive_notes && (
                      <div className="italic text-slate-500">&ldquo;{rep.executive_notes}&rdquo;</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleLoadHistoricalReport(rep)}
                    >
                      Cargar Período
                    </Button>
                    {canDeleteRecords(activeRole) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setFeedback(deletePeriodicReport(rep.id))}
                        title="Eliminar informe histórico"
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
