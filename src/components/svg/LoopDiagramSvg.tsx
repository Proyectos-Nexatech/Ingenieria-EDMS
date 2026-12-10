"use client";

import React from "react";
import type { Cable, Instrument, JunctionBox, LoopWiring } from "@/lib/types/edms";

interface LoopDiagramSvgProps {
  svgRef?: React.RefObject<SVGSVGElement | null>;
  projectCode: string;
  instrument: Instrument;
  wiring?: LoopWiring;
  fieldCable?: Cable;
  multicoreCable?: Cable;
  junctionBox?: JunctionBox;
}

export function LoopDiagramSvg({
  svgRef,
  projectCode,
  instrument,
  wiring,
  fieldCable,
  multicoreCable,
  junctionBox,
}: LoopDiagramSvgProps) {
  const isSis = instrument.system === "SIS";
  const isFg = instrument.system === "F&G";
  const accent = isSis ? "#dc2626" : isFg ? "#ea580c" : "#1d4ed8";
  const accentLight = isSis ? "#fef2f2" : isFg ? "#fff7ed" : "#eff6ff";

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-2">
      <svg
        ref={svgRef}
        viewBox="0 0 1040 430"
        className="h-auto min-w-[760px] w-full"
        role="img"
        aria-label={`Diagrama de Lazo ISA-5.4 para ${instrument.tag}`}
      >
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={accent} />
          </marker>
        </defs>

        {/* Outer Border */}
        <rect x="8" y="8" width="1024" height="414" rx="6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />

        {/* 4 ISA-5.4 Zone Columns */}
        {[
          { x: 16, w: 230, title: "1. ÁREA DE CAMPO (PROCESO)", sub: instrument.hazardous_area },
          { x: 256, w: 230, title: "2. CAJA DE EMPALME (JB)", sub: junctionBox?.location || "Sin JB asignada" },
          { x: 496, w: 250, title: "3. MARSHALLING / BARRERA EX", sub: wiring?.marshalling_cabinet || "Por definir" },
          { x: 756, w: 268, title: "4. SALA DE CONTROL (DCS / SIS)", sub: wiring?.controller_cabinet || "Por definir" },
        ].map((zone, idx) => (
          <g key={idx}>
            <rect
              x={zone.x}
              y="18"
              width={zone.w}
              height="324"
              fill={idx === 0 ? "#f8fafc" : "#ffffff"}
              stroke="#cbd5e1"
              strokeDasharray={idx === 0 ? "5 3" : undefined}
              strokeWidth="1"
            />
            <rect x={zone.x} y="18" width={zone.w} height="42" fill="#0f172a" />
            <text
              x={zone.x + zone.w / 2}
              y="35"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              {zone.title}
            </text>
            <text
              x={zone.x + zone.w / 2}
              y="51"
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize="9.5"
            >
              {zone.sub.length > 34 ? `${zone.sub.slice(0, 33)}…` : zone.sub}
            </text>
          </g>
        ))}

        {/* Zone 1: ISA-5.1 Instrument Bubble */}
        <circle cx="130" cy="175" r="46" fill={accentLight} stroke={accent} strokeWidth="2.5" />
        <line x1="84" y1="175" x2="176" y2="175" stroke={accent} strokeWidth="1.5" />
        <text x="130" y="167" textAnchor="middle" fill="#0f172a" fontSize="14" fontWeight="800" fontFamily="monospace">
          {instrument.tag.split("-")[0]}
        </text>
        <text x="130" y="193" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" fontFamily="monospace">
          {instrument.tag.split("-").slice(1).join("-") || "101"}
        </text>
        <text x="130" y="242" textAnchor="middle" fill="#334155" fontSize="10.5" fontWeight="600">
          {instrument.calibrated_range}
        </text>
        <text x="130" y="258" textAnchor="middle" fill="#64748b" fontSize="9.5">
          {instrument.signal_protocol}
        </text>
        <text x="130" y="276" textAnchor="middle" fill="#475569" fontSize="9.5" fontFamily="monospace">
          P&amp;ID: {instrument.pid_ref}
        </text>
        <rect x="68" y="290" width="124" height="22" rx="4" fill={accent} />
        <text x="130" y="305" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="700" fontFamily="monospace">
          {instrument.system} · {instrument.sil_level}
        </text>

        {/* Field Cable Line (Zone 1 -> Zone 2) */}
        <line x1="176" y1="165" x2="310" y2="165" stroke={accent} strokeWidth="2" markerEnd="url(#arrow)" />
        <line x1="176" y1="185" x2="310" y2="185" stroke="#475569" strokeWidth="1.5" />
        <line x1="176" y1="202" x2="310" y2="202" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="4 3" />
        <text x="243" y="142" textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="700" fontFamily="monospace">
          {fieldCable?.cable_tag || "SIN CABLE"}
        </text>
        <text x="243" y="155" textAnchor="middle" fill="#64748b" fontSize="9">
          {fieldCable ? `${fieldCable.estimated_length_m} m` : "—"}
        </text>

        {/* Zone 2: Junction Box Terminal Strip */}
        <rect x="312" y="130" width="124" height="106" rx="6" fill={accentLight} stroke={accent} strokeWidth="1.8" />
        <text x="374" y="150" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700" fontFamily="monospace">
          {junctionBox?.jb_tag || "SIN JB"}
        </text>
        <line x1="322" y1="158" x2="426" y2="158" stroke="#cbd5e1" />
        <text x="374" y="176" textAnchor="middle" fill="#334155" fontSize="9.5" fontFamily="monospace">
          + : Borna (+)
        </text>
        <text x="374" y="193" textAnchor="middle" fill="#334155" fontSize="9.5" fontFamily="monospace">
          - : Borna (-)
        </text>
        <text x="374" y="210" textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="monospace">
          SH: Pantalla
        </text>
        <text x="374" y="256" textAnchor="middle" fill="#0f172a" fontSize="9.5" fontWeight="600" fontFamily="monospace">
          {wiring?.jb_terminals || "TB: Por asignar"}
        </text>
        <text x="374" y="274" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700">
          SISTEMA JB: {junctionBox?.system || "N/A"}
        </text>

        {/* Multicore Cable Line (Zone 2 -> Zone 3) */}
        <line x1="436" y1="165" x2="546" y2="165" stroke={accent} strokeWidth="2" markerEnd="url(#arrow)" />
        <line x1="436" y1="185" x2="546" y2="185" stroke="#475569" strokeWidth="1.5" />
        <line x1="436" y1="202" x2="546" y2="202" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="4 3" />
        <text x="491" y="142" textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="700" fontFamily="monospace">
          {multicoreCable?.cable_tag || "MULTIPAR"}
        </text>
        <text x="491" y="155" textAnchor="middle" fill="#64748b" fontSize="9">
          {multicoreCable ? `${multicoreCable.estimated_length_m} m` : "—"}
        </text>

        {/* Zone 3: Marshalling & Galvanic Barrier */}
        <rect x="548" y="128" width="150" height="112" rx="6" fill="#f8fafc" stroke="#334155" strokeWidth="1.8" />
        <text x="623" y="149" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700" fontFamily="monospace">
          {wiring?.marshalling_cabinet || "MC-01"}
        </text>
        <line x1="558" y1="158" x2="688" y2="158" stroke="#cbd5e1" />
        <text x="623" y="176" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700">
          BARRERA / AISLADOR
        </text>
        <text x="623" y="196" textAnchor="middle" fill="#334155" fontSize="9">
          {(wiring?.barrier_model || "Aislador Galvánico Ex ia").slice(0, 26)}
        </text>
        <text x="623" y="212" textAnchor="middle" fill="#64748b" fontSize="8.5">
          {(wiring?.barrier_model || "").slice(26, 52)}
        </text>
        <text x="623" y="260" textAnchor="middle" fill="#475569" fontSize="9.5">
          Alimentación 24 VDC Lazo
        </text>

        {/* Cross-wiring (Zone 3 -> Zone 4) */}
        <line x1="698" y1="175" x2="794" y2="175" stroke={accent} strokeWidth="2.2" markerEnd="url(#arrow)" />
        <text x="746" y="165" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
          4–20mA / DI-DO
        </text>

        {/* Zone 4: Controller I/O Card + PLC Tag */}
        <rect x="796" y="118" width="194" height="132" rx="6" fill={accentLight} stroke={accent} strokeWidth="2" />
        <text x="893" y="140" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700" fontFamily="monospace">
          {wiring?.controller_cabinet || "CP-DCS-01"}
        </text>
        <line x1="806" y1="149" x2="980" y2="149" stroke="#cbd5e1" />
        <text x="893" y="170" textAnchor="middle" fill="#334155" fontSize="10" fontWeight="600">
          Tarjeta / Canal I/O:
        </text>
        <text x="893" y="187" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700" fontFamily="monospace">
          {wiring?.io_card_channel || "Por asignar"}
        </text>
        <rect x="822" y="202" width="142" height="32" rx="4" fill="#0f172a" />
        <text x="893" y="216" textAnchor="middle" fill="#94a3b8" fontSize="8.5">
          DIRECCIÓN PLC (TIA PORTAL)
        </text>
        <text x="893" y="229" textAnchor="middle" fill="#38bdf8" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          {wiring?.plc_tag_address || "UNASSIGNED"}
        </text>

        {/* ISA-5.4 Title Block Footer */}
        <rect x="16" y="352" width="1008" height="60" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
        <line x1="250" y1="352" x2="250" y2="412" stroke="#cbd5e1" />
        <line x1="690" y1="352" x2="690" y2="412" stroke="#cbd5e1" />
        <line x1="870" y1="352" x2="870" y2="412" stroke="#cbd5e1" />

        <text x="28" y="372" fill="#64748b" fontSize="9" fontWeight="700">PROYECTO EPC</text>
        <text x="28" y="392" fill="#0f172a" fontSize="12" fontWeight="700" fontFamily="monospace">{projectCode}</text>

        <text x="264" y="372" fill="#64748b" fontSize="9" fontWeight="700">DIAGRAMA DE LAZO (NORMA ISA-5.4)</text>
        <text x="264" y="392" fill="#0f172a" fontSize="11.5" fontWeight="700">
          {instrument.tag} — {instrument.service.slice(0, 48)}
        </text>

        <text x="704" y="372" fill="#64748b" fontSize="9" fontWeight="700">REVISIÓN / FASE</text>
        <text x="704" y="392" fill="#0f172a" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          {instrument.revision} ({instrument.phase})
        </text>

        <text x="884" y="372" fill="#64748b" fontSize="9" fontWeight="700">SISTEMA</text>
        <text x="884" y="392" fill={accent} fontSize="13" fontWeight="800" fontFamily="monospace">
          {instrument.system}
        </text>
      </svg>
    </div>
  );
}
