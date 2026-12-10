"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Plus, ShieldAlert } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  FeedbackBanner,
  Input,
  Modal,
  Select,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { exportCauseEffectToExcel } from "@/lib/export/exporters";
import { CE_ACTION_META, canEditCauseEffect } from "@/lib/rules/engineering";
import type { CeAction } from "@/lib/types/edms";
import { cn } from "@/lib/utils";

const ACTION_CYCLE: (CeAction | null)[] = [null, "X", "A", "O", "S"];

export default function CauseEffectPage() {
  const {
    db,
    activeProject,
    activeProjectId,
    activeRole,
    createCeCause,
    createCeEffect,
    toggleCeIntersection,
  } = useEdms();

  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [causeModal, setCauseModal] = useState(false);
  const [effectModal, setEffectModal] = useState(false);

  const [causeForm, setCauseForm] = useState({
    instrument_id: "",
    cause_tag: "",
    description: "",
    trip_setpoint: "",
    sil_rating: "SIL-2",
  });

  const [effectForm, setEffectForm] = useState({
    instrument_id: "",
    effect_tag: "",
    description: "",
    safe_state: "Cierre Total (Fail Close)",
  });

  const projectInstruments = useMemo(
    () => db.instruments.filter((i) => i.project_id === activeProjectId),
    [db.instruments, activeProjectId]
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
    const map = new Map<string, CeAction>();
    db.ce_intersections.forEach((it) => map.set(`${it.cause_id}:${it.effect_id}`, it.action));
    return map;
  }, [db.ce_intersections]);

  const editable = canEditCauseEffect(activeRole);

  const handleCellClick = (causeId: string, effectId: string) => {
    const current = intersectionMap.get(`${causeId}:${effectId}`) ?? null;
    const idx = ACTION_CYCLE.indexOf(current);
    const next = ACTION_CYCLE[(idx + 1) % ACTION_CYCLE.length];
    const res = toggleCeIntersection(causeId, effectId, next);
    if (!res.ok) setFeedback(res);
  };

  const handleAddCause = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createCeCause({
      instrument_id: causeForm.instrument_id || null,
      cause_tag: causeForm.cause_tag,
      description: causeForm.description,
      trip_setpoint: causeForm.trip_setpoint,
      sil_rating: causeForm.sil_rating,
    });
    setFeedback(res);
    if (res.ok) {
      setCauseForm({ instrument_id: "", cause_tag: "", description: "", trip_setpoint: "", sil_rating: "SIL-2" });
      setCauseModal(false);
    }
  };

  const handleAddEffect = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createCeEffect({
      instrument_id: effectForm.instrument_id || null,
      effect_tag: effectForm.effect_tag,
      description: effectForm.description,
      safe_state: effectForm.safe_state,
    });
    setFeedback(res);
    if (res.ok) {
      setEffectForm({ instrument_id: "", effect_tag: "", description: "", safe_state: "Cierre Total (Fail Close)" });
      setEffectModal(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Matriz Causa-Efecto — Seguridad Funcional (IEC 61511 / SIS)
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Lógica ESD/SIS normalizada y vinculada directamente a los Tags del proyecto. Haz clic en cada celda para ciclar acciones.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              exportCauseEffectToExcel(causes, effects, db.ce_intersections, activeProject.code)
            }
          >
            <Download className="h-4 w-4" /> Exportar Excel
          </Button>
          {editable && (
            <>
              <Button variant="outline" onClick={() => setCauseModal(true)}>
                <Plus className="h-4 w-4" /> Nueva Causa
              </Button>
              <Button onClick={() => setEffectModal(true)}>
                <Plus className="h-4 w-4" /> Nuevo Efecto
              </Button>
            </>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Legend */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <ShieldAlert className="h-4 w-4 text-red-600" /> Convención de Acciones SIS:
          </span>
          {(Object.keys(CE_ACTION_META) as CeAction[]).map((code) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex h-6 w-6 items-center justify-center rounded border font-mono text-xs font-bold",
                  CE_ACTION_META[code].colorClass
                )}
              >
                {code}
              </span>
              <span className="text-slate-600">{CE_ACTION_META[code].label}</span>
            </span>
          ))}
        </CardContent>
      </Card>

      {/* Interactive Matrix Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-900 text-white">
                <th className="sticky left-0 z-10 min-w-[215px] bg-slate-900 px-3 py-3 font-semibold">
                  CAUSAS (Iniciadores SIS / ESD)
                </th>
                <th className="min-w-[115px] px-2.5 py-3 font-semibold">Setpoint</th>
                <th className="px-2 py-3 text-center font-semibold">SIL</th>
                {effects.map((eff) => (
                  <th
                    key={eff.id}
                    className="min-w-[94px] border-l border-slate-700 px-2 py-3 text-center align-bottom"
                  >
                    {eff.instrument_id ? (
                      <Link
                        href={`/instruments/${eff.instrument_id}`}
                        className="font-mono text-xs font-bold text-sky-300 hover:underline"
                      >
                        {eff.effect_tag}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs font-bold text-white">
                        {eff.effect_tag}
                      </span>
                    )}
                    <div className="mt-1 text-[10px] font-normal text-slate-300">
                      {eff.safe_state}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {causes.length === 0 ? (
                <tr>
                  <td colSpan={3 + effects.length} className="px-4 py-10 text-center text-sm text-slate-500">
                    No hay causas definidas para este proyecto.
                  </td>
                </tr>
              ) : (
                causes.map((cause) => (
                  <tr key={cause.id} className="hover:bg-slate-50/80">
                    <td className="sticky left-0 z-10 bg-white px-4 py-3 shadow-[1px_0_0_0_#e2e8f0]">
                      <div className="flex items-center gap-1.5">
                        {cause.instrument_id ? (
                          <Link
                            href={`/instruments/${cause.instrument_id}`}
                            className="font-mono text-xs font-bold text-red-700 hover:underline"
                          >
                            {cause.cause_tag}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {cause.cause_tag}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-slate-600">{cause.description}</div>
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-700">{cause.trip_setpoint}</td>
                    <td className="px-3 py-3 text-center">
                      <Badge className="border-red-200 bg-red-50 font-mono text-[10px] font-bold text-red-800">
                        {cause.sil_rating}
                      </Badge>
                    </td>
                    {effects.map((eff) => {
                      const action = intersectionMap.get(`${cause.id}:${eff.id}`);
                      return (
                        <td
                          key={eff.id}
                          className="border-l border-slate-200 p-1.5 text-center"
                        >
                          <button
                            type="button"
                            onClick={() => handleCellClick(cause.id, eff.id)}
                            title={
                              editable
                                ? `Clic para cambiar acción entre ${cause.cause_tag} y ${eff.effect_tag}`
                                : "Solo lectura para tu rol"
                            }
                            className={cn(
                              "mx-auto flex h-10 w-12 items-center justify-center rounded-lg border font-mono text-sm font-bold transition-transform active:scale-95 cursor-pointer",
                              action
                                ? CE_ACTION_META[action].colorClass
                                : "border-dashed border-slate-200 bg-slate-50 text-slate-300 hover:border-slate-400 hover:text-slate-500"
                            )}
                          >
                            {action || "·"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Cause Modal */}
      <Modal
        open={causeModal}
        onClose={() => setCauseModal(false)}
        title="Agregar Causa (Iniciador SIS)"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddCause} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vincular a Tag del Instrument Index (Opcional)
            </label>
            <Select
              value={causeForm.instrument_id}
              onChange={(e) => {
                const inst = projectInstruments.find((i) => i.id === e.target.value);
                setCauseForm({
                  ...causeForm,
                  instrument_id: e.target.value,
                  cause_tag: inst ? inst.tag : causeForm.cause_tag,
                  description: inst ? inst.service : causeForm.description,
                  sil_rating: inst && inst.sil_level !== "N/A" ? inst.sil_level : causeForm.sil_rating,
                });
              }}
            >
              <option value="">— Causa manual / sin Tag —</option>
              {projectInstruments.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.tag} [{i.system}] — {i.service.slice(0, 32)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tag Causa *</label>
            <Input
              value={causeForm.cause_tag}
              onChange={(e) => setCauseForm({ ...causeForm, cause_tag: e.target.value })}
              placeholder="Ej: TAHH-102"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Descripción *</label>
            <Input
              value={causeForm.description}
              onChange={(e) => setCauseForm({ ...causeForm, description: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Setpoint</label>
              <Input
                value={causeForm.trip_setpoint}
                onChange={(e) => setCauseForm({ ...causeForm, trip_setpoint: e.target.value })}
                placeholder="Ej: 105 °C (1oo2)"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">SIL Rating</label>
              <Select
                value={causeForm.sil_rating}
                onChange={(e) => setCauseForm({ ...causeForm, sil_rating: e.target.value })}
              >
                <option value="SIL-1">SIL-1</option>
                <option value="SIL-2">SIL-2</option>
                <option value="SIL-3">SIL-3</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCauseModal(false)}>Cancelar</Button>
            <Button type="submit">Agregar Causa</Button>
          </div>
        </form>
      </Modal>

      {/* Add Effect Modal */}
      <Modal
        open={effectModal}
        onClose={() => setEffectModal(false)}
        title="Agregar Efecto (Elemento Final)"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddEffect} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vincular a Tag del Instrument Index (Opcional)
            </label>
            <Select
              value={effectForm.instrument_id}
              onChange={(e) => {
                const inst = projectInstruments.find((i) => i.id === e.target.value);
                setEffectForm({
                  ...effectForm,
                  instrument_id: e.target.value,
                  effect_tag: inst ? inst.tag : effectForm.effect_tag,
                  description: inst ? inst.service : effectForm.description,
                });
              }}
            >
              <option value="">— Equipo externo / sin Tag —</option>
              {projectInstruments.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.tag} [{i.system}] — {i.service.slice(0, 32)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tag Efecto *</label>
            <Input
              value={effectForm.effect_tag}
              onChange={(e) => setEffectForm({ ...effectForm, effect_tag: e.target.value })}
              placeholder="Ej: XV-103"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Descripción *</label>
            <Input
              value={effectForm.description}
              onChange={(e) => setEffectForm({ ...effectForm, description: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Estado Seguro</label>
            <Input
              value={effectForm.safe_state}
              onChange={(e) => setEffectForm({ ...effectForm, safe_state: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEffectModal(false)}>Cancelar</Button>
            <Button type="submit">Agregar Efecto</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
