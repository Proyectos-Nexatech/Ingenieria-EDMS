"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Cable,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Printer,
  Save,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  FeedbackBanner,
  Input,
  PhaseBadge,
  RevisionBadge,
  SystemBadge,
  Textarea,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { canEditRevision } from "@/lib/rules/engineering";
import { formatDateTime } from "@/lib/utils";

export default function InstrumentDetailPage() {
  const params = useParams<{ id: string }>();
  const { db, activeProject, activeRole, saveDatasheet } = useEdms();

  const instrument = useMemo(
    () => db.instruments.find((i) => i.id === params.id),
    [db.instruments, params.id]
  );

  const existingDs = useMemo(
    () => db.instrument_datasheets.find((d) => d.instrument_id === params.id),
    [db.instrument_datasheets, params.id]
  );

  const wiring = useMemo(
    () => db.loop_wirings.find((w) => w.instrument_id === params.id),
    [db.loop_wirings, params.id]
  );

  const loopCheck = useMemo(
    () => db.loop_checks.find((lc) => lc.instrument_id === params.id),
    [db.loop_checks, params.id]
  );

  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    doc_number: "",
    fluid_name: "",
    fluid_state: "Gas / Líquido",
    op_pressure_min: "",
    op_pressure_norm: "",
    op_pressure_max: "",
    design_pressure: "",
    op_temp_norm: "",
    design_temp: "",
    density_viscosity: "",
    wetted_parts_material: "AISI 316L SS (NACE MR0175)",
    process_connection: 'Brida 2" ANSI 300# RF',
    enclosure_rating: "IP66 / NEMA 4X",
    fail_action: "Upscale (> 21.5 mA)",
    accessories: "",
    manufacturer_model: "",
    notes: "",
  });

  useEffect(() => {
    if (!instrument) return;
    if (existingDs) {
      setForm({
        doc_number: existingDs.doc_number,
        fluid_name: existingDs.fluid_name,
        fluid_state: existingDs.fluid_state,
        op_pressure_min: existingDs.op_pressure_min,
        op_pressure_norm: existingDs.op_pressure_norm,
        op_pressure_max: existingDs.op_pressure_max,
        design_pressure: existingDs.design_pressure,
        op_temp_norm: existingDs.op_temp_norm,
        design_temp: existingDs.design_temp,
        density_viscosity: existingDs.density_viscosity,
        wetted_parts_material: existingDs.wetted_parts_material,
        process_connection: existingDs.process_connection,
        enclosure_rating: existingDs.enclosure_rating,
        fail_action: existingDs.fail_action,
        accessories: existingDs.accessories,
        manufacturer_model: existingDs.manufacturer_model,
        notes: existingDs.notes,
      });
    } else {
      setForm((prev) => ({
        ...prev,
        doc_number: `DS-100-${instrument.tag}`,
      }));
    }
  }, [existingDs, instrument]);

  if (!instrument) {
    return (
      <div className="space-y-4">
        <Link
          href="/instruments"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al Instrument Index
        </Link>
        <Card>
          <CardContent>Instrumento no encontrado en el proyecto actual.</CardContent>
        </Card>
      </div>
    );
  }

  const editable = canEditRevision(activeRole, instrument.revision);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveDatasheet(instrument.id, form);
    setFeedback(res);
  };

  return (
    <div className="space-y-5">
      {/* Top Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/instruments"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al Instrument Index
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/loops?tag=${instrument.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Cable className="h-4 w-4 text-blue-700" /> Diagrama de Lazo ISA-5.4
          </Link>
          <Link
            href={`/commissioning?tag=${instrument.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ClipboardCheck className="h-4 w-4 text-emerald-700" /> Loop Check
          </Link>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir / PDF ISA-20
          </Button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Tag Header Card (Printable ISA-20 Title Block) */}
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                HOJA DE DATOS DE INSTRUMENTACIÓN (ISA-20) · {activeProject.code}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-2xl font-bold text-slate-900">
                  {instrument.tag}
                </h1>
                <SystemBadge system={instrument.system} />
                <RevisionBadge revision={instrument.revision} />
                <PhaseBadge phase={instrument.phase} />
                {instrument.sil_level !== "N/A" && (
                  <span className="rounded bg-red-100 px-2 py-0.5 font-mono text-xs font-bold text-red-800">
                    {instrument.sil_level}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-700">{instrument.service}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
              <div className="font-mono font-semibold text-slate-900">{form.doc_number}</div>
              <div className="text-slate-500">P&ID: {instrument.pid_ref}</div>
              <div className="text-slate-500">Equipo: {instrument.line_or_equipment}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-slate-400">Tipo</span>
              <div className="font-medium text-slate-900">{instrument.instrument_type}</div>
            </div>
            <div>
              <span className="text-slate-400">Rango Calibrado</span>
              <div className="font-mono font-semibold text-slate-900">
                {instrument.calibrated_range}
              </div>
            </div>
            <div>
              <span className="text-slate-400">Señal / Protocolo</span>
              <div className="font-medium text-slate-900">{instrument.signal_protocol}</div>
            </div>
            <div>
              <span className="text-slate-400">Área Clasificada</span>
              <div className="font-medium text-slate-900">{instrument.hazardous_area}</div>
            </div>
          </div>

          {/* 360° Quick Linkage */}
          <div className="no-print flex flex-wrap gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span>
              <strong>PLC Address:</strong>{" "}
              <span className="font-mono text-slate-900">
                {wiring?.plc_tag_address || "Sin asignar"}
              </span>
            </span>
            <span>·</span>
            <span>
              <strong>Canal I/O:</strong> {wiring?.io_card_channel || "Sin asignar"}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <strong>Comisionamiento:</strong>{" "}
              {loopCheck?.is_certified ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Certificado ({loopCheck.max_error_pct}%)
                </span>
              ) : (
                <span>Pendiente de certificación</span>
              )}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* ISA-20 Datasheet Form */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Especificación Técnica Detallada (ISA-20)
                </h2>
                <p className="text-xs text-slate-500">
                  Última actualización: {formatDateTime(existingDs?.updated_at)}
                </p>
              </div>
              {!editable && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                  <Lock className="h-3.5 w-3.5" /> Bloqueado en {instrument.revision} para rol {activeRole}
                </span>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Section 1: Process Conditions */}
            <div>
              <h3 className="mb-3 border-b border-slate-100 pb-1 text-xs font-bold uppercase tracking-wider text-blue-800">
                1. Condiciones de Proceso y Fluido
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Número de Datasheet
                  </label>
                  <Input
                    value={form.doc_number}
                    onChange={(e) => setForm({ ...form, doc_number: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Fluido</label>
                  <Input
                    value={form.fluid_name}
                    onChange={(e) => setForm({ ...form, fluid_name: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Estado del Fluido
                  </label>
                  <Input
                    value={form.fluid_state}
                    onChange={(e) => setForm({ ...form, fluid_state: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Presión Op. Mínima
                  </label>
                  <Input
                    value={form.op_pressure_min}
                    onChange={(e) => setForm({ ...form, op_pressure_min: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Presión Op. Normal
                  </label>
                  <Input
                    value={form.op_pressure_norm}
                    onChange={(e) => setForm({ ...form, op_pressure_norm: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Presión Op. Máxima
                  </label>
                  <Input
                    value={form.op_pressure_max}
                    onChange={(e) => setForm({ ...form, op_pressure_max: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Presión de Diseño
                  </label>
                  <Input
                    value={form.design_pressure}
                    onChange={(e) => setForm({ ...form, design_pressure: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Temperatura Op. Normal
                  </label>
                  <Input
                    value={form.op_temp_norm}
                    onChange={(e) => setForm({ ...form, op_temp_norm: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Temperatura de Diseño
                  </label>
                  <Input
                    value={form.design_temp}
                    onChange={(e) => setForm({ ...form, design_temp: e.target.value })}
                    disabled={!editable}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Construction & Materials */}
            <div>
              <h3 className="mb-3 border-b border-slate-100 pb-1 text-xs font-bold uppercase tracking-wider text-blue-800">
                2. Materiales (NACE), Conexiones y Seguridad
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Densidad / Viscosidad
                  </label>
                  <Input
                    value={form.density_viscosity}
                    onChange={(e) => setForm({ ...form, density_viscosity: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Material Partes Húmedas (NACE MR0175)
                  </label>
                  <Input
                    value={form.wetted_parts_material}
                    onChange={(e) => setForm({ ...form, wetted_parts_material: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Conexión a Proceso
                  </label>
                  <Input
                    value={form.process_connection}
                    onChange={(e) => setForm({ ...form, process_connection: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Grado de Protección / Envolvente
                  </label>
                  <Input
                    value={form.enclosure_rating}
                    onChange={(e) => setForm({ ...form, enclosure_rating: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Acción por Falla (Fail Action)
                  </label>
                  <Input
                    value={form.fail_action}
                    onChange={(e) => setForm({ ...form, fail_action: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Fabricante / Modelo Referencial
                  </label>
                  <Input
                    value={form.manufacturer_model}
                    onChange={(e) => setForm({ ...form, manufacturer_model: e.target.value })}
                    disabled={!editable}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Accessories & Notes */}
            <div>
              <h3 className="mb-3 border-b border-slate-100 pb-1 text-xs font-bold uppercase tracking-wider text-blue-800">
                3. Accesorios y Notas de Ingeniería
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Accesorios (Manifold, Display, PST, Certificados)
                  </label>
                  <Textarea
                    rows={3}
                    value={form.accessories}
                    onChange={(e) => setForm({ ...form, accessories: e.target.value })}
                    disabled={!editable}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Notas Técnicas / Comentarios
                  </label>
                  <Textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    disabled={!editable}
                  />
                </div>
              </div>
            </div>

            <div className="no-print flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" disabled={!editable}>
                <Save className="h-4 w-4" /> Guardar Datasheet ISA-20
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
