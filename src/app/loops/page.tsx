"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Box,
  Cable as CableIcon,
  Download,
  Lock,
  Plus,
  Save,
  ShieldCheck,
} from "lucide-react";
import { LoopDiagramSvg } from "@/components/svg/LoopDiagramSvg";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  FeedbackBanner,
  Input,
  Modal,
  RevisionBadge,
  Select,
  SystemBadge,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { downloadSvgElement, exportCableScheduleToExcel } from "@/lib/export/exporters";
import {
  canCreateEngineering,
  canEditRevision,
  validateBpcsSisSegregation,
} from "@/lib/rules/engineering";
import { CONTROL_SYSTEMS, type ControlSystem } from "@/lib/types/edms";

function LoopsContent() {
  const searchParams = useSearchParams();
  const initialTagParam = searchParams.get("tag");
  const {
    db,
    activeProject,
    activeProjectId,
    activeRole,
    createJunctionBox,
    createCable,
    saveLoopWiring,
  } = useEdms();

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tab, setTab] = useState<"diagram" | "cables" | "jbs">("diagram");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const instruments = useMemo(
    () => db.instruments.filter((i) => i.project_id === activeProjectId),
    [db.instruments, activeProjectId]
  );
  const junctionBoxes = useMemo(
    () => db.junction_boxes.filter((j) => j.project_id === activeProjectId),
    [db.junction_boxes, activeProjectId]
  );
  const cables = useMemo(
    () => db.cables.filter((c) => c.project_id === activeProjectId),
    [db.cables, activeProjectId]
  );

  const [selectedInstId, setSelectedInstId] = useState<string>("");

  useEffect(() => {
    if (initialTagParam && instruments.some((i) => i.id === initialTagParam)) {
      setSelectedInstId(initialTagParam);
    } else if (!selectedInstId || !instruments.some((i) => i.id === selectedInstId)) {
      setSelectedInstId(instruments[0]?.id ?? "");
    }
  }, [initialTagParam, instruments, selectedInstId]);

  const selectedInst = useMemo(
    () => instruments.find((i) => i.id === selectedInstId) ?? instruments[0],
    [instruments, selectedInstId]
  );

  const existingWiring = useMemo(
    () => db.loop_wirings.find((w) => w.instrument_id === selectedInst?.id),
    [db.loop_wirings, selectedInst]
  );

  const [wiringForm, setWiringForm] = useState({
    field_cable_id: "",
    junction_box_id: "",
    jb_terminals: "TB1: 1(+) / 2(-) / 3(SH)",
    multicore_cable_id: "",
    marshalling_cabinet: "MC-BPCS-01",
    barrier_model: "MTL5541 Aislador Galvánico Ex ia",
    controller_cabinet: "CP-DCS-01",
    io_card_channel: "DCS-AI-01 / Ch 01",
    plc_tag_address: "%IW100",
  });

  useEffect(() => {
    if (existingWiring) {
      setWiringForm({
        field_cable_id: existingWiring.field_cable_id ?? "",
        junction_box_id: existingWiring.junction_box_id ?? "",
        jb_terminals: existingWiring.jb_terminals,
        multicore_cable_id: existingWiring.multicore_cable_id ?? "",
        marshalling_cabinet: existingWiring.marshalling_cabinet,
        barrier_model: existingWiring.barrier_model,
        controller_cabinet: existingWiring.controller_cabinet,
        io_card_channel: existingWiring.io_card_channel,
        plc_tag_address: existingWiring.plc_tag_address,
      });
    } else if (selectedInst) {
      setWiringForm({
        field_cable_id: "",
        junction_box_id: "",
        jb_terminals: "TB1: 1(+) / 2(-) / 3(SH)",
        multicore_cable_id: "",
        marshalling_cabinet: selectedInst.system === "SIS" ? "MC-SIS-01" : "MC-BPCS-01",
        barrier_model:
          selectedInst.system === "SIS"
            ? "Pepperl+Fuchs HiC2025 SIL-2"
            : "MTL5541 Aislador Galvánico Ex ia",
        controller_cabinet: selectedInst.system === "SIS" ? "CP-SIS-01" : "CP-DCS-01",
        io_card_channel: "",
        plc_tag_address: "",
      });
    }
  }, [existingWiring, selectedInst]);

  const selectedJb = useMemo(
    () => junctionBoxes.find((j) => j.id === wiringForm.junction_box_id),
    [junctionBoxes, wiringForm.junction_box_id]
  );
  const selectedFieldCable = useMemo(
    () => cables.find((c) => c.id === wiringForm.field_cable_id),
    [cables, wiringForm.field_cable_id]
  );
  const selectedMulticore = useMemo(
    () => cables.find((c) => c.id === wiringForm.multicore_cable_id),
    [cables, wiringForm.multicore_cable_id]
  );

  const segregationCheck = useMemo(() => {
    if (!selectedInst) return { valid: true };
    return validateBpcsSisSegregation(selectedInst.system, selectedJb?.system);
  }, [selectedInst, selectedJb]);

  const totalMeters = useMemo(
    () => cables.reduce((acc, c) => acc + Number(c.estimated_length_m || 0), 0),
    [cables]
  );

  // Modals for JB & Cable
  const [jbModal, setJbModal] = useState(false);
  const [jbForm, setJbForm] = useState({
    jb_tag: "",
    location: "",
    hazardous_area: "Zona 1, Ex e IIC T6",
    system: "BPCS" as ControlSystem,
  });

  const [cableModal, setCableModal] = useState(false);
  const [cableForm, setCableForm] = useState({
    cable_tag: "",
    cable_spec: "1x2x1.5 mm² Instrumentación Apantallado Armado",
    from_location: "",
    to_location: "",
    estimated_length_m: 25,
  });

  const handleSaveWiring = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInst) return;
    const res = saveLoopWiring(selectedInst.id, {
      field_cable_id: wiringForm.field_cable_id || null,
      junction_box_id: wiringForm.junction_box_id || null,
      jb_terminals: wiringForm.jb_terminals,
      multicore_cable_id: wiringForm.multicore_cable_id || null,
      marshalling_cabinet: wiringForm.marshalling_cabinet,
      barrier_model: wiringForm.barrier_model,
      controller_cabinet: wiringForm.controller_cabinet,
      io_card_channel: wiringForm.io_card_channel,
      plc_tag_address: wiringForm.plc_tag_address,
    });
    setFeedback(res);
  };

  const handleCreateJb = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createJunctionBox(jbForm);
    setFeedback(res);
    if (res.ok) {
      setJbForm({ jb_tag: "", location: "", hazardous_area: "Zona 1, Ex e IIC T6", system: "BPCS" });
      setJbModal(false);
    }
  };

  const handleCreateCable = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createCable({
      ...cableForm,
      estimated_length_m: Number(cableForm.estimated_length_m) || 0,
    });
    setFeedback(res);
    if (res.ok) {
      setCableForm({
        cable_tag: "",
        cable_spec: "1x2x1.5 mm² Instrumentación Apantallado Armado",
        from_location: "",
        to_location: "",
        estimated_length_m: 25,
      });
      setCableModal(false);
    }
  };

  const editableWiring = selectedInst ? canEditRevision(activeRole, selectedInst.revision) : false;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Cableado, Cable Schedule & Diagramas de Lazo (ISA-5.4)
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Topología física Campo → JB → Marshalling → Controlador con validación automática de segregación BPCS vs SIS.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => exportCableScheduleToExcel(cables, activeProject.code)}
          >
            <Download className="h-4 w-4" /> Cable Schedule (.xlsx)
          </Button>
          {canCreateEngineering(activeRole) && (
            <>
              <Button variant="outline" onClick={() => setJbModal(true)}>
                <Plus className="h-4 w-4" /> Nueva JB
              </Button>
              <Button onClick={() => setCableModal(true)}>
                <Plus className="h-4 w-4" /> Nuevo Cable
              </Button>
            </>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { id: "diagram" as const, label: "Diagrama de Lazo SVG (ISA-5.4)", icon: ShieldCheck },
          { id: "cables" as const, label: `Cable Schedule (${cables.length} · ${totalMeters.toFixed(1)} m)`, icon: CableIcon },
          { id: "jbs" as const, label: `Cajas de Empalme / JBs (${junctionBoxes.length})`, icon: Box },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ISA-5.4 Diagram + Editor */}
      {tab === "diagram" && selectedInst && (
        <div className="space-y-5">
          <Card>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="shrink-0 whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Seleccionar Tag:
                </label>
                <Select
                  value={selectedInst.id}
                  onChange={(e) => setSelectedInstId(e.target.value)}
                  className="w-72 font-mono"
                >
                  {instruments.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.tag} ({inst.system}) — {inst.service.slice(0, 32)}
                    </option>
                  ))}
                </Select>
                <SystemBadge system={selectedInst.system} />
                <RevisionBadge revision={selectedInst.revision} />
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  downloadSvgElement(svgRef.current, `ISA54_Lazo_${selectedInst.tag}.svg`)
                }
              >
                <Download className="h-4 w-4" /> Descargar SVG
              </Button>
            </CardContent>
          </Card>

          {/* Live SVG Renderer */}
          <LoopDiagramSvg
            svgRef={svgRef}
            projectCode={activeProject.code}
            instrument={selectedInst}
            wiring={{
              id: existingWiring?.id || "preview",
              instrument_id: selectedInst.id,
              ...wiringForm,
              field_cable_id: wiringForm.field_cable_id || null,
              junction_box_id: wiringForm.junction_box_id || null,
              multicore_cable_id: wiringForm.multicore_cable_id || null,
              updated_at: new Date().toISOString(),
            }}
            fieldCable={selectedFieldCable}
            multicoreCable={selectedMulticore}
            junctionBox={selectedJb}
          />

          {/* Live BPCS/SIS Segregation Alert */}
          {!segregationCheck.valid && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <div className="font-bold">Bloqueo de Seguridad Funcional (IEC 61511)</div>
                <p className="mt-0.5 text-xs">{segregationCheck.message}</p>
              </div>
            </div>
          )}

          {/* Loop Wiring Editor */}
          <form onSubmit={handleSaveWiring}>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Configuración de Conexionado del Lazo — {selectedInst.tag}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Los cambios actualizan el diagrama SVG en tiempo real y validan segregación BPCS vs SIS.
                    </p>
                  </div>
                  {!editableWiring && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                      <Lock className="h-3.5 w-3.5" /> Bloqueado en {selectedInst.revision} para rol {activeRole}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Cable de Campo (Instrumento → JB)
                    </label>
                    <Select
                      value={wiringForm.field_cable_id}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, field_cable_id: e.target.value })
                      }
                      disabled={!editableWiring}
                    >
                      <option value="">— Sin cable asignado —</option>
                      {cables.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.cable_tag} ({c.estimated_length_m} m)
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Caja de Empalme (JB) — Validación BPCS/SIS
                    </label>
                    <Select
                      value={wiringForm.junction_box_id}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, junction_box_id: e.target.value })
                      }
                      disabled={!editableWiring}
                    >
                      <option value="">— Sin JB asignada —</option>
                      {junctionBoxes.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.jb_tag} [{j.system}] — {j.location}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Borneras JB
                    </label>
                    <Input
                      value={wiringForm.jb_terminals}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, jb_terminals: e.target.value })
                      }
                      disabled={!editableWiring}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Cable Multipar (JB → Sala Control)
                    </label>
                    <Select
                      value={wiringForm.multicore_cable_id}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, multicore_cable_id: e.target.value })
                      }
                      disabled={!editableWiring}
                    >
                      <option value="">— Sin multipar —</option>
                      {cables.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.cable_tag} ({c.estimated_length_m} m)
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Gabinete Marshalling
                    </label>
                    <Input
                      value={wiringForm.marshalling_cabinet}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, marshalling_cabinet: e.target.value })
                      }
                      disabled={!editableWiring}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Barrera / Aislador Galvánico
                    </label>
                    <Input
                      value={wiringForm.barrier_model}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, barrier_model: e.target.value })
                      }
                      disabled={!editableWiring}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Gabinete Controlador (DCS/SIS)
                    </label>
                    <Input
                      value={wiringForm.controller_cabinet}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, controller_cabinet: e.target.value })
                      }
                      disabled={!editableWiring}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Tarjeta / Canal I/O
                    </label>
                    <Input
                      value={wiringForm.io_card_channel}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, io_card_channel: e.target.value })
                      }
                      disabled={!editableWiring}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Dirección PLC (TIA Portal)
                    </label>
                    <Input
                      value={wiringForm.plc_tag_address}
                      onChange={(e) =>
                        setWiringForm({ ...wiringForm, plc_tag_address: e.target.value })
                      }
                      placeholder="Ej: %IW100"
                      disabled={!editableWiring}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={!editableWiring || !segregationCheck.valid}>
                    <Save className="h-4 w-4" /> Guardar Conexionado ISA-5.4
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </div>
      )}

      {/* TAB 2: Cable Schedule */}
      {tab === "cables" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Tag Cable</th>
                  <th className="px-4 py-3">Especificación Técnica</th>
                  <th className="px-4 py-3">Origen (Desde)</th>
                  <th className="px-4 py-3">Destino (Hasta)</th>
                  <th className="px-4 py-3 text-right">Longitud (m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cables.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-blue-800">
                      {c.cable_tag}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{c.cable_spec}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.from_location}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.to_location}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {Number(c.estimated_length_m).toFixed(1)} m
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={4} className="px-4 py-3 text-right text-xs uppercase text-slate-600">
                    Metrado Total Estimado ({cables.length} cables)
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sm text-blue-800">
                    {totalMeters.toFixed(1)} m
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: Junction Boxes */}
      {tab === "jbs" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {junctionBoxes.map((jb) => (
            <Card key={jb.id}>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-bold text-slate-900">{jb.jb_tag}</span>
                  <SystemBadge system={jb.system} />
                </div>
                <p className="text-sm text-slate-700">{jb.location}</p>
                <p className="font-mono text-xs text-slate-500">{jb.hazardous_area}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* New JB Modal */}
      <Modal
        open={jbModal}
        onClose={() => setJbModal(false)}
        title="Nueva Caja de Empalme (Junction Box)"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateJb} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tag JB *</label>
            <Input
              value={jbForm.jb_tag}
              onChange={(e) => setJbForm({ ...jbForm, jb_tag: e.target.value })}
              placeholder="Ej: JB-102-BPCS"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Sistema (Segregación)</label>
            <Select
              value={jbForm.system}
              onChange={(e) => setJbForm({ ...jbForm, system: e.target.value as ControlSystem })}
            >
              {CONTROL_SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Ubicación Física *</label>
            <Input
              value={jbForm.location}
              onChange={(e) => setJbForm({ ...jbForm, location: e.target.value })}
              placeholder="Ej: Estructura Este V-101"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Área Clasificada</label>
            <Input
              value={jbForm.hazardous_area}
              onChange={(e) => setJbForm({ ...jbForm, hazardous_area: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setJbModal(false)}>Cancelar</Button>
            <Button type="submit">Crear JB</Button>
          </div>
        </form>
      </Modal>

      {/* New Cable Modal */}
      <Modal
        open={cableModal}
        onClose={() => setCableModal(false)}
        title="Registrar Cable en Cable Schedule"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateCable} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tag Cable *</label>
            <Input
              value={cableForm.cable_tag}
              onChange={(e) => setCableForm({ ...cableForm, cable_tag: e.target.value })}
              placeholder="Ej: CBL-101-A04"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Especificación *</label>
            <Input
              value={cableForm.cable_spec}
              onChange={(e) => setCableForm({ ...cableForm, cable_spec: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Desde *</label>
              <Input
                value={cableForm.from_location}
                onChange={(e) => setCableForm({ ...cableForm, from_location: e.target.value })}
                placeholder="TIT-102"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Hasta *</label>
              <Input
                value={cableForm.to_location}
                onChange={(e) => setCableForm({ ...cableForm, to_location: e.target.value })}
                placeholder="JB-101-BPCS"
                required
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Longitud Estimada (m)</label>
            <Input
              type="number"
              step="0.5"
              min={0}
              value={cableForm.estimated_length_m}
              onChange={(e) =>
                setCableForm({ ...cableForm, estimated_length_m: Number(e.target.value) })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCableModal(false)}>Cancelar</Button>
            <Button type="submit">Guardar Cable</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function LoopsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Cargando módulo de lazos...</div>}>
      <LoopsContent />
    </Suspense>
  );
}
