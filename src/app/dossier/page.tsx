"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  FileCheck2,
  Image as ImageIcon,
  Printer,
  Trash2,
} from "lucide-react";
import { LoopDiagramSvg } from "@/components/svg/LoopDiagramSvg";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  DisciplineBadge,
  Input,
  PhaseBadge,
  RevisionBadge,
  SystemBadge,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { isStorageUri, sbCreateSignedUrl } from "@/lib/data/supabase-adapter";
import {
  CALIBRATION_IDEALS,
  CE_ACTION_META,
  LOOP_CHECK_TOLERANCE_PCT,
  evaluateLoopCheck,
  getRevisionProgressPct,
} from "@/lib/rules/engineering";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

const LOGO_STORAGE_KEY = "spi_core_edms_company_logo_v1";

interface DossierSections {
  cover: boolean;
  mdr: boolean;
  index: boolean;
  datasheets: boolean;
  loops: boolean;
  causeEffect: boolean;
  commissioning: boolean;
  audit: boolean;
}

export default function DossierPage() {
  const { db, activeProject, activeProjectId, activePhaseFilter, activeUserName } = useEdms();

  const [dossierCode, setDossierCode] = useState("");
  const [dossierRevision, setDossierRevision] = useState("Rev. 0 — Emisión Oficial");
  const [preparedBy, setPreparedBy] = useState("");
  const [reviewedBy, setReviewedBy] = useState("Ing. Ricardo Duarte (Líder I&C)");
  const [companyName, setCompanyName] = useState("Proyectos Nexatech — Ingeniería EPC");
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [resolvedSignatures, setResolvedSignatures] = useState<Record<string, string>>({});
  const [resolvingSigs, setResolvingSigs] = useState(false);

  const [sections, setSections] = useState<DossierSections>({
    cover: true,
    mdr: true,
    index: true,
    datasheets: true,
    loops: true,
    causeEffect: true,
    commissioning: true,
    audit: false,
  });

  useEffect(() => {
    setDossierCode(`${activeProject.code}-DOSSIER-001`);
  }, [activeProject.code]);

  useEffect(() => {
    setPreparedBy(activeUserName);
  }, [activeUserName]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOGO_STORAGE_KEY);
      if (saved) setLogoDataUrl(saved);
    } catch {
      // ignore
    }
  }, []);

  const docs = useMemo(
    () =>
      db.mdr_documents.filter((d) => {
        if (d.project_id !== activeProjectId) return false;
        if (activePhaseFilter !== "Todas" && d.phase !== activePhaseFilter) return false;
        return true;
      }),
    [db.mdr_documents, activeProjectId, activePhaseFilter]
  );

  const instruments = useMemo(
    () =>
      db.instruments.filter((i) => {
        if (i.project_id !== activeProjectId) return false;
        if (activePhaseFilter !== "Todas" && i.phase !== activePhaseFilter) return false;
        return true;
      }),
    [db.instruments, activeProjectId, activePhaseFilter]
  );

  const instIds = useMemo(() => new Set(instruments.map((i) => i.id)), [instruments]);

  const datasheets = useMemo(
    () => db.instrument_datasheets.filter((ds) => instIds.has(ds.instrument_id)),
    [db.instrument_datasheets, instIds]
  );

  const junctionBoxes = useMemo(
    () => db.junction_boxes.filter((j) => j.project_id === activeProjectId),
    [db.junction_boxes, activeProjectId]
  );

  const cables = useMemo(
    () => db.cables.filter((c) => c.project_id === activeProjectId),
    [db.cables, activeProjectId]
  );

  const wirings = useMemo(
    () => db.loop_wirings.filter((w) => instIds.has(w.instrument_id)),
    [db.loop_wirings, instIds]
  );

  const causes = useMemo(
    () =>
      db.ce_causes
        .filter((c) => c.project_id === activeProjectId)
        .sort((a, b) => a.row_order - b.row_order),
    [db.ce_causes, activeProjectId]
  );

  const effects = useMemo(
    () =>
      db.ce_effects
        .filter((e) => e.project_id === activeProjectId)
        .sort((a, b) => a.col_order - b.col_order),
    [db.ce_effects, activeProjectId]
  );

  const intersectionMap = useMemo(() => {
    const map = new Map<string, string>();
    db.ce_intersections.forEach((it) => map.set(`${it.cause_id}:${it.effect_id}`, it.action));
    return map;
  }, [db.ce_intersections]);

  const loopChecks = useMemo(
    () => db.loop_checks.filter((lc) => instIds.has(lc.instrument_id)),
    [db.loop_checks, instIds]
  );

  const audits = useMemo(
    () => db.audit_logs.filter((a) => a.project_id === activeProjectId).slice(0, 25),
    [db.audit_logs, activeProjectId]
  );

  // Resolver todas las firmas almacenadas en Supabase Storage para que salgan en el PDF
  useEffect(() => {
    let active = true;
    const toResolve = loopChecks.filter((lc) => lc.signature_url);
    if (toResolve.length === 0) {
      setResolvedSignatures({});
      return;
    }

    setResolvingSigs(true);
    void Promise.all(
      toResolve.map(async (lc) => {
        if (!lc.signature_url) return [lc.id, ""] as const;
        if (!isStorageUri(lc.signature_url)) return [lc.id, lc.signature_url] as const;
        const res = await sbCreateSignedUrl(lc.signature_url, 3600);
        return [lc.id, res.ok && res.url ? res.url : ""] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      const map: Record<string, string> = {};
      for (const [id, url] of pairs) {
        if (url) map[id] = url;
      }
      setResolvedSignatures(map);
      setResolvingSigs(false);
    });

    return () => {
      active = false;
    };
  }, [loopChecks]);

  const totalCableMeters = useMemo(
    () => cables.reduce((acc, c) => acc + Number(c.estimated_length_m || 0), 0),
    [cables]
  );

  const weightedProgress = useMemo(() => {
    const totalWeight = docs.reduce((acc, d) => acc + (d.weight_pct || 1), 0);
    if (totalWeight === 0) return 0;
    const earned = docs.reduce(
      (acc, d) => acc + (d.weight_pct || 1) * (getRevisionProgressPct(d.revision) / 100),
      0
    );
    return Math.round((earned / totalWeight) * 100);
  }, [docs]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      if (result) {
        setLogoDataUrl(result);
        try {
          window.localStorage.setItem(LOGO_STORAGE_KEY, result);
        } catch {
          // ignore
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const clearLogo = () => {
    setLogoDataUrl(null);
    try {
      window.localStorage.removeItem(LOGO_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const toggleSection = (key: keyof DossierSections) =>
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const instById = useMemo(
    () => new Map(instruments.map((i) => [i.id, i])),
    [instruments]
  );
  const jbById = useMemo(
    () => new Map(junctionBoxes.map((j) => [j.id, j])),
    [junctionBoxes]
  );
  const cableById = useMemo(
    () => new Map(cables.map((c) => [c.id, c])),
    [cables]
  );

  const todayStr = formatDate(new Date().toISOString());

  return (
    <div className="space-y-6">
      {/* Control Panel (Hidden when printing to PDF) */}
      <div className="no-print space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Generador de Dossier de Ingeniería (PDF Corporativo)
            </h1>
            <p className="mt-0.5 text-sm text-slate-600">
              Compila en un solo entregable oficial el MDR, Instrument Index, Datasheets ISA-20, Diagramas SVG ISA-5.4, Matriz C&E y Protocolos Loop Check firmados.
            </p>
          </div>
          <Button size="lg" onClick={() => window.print()} disabled={resolvingSigs}>
            <Printer className="h-4 w-4" />
            {resolvingSigs ? "Cargando firmas..." : "Exportar / Imprimir Dossier PDF"}
          </Button>
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Configuración de Carátula, Logo y Secciones del Dossier
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Empresa / Contratista EPC
                </label>
                <Input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Código del Dossier
                </label>
                <Input
                  value={dossierCode}
                  onChange={(e) => setDossierCode(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Revisión / Emisión
                </label>
                <Input
                  value={dossierRevision}
                  onChange={(e) => setDossierRevision(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Revisado / Aprobado por
                </label>
                <Input
                  value={reviewedBy}
                  onChange={(e) => setReviewedBy(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="h-4 w-4 text-blue-700" />
                <span className="font-medium text-slate-700">Logo Corporativo (PNG/SVG/JPG):</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="text-xs text-slate-600 file:mr-2 file:rounded file:border file:border-slate-300 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium hover:file:bg-slate-100"
                />
              </div>
              {logoDataUrl && (
                <Button size="sm" variant="ghost" onClick={clearLogo}>
                  <Trash2 className="h-3.5 w-3.5 text-red-600" /> Quitar Logo
                </Button>
              )}
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Secciones incluidas en el PDF:
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { key: "cover" as const, label: "Portada y Resumen" },
                  { key: "mdr" as const, label: `1. MDR (${docs.length})` },
                  { key: "index" as const, label: `2. Instrument Index (${instruments.length})` },
                  { key: "datasheets" as const, label: `3. Datasheets ISA-20 (${datasheets.length})` },
                  { key: "loops" as const, label: `4. Cables y Lazos SVG (${wirings.length})` },
                  { key: "causeEffect" as const, label: `5. Matriz C&E (${causes.length}×${effects.length})` },
                  { key: "commissioning" as const, label: `6. Loop Checks (${loopChecks.length})` },
                  { key: "audit" as const, label: `7. Audit Trail (${audits.length})` },
                ].map((s) => (
                  <label
                    key={s.key}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer",
                      sections[s.key]
                        ? "border-blue-300 bg-blue-50/70 text-blue-950"
                        : "border-slate-200 bg-white text-slate-600"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={sections[s.key]}
                      onChange={() => toggleSection(s.key)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>{s.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ===================================================================== */}
      {/* PRINTABLE CORPORATE DOSSIER DOCUMENT                                  */}
      {/* ===================================================================== */}
      <div className="space-y-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-8 print:border-0 print:p-0 print:shadow-none">
        {/* COVER PAGE */}
        {sections.cover && (
          <section className="flex min-h-[720px] flex-col justify-between border-2 border-slate-900 p-6 sm:p-10">
            {/* Top Corporate Header */}
            <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-6">
              <div className="flex items-center gap-3">
                {logoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoDataUrl}
                    alt="Logo corporativo"
                    className="h-14 max-w-[180px] object-contain"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <Activity className="h-8 w-8 text-blue-400" />
                  </div>
                )}
                <div>
                  <div className="text-sm font-bold uppercase tracking-wider text-slate-900">
                    {companyName}
                  </div>
                  <div className="text-xs text-slate-500">
                    SPI-Core EDMS · Ingeniería Data-Centric EPC
                  </div>
                </div>
              </div>
              <div className="text-right font-mono text-xs">
                <div className="font-bold text-slate-900">{dossierCode}</div>
                <div className="text-slate-600">{dossierRevision}</div>
                <div className="text-slate-500">Fecha: {todayStr}</div>
              </div>
            </div>

            {/* Center Title */}
            <div className="my-10 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest text-white">
                <FileCheck2 className="h-4 w-4" /> DOSSIER DE INGENIERÍA Y CALIDAD EPC
              </div>
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
                {activeProject.name}
              </h2>
              <p className="text-base text-slate-700">
                Cliente / Operadora: <strong>{activeProject.client}</strong>
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge className="border-slate-300 bg-slate-100 font-mono text-xs text-slate-800">
                  Proyecto: {activeProject.code}
                </Badge>
                <Badge className="border-blue-300 bg-blue-50 font-mono text-xs text-blue-900">
                  Alcance Fase: {activePhaseFilter}
                </Badge>
                <Badge className="border-slate-300 bg-slate-100 font-mono text-xs text-slate-800">
                  Normas: ISA-5.1 · ISA-20 · ISA-5.4 · IEC 61511 · IEC 60079
                </Badge>
              </div>

              {/* KPI Grid on Cover */}
              <div className="mt-8 grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] uppercase text-slate-500">Avance MDR</div>
                  <div className="mt-1 text-2xl font-extrabold text-blue-800">
                    {weightedProgress}%
                  </div>
                  <div className="text-[11px] text-slate-600">{docs.length} entregables</div>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] uppercase text-slate-500">Tags ISA-5.1</div>
                  <div className="mt-1 text-2xl font-extrabold text-slate-900">
                    {instruments.length}
                  </div>
                  <div className="text-[11px] text-slate-600">{datasheets.length} datasheets</div>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] uppercase text-slate-500">Metrado Cables</div>
                  <div className="mt-1 text-2xl font-extrabold text-slate-900">
                    {totalCableMeters.toFixed(0)} m
                  </div>
                  <div className="text-[11px] text-slate-600">{wirings.length} lazos ISA-5.4</div>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] uppercase text-slate-500">Loop Checks</div>
                  <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                    {loopChecks.filter((l) => l.is_certified).length}/{instruments.length}
                  </div>
                  <div className="text-[11px] text-slate-600">Certificados As-Built</div>
                </div>
              </div>
            </div>

            {/* Bottom Approval Title Block */}
            <div className="grid grid-cols-1 border-t-2 border-slate-900 pt-4 text-xs sm:grid-cols-3">
              <div className="border-slate-200 py-2 sm:border-r sm:pr-4">
                <div className="text-[10px] font-bold uppercase text-slate-500">Elaborado Por</div>
                <div className="mt-1 font-semibold text-slate-900">{preparedBy}</div>
                <div className="text-slate-500">Fecha: {todayStr}</div>
              </div>
              <div className="border-slate-200 py-2 sm:border-r sm:px-4">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Revisado / Aprobado Líder
                </div>
                <div className="mt-1 font-semibold text-slate-900">{reviewedBy}</div>
                <div className="text-slate-500">Revisión QA/QC</div>
              </div>
              <div className="py-2 sm:pl-4">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Aceptación Cliente
                </div>
                <div className="mt-1 font-semibold text-slate-900">{activeProject.client}</div>
                <div className="text-slate-500">Firma / Sello: __________________</div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 1: MDR */}
        {sections.mdr && (
          <section className={cn(sections.cover && "dossier-page-break", "space-y-3")}>
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 1</div>
              <h3 className="text-lg font-bold text-slate-950">
                Registro Maestro de Entregables Multi-Disciplina (MDR)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
                    <th className="px-2.5 py-2">Código</th>
                    <th className="px-2.5 py-2">Título del Entregable</th>
                    <th className="px-2.5 py-2">Disciplina</th>
                    <th className="px-2.5 py-2">Fase</th>
                    <th className="px-2.5 py-2">Rev.</th>
                    <th className="px-2.5 py-2">Responsable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td className="px-2.5 py-2 font-mono font-bold text-blue-900">{d.doc_code}</td>
                      <td className="px-2.5 py-2 font-medium text-slate-900">{d.title}</td>
                      <td className="px-2.5 py-2">
                        <DisciplineBadge discipline={d.discipline} />
                      </td>
                      <td className="px-2.5 py-2">
                        <PhaseBadge phase={d.phase} />
                      </td>
                      <td className="px-2.5 py-2">
                        <RevisionBadge revision={d.revision} />
                      </td>
                      <td className="px-2.5 py-2 text-slate-700">{d.responsible_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SECTION 2: INSTRUMENT INDEX */}
        {sections.index && (
          <section className="dossier-page-break space-y-3">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 2</div>
              <h3 className="text-lg font-bold text-slate-950">
                Índice Maestro de Instrumentación (Instrument Index — ISA-5.1)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
                    <th className="px-2 py-2">Tag</th>
                    <th className="px-2 py-2">Servicio</th>
                    <th className="px-2 py-2">P&amp;ID</th>
                    <th className="px-2 py-2">Sist / SIL</th>
                    <th className="px-2 py-2">Área Ex</th>
                    <th className="px-2 py-2">Rango Calibrado</th>
                    <th className="px-2 py-2">Rev.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {instruments.map((i) => (
                    <tr key={i.id}>
                      <td className="px-2 py-2 font-mono font-bold text-slate-950">{i.tag}</td>
                      <td className="px-2 py-2 text-slate-800">{i.service}</td>
                      <td className="px-2 py-2 font-mono">{i.pid_ref}</td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          <SystemBadge system={i.system} />
                          {i.sil_level !== "N/A" && (
                            <span className="font-mono text-[10px] font-bold text-red-700">
                              {i.sil_level}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-slate-600">{i.hazardous_area}</td>
                      <td className="px-2 py-2 font-mono font-semibold">{i.calibrated_range}</td>
                      <td className="px-2 py-2">
                        <RevisionBadge revision={i.revision} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SECTION 3: DATASHEETS ISA-20 */}
        {sections.datasheets && datasheets.length > 0 && (
          <section className="dossier-page-break space-y-4">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 3</div>
              <h3 className="text-lg font-bold text-slate-950">
                Hojas de Datos de Instrumentación (Datasheets ISA-20)
              </h3>
            </div>
            <div className="space-y-4">
              {datasheets.map((ds) => {
                const inst = instById.get(ds.instrument_id);
                if (!inst) return null;
                return (
                  <div
                    key={ds.id}
                    className="dossier-avoid-break rounded-xl border border-slate-300 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <div>
                        <span className="font-mono text-sm font-extrabold text-slate-950">
                          {inst.tag}
                        </span>{" "}
                        <span className="text-slate-700">— {inst.service}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-blue-800">
                          {ds.doc_number}
                        </span>
                        <SystemBadge system={inst.system} />
                        <RevisionBadge revision={inst.revision} />
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                      <div>
                        <span className="text-slate-400">Fluido / Estado</span>
                        <div className="font-medium text-slate-900">
                          {ds.fluid_name} ({ds.fluid_state})
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">P. Op (Min/Norm/Max)</span>
                        <div className="font-mono text-slate-900">
                          {ds.op_pressure_min} / {ds.op_pressure_norm} / {ds.op_pressure_max}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">P. / T. Diseño</span>
                        <div className="font-mono text-slate-900">
                          {ds.design_pressure} · {ds.design_temp}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Rango / Señal</span>
                        <div className="font-mono text-slate-900">
                          {inst.calibrated_range} ({inst.signal_protocol})
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Material Partes Húmedas</span>
                        <div className="font-medium text-slate-900">{ds.wetted_parts_material}</div>
                      </div>
                      <div>
                        <span className="text-slate-400">Conexión Proceso</span>
                        <div className="font-medium text-slate-900">{ds.process_connection}</div>
                      </div>
                      <div>
                        <span className="text-slate-400">Acción por Falla</span>
                        <div className="font-semibold text-slate-900">{ds.fail_action}</div>
                      </div>
                      <div>
                        <span className="text-slate-400">Fabricante / Modelo</span>
                        <div className="font-medium text-slate-900">{ds.manufacturer_model}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 4: CABLE SCHEDULE & ISA-5.4 SVG LOOP DIAGRAMS */}
        {sections.loops && (
          <section className="dossier-page-break space-y-5">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 4</div>
              <h3 className="text-lg font-bold text-slate-950">
                Cable Schedule &amp; Diagramas de Lazo (ISA-5.4)
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
                    <th className="px-2.5 py-2">Tag Cable</th>
                    <th className="px-2.5 py-2">Especificación</th>
                    <th className="px-2.5 py-2">Desde</th>
                    <th className="px-2.5 py-2">Hasta</th>
                    <th className="px-2.5 py-2 text-right">Long. (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cables.map((c) => (
                    <tr key={c.id}>
                      <td className="px-2.5 py-1.5 font-mono font-bold text-blue-900">
                        {c.cable_tag}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-700">{c.cable_spec}</td>
                      <td className="px-2.5 py-1.5 font-mono">{c.from_location}</td>
                      <td className="px-2.5 py-1.5 font-mono">{c.to_location}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold">
                        {Number(c.estimated_length_m).toFixed(1)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={4} className="px-2.5 py-2 text-right uppercase">
                      Metrado Total ({cables.length} cables)
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-blue-900">
                      {totalCableMeters.toFixed(1)} m
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="space-y-4">
              {wirings.map((w) => {
                const inst = instById.get(w.instrument_id);
                if (!inst) return null;
                return (
                  <div key={w.id} className="dossier-avoid-break">
                    <LoopDiagramSvg
                      projectCode={activeProject.code}
                      instrument={inst}
                      wiring={w}
                      fieldCable={w.field_cable_id ? cableById.get(w.field_cable_id) : undefined}
                      multicoreCable={
                        w.multicore_cable_id ? cableById.get(w.multicore_cable_id) : undefined
                      }
                      junctionBox={w.junction_box_id ? jbById.get(w.junction_box_id) : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 5: CAUSE-EFFECT MATRIX */}
        {sections.causeEffect && causes.length > 0 && (
          <section className="dossier-page-break space-y-3">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 5</div>
              <h3 className="text-lg font-bold text-slate-950">
                Matriz Causa-Efecto de Seguridad Funcional (IEC 61511 / SIS)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="px-2.5 py-2">Causa (Iniciador)</th>
                    <th className="px-2.5 py-2">Setpoint</th>
                    <th className="px-2 py-2 text-center">SIL</th>
                    {effects.map((e) => (
                      <th key={e.id} className="border-l border-slate-700 px-2 py-2 text-center font-mono">
                        {e.effect_tag}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {causes.map((c) => (
                    <tr key={c.id}>
                      <td className="px-2.5 py-2">
                        <span className="font-mono font-bold text-red-800">{c.cause_tag}</span> —{" "}
                        {c.description}
                      </td>
                      <td className="px-2.5 py-2 font-mono">{c.trip_setpoint}</td>
                      <td className="px-2 py-2 text-center font-mono font-bold text-red-800">
                        {c.sil_rating}
                      </td>
                      {effects.map((e) => {
                        const act = intersectionMap.get(`${c.id}:${e.id}`) as
                          | keyof typeof CE_ACTION_META
                          | undefined;
                        return (
                          <td
                            key={e.id}
                            className="border-l border-slate-200 px-2 py-1.5 text-center"
                          >
                            {act ? (
                              <span
                                className={cn(
                                  "inline-flex h-6 w-7 items-center justify-center rounded border font-mono text-xs font-bold",
                                  CE_ACTION_META[act].colorClass
                                )}
                              >
                                {act}
                              </span>
                            ) : (
                              <span className="text-slate-300">·</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SECTION 6: COMMISSIONING LOOP CHECK PROTOCOLS */}
        {sections.commissioning && loopChecks.length > 0 && (
          <section className="dossier-page-break space-y-4">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 6</div>
              <h3 className="text-lg font-bold text-slate-950">
                Protocolos de Comisionamiento (Loop Check &amp; Firmas Digitales As-Built)
              </h3>
            </div>
            <div className="space-y-4">
              {loopChecks.map((lc) => {
                const inst = instById.get(lc.instrument_id);
                if (!inst) return null;
                const ev = evaluateLoopCheck(lc);
                const sigSrc = resolvedSignatures[lc.id];
                return (
                  <div
                    key={lc.id}
                    className="dossier-avoid-break space-y-3 rounded-xl border border-slate-300 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <div>
                        <span className="font-mono text-sm font-extrabold text-slate-950">
                          PROTOCOLO LOOP CHECK — {inst.tag}
                        </span>
                        <div className="text-slate-600">
                          {inst.service} · Rango: {inst.calibrated_range}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <SystemBadge system={inst.system} />
                        {lc.is_certified ? (
                          <Badge className="border-emerald-300 bg-emerald-100 font-bold text-emerald-900">
                            <Award className="mr-1 h-3 w-3" /> CERTIFICADO AS-BUILT (Err{" "}
                            {ev.maxErrorPct ?? lc.max_error_pct}%)
                          </Badge>
                        ) : (
                          <Badge className="border-amber-300 bg-amber-50 text-amber-900">
                            EN PROCESO (Err {ev.maxErrorPct ?? "—"}% / Tol ±{LOOP_CHECK_TOLERANCE_PCT}%)
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        ["Montaje Mecánico", lc.chk_mechanical_mounting],
                        ["Cert. Ex / ATEX", lc.chk_atex_certification],
                        ["Continuidad / Megger", lc.chk_continuity_megger],
                        ["Hermeticidad Tubing", lc.chk_tubing_leak_test],
                      ].map(([label, ok]) => (
                        <div
                          key={String(label)}
                          className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1.5"
                        >
                          <CheckCircle2
                            className={cn(
                              "h-3.5 w-3.5",
                              ok ? "text-emerald-600" : "text-slate-300"
                            )}
                          />
                          <span className="font-medium text-slate-800">{String(label)}</span>
                        </div>
                      ))}
                    </div>

                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                          <th className="px-2 py-1.5">Punto</th>
                          <th className="px-2 py-1.5">Ideal (mA)</th>
                          <th className="px-2 py-1.5">Medido (mA)</th>
                          <th className="px-2 py-1.5 text-right">% Error</th>
                          <th className="px-2 py-1.5 text-center">Conformidad</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {CALIBRATION_IDEALS.map((pt, idx) => {
                          const res = ev.points[idx];
                          return (
                            <tr key={pt.key}>
                              <td className="px-2 py-1 font-bold">{pt.pct}%</td>
                              <td className="px-2 py-1">{pt.idealMa.toFixed(3)}</td>
                              <td className="px-2 py-1">
                                {res.measuredMa !== null ? res.measuredMa.toFixed(3) : "—"}
                              </td>
                              <td className="px-2 py-1 text-right">
                                {res.errorPct !== null ? `${res.errorPct.toFixed(2)}%` : "—"}
                              </td>
                              <td className="px-2 py-1 text-center font-sans font-semibold">
                                {res.withinTolerance === null
                                  ? "—"
                                  : res.withinTolerance
                                    ? "OK"
                                    : "FUERA TOL."}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    <div className="flex flex-col gap-3 border-t border-slate-200 pt-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div>
                          <strong>Equipo Patrón:</strong> {lc.test_equipment || "—"}
                        </div>
                        <div>
                          <strong>Técnico / Ing.:</strong> {lc.engineer_name || "—"}{" "}
                          {lc.certified_at && `· Cert: ${formatDateTime(lc.certified_at)}`}
                        </div>
                      </div>
                      <div className="flex flex-col items-center">
                        {sigSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={sigSrc}
                            alt={`Firma ${inst.tag}`}
                            className="h-14 w-44 rounded border border-slate-200 bg-white object-contain p-1"
                          />
                        ) : (
                          <div className="flex h-12 w-44 items-center justify-center rounded border border-dashed border-slate-300 text-[10px] text-slate-400">
                            Sin firma registrada
                          </div>
                        )}
                        <span className="mt-0.5 text-[10px] text-slate-500">
                          Firma Digital Comisionamiento
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 7: AUDIT TRAIL */}
        {sections.audit && (
          <section className="dossier-page-break space-y-3">
            <div className="border-b-2 border-slate-900 pb-2">
              <div className="font-mono text-xs font-bold text-blue-800">{dossierCode} · SECCIÓN 7</div>
              <h3 className="text-lg font-bold text-slate-950">
                Registro de Trazabilidad y Auditoría EPC (Audit Trail)
              </h3>
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
                  <th className="px-2 py-1.5">Fecha (UTC)</th>
                  <th className="px-2 py-1.5">Acción</th>
                  <th className="px-2 py-1.5">Tabla</th>
                  <th className="px-2 py-1.5">Registro</th>
                  <th className="px-2 py-1.5">Usuario / Rol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-2 py-1.5 font-mono text-[11px]">
                      {formatDateTime(a.created_at)}
                    </td>
                    <td className="px-2 py-1.5 font-mono font-bold">{a.action}</td>
                    <td className="px-2 py-1.5 font-mono">{a.table_name}</td>
                    <td className="px-2 py-1.5 font-mono font-semibold">{a.record_label}</td>
                    <td className="px-2 py-1.5">
                      {a.changed_by_name} ({a.changed_by_role})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
