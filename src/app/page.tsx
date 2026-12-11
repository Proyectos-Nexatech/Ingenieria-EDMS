"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  FileCheck2,
  FileSpreadsheet,
  ShieldCheck,
  TrendingUp,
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
  Card,
  CardContent,
  CardHeader,
  PhaseBadge,
  RevisionBadge,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import {
  detectSegregationViolations,
  evaluateLoopCheck,
  getRevisionProgressPct,
} from "@/lib/rules/engineering";
import { CONTROL_SYSTEMS, DISCIPLINES, EPC_PHASES } from "@/lib/types/edms";
import { cn, formatDateTime } from "@/lib/utils";

const BAR_COLORS = [
  "#0f766e",
  "#475569",
  "#ca8a04",
  "#ea580c",
  "#78716c",
  "#1d4ed8",
  "#e11d48",
];

export default function DashboardPage() {
  const {
    db,
    activeProject,
    activeProjectId,
    activePhaseFilter,
    setActivePhaseFilter,
  } = useEdms();

  const projectDocs = useMemo(
    () => db.mdr_documents.filter((d) => d.project_id === activeProjectId),
    [db.mdr_documents, activeProjectId]
  );

  const filteredDocs = useMemo(
    () =>
      activePhaseFilter === "Todas"
        ? projectDocs
        : projectDocs.filter((d) => d.phase === activePhaseFilter),
    [projectDocs, activePhaseFilter]
  );

  const projectInstruments = useMemo(
    () => db.instruments.filter((i) => i.project_id === activeProjectId),
    [db.instruments, activeProjectId]
  );

  const filteredInstruments = useMemo(
    () =>
      activePhaseFilter === "Todas"
        ? projectInstruments
        : projectInstruments.filter((i) => i.phase === activePhaseFilter),
    [projectInstruments, activePhaseFilter]
  );

  const projectJbs = useMemo(
    () => db.junction_boxes.filter((j) => j.project_id === activeProjectId),
    [db.junction_boxes, activeProjectId]
  );

  const projectInstIds = useMemo(
    () => new Set(projectInstruments.map((i) => i.id)),
    [projectInstruments]
  );

  const projectWirings = useMemo(
    () => db.loop_wirings.filter((w) => projectInstIds.has(w.instrument_id)),
    [db.loop_wirings, projectInstIds]
  );

  const projectLoopChecks = useMemo(
    () => db.loop_checks.filter((lc) => projectInstIds.has(lc.instrument_id)),
    [db.loop_checks, projectInstIds]
  );

  const projectAudits = useMemo(
    () => db.audit_logs.filter((a) => a.project_id === activeProjectId).slice(0, 6),
    [db.audit_logs, activeProjectId]
  );

  // Weighted MDR progress
  const weightedProgress = useMemo(() => {
    const totalWeight = filteredDocs.reduce((acc, d) => acc + (d.weight_pct || 1), 0);
    if (totalWeight === 0) return 0;
    const earned = filteredDocs.reduce(
      (acc, d) => acc + (d.weight_pct || 1) * (getRevisionProgressPct(d.revision) / 100),
      0
    );
    return Math.round((earned / totalWeight) * 100);
  }, [filteredDocs]);

  const afcOrBuiltDocs = useMemo(
    () => filteredDocs.filter((d) => d.revision === "Rev. 0 AFC" || d.revision === "As-Built").length,
    [filteredDocs]
  );

  const certifiedLoops = useMemo(
    () => projectLoopChecks.filter((lc) => lc.is_certified).length,
    [projectLoopChecks]
  );

  const outOfToleranceLoops = useMemo(
    () =>
      projectLoopChecks.filter((lc) => {
        const ev = evaluateLoopCheck(lc);
        return ev.allPointsEntered && !ev.withinTolerance;
      }),
    [projectLoopChecks]
  );

  const segregationViolations = useMemo(
    () => detectSegregationViolations(projectInstruments, projectJbs, projectWirings),
    [projectInstruments, projectJbs, projectWirings]
  );

  // Progress per EPC phase
  const phaseCards = useMemo(() => {
    return EPC_PHASES.map((phase) => {
      const docs = projectDocs.filter((d) => d.phase === phase);
      const total = docs.length;
      const done = docs.filter(
        (d) => d.revision === "Rev. 0 AFC" || d.revision === "As-Built"
      ).length;
      const pct =
        total === 0
          ? 0
          : Math.round(
              docs.reduce((acc, d) => acc + getRevisionProgressPct(d.revision), 0) / total
            );
      const tags = projectInstruments.filter((i) => i.phase === phase).length;
      return { phase, total, done, pct, tags };
    });
  }, [projectDocs, projectInstruments]);

  // Chart data by Discipline
  const disciplineChartData = useMemo(() => {
    return DISCIPLINES.map((disc) => {
      const docs = filteredDocs.filter((d) => d.discipline === disc);
      const avg =
        docs.length === 0
          ? 0
          : Math.round(
              docs.reduce((acc, d) => acc + getRevisionProgressPct(d.revision), 0) / docs.length
            );
      return {
        name: disc === "Instrumentación y Control" ? "I&C" : disc === "Seguridad Funcional" ? "Seg. Func." : disc,
        fullName: disc,
        avance: avg,
        docs: docs.length,
      };
    }).filter((item) => item.docs > 0);
  }, [filteredDocs]);

  // System breakdown
  const systemStats = useMemo(() => {
    return CONTROL_SYSTEMS.map((sys) => ({
      system: sys,
      count: filteredInstruments.filter((i) => i.system === sys).length,
    }));
  }, [filteredInstruments]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Panel de Control EPC & Ingeniería
            </h1>
            <PhaseBadge phase={activeProject.active_phase} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Seguimiento multi-disciplina por fases y cumplimiento Data-Centric para{" "}
            <span className="font-semibold text-slate-800">{activeProject.name}</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/mdr"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-blue-700" /> Abrir MDR
          </Link>
          <Link
            href="/reports"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <BarChart3 className="h-4 w-4 text-indigo-700" /> Informes Periódicos
          </Link>
          <Link
            href="/dossier"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileCheck2 className="h-4 w-4 text-emerald-700" /> Dossier PDF
          </Link>
          <Link
            href="/commissioning"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
          >
            <ClipboardCheck className="h-4 w-4" /> Ir a Loop Check (Campo)
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Avance Ponderado MDR
              </p>
              <p className="mt-1.5 text-3xl font-bold text-slate-900">{weightedProgress}%</p>
              <p className="mt-1 text-xs text-slate-500">
                {activePhaseFilter === "Todas"
                  ? `${filteredDocs.length} entregables totales`
                  : `Fase ${activePhaseFilter} (${filteredDocs.length} docs)`}
              </p>
            </div>
            <div className="rounded-lg bg-blue-50 p-2.5 text-blue-700">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Entregables AFC / As-Built
              </p>
              <p className="mt-1.5 text-3xl font-bold text-emerald-700">
                {afcOrBuiltDocs}
                <span className="text-base font-normal text-slate-400">
                  {" "}
                  / {filteredDocs.length}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">Aprobados para construcción o cierre</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Maestro de Tags (ISA-5.1)
              </p>
              <p className="mt-1.5 text-3xl font-bold text-slate-900">
                {filteredInstruments.length}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {systemStats.map((s) => (
                  <span
                    key={s.system}
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700"
                  >
                    {s.system}: {s.count}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-lg bg-indigo-50 p-2.5 text-indigo-700">
              <Cpu className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Loop Checks Certificados
              </p>
              <p className="mt-1.5 text-3xl font-bold text-slate-900">
                {certifiedLoops}
                <span className="text-base font-normal text-slate-400">
                  {" "}
                  / {projectInstruments.length}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {outOfToleranceLoops.length > 0
                  ? `${outOfToleranceLoops.length} fuera de tolerancia ±0.5%`
                  : "Todos los registrados en tolerancia"}
              </p>
            </div>
            <div
              className={cn(
                "rounded-lg p-2.5",
                outOfToleranceLoops.length > 0
                  ? "bg-amber-50 text-amber-700"
                  : "bg-emerald-50 text-emerald-700"
              )}
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* EPC Phase Pipeline */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Ciclo de Fases de Ingeniería EPC
              </h2>
              <p className="text-xs text-slate-500">
                Haz clic en cualquier fase para filtrar los entregables y métricas del aplicativo.
              </p>
            </div>
            {activePhaseFilter !== "Todas" && (
              <button
                type="button"
                onClick={() => setActivePhaseFilter("Todas")}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Ver todas las fases
              </button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {phaseCards.map((item, idx) => {
              const selected = activePhaseFilter === item.phase;
              return (
                <button
                  key={item.phase}
                  type="button"
                  onClick={() =>
                    setActivePhaseFilter(selected ? "Todas" : item.phase)
                  }
                  className={cn(
                    "group flex flex-col rounded-xl border p-4 text-left transition-all cursor-pointer",
                    selected
                      ? "border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/15"
                      : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-slate-400">
                      FASE 0{idx + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{item.pct}%</span>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    {item.phase}
                  </h3>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        item.pct >= 85
                          ? "bg-emerald-600"
                          : item.pct >= 50
                            ? "bg-blue-600"
                            : "bg-amber-500"
                      )}
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                    <span>
                      MDR: <strong>{item.done}/{item.total}</strong> AFC
                    </span>
                    <span>
                      Tags: <strong>{item.tags}</strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Charts & Compliance Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Avance Documental por Disciplina de Ingeniería (%)
            </h2>
            <p className="text-xs text-slate-500">
              Calculado según estado de revisión del MDR (Rev. A: 35% · Rev. B IFA: 65% · Rev. 0 AFC: 90% · As-Built: 100%).
            </p>
          </CardHeader>
          <CardContent>
            {disciplineChartData.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-sm text-slate-500">
                No hay documentos registrados en esta fase.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={disciplineChartData}
                    margin={{ top: 10, right: 16, left: -12, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      formatter={(value: number) => [`${value}%`, "Avance"]}
                      labelFormatter={(label, payload) =>
                        payload?.[0]?.payload?.fullName || String(label)
                      }
                    />
                    <Bar dataKey="avance" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {disciplineChartData.map((_, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={BAR_COLORS[index % BAR_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Compliance & Alerts */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Motor de Validación de Ingeniería
            </h2>
            <p className="text-xs text-slate-500">
              Chequeos automáticos IEC 61511 y tolerancias de campo.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className={cn(
                "rounded-lg border p-3",
                segregationViolations.length === 0
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-red-200 bg-red-50"
              )}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                {segregationViolations.length === 0 ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span className="text-emerald-900">Segregación BPCS vs SIS: OK</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-red-700" />
                    <span className="text-red-900">
                      {segregationViolations.length} Violación(es) IEC 61511
                    </span>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {segregationViolations.length === 0
                  ? `${projectWirings.length} lazos cableados cumplen separación física de cajas de empalme.`
                  : segregationViolations[0].message}
              </p>
            </div>

            <div
              className={cn(
                "rounded-lg border p-3",
                outOfToleranceLoops.length === 0
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-amber-200 bg-amber-50"
              )}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <AlertTriangle
                  className={cn(
                    "h-4 w-4",
                    outOfToleranceLoops.length === 0 ? "text-emerald-700" : "text-amber-700"
                  )}
                />
                <span className="text-slate-900">
                  Tolerancia Loop Check (±0.5%)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {outOfToleranceLoops.length === 0
                  ? "No hay desviaciones de calibración abiertas."
                  : `${outOfToleranceLoops.length} protocolo(s) requieren recalibración antes de certificar As-Built.`}
              </p>
              {outOfToleranceLoops.length > 0 && (
                <Link
                  href="/commissioning"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline"
                >
                  Revisar en Comisionamiento <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold text-slate-800">
                Accesos Directos Data-Centric
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  href="/instruments"
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  Instrument Index
                </Link>
                <Link
                  href="/loops"
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  Diagramas SVG
                </Link>
                <Link
                  href="/cause-effect"
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  Matriz C&E SIS
                </Link>
                <Link
                  href="/audit"
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  Audit Trail
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Audit Trail */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Últimos Movimientos de Ingeniería (Audit Trail)
              </h2>
              <p className="text-xs text-slate-500">
                Trazabilidad automática de cambios en MDR, Tags, Lazos y Comisionamiento.
              </p>
            </div>
            <Link
              href="/audit"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              Ver historial completo <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-slate-100">
            {projectAudits.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    className={cn(
                      "font-mono text-[10px]",
                      log.action === "INSERT"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : log.action === "DELETE"
                          ? "bg-red-50 text-red-800 border-red-200"
                          : "bg-blue-50 text-blue-800 border-blue-200"
                    )}
                  >
                    {log.action}
                  </Badge>
                  <span className="font-mono font-semibold text-slate-900">
                    {log.record_label}
                  </span>
                  <span className="text-slate-500">en {log.table_name}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-700">{log.changed_by_name}</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatDateTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
