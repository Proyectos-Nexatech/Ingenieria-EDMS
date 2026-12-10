"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui/primitives";
import type { ParsedImportRow } from "@/lib/import/importers";
import { cn } from "@/lib/utils";

interface BulkImportModalProps<T> {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  templateLabel: string;
  onDownloadTemplate: () => void;
  onParseFile: (file: File) => Promise<ParsedImportRow<T>[]>;
  onConfirmImport: (items: T[]) => void;
}

export function BulkImportModal<T>({
  open,
  onClose,
  title,
  description,
  templateLabel,
  onDownloadTemplate,
  onParseFile,
  onConfirmImport,
}: BulkImportModalProps<T>) {
  const [rows, setRows] = useState<ParsedImportRow<T>[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const valid = rows.filter((r) => r.status === "valid");
    const duplicates = rows.filter((r) => r.status === "duplicate");
    const errors = rows.filter((r) => r.status === "error");
    return { valid, duplicates, errors };
  }, [rows]);

  const handleClose = () => {
    setRows([]);
    setFileName("");
    setParseError(null);
    onClose();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParsing(true);
    setFileName(file.name);
    try {
      const parsed = await onParseFile(file);
      if (parsed.length === 0) {
        setParseError("El archivo no contiene filas de datos válidas en la primera hoja.");
      }
      setRows(parsed);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "No se pudo leer el archivo Excel/CSV."
      );
      setRows([]);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = () => {
    const validItems = stats.valid
      .map((r) => r.data)
      .filter((d): d is T => Boolean(d));
    if (validItems.length === 0) return;
    onConfirmImport(validItems);
    handleClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      description={description}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Step 1: Template & Upload */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Paso 1: Usa la plantilla oficial o sube tu archivo Excel/CSV
            </div>
            <p className="text-xs text-slate-500">
              Formatos aceptados: <span className="font-mono">.xlsx, .xls, .csv</span>. Los códigos repetidos se omiten automáticamente.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onDownloadTemplate}>
            <Download className="h-3.5 w-3.5" /> {templateLabel}
          </Button>
        </div>

        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/30 cursor-pointer">
          <Upload className="h-6 w-6 text-blue-700" />
          <div className="text-sm font-medium text-slate-800">
            {parsing
              ? "Analizando archivo..."
              : fileName
                ? `Archivo cargado: ${fileName}`
                : "Haz clic aquí para seleccionar tu archivo Excel o CSV"}
          </div>
          <span className="text-xs text-slate-500">
            Validación previa en navegador antes de guardar en base de datos
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleFile(e)}
            className="hidden"
          />
        </label>

        {parseError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
            {parseError}
          </div>
        )}

        {/* Step 2: Preview & Validation Stats */}
        {rows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge className="border-emerald-200 bg-emerald-50 font-semibold text-emerald-800">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> {stats.valid.length} Válidos
              </Badge>
              <Badge className="border-amber-200 bg-amber-50 font-semibold text-amber-800">
                <AlertTriangle className="mr-1 h-3.5 w-3.5" /> {stats.duplicates.length} Duplicados (omitidos)
              </Badge>
              {stats.errors.length > 0 && (
                <Badge className="border-red-200 bg-red-50 font-semibold text-red-800">
                  {stats.errors.length} Con error
                </Badge>
              )}
            </div>

            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Fila</th>
                    <th className="px-3 py-2">Código / Tag</th>
                    <th className="px-3 py-2">Detalle</th>
                    <th className="px-3 py-2">Validación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rows.map((r) => (
                    <tr key={`${r.rowNumber}-${r.keyLabel}`}>
                      <td className="px-3 py-2 font-mono text-slate-400">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-mono font-bold text-slate-900">
                        {r.keyLabel}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{r.summary}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex rounded px-2 py-0.5 text-[11px] font-medium",
                            r.status === "valid"
                              ? "bg-emerald-50 text-emerald-800"
                              : r.status === "duplicate"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-red-50 text-red-800"
                          )}
                        >
                          {r.status === "valid" ? "Listo para importar" : r.reason}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button variant="outline" onClick={handleClose}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={stats.valid.length === 0}>
            Importar {stats.valid.length} registro(s) válido(s)
          </Button>
        </div>
      </div>
    </Modal>
  );
}
