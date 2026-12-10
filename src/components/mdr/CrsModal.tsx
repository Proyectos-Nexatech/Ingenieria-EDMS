"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Download, MessageSquarePlus, RotateCcw, Send } from "lucide-react";
import {
  Badge,
  Button,
  FeedbackBanner,
  Input,
  Modal,
  RevisionBadge,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { exportCrsToExcel } from "@/lib/export/exporters";
import { canCreateEngineering, canPromoteToAfc } from "@/lib/rules/engineering";
import {
  CRS_SEVERITIES,
  type CrsSeverity,
  type MdrDocument,
} from "@/lib/types/edms";
import { cn, formatDateTime } from "@/lib/utils";

const SEVERITY_STYLES: Record<CrsSeverity, string> = {
  Crítico: "border-red-300 bg-red-50 text-red-900 font-bold",
  Mayor: "border-amber-300 bg-amber-50 text-amber-900 font-semibold",
  Menor: "border-sky-200 bg-sky-50 text-sky-800",
  Informativo: "border-slate-200 bg-slate-100 text-slate-700",
};

const STATUS_STYLES: Record<string, string> = {
  Abierto: "border-red-200 bg-red-50 text-red-800",
  Respondido: "border-amber-200 bg-amber-50 text-amber-900",
  Cerrado: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Rechazado: "border-slate-300 bg-slate-100 text-slate-700",
};

export function CrsModal({
  doc,
  onClose,
}: {
  doc: MdrDocument | null;
  onClose: () => void;
}) {
  const {
    db,
    activeProject,
    activeRole,
    addMdrComment,
    respondMdrComment,
    setMdrCommentStatus,
  } = useEdms();

  const [sectionRef, setSectionRef] = useState("");
  const [severity, setSeverity] = useState<CrsSeverity>("Mayor");
  const [commentText, setCommentText] = useState("");
  const [draftResponses, setDraftResponses] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const comments = useMemo(() => {
    if (!doc) return [];
    return (db.mdr_comments ?? [])
      .filter((c) => c.document_id === doc.id)
      .sort((a, b) => a.comment_no - b.comment_no);
  }, [db.mdr_comments, doc]);

  const counts = useMemo(() => {
    const open = comments.filter((c) => c.status === "Abierto").length;
    const responded = comments.filter((c) => c.status === "Respondido").length;
    const closed = comments.filter((c) => c.status === "Cerrado").length;
    const blockingAfc = comments.filter(
      (c) =>
        (c.severity === "Crítico" || c.severity === "Mayor") &&
        (c.status === "Abierto" || c.status === "Respondido")
    ).length;
    return { open, responded, closed, blockingAfc };
  }, [comments]);

  if (!doc) return null;

  const canComment = activeRole !== "viewer";
  const canRespond = canCreateEngineering(activeRole);
  const canClose = canPromoteToAfc(activeRole);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const res = addMdrComment(doc.id, {
      section_ref: sectionRef,
      severity,
      comment_text: commentText,
    });
    setFeedback(res);
    if (res.ok) {
      setSectionRef("");
      setCommentText("");
    }
  };

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title={`Hoja de Comentarios (CRS) — ${doc.doc_code}`}
      description={doc.title}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Top Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <RevisionBadge revision={doc.revision} />
            <Badge className="border-red-200 bg-red-50 text-red-800">
              Abiertos: {counts.open}
            </Badge>
            <Badge className="border-amber-200 bg-amber-50 text-amber-900">
              Respondidos: {counts.responded}
            </Badge>
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
              Cerrados: {counts.closed}
            </Badge>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportCrsToExcel(doc, comments, activeProject.code)}
          >
            <Download className="h-3.5 w-3.5" /> Exportar CRS (.xlsx)
          </Button>
        </div>

        {counts.blockingAfc > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
            <strong>Control QA/QC AFC:</strong> Hay{" "}
            <strong>{counts.blockingAfc}</strong> comentario(s) Crítico/Mayor sin cerrar. Deben
            cerrarse antes de promover este documento a{" "}
            <span className="font-mono font-semibold">Rev. 0 AFC</span>.
          </div>
        )}

        <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

        {/* Add New Comment Form */}
        {canComment && (
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <MessageSquarePlus className="h-4 w-4 text-blue-700" />
              Registrar Nuevo Comentario / Observación de Revisión
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  value={sectionRef}
                  onChange={(e) => setSectionRef(e.target.value)}
                  placeholder="Sección / Página / Tag de referencia (Ej: Pág. 4, Nota 2)"
                />
              </div>
              <Select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as CrsSeverity)}
              >
                {CRS_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    Severidad: {s}
                  </option>
                ))}
              </Select>
            </div>
            <Textarea
              rows={2}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Describe la observación técnica del cliente o revisión interdisciplinaria..."
              required
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm">
                <MessageSquarePlus className="h-3.5 w-3.5" /> Agregar Comentario
              </Button>
            </div>
          </form>
        )}

        {/* Comments List */}
        <div className="space-y-3">
          {comments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              Este entregable aún no tiene comentarios en su Hoja CRS.
            </div>
          ) : (
            comments.map((c) => {
              const draft = draftResponses[c.id] ?? c.contractor_response ?? "";
              return (
                <div
                  key={c.id}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-mono font-bold text-slate-900">#{c.comment_no}</span>
                      <Badge className={SEVERITY_STYLES[c.severity]}>{c.severity}</Badge>
                      <Badge className={STATUS_STYLES[c.status]}>{c.status}</Badge>
                      <RevisionBadge revision={c.revision} />
                      {c.section_ref && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                          {c.section_ref}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(c.created_at)}
                    </span>
                  </div>

                  <div className="text-sm text-slate-900">{c.comment_text}</div>
                  <div className="text-[11px] text-slate-500">
                    Emitido por: <strong>{c.author_name}</strong> ({c.author_role})
                  </div>

                  {/* Contractor Response Box */}
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Respuesta del Contratista / Ingeniería
                    </div>
                    {canRespond && c.status !== "Cerrado" ? (
                      <div className="space-y-2">
                        <Textarea
                          rows={2}
                          value={draft}
                          onChange={(e) =>
                            setDraftResponses((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="Escribe la acción correctiva o respuesta técnica..."
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            {c.responded_by_name
                              ? `Última respuesta: ${c.responded_by_name} (${formatDateTime(c.responded_at)})`
                              : "Sin respuesta registrada"}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!draft.trim()}
                              onClick={() => setFeedback(respondMdrComment(c.id, draft))}
                            >
                              <Send className="h-3.5 w-3.5" /> Guardar Respuesta
                            </Button>
                            {canClose && (
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() => setFeedback(setMdrCommentStatus(c.id, "Cerrado"))}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Cerrar Comentario
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        <p className={cn(c.contractor_response ? "text-slate-800" : "italic text-slate-400")}>
                          {c.contractor_response || "Pendiente de respuesta del contratista."}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>
                            {c.closed_by_name
                              ? `Cerrado por ${c.closed_by_name} (${formatDateTime(c.closed_at)})`
                              : c.responded_by_name
                                ? `Respondido por ${c.responded_by_name}`
                                : ""}
                          </span>
                          {canClose && c.status === "Cerrado" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setFeedback(setMdrCommentStatus(c.id, "Abierto"))}
                            >
                              <RotateCcw className="h-3 w-3" /> Reabrir
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
