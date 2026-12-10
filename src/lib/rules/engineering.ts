import type {
  CeAction,
  ControlSystem,
  DocRevision,
  DocStatus,
  Instrument,
  JunctionBox,
  LoopCheck,
  ProjectRole,
} from "@/lib/types/edms";

export const ROLE_METADATA: Record<
  ProjectRole,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  admin: {
    label: "Administrador EPC",
    shortLabel: "Admin",
    description: "Control total de proyectos, equipo RBAC, aprobaciones AFC y comisionamiento.",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
  },
  engineer: {
    label: "Ingeniero de Diseño",
    shortLabel: "Ingeniero",
    description: "Crea y edita MDR, Tags, Datasheets, Lazos y C&E solo en Rev. A y Rev. B IFA. Bloqueado en AFC.",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
  },
  approver: {
    label: "Líder / Cliente Aprobador",
    shortLabel: "Aprobador",
    description: "Revisa y promueve documentos/tags a Rev. 0 AFC y autoriza cambios en AFC/As-Built.",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  commissioning: {
    label: "Técnico de Comisionamiento",
    shortLabel: "Campo",
    description: "Ejecuta Loop Checks en campo (tolerancia ±0.5%), firma digitalmente y certifica As-Built.",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  viewer: {
    label: "Lector / Auditor",
    shortLabel: "Lector",
    description: "Consulta y exporta entregables, diagramas y trazabilidad sin permisos de escritura.",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export const CE_ACTION_META: Record<CeAction, { label: string; colorClass: string }> = {
  X: { label: "Disparo / Cierre ESD", colorClass: "bg-red-600 text-white border-red-700" },
  A: { label: "Alarma en Sala", colorClass: "bg-amber-500 text-slate-950 border-amber-600" },
  O: { label: "Apertura Segura (BDV)", colorClass: "bg-sky-600 text-white border-sky-700" },
  S: { label: "Paro de Motor / Bomba", colorClass: "bg-purple-600 text-white border-purple-700" },
};

export function canCreateEngineering(role: ProjectRole): boolean {
  return role === "admin" || role === "approver" || role === "engineer";
}

export function canEditRevision(role: ProjectRole, revision: DocRevision): boolean {
  if (role === "admin" || role === "approver") return true;
  if (role === "engineer") {
    return revision === "Rev. A" || revision === "Rev. B IFA";
  }
  return false;
}

export function canPromoteToAfc(role: ProjectRole): boolean {
  return role === "admin" || role === "approver";
}

export function canExecuteLoopCheck(role: ProjectRole): boolean {
  return role === "admin" || role === "approver" || role === "commissioning";
}

export function canEditCauseEffect(role: ProjectRole): boolean {
  return role === "admin" || role === "approver" || role === "engineer";
}

export function canDeleteRecords(role: ProjectRole): boolean {
  return role === "admin" || role === "approver";
}

export function getNextRevision(current: DocRevision): DocRevision | null {
  switch (current) {
    case "Rev. A":
      return "Rev. B IFA";
    case "Rev. B IFA":
      return "Rev. 0 AFC";
    case "Rev. 0 AFC":
      return "As-Built";
    case "As-Built":
      return null;
  }
}

export function getDefaultStatusForRevision(rev: DocRevision): DocStatus {
  switch (rev) {
    case "Rev. A":
      return "En Revisión";
    case "Rev. B IFA":
      return "Emitido IFR";
    case "Rev. 0 AFC":
      return "Aprobado AFC";
    case "As-Built":
      return "As-Built";
  }
}

export function getRevisionProgressPct(rev: DocRevision): number {
  switch (rev) {
    case "Rev. A":
      return 35;
    case "Rev. B IFA":
      return 65;
    case "Rev. 0 AFC":
      return 90;
    case "As-Built":
      return 100;
  }
}

/**
 * Validación IEC 61511 de segregación física BPCS vs SIS.
 */
export function validateBpcsSisSegregation(
  instrumentSystem: ControlSystem,
  junctionBoxSystem?: ControlSystem | null
): { valid: boolean; message?: string } {
  if (!junctionBoxSystem) return { valid: true };

  if (
    (instrumentSystem === "SIS" && junctionBoxSystem !== "SIS") ||
    (instrumentSystem !== "SIS" && junctionBoxSystem === "SIS")
  ) {
    return {
      valid: false,
      message: `Violación IEC 61511: Instrumento ${instrumentSystem} no puede conectarse a Junction Box ${junctionBoxSystem}. Se requiere segregación física estricta BPCS vs SIS.`,
    };
  }
  return { valid: true };
}

export interface CalibrationPointResult {
  pct: number;
  idealMa: number;
  measuredMa: number | null;
  errorPct: number | null;
  withinTolerance: boolean | null;
}

export const CALIBRATION_IDEALS = [
  { key: "point_0_ma" as const, pct: 0, idealMa: 4.0 },
  { key: "point_25_ma" as const, pct: 25, idealMa: 8.0 },
  { key: "point_50_ma" as const, pct: 50, idealMa: 12.0 },
  { key: "point_75_ma" as const, pct: 75, idealMa: 16.0 },
  { key: "point_100_ma" as const, pct: 100, idealMa: 20.0 },
];

export const LOOP_CHECK_TOLERANCE_PCT = 0.5;

export function evaluateLoopCheck(check: Partial<LoopCheck>): {
  points: CalibrationPointResult[];
  maxErrorPct: number | null;
  allPointsEntered: boolean;
  allPreChecksDone: boolean;
  withinTolerance: boolean;
  canCertify: boolean;
  blockingReasons: string[];
} {
  const points: CalibrationPointResult[] = CALIBRATION_IDEALS.map(({ key, pct, idealMa }) => {
    const val = check[key];
    const measuredMa = typeof val === "number" && !Number.isNaN(val) ? val : null;
    if (measuredMa === null) {
      return { pct, idealMa, measuredMa: null, errorPct: null, withinTolerance: null };
    }
    const err = Number(((Math.abs(measuredMa - idealMa) / 16.0) * 100).toFixed(3));
    return {
      pct,
      idealMa,
      measuredMa,
      errorPct: err,
      withinTolerance: err <= LOOP_CHECK_TOLERANCE_PCT,
    };
  });

  const entered = points.filter((p) => p.errorPct !== null);
  const allPointsEntered = entered.length === 5;
  const maxErrorPct =
    entered.length > 0
      ? Number(Math.max(...entered.map((p) => p.errorPct as number)).toFixed(2))
      : null;

  const allPreChecksDone = Boolean(
    check.chk_mechanical_mounting &&
      check.chk_atex_certification &&
      check.chk_continuity_megger &&
      check.chk_tubing_leak_test
  );

  const withinTolerance =
    allPointsEntered && maxErrorPct !== null && maxErrorPct <= LOOP_CHECK_TOLERANCE_PCT;

  const blockingReasons: string[] = [];
  if (!allPreChecksDone) blockingReasons.push("Completar las 4 inspecciones previas.");
  if (!allPointsEntered) blockingReasons.push("Registrar los 5 puntos de calibración (0%–100%).");
  if (allPointsEntered && !withinTolerance) {
    blockingReasons.push(
      `Error máximo (${maxErrorPct}%) supera la tolerancia permitida (±${LOOP_CHECK_TOLERANCE_PCT}%).`
    );
  }
  if (!check.test_equipment?.trim()) blockingReasons.push("Indicar equipo patrón con certificado.");
  if (!check.engineer_name?.trim()) blockingReasons.push("Indicar nombre del ingeniero/técnico.");
  if (!check.signature_url) blockingReasons.push("Capturar firma digital en el pad.");

  return {
    points,
    maxErrorPct,
    allPointsEntered,
    allPreChecksDone,
    withinTolerance,
    canCertify: blockingReasons.length === 0,
    blockingReasons,
  };
}

export function detectSegregationViolations(
  instruments: Instrument[],
  junctionBoxes: JunctionBox[],
  wirings: { instrument_id: string; junction_box_id: string | null }[]
): { instrument: Instrument; junctionBox: JunctionBox; message: string }[] {
  const instMap = new Map(instruments.map((i) => [i.id, i]));
  const jbMap = new Map(junctionBoxes.map((j) => [j.id, j]));
  const issues: { instrument: Instrument; junctionBox: JunctionBox; message: string }[] = [];

  for (const w of wirings) {
    if (!w.junction_box_id) continue;
    const inst = instMap.get(w.instrument_id);
    const jb = jbMap.get(w.junction_box_id);
    if (!inst || !jb) continue;
    const res = validateBpcsSisSegregation(inst.system, jb.system);
    if (!res.valid && res.message) {
      issues.push({ instrument: inst, junctionBox: jb, message: res.message });
    }
  }
  return issues;
}
