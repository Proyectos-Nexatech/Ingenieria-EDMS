"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { SignaturePad } from "@/components/commissioning/SignaturePad";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  FeedbackBanner,
  Input,
  RevisionBadge,
  Select,
  SystemBadge,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { sbUploadSignaturePng } from "@/lib/data/supabase-adapter";
import {
  CALIBRATION_IDEALS,
  LOOP_CHECK_TOLERANCE_PCT,
  canExecuteLoopCheck,
  evaluateLoopCheck,
} from "@/lib/rules/engineering";
import { cn, formatDateTime } from "@/lib/utils";

function CommissioningContent() {
  const searchParams = useSearchParams();
  const initialTag = searchParams.get("tag");
  const {
    db,
    dataMode,
    isOnline,
    offlineQueue,
    isSyncingOutbox,
    syncOfflineQueueNow,
    discardOfflineItem,
    activeProject,
    activeProjectId,
    activeRole,
    activeUserName,
    setActiveRole,
    saveLoopCheck,
  } = useEdms();

  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const instruments = useMemo(
    () => db.instruments.filter((i) => i.project_id === activeProjectId),
    [db.instruments, activeProjectId]
  );

  const [selectedInstId, setSelectedInstId] = useState<string>("");

  useEffect(() => {
    if (initialTag && instruments.some((i) => i.id === initialTag)) {
      setSelectedInstId(initialTag);
    } else if (!selectedInstId || !instruments.some((i) => i.id === selectedInstId)) {
      setSelectedInstId(instruments[0]?.id ?? "");
    }
  }, [initialTag, instruments, selectedInstId]);

  const selectedInst = useMemo(
    () => instruments.find((i) => i.id === selectedInstId) ?? instruments[0],
    [instruments, selectedInstId]
  );

  const existingCheck = useMemo(
    () => db.loop_checks.find((lc) => lc.instrument_id === selectedInst?.id),
    [db.loop_checks, selectedInst]
  );

  const [form, setForm] = useState({
    chk_mechanical_mounting: false,
    chk_atex_certification: false,
    chk_continuity_megger: false,
    chk_tubing_leak_test: false,
    point_0_ma: "",
    point_25_ma: "",
    point_50_ma: "",
    point_75_ma: "",
    point_100_ma: "",
    test_equipment: "Fluke 754 Documenting Calibrator (Cert. #CAL-2026-089)",
    engineer_name: activeUserName,
    signature_url: null as string | null,
  });

  useEffect(() => {
    if (existingCheck) {
      setForm({
        chk_mechanical_mounting: existingCheck.chk_mechanical_mounting,
        chk_atex_certification: existingCheck.chk_atex_certification,
        chk_continuity_megger: existingCheck.chk_continuity_megger,
        chk_tubing_leak_test: existingCheck.chk_tubing_leak_test,
        point_0_ma: existingCheck.point_0_ma !== null ? String(existingCheck.point_0_ma) : "",
        point_25_ma: existingCheck.point_25_ma !== null ? String(existingCheck.point_25_ma) : "",
        point_50_ma: existingCheck.point_50_ma !== null ? String(existingCheck.point_50_ma) : "",
        point_75_ma: existingCheck.point_75_ma !== null ? String(existingCheck.point_75_ma) : "",
        point_100_ma: existingCheck.point_100_ma !== null ? String(existingCheck.point_100_ma) : "",
        test_equipment: existingCheck.test_equipment,
        engineer_name: existingCheck.engineer_name,
        signature_url: existingCheck.signature_url,
      });
    } else {
      setForm({
        chk_mechanical_mounting: false,
        chk_atex_certification: false,
        chk_continuity_megger: false,
        chk_tubing_leak_test: false,
        point_0_ma: "",
        point_25_ma: "",
        point_50_ma: "",
        point_75_ma: "",
        point_100_ma: "",
        test_equipment: "Fluke 754 Documenting Calibrator (Cert. #CAL-2026-089)",
        engineer_name: activeUserName,
        signature_url: null,
      });
    }
  }, [existingCheck, selectedInst, activeUserName]);

  const parsedPayload = useMemo(() => {
    const parseNum = (v: string) => {
      if (!v.trim()) return null;
      const n = Number(v);
      return Number.isNaN(n) ? null : n;
    };
    return {
      chk_mechanical_mounting: form.chk_mechanical_mounting,
      chk_atex_certification: form.chk_atex_certification,
      chk_continuity_megger: form.chk_continuity_megger,
      chk_tubing_leak_test: form.chk_tubing_leak_test,
      point_0_ma: parseNum(form.point_0_ma),
      point_25_ma: parseNum(form.point_25_ma),
      point_50_ma: parseNum(form.point_50_ma),
      point_75_ma: parseNum(form.point_75_ma),
      point_100_ma: parseNum(form.point_100_ma),
      test_equipment: form.test_equipment,
      engineer_name: form.engineer_name,
      signature_url: form.signature_url,
    };
  }, [form]);

  const evaluation = useMemo(() => evaluateLoopCheck(parsedPayload), [parsedPayload]);
  const allowed = canExecuteLoopCheck(activeRole);

  const handleSave = async (certify: boolean) => {
    if (!selectedInst) return;
    setSaving(true);
    try {
      let signatureToSave = parsedPayload.signature_url;
      const currentlyOnline = typeof navigator === "undefined" ? true : navigator.onLine;
      if (
        dataMode === "supabase" &&
        currentlyOnline &&
        signatureToSave &&
        signatureToSave.startsWith("data:image/png;base64,")
      ) {
        const up = await sbUploadSignaturePng(activeProjectId, selectedInst.id, signatureToSave);
        if (!up.ok) {
          setFeedback({
            ok: false,
            message: up.error || "No se pudo subir la firma PNG a Supabase Storage.",
          });
          return;
        }
        signatureToSave = up.storageUri ?? signatureToSave;
        setForm((prev) => ({ ...prev, signature_url: signatureToSave }));
      }

      const res = saveLoopCheck(
        selectedInst.id,
        { ...parsedPayload, signature_url: signatureToSave },
        certify
      );
      setFeedback(res);
    } finally {
      setSaving(false);
    }
  };

  const fillIdealDemo = () => {
    setForm((prev) => ({
      ...prev,
      chk_mechanical_mounting: true,
      chk_atex_certification: true,
      chk_continuity_megger: true,
      chk_tubing_leak_test: true,
      point_0_ma: "4.010",
      point_25_ma: "8.015",
      point_50_ma: "11.990",
      point_75_ma: "16.020",
      point_100_ma: "19.985",
    }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Comisionamiento en Campo — Protocolo Loop Check
            </h1>
            <Badge
              className={
                isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }
            >
              {isOnline ? <Wifi className="mr-1 h-3 w-3" /> : <WifiOff className="mr-1 h-3 w-3" />}
              {isOnline ? "Sincronización Local Activa" : "Modo Offline Campo"}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            Inspección previa, calibración de 5 puntos (4–20 mA) con tolerancia estricta{" "}
            <strong className="font-mono">±{LOOP_CHECK_TOLERANCE_PCT}%</strong>, firma digital y promoción a{" "}
            <span className="font-mono text-xs font-semibold">As-Built</span>.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir Protocolo PDF
          </Button>
        </div>
      </div>

      {/* RBAC Hint Banner for quick field role switch */}
      {!allowed && (
        <div className="no-print flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <div className="font-semibold">
                Tu rol actual ({activeRole}) es solo lectura en Comisionamiento.
              </div>
              <p className="text-xs text-amber-900">
                Según la matriz RBAC EPC, solo Técnico de Campo (`commissioning`), Aprobador o Admin ejecutan y firman Loop Checks.
              </p>
            </div>
          </div>
          {dataMode === "local" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveRole("commissioning")}
            >
              Cambiar a Técnico de Campo
            </Button>
          )}
        </div>
      )}

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Tag Selector & Status Summary */}
      {selectedInst && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left 2 Columns: Protocol Form */}
          <div className="space-y-5 lg:col-span-2">
            <Card>
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Instrumento a Comisionar ({activeProject.code})
                  </label>
                  <Select
                    value={selectedInst.id}
                    onChange={(e) => setSelectedInstId(e.target.value)}
                    className="w-full font-mono sm:w-80"
                  >
                    {instruments.map((inst) => {
                      const lc = db.loop_checks.find((x) => x.instrument_id === inst.id);
                      const statusMark = lc?.is_certified ? "✓ As-Built" : lc ? "• En progreso" : "○ Pendiente";
                      return (
                        <option key={inst.id} value={inst.id}>
                          {inst.tag} [{inst.system}] — {statusMark}
                        </option>
                      );
                    })}
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SystemBadge system={selectedInst.system} />
                  <RevisionBadge revision={selectedInst.revision} />
                  {existingCheck?.is_certified && (
                    <Badge className="border-emerald-300 bg-emerald-100 font-semibold text-emerald-900">
                      <Award className="mr-1 h-3.5 w-3.5" /> CERTIFICADO
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 1. Pre-Checks */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      1. Inspecciones Previas de Montaje y Seguridad
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selectedInst.tag} · {selectedInst.service} ({selectedInst.calibrated_range})
                    </p>
                  </div>
                  {allowed && (
                    <Button size="sm" variant="ghost" onClick={fillIdealDemo}>
                      Autocompletar Prueba OK
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    key: "chk_mechanical_mounting" as const,
                    title: "Montaje Mecánico y Orientación",
                    sub: "Soportes, placa de tag y acceso verificados",
                  },
                  {
                    key: "chk_atex_certification" as const,
                    title: "Certificación Ex / ATEX y Prensaestopas",
                    sub: selectedInst.hazardous_area,
                  },
                  {
                    key: "chk_continuity_megger" as const,
                    title: "Continuidad, Polaridad y Megger",
                    sub: "Aislamiento > 50 MΩ y pantalla aterrizada en un extremo",
                  },
                  {
                    key: "chk_tubing_leak_test" as const,
                    title: "Prueba de Hermeticidad / Tubing",
                    sub: "Manifold y conexiones sin fugas a presión de prueba",
                  },
                ].map((item) => {
                  const checked = form[item.key];
                  return (
                    <label
                      key={item.key}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3.5 transition-colors cursor-pointer",
                        checked
                          ? "border-emerald-300 bg-emerald-50/50"
                          : "border-slate-200 bg-white hover:bg-slate-50",
                        !allowed && "opacity-75 cursor-not-allowed"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!allowed}
                        onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                        className="mt-0.5 h-5 w-5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                        <div className="text-xs text-slate-500">{item.sub}</div>
                      </div>
                    </label>
                  );
                })}
              </CardContent>
            </Card>

            {/* 2. 5-Point Calibration Table */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      2. Calibración de 5 Puntos (Señal 4–20 mA / Span 16 mA)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Cálculo automático: % Error = |Medido − Ideal| / 16 mA × 100. Tolerancia máxima: ±{LOOP_CHECK_TOLERANCE_PCT}%.
                    </p>
                  </div>
                  {evaluation.maxErrorPct !== null && (
                    <Badge
                      className={cn(
                        "font-mono text-xs font-bold",
                        evaluation.maxErrorPct <= LOOP_CHECK_TOLERANCE_PCT
                          ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                          : "border-red-300 bg-red-100 text-red-900"
                      )}
                    >
                      Error Máx: {evaluation.maxErrorPct.toFixed(2)}%{" "}
                      {evaluation.maxErrorPct <= LOOP_CHECK_TOLERANCE_PCT ? "✓ PASA" : "✗ FALLA"}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                        <th className="px-4 py-2.5">Punto</th>
                        <th className="px-4 py-2.5">Valor Proceso</th>
                        <th className="px-4 py-2.5">Ideal (mA)</th>
                        <th className="px-4 py-2.5">Lectura Campo (mA)</th>
                        <th className="px-4 py-2.5 text-right">% Error</th>
                        <th className="px-4 py-2.5 text-center">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {CALIBRATION_IDEALS.map((pt, idx) => {
                        const evalPt = evaluation.points[idx];
                        const engVal = (
                          selectedInst.lrv +
                          ((selectedInst.urv - selectedInst.lrv) * pt.pct) / 100
                        ).toFixed(1);
                        return (
                          <tr key={pt.key}>
                            <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                              {pt.pct}%
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                              {engVal} {selectedInst.eng_unit}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-700">
                              {pt.idealMa.toFixed(3)} mA
                            </td>
                            <td className="px-4 py-2.5">
                              <Input
                                type="number"
                                step="0.001"
                                value={form[pt.key]}
                                disabled={!allowed}
                                onChange={(e) => setForm({ ...form, [pt.key]: e.target.value })}
                                placeholder={pt.idealMa.toFixed(3)}
                                className="h-9 w-32 font-mono"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-xs font-bold">
                              {evalPt.errorPct !== null ? `${evalPt.errorPct.toFixed(2)}%` : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {evalPt.withinTolerance === null ? (
                                <span className="text-xs text-slate-400">Pendiente</span>
                              ) : evalPt.withinTolerance ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3" /> OK
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                                  <AlertTriangle className="h-3 w-3" /> &gt; 0.5%
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {/* 3. Equipment & Digital Signature */}
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-900">
                  3. Equipo Patrón y Firma Digital de Certificación
                </h2>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Equipo Patrón (con Certificado Vigente)
                    </label>
                    <Input
                      value={form.test_equipment}
                      disabled={!allowed}
                      onChange={(e) => setForm({ ...form, test_equipment: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Técnico / Ingeniero Responsable
                    </label>
                    <Input
                      value={form.engineer_name}
                      disabled={!allowed}
                      onChange={(e) => setForm({ ...form, engineer_name: e.target.value })}
                    />
                  </div>
                </div>

                <SignaturePad
                  value={form.signature_url}
                  disabled={!allowed}
                  onChange={(url) => setForm({ ...form, signature_url: url })}
                />

                {existingCheck?.certified_at && (
                  <p className="text-xs text-emerald-700">
                    Certificado el {formatDateTime(existingCheck.certified_at)} por{" "}
                    <strong>{existingCheck.engineer_name}</strong>.
                  </p>
                )}

                <div className="no-print flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={!allowed || saving}
                    onClick={() => void handleSave(false)}
                  >
                    <Save className="h-4 w-4" />{" "}
                    {saving ? "Guardando..." : dataMode === "supabase" ? "Guardar Borrador en Nube" : "Guardar Borrador Local"}
                  </Button>
                  <Button
                    variant="success"
                    size="lg"
                    disabled={!allowed || !evaluation.canCertify || saving}
                    onClick={() => void handleSave(true)}
                  >
                    <ClipboardCheck className="h-4 w-4" />{" "}
                    {saving ? "Certificando..." : "Certificar y Promover a As-Built"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Live Validation Summary, Offline Outbox & All Loops Status */}
          <div className="space-y-5">
            {offlineQueue.length > 0 && (
              <Card className="border-amber-300 bg-amber-50/40">
                <CardHeader className="border-amber-200">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                      <CloudOff className="h-4 w-4 text-amber-700" />
                      Cola Offline ({offlineQueue.length})
                    </h2>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!isOnline || isSyncingOutbox}
                      onClick={async () => {
                        const r = await syncOfflineQueueNow();
                        setFeedback({
                          ok: r.failed === 0,
                          message:
                            r.failed === 0
                              ? `${r.synced} protocolo(s) sincronizados con Supabase.`
                              : `${r.synced} sincronizado(s), ${r.failed} con error.`,
                        });
                      }}
                    >
                      <RefreshCw className={cn("h-3 w-3", isSyncingOutbox && "animate-spin")} />
                      Sincronizar
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {offlineQueue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-white p-2.5"
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-900">
                          {item.instrumentTag}{" "}
                          <span className="font-sans text-[11px] font-normal text-amber-800">
                            ({item.type === "loop_check_certify" ? "Certificar As-Built" : "Borrador"})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Guardado: {formatDateTime(item.createdAt)}
                        </div>
                        {item.lastError && (
                          <div className="mt-1 text-[11px] text-red-700">{item.lastError}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void discardOfflineItem(item.id)}
                        title="Descartar de cola offline"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-900">
                  Verificación de Cierre As-Built
                </h2>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {evaluation.canCertify ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4" /> Listo para Certificar As-Built
                    </div>
                    <p className="mt-1">
                      Todas las inspecciones previas, 5 puntos de calibración (error{" "}
                      {evaluation.maxErrorPct}%) y firma digital están conformes.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
                    <div className="font-bold">Requisitos pendientes:</div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4">
                      {evaluation.blockingReasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-900">
                  Estado de Lazos del Proyecto ({instruments.length})
                </h2>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {instruments.map((inst) => {
                  const lc = db.loop_checks.find((x) => x.instrument_id === inst.id);
                  const active = inst.id === selectedInst.id;
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => setSelectedInstId(inst.id)}
                      className={cn(
                        "flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition-colors cursor-pointer",
                        active ? "bg-blue-50/70" : "hover:bg-slate-50"
                      )}
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-900">{inst.tag}</div>
                        <div className="text-[11px] text-slate-500">{inst.system} · {inst.revision}</div>
                      </div>
                      {lc?.is_certified ? (
                        <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                          Cert. {lc.max_error_pct}%
                        </Badge>
                      ) : lc?.max_error_pct != null && lc.max_error_pct > LOOP_CHECK_TOLERANCE_PCT ? (
                        <Badge className="border-red-200 bg-red-50 text-red-800">
                          Err {lc.max_error_pct}%
                        </Badge>
                      ) : lc ? (
                        <Badge className="border-amber-200 bg-amber-50 text-amber-800">
                          En curso
                        </Badge>
                      ) : (
                        <span className="text-[11px] text-slate-400">Sin iniciar</span>
                      )}
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CommissioningPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Cargando Comisionamiento...</div>}>
      <CommissioningContent />
    </Suspense>
  );
}
