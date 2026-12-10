"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquareText,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { BulkImportModal } from "@/components/import/BulkImportModal";
import { CrsModal } from "@/components/mdr/CrsModal";
import {
  Button,
  Card,
  CardContent,
  DisciplineBadge,
  FeedbackBanner,
  Input,
  Modal,
  PhaseBadge,
  RevisionBadge,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import {
  isStorageUri,
  sbCreateSignedUrl,
  sbUploadMdrFile,
} from "@/lib/data/supabase-adapter";
import { exportMdrToExcel } from "@/lib/export/exporters";
import {
  downloadMdrTemplate,
  parseMdrImportFile,
  type MdrImportItem,
} from "@/lib/import/importers";
import {
  canCreateEngineering,
  canDeleteRecords,
  canEditRevision,
  canPromoteToAfc,
  getNextRevision,
} from "@/lib/rules/engineering";
import {
  DISCIPLINES,
  DOC_REVISIONS,
  DOC_STATUSES,
  EPC_PHASES,
  type DocRevision,
  type DocStatus,
  type EngineeringDiscipline,
  type EpcPhase,
  type MdrDocument,
} from "@/lib/types/edms";
import { formatDate, formatDateTime } from "@/lib/utils";

interface MdrFormState {
  doc_code: string;
  title: string;
  discipline: EngineeringDiscipline;
  phase: EpcPhase;
  revision: DocRevision;
  status: DocStatus;
  responsible_name: string;
  planned_date: string;
  weight_pct: number;
  file_name: string;
  file_url: string;
  notes: string;
  change_summary: string;
}

const EMPTY_FORM: MdrFormState = {
  doc_code: "",
  title: "",
  discipline: "Instrumentación y Control",
  phase: "Detalle",
  revision: "Rev. A",
  status: "Borrador",
  responsible_name: "",
  planned_date: "2026-12-30",
  weight_pct: 5,
  file_name: "",
  file_url: "",
  notes: "",
  change_summary: "",
};

export default function MdrPage() {
  const {
    db,
    dataMode,
    activeProject,
    activeProjectId,
    activePhaseFilter,
    activeRole,
    activeUserName,
    createMdrDocument,
    bulkImportMdrDocuments,
    updateMdrDocument,
    promoteMdrDocument,
    deleteMdrDocument,
  } = useEdms();

  const [search, setSearch] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState<string>("Todas");
  const [revFilter, setRevFilter] = useState<string>("Todas");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [crsDoc, setCrsDoc] = useState<MdrDocument | null>(null);
  const [editingDoc, setEditingDoc] = useState<MdrDocument | null>(null);
  const [form, setForm] = useState<MdrFormState>(EMPTY_FORM);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [openingFileUrl, setOpeningFileUrl] = useState<string | null>(null);
  const [historyDoc, setHistoryDoc] = useState<MdrDocument | null>(null);

  const docs = useMemo(() => {
    return db.mdr_documents.filter((d) => {
      if (d.project_id !== activeProjectId) return false;
      if (activePhaseFilter !== "Todas" && d.phase !== activePhaseFilter) return false;
      if (disciplineFilter !== "Todas" && d.discipline !== disciplineFilter) return false;
      if (revFilter !== "Todas" && d.revision !== revFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.doc_code.toLowerCase().includes(q) ||
          d.title.toLowerCase().includes(q) ||
          d.responsible_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.mdr_documents, activeProjectId, activePhaseFilter, disciplineFilter, revFilter, search]);

  const historyRevisions = useMemo(() => {
    if (!historyDoc) return [];
    return db.mdr_document_revisions.filter((r) => r.document_id === historyDoc.id);
  }, [db.mdr_document_revisions, historyDoc]);

  const existingProjectCodes = useMemo(
    () =>
      new Set(
        db.mdr_documents
          .filter((d) => d.project_id === activeProjectId)
          .map((d) => d.doc_code.toUpperCase())
      ),
    [db.mdr_documents, activeProjectId]
  );

  const openCrsByDoc = useMemo(() => {
    const map = new Map<string, { open: number; total: number }>();
    for (const c of db.mdr_comments ?? []) {
      const entry = map.get(c.document_id) ?? { open: 0, total: 0 };
      entry.total += 1;
      if (c.status === "Abierto" || c.status === "Respondido") entry.open += 1;
      map.set(c.document_id, entry);
    }
    return map;
  }, [db.mdr_comments]);

  const openCreate = () => {
    setEditingDoc(null);
    setUploadError(null);
    setForm({
      ...EMPTY_FORM,
      phase: activePhaseFilter === "Todas" ? activeProject.active_phase : activePhaseFilter,
      responsible_name: activeUserName,
    });
    setModalOpen(true);
  };

  const openEdit = (doc: MdrDocument) => {
    setEditingDoc(doc);
    setUploadError(null);
    setForm({
      doc_code: doc.doc_code,
      title: doc.title,
      discipline: doc.discipline,
      phase: doc.phase,
      revision: doc.revision,
      status: doc.status,
      responsible_name: doc.responsible_name,
      planned_date: doc.planned_date,
      weight_pct: doc.weight_pct,
      file_name: doc.file_name || "",
      file_url: doc.file_url || "",
      notes: doc.notes || "",
      change_summary: "",
    });
    setModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadingFile(true);
    try {
      const codeForPath = form.doc_code.trim() || editingDoc?.doc_code || "MDR-DOC";
      const res = await sbUploadMdrFile(activeProjectId, codeForPath, file);
      if (!res.ok || !res.storageUri) {
        setUploadError(res.error || "No se pudo subir el archivo.");
        return;
      }
      setForm((prev) => ({
        ...prev,
        file_name: res.fileName || file.name,
        file_url: res.storageUri!,
      }));
    } finally {
      setUploadingFile(false);
    }
  };

  const handleOpenAttachment = async (fileUrl?: string | null) => {
    if (!fileUrl) return;
    setOpeningFileUrl(fileUrl);
    try {
      const res = await sbCreateSignedUrl(fileUrl);
      if (!res.ok || !res.url) {
        setFeedback({ ok: false, message: res.error || "No se pudo abrir el archivo adjunto." });
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningFileUrl(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingDoc) {
      const res = updateMdrDocument(
        editingDoc.id,
        {
          title: form.title,
          discipline: form.discipline,
          phase: form.phase,
          status: form.status,
          responsible_name: form.responsible_name,
          planned_date: form.planned_date,
          weight_pct: Number(form.weight_pct) || 1,
          file_name: form.file_name || null,
          file_url: form.file_url || null,
          notes: form.notes,
        },
        form.change_summary || undefined
      );
      setFeedback(res);
      if (res.ok) setModalOpen(false);
    } else {
      const res = createMdrDocument({
        doc_code: form.doc_code,
        title: form.title,
        discipline: form.discipline,
        phase: form.phase,
        revision: form.revision,
        status: form.status,
        responsible_name: form.responsible_name,
        planned_date: form.planned_date,
        weight_pct: Number(form.weight_pct) || 1,
        file_name: form.file_name || null,
        file_url: form.file_url || null,
        notes: form.notes,
      });
      setFeedback(res);
      if (res.ok) setModalOpen(false);
    }
  };

  const handlePromote = (doc: MdrDocument) => {
    const next = getNextRevision(doc.revision);
    if (!next) return;
    const res = promoteMdrDocument(doc.id, next);
    setFeedback(res);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Registro Maestro de Entregables (MDR Multi-Disciplina)
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Control documental por fases EPC, disciplinas de ingeniería y flujo de revisiones{" "}
            <span className="font-mono text-xs">Rev. A → Rev. B IFA → Rev. 0 AFC → As-Built</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => exportMdrToExcel(docs, activeProject.code)}
          >
            <Download className="h-4 w-4" /> Exportar Excel
          </Button>
          {canCreateEngineering(activeRole) && (
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" /> Importar Excel/CSV
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" /> Nuevo Entregable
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
              placeholder="Buscar por código, título o responsable..."
              className="pl-9"
            />
          </div>
          <Select
            value={disciplineFilter}
            onChange={(e) => setDisciplineFilter(e.target.value)}
            aria-label="Filtrar por disciplina"
          >
            <option value="Todas">Todas las disciplinas</option>
            {DISCIPLINES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select
            value={revFilter}
            onChange={(e) => setRevFilter(e.target.value)}
            aria-label="Filtrar por revisión"
          >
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
                <th className="px-3 py-3">Código / Entregable</th>
                <th className="px-3 py-3">Disciplina / Fase</th>
                <th className="px-3 py-3">Revisión / Estado</th>
                <th className="px-3 py-3">Responsable / Plan</th>
                <th className="px-3 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No se encontraron entregables con los filtros actuales.
                  </td>
                </tr>
              ) : (
                docs.map((doc) => {
                  const editable = canEditRevision(activeRole, doc.revision);
                  const nextRev = getNextRevision(doc.revision);
                  const canPromoteNext =
                    nextRev === "Rev. B IFA"
                      ? canCreateEngineering(activeRole)
                      : nextRev !== null && canPromoteToAfc(activeRole);

                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="max-w-xs px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-blue-800">
                            {doc.doc_code}
                          </span>
                          {!editable && (doc.revision === "Rev. 0 AFC" || doc.revision === "As-Built") && (
                            <span title="Bloqueado en AFC / As-Built para tu rol">
                              <Lock className="h-3.5 w-3.5 text-slate-400" />
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-medium text-slate-900">{doc.title}</div>
                        {doc.file_name && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                            <Paperclip className="h-3 w-3 shrink-0" />
                            {doc.file_url ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenAttachment(doc.file_url)}
                                disabled={openingFileUrl === doc.file_url}
                                className="inline-flex items-center gap-1 truncate text-blue-700 hover:underline cursor-pointer"
                              >
                                <span className="truncate">{doc.file_name}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </button>
                            ) : (
                              <span className="truncate">{doc.file_name}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <DisciplineBadge discipline={doc.discipline} />
                          <PhaseBadge phase={doc.phase} />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <RevisionBadge revision={doc.revision} />
                          <StatusBadge status={doc.status} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        <div className="font-medium text-slate-800">{doc.responsible_name}</div>
                        <div className="text-slate-400">
                          Plan: {formatDate(doc.planned_date)} · Peso: {doc.weight_pct}%
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {nextRev && (
                            <Button
                              size="sm"
                              variant={canPromoteNext ? "outline" : "ghost"}
                              onClick={() => handlePromote(doc)}
                              title={`Promover a ${nextRev}`}
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" /> {nextRev}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant={openCrsByDoc.get(doc.id)?.open ? "outline" : "ghost"}
                            onClick={() => setCrsDoc(doc)}
                            title="Hoja de Comentarios (CRS / Squad Check)"
                            className={
                              openCrsByDoc.get(doc.id)?.open
                                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                : undefined
                            }
                          >
                            <MessageSquareText className="h-3.5 w-3.5" />
                            {openCrsByDoc.get(doc.id)?.open
                              ? `${openCrsByDoc.get(doc.id)?.open}`
                              : "CRS"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setHistoryDoc(doc)}
                            title="Historial de revisiones"
                          >
                            <History className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(doc)}
                            title={editable ? "Editar entregable" : "Bloqueado por RBAC/AFC"}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {canDeleteRecords(activeRole) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setFeedback(deleteMdrDocument(doc.id))}
                              title="Eliminar entregable"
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
        {docs.map((doc) => {
          const nextRev = getNextRevision(doc.revision);
          return (
            <Card key={doc.id}>
              <CardContent className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-blue-800">
                      {doc.doc_code}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900">{doc.title}</h3>
                  </div>
                  <RevisionBadge revision={doc.revision} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <DisciplineBadge discipline={doc.discipline} />
                  <PhaseBadge phase={doc.phase} />
                  <StatusBadge status={doc.status} />
                </div>
                <div className="text-xs text-slate-500">
                  {doc.responsible_name} · Plan: {formatDate(doc.planned_date)}
                </div>
                {doc.file_name && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                    {doc.file_url ? (
                      <button
                        type="button"
                        onClick={() => void handleOpenAttachment(doc.file_url)}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        {doc.file_name} <ExternalLink className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="text-slate-500">{doc.file_name}</span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {nextRev && (
                    <Button size="sm" variant="outline" onClick={() => handlePromote(doc)}>
                      <ArrowUpRight className="h-3.5 w-3.5" /> Promover a {nextRev}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setCrsDoc(doc)}>
                    <MessageSquareText className="h-3.5 w-3.5" /> CRS
                    {openCrsByDoc.get(doc.id)?.open ? ` (${openCrsByDoc.get(doc.id)?.open})` : ""}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setHistoryDoc(doc)}>
                    <History className="h-3.5 w-3.5" /> Revisiones
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openEdit(doc)}>
                    <Pencil className="h-3.5 w-3.5" /> Editar
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDoc ? `Editar ${editingDoc.doc_code}` : "Nuevo Entregable en MDR"}
        description="Aplica control documental multi-disciplina y trazabilidad de revisiones EPC."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Código del Documento *
              </label>
              <Input
                value={form.doc_code}
                onChange={(e) => setForm({ ...form, doc_code: e.target.value })}
                placeholder="Ej: RUB-100-INS-004"
                disabled={Boolean(editingDoc)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Disciplina *</label>
              <Select
                value={form.discipline}
                onChange={(e) =>
                  setForm({ ...form, discipline: e.target.value as EngineeringDiscipline })
                }
              >
                {DISCIPLINES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Título del Entregable *
            </label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Ej: Arquitectura de Red Control BPCS/SIS"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Estado</label>
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as DocStatus })}
              >
                {DOC_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Peso Ponderado (%)
              </label>
              <Input
                type="number"
                min={1}
                max={100}
                value={form.weight_pct}
                onChange={(e) => setForm({ ...form, weight_pct: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Responsable</label>
              <Input
                value={form.responsible_name}
                onChange={(e) => setForm({ ...form, responsible_name: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Fecha Planificada
              </label>
              <Input
                type="date"
                value={form.planned_date}
                onChange={(e) => setForm({ ...form, planned_date: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Adjuntar Archivo ({dataMode === "supabase" ? "Bucket Privado Supabase Storage · PDF/SVG/DWG/XLSX/PNG" : "Simulación local"})
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="file"
                disabled={uploadingFile}
                onChange={(e) => void handleFileChange(e)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium hover:file:bg-slate-100 disabled:opacity-50"
              />
            </div>
            {uploadingFile && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-blue-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Subiendo archivo a Supabase Storage...
              </p>
            )}
            {uploadError && (
              <p className="mt-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                {uploadError}
              </p>
            )}
            {form.file_name && !uploadingFile && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700">
                {isStorageUri(form.file_url) ? (
                  <CloudUpload className="h-3.5 w-3.5" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                <span>
                  Archivo listo: <strong>{form.file_name}</strong>
                  {isStorageUri(form.file_url) ? " (en Supabase Storage privado)" : ""}
                </span>
              </p>
            )}
          </div>

          {editingDoc && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Resumen de cambio para historial de revisiones
              </label>
              <Input
                value={form.change_summary}
                onChange={(e) => setForm({ ...form, change_summary: e.target.value })}
                placeholder="Ej: Incorporación de comentarios del cliente"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notas técnicas</label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Alcance, referencias normativas o dependencias..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={uploadingFile}>
              {uploadingFile
                ? "Subiendo archivo..."
                : editingDoc
                  ? "Guardar Cambios"
                  : "Registrar en MDR"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Revision History Modal */}
      <Modal
        open={Boolean(historyDoc)}
        onClose={() => setHistoryDoc(null)}
        title={`Historial de Revisiones — ${historyDoc?.doc_code ?? ""}`}
        description={historyDoc?.title}
      >
        <div className="space-y-3">
          {historyRevisions.length === 0 ? (
            <p className="text-sm text-slate-500">
              Aún no hay emisiones registradas en el historial de este documento.
            </p>
          ) : (
            historyRevisions.map((rev) => (
              <div
                key={rev.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RevisionBadge revision={rev.revision} />
                    <StatusBadge status={rev.status} />
                  </div>
                  <span className="text-xs text-slate-400">
                    {formatDateTime(rev.created_at)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-800">{rev.change_summary}</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Emitido por: {rev.issued_by_name}</span>
                  {rev.file_url ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenAttachment(rev.file_url)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-700 hover:underline cursor-pointer"
                    >
                      {rev.file_name} <ExternalLink className="h-3 w-3" />
                    </button>
                  ) : (
                    <span className="font-mono text-[11px]">{rev.file_name}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Hoja de Comentarios CRS */}
      <CrsModal doc={crsDoc} onClose={() => setCrsDoc(null)} />

      {/* Importador Masivo MDR */}
      <BulkImportModal<MdrImportItem>
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Carga Masiva de Entregables (MDR)"
        description="Importa múltiples entregables multi-disciplina desde Excel (.xlsx) o CSV con validación previa."
        templateLabel="Descargar Plantilla MDR (.xlsx)"
        onDownloadTemplate={downloadMdrTemplate}
        onParseFile={(file) =>
          parseMdrImportFile(file, existingProjectCodes, activeUserName)
        }
        onConfirmImport={(items) => setFeedback(bulkImportMdrDocuments(items))}
      />
    </div>
  );
}
