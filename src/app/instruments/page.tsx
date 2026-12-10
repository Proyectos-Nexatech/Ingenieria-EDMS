"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Cpu,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { BulkImportModal } from "@/components/import/BulkImportModal";
import {
  Button,
  Card,
  CardContent,
  FeedbackBanner,
  Input,
  Modal,
  PhaseBadge,
  RevisionBadge,
  Select,
  SystemBadge,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { exportInstrumentsToExcel, exportPlcTagTable } from "@/lib/export/exporters";
import {
  downloadInstrumentTemplate,
  parseInstrumentImportFile,
  type InstrumentImportItem,
} from "@/lib/import/importers";
import {
  canCreateEngineering,
  canDeleteRecords,
  canEditRevision,
  getNextRevision,
} from "@/lib/rules/engineering";
import {
  CONTROL_SYSTEMS,
  DOC_REVISIONS,
  EPC_PHASES,
  type ControlSystem,
  type DocRevision,
  type EpcPhase,
  type Instrument,
} from "@/lib/types/edms";

interface InstFormState {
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

const EMPTY_INST: InstFormState = {
  tag: "",
  service: "",
  instrument_type: "Transmisor Presión Manométrica",
  pid_ref: "PID-100-01",
  line_or_equipment: "Separador V-101",
  system: "BPCS",
  sil_level: "N/A",
  hazardous_area: "Zona 1, Ex ia IIC T4",
  calibrated_range: "0 - 25 bar g",
  lrv: 0,
  urv: 25,
  eng_unit: "bar g",
  signal_protocol: "4-20 mA + HART 7",
  revision: "Rev. A",
  phase: "Detalle",
};

export default function InstrumentsPage() {
  const {
    db,
    activeProject,
    activeProjectId,
    activePhaseFilter,
    activeRole,
    createInstrument,
    bulkImportInstruments,
    updateInstrument,
    promoteInstrument,
    deleteInstrument,
  } = useEdms();

  const [search, setSearch] = useState("");
  const [sysFilter, setSysFilter] = useState<string>("Todos");
  const [revFilter, setRevFilter] = useState<string>("Todas");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Instrument | null>(null);
  const [form, setForm] = useState<InstFormState>(EMPTY_INST);

  const instruments = useMemo(() => {
    return db.instruments.filter((i) => {
      if (i.project_id !== activeProjectId) return false;
      if (activePhaseFilter !== "Todas" && i.phase !== activePhaseFilter) return false;
      if (sysFilter !== "Todos" && i.system !== sysFilter) return false;
      if (revFilter !== "Todas" && i.revision !== revFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          i.tag.toLowerCase().includes(q) ||
          i.service.toLowerCase().includes(q) ||
          i.pid_ref.toLowerCase().includes(q) ||
          i.instrument_type.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.instruments, activeProjectId, activePhaseFilter, sysFilter, revFilter, search]);

  const projectWirings = useMemo(() => {
    const ids = new Set(instruments.map((i) => i.id));
    return db.loop_wirings.filter((w) => ids.has(w.instrument_id));
  }, [db.loop_wirings, instruments]);

  const datasheetSet = useMemo(
    () => new Set(db.instrument_datasheets.map((d) => d.instrument_id)),
    [db.instrument_datasheets]
  );

  const existingProjectTags = useMemo(
    () =>
      new Set(
        db.instruments
          .filter((i) => i.project_id === activeProjectId)
          .map((i) => i.tag.toUpperCase())
      ),
    [db.instruments, activeProjectId]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_INST,
      phase: activePhaseFilter === "Todas" ? activeProject.active_phase : activePhaseFilter,
    });
    setModalOpen(true);
  };

  const openEdit = (inst: Instrument) => {
    setEditing(inst);
    setForm({
      tag: inst.tag,
      service: inst.service,
      instrument_type: inst.instrument_type,
      pid_ref: inst.pid_ref,
      line_or_equipment: inst.line_or_equipment,
      system: inst.system,
      sil_level: inst.sil_level,
      hazardous_area: inst.hazardous_area,
      calibrated_range: inst.calibrated_range,
      lrv: inst.lrv,
      urv: inst.urv,
      eng_unit: inst.eng_unit,
      signal_protocol: inst.signal_protocol,
      revision: inst.revision,
      phase: inst.phase,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const calibrated =
      form.calibrated_range.trim() || `${form.lrv} - ${form.urv} ${form.eng_unit}`.trim();

    if (editing) {
      const res = updateInstrument(editing.id, {
        ...form,
        calibrated_range: calibrated,
        lrv: Number(form.lrv),
        urv: Number(form.urv),
      });
      setFeedback(res);
      if (res.ok) setModalOpen(false);
    } else {
      const res = createInstrument({
        ...form,
        calibrated_range: calibrated,
        lrv: Number(form.lrv),
        urv: Number(form.urv),
      });
      setFeedback(res);
      if (res.ok) setModalOpen(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Maestro de Instrumentación (Instrument Index — ISA-5.1)
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Fuente única de verdad por Tag. Los Tags en{" "}
            <span className="font-mono text-xs font-semibold">Rev. 0 AFC / As-Built</span> se bloquean automáticamente para el rol <span className="font-mono text-xs">engineer</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => exportInstrumentsToExcel(instruments, activeProject.code)}
          >
            <FileSpreadsheet className="h-4 w-4" /> Excel Index
          </Button>
          <Button
            variant="outline"
            onClick={() => exportPlcTagTable(instruments, projectWirings, activeProject.code)}
          >
            <Download className="h-4 w-4" /> Tabla PLC (TIA Portal)
          </Button>
          {canCreateEngineering(activeRole) && (
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" /> Importar Excel/CSV
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" /> Nuevo Tag
              </Button>
            </>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por Tag (PIT-101A), servicio, P&ID o tipo..."
              className="pl-9"
            />
          </div>
          <Select value={sysFilter} onChange={(e) => setSysFilter(e.target.value)}>
            <option value="Todos">Todos los sistemas (BPCS/SIS/F&G)</option>
            {CONTROL_SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select value={revFilter} onChange={(e) => setRevFilter(e.target.value)}>
            <option value="Todas">Todas las revisiones</option>
            {DOC_REVISIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {/* Desktop Table */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Tag / P&ID</th>
                <th className="px-4 py-3">Servicio & Tipo</th>
                <th className="px-4 py-3">Sistema / SIL</th>
                <th className="px-4 py-3">Rango / Señal</th>
                <th className="px-4 py-3">Fase / Rev.</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {instruments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    No hay instrumentos que coincidan con el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                instruments.map((inst) => {
                  const editable = canEditRevision(activeRole, inst.revision);
                  const nextRev = getNextRevision(inst.revision);
                  const hasDs = datasheetSet.has(inst.id);
                  return (
                    <tr key={inst.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/instruments/${inst.id}`}
                            className="font-mono text-sm font-bold text-blue-700 hover:underline"
                          >
                            {inst.tag}
                          </Link>
                          {!editable && (
                            <span title={`Bloqueado en ${inst.revision} para rol ${activeRole}`}>
                              <Lock className="h-3.5 w-3.5 text-slate-400" />
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {inst.pid_ref} · {inst.line_or_equipment}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-medium text-slate-900">{inst.service}</div>
                        <div className="text-xs text-slate-500">{inst.instrument_type}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <SystemBadge system={inst.system} />
                          {inst.sil_level !== "N/A" && (
                            <span className="whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-800">
                              {inst.sil_level}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">{inst.hazardous_area}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-mono font-semibold text-slate-800">
                          {inst.calibrated_range}
                        </div>
                        <div className="text-slate-500">{inst.signal_protocol}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <RevisionBadge revision={inst.revision} />
                          <PhaseBadge phase={inst.phase} />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/instruments/${inst.id}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Cpu className="h-3.5 w-3.5 text-blue-700" />
                            {hasDs ? "ISA-20" : "+ ISA-20"}
                            <ExternalLink className="h-3 w-3 text-slate-400" />
                          </Link>
                          {nextRev && nextRev !== "As-Built" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setFeedback(promoteInstrument(inst.id, nextRev))}
                              title={`Promover Tag a ${nextRev}`}
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" /> {nextRev}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(inst)}
                            title={editable ? "Editar Tag" : "Bloqueado en AFC"}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {canDeleteRecords(activeRole) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setFeedback(deleteInstrument(inst.id))}
                              title="Eliminar Tag"
                            >
                              <Trash2 className="h-4 w-4 text-red-600" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {instruments.map((inst) => (
          <Card key={inst.id}>
            <CardContent className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link
                    href={`/instruments/${inst.id}`}
                    className="font-mono text-base font-bold text-blue-700"
                  >
                    {inst.tag}
                  </Link>
                  <p className="text-xs font-medium text-slate-800">{inst.service}</p>
                </div>
                <RevisionBadge revision={inst.revision} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <SystemBadge system={inst.system} />
                <PhaseBadge phase={inst.phase} />
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                  {inst.calibrated_range}
                </span>
              </div>
              <div className="flex gap-2 pt-1">
                <Link
                  href={`/instruments/${inst.id}`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white"
                >
                  Abrir Datasheet ISA-20
                </Link>
                <Button size="sm" variant="outline" onClick={() => openEdit(inst)}>
                  Editar
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar Tag ${editing.tag}` : "Registrar Nuevo Instrumento (ISA-5.1)"}
        description="Cualquier cambio queda auditado automáticamente y respeta el bloqueo AFC."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tag ISA-5.1 *</label>
              <Input
                value={form.tag}
                onChange={(e) => setForm({ ...form, tag: e.target.value })}
                placeholder="Ej: PIT-106A"
                disabled={Boolean(editing)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Sistema *</label>
              <Select
                value={form.system}
                onChange={(e) => setForm({ ...form, system: e.target.value as ControlSystem })}
              >
                {CONTROL_SYSTEMS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Nivel SIL</label>
              <Select
                value={form.sil_level}
                onChange={(e) => setForm({ ...form, sil_level: e.target.value })}
              >
                <option value="N/A">N/A</option>
                <option value="SIL-1">SIL-1</option>
                <option value="SIL-2">SIL-2</option>
                <option value="SIL-3">SIL-3</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Descripción del Servicio *
            </label>
            <Input
              value={form.service}
              onChange={(e) => setForm({ ...form, service: e.target.value })}
              placeholder="Ej: Presión de descarga bomba P-101A"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tipo de Instrumento *
              </label>
              <Input
                value={form.instrument_type}
                onChange={(e) => setForm({ ...form, instrument_type: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Referencia P&ID *</label>
              <Input
                value={form.pid_ref}
                onChange={(e) => setForm({ ...form, pid_ref: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Línea o Equipo</label>
              <Input
                value={form.line_or_equipment}
                onChange={(e) => setForm({ ...form, line_or_equipment: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Área Clasificada (IEC 60079) *
              </label>
              <Input
                value={form.hazardous_area}
                onChange={(e) => setForm({ ...form, hazardous_area: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">LRV (PLC)</label>
              <Input
                type="number"
                step="any"
                value={form.lrv}
                onChange={(e) => setForm({ ...form, lrv: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">URV (PLC)</label>
              <Input
                type="number"
                step="any"
                value={form.urv}
                onChange={(e) => setForm({ ...form, urv: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Unidad</label>
              <Input
                value={form.eng_unit}
                onChange={(e) => setForm({ ...form, eng_unit: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Fase EPC</label>
              <Select
                value={form.phase}
                onChange={(e) => setForm({ ...form, phase: e.target.value as EpcPhase })}
              >
                {EPC_PHASES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Rango Calibrado (texto)
              </label>
              <Input
                value={form.calibrated_range}
                onChange={(e) => setForm({ ...form, calibrated_range: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Señal / Protocolo
              </label>
              <Input
                value={form.signal_protocol}
                onChange={(e) => setForm({ ...form, signal_protocol: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">{editing ? "Guardar Cambios" : "Crear Tag"}</Button>
          </div>
        </form>
      </Modal>

      {/* Importador Masivo de Tags ISA-5.1 */}
      <BulkImportModal<InstrumentImportItem>
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Carga Masiva de Instrumentos (ISA-5.1)"
        description="Importa decenas o cientos de Tags desde Excel (.xlsx) o CSV con detección de duplicados y validación de sistemas."
        templateLabel="Descargar Plantilla Tags (.xlsx)"
        onDownloadTemplate={downloadInstrumentTemplate}
        onParseFile={(file) => parseInstrumentImportFile(file, existingProjectTags)}
        onConfirmImport={(items) => setFeedback(bulkImportInstruments(items))}
      />
    </div>
  );
}
