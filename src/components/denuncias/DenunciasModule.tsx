import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Filter,
  Eye,
  Edit3,
  Trash2,
  Download,
  Scale,
  FileText,
  ShieldAlert,
  X,
  UserCheck,
  UserX,
  RotateCcw,
  BarChart3,
  FileSpreadsheet
} from 'lucide-react';
import {
  DenunciaRegistro,
  DynamicCatalog,
  InstitutionalConfig,
  SisPolDelegacion
} from '../../types/sgp';
import { db, sgpManager } from '../../db/dexieDb';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { DenunciaFormModal } from './DenunciaFormModal';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import {
  generateDenunciasReportDoc,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import { TablePagination } from '../common/TablePagination';
import { TableColumnManager, SortableHeader } from '../common/TableColumnManager';
import {
  TableColumnDef,
  useTablePreferences,
  parseDdmmyyyyTimestamp,
  compareStringsNatural,
  paginateList
} from '../../hooks/useTablePreferences';

const DENUNCIA_COLUMNS: TableColumnDef[] = [
  { id: 'fecha', label: 'Fecha', sortable: true, defaultVisible: true },
  { id: 'tipoDiligencia', label: 'Tipo de Diligencia', sortable: true, defaultVisible: true },
  { id: 'nroActuacion', label: 'N° / Año / Letras', sortable: true, defaultVisible: true },
  { id: 'delitos', label: 'Delitos', sortable: true, defaultVisible: true },
  { id: 'caratula', label: 'Carátula', sortable: true, defaultVisible: true },
  { id: 'juzgado', label: 'Juzgado', sortable: true, defaultVisible: true },
  { id: 'denunciante', label: 'Denunciante', sortable: true, defaultVisible: true },
  { id: 'denunciados', label: 'Denunciado(s)', sortable: true, defaultVisible: true },
  { id: 'resumen', label: 'Resumen', sortable: true, defaultVisible: true },
  { id: 'contenidoDenuncia', label: 'Contenido / Relato', sortable: false, defaultVisible: false }
];

interface DenunciasModuleProps {
  denuncias: DenunciaRegistro[];
  catalogs: DynamicCatalog[];
  delegaciones: SisPolDelegacion[];
  activeDelegacionId: number;
  institutionalConfig: InstitutionalConfig;
  perms: {
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canExport: boolean;
  };
}

type TipoTab = 'TODOS' | 'Sumario de Prevención' | 'Expediente Judicial';

export const DenunciasModule: React.FC<DenunciasModuleProps> = ({
  denuncias,
  catalogs,
  delegaciones,
  activeDelegacionId,
  institutionalConfig,
  perms
}) => {
  const [tipoTab, setTipoTab] = useState<TipoTab>('TODOS');
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showCharts, setShowCharts] = useState(true);
  const [delitoFilter, setDelitoFilter] = useState('TODOS');
  const [juzgadoFilter, setJuzgadoFilter] = useState('TODOS');
  const [anioFilter, setAnioFilter] = useState('TODOS');
  const [ppiFilter, setPpiFilter] = useState<'TODOS' | 'CON_PPI' | 'SIN_PPI'>('TODOS');
  const [autoresFilter, setAutoresFilter] = useState<'TODOS' | 'CONOCIDOS' | 'DESCONOCIDOS'>('TODOS');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DenunciaRegistro | null>(null);
  const [detailItem, setDetailItem] = useState<DenunciaRegistro | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DenunciaRegistro | null>(null);

  const [pdfPreview, setPdfPreview] = useState<{ blob: Blob; title: string; filename: string } | null>(null);
  const [pdfFormat, setPdfFormat] = useState<{ paperSize: SgpPaperSize; orientation: SgpOrientation }>({
    paperSize: 'legal',
    orientation: 'landscape'
  });

  const tablePrefs = useTablePreferences('denuncias', DENUNCIA_COLUMNS, 'fecha', false);

  const delegacionMap = useMemo(() => {
    const map = new Map<number, SisPolDelegacion>();
    delegaciones.forEach((d) => {
      if (d.id) map.set(d.id, d);
    });
    return map;
  }, [delegaciones]);

  const delitoOptions = useMemo(() => {
    const set = new Set<string>();
    catalogs
      .filter((c) => c.category === 'Delitos' && c.value?.trim())
      .forEach((c) => set.add(c.value.trim()));
    denuncias.forEach((d) => {
      (d.delitos || []).forEach((del) => {
        if (del?.trim()) set.add(del.trim());
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [catalogs, denuncias]);

  const juzgadoOptions = useMemo(() => {
    const set = new Set<string>();
    denuncias.forEach((d) => {
      if (d.juzgado?.trim()) set.add(d.juzgado.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [denuncias]);

  const anioOptions = useMemo(() => {
    const set = new Set<string>();
    denuncias.forEach((d) => {
      if (d.anio?.trim()) set.add(d.anio.trim());
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [denuncias]);

  const counts = useMemo(() => {
    let sumarios = 0;
    let expedientesJud = 0;
    let conPpi = 0;
    for (const d of denuncias) {
      if (d.tipoDiligencia === 'Expediente Judicial') expedientesJud++;
      else sumarios++;
      if (d.hasPpi || d.denunciados?.some((x) => x.esPersonalPolicial)) conPpi++;
    }
    return { total: denuncias.length, sumarios, expedientesJud, conPpi };
  }, [denuncias]);

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return denuncias.filter((item) => {
      if (tipoTab !== 'TODOS' && item.tipoDiligencia !== tipoTab) return false;
      if (juzgadoFilter !== 'TODOS' && (item.juzgado || '').trim() !== juzgadoFilter) return false;
      if (anioFilter !== 'TODOS' && (item.anio || '').trim() !== anioFilter) return false;

      if (delitoFilter !== 'TODOS') {
        if (item.tipoDiligencia !== 'Sumario de Prevención') return false;
        const itemDelitos = (item.delitos || []).map((x) => x.trim().toLowerCase());
        if (!itemDelitos.includes(delitoFilter.trim().toLowerCase())) return false;
      }

      const itemHasPpi = Boolean(item.hasPpi || item.denunciados?.some((d) => d.esPersonalPolicial));
      if (ppiFilter === 'CON_PPI' && !itemHasPpi) return false;
      if (ppiFilter === 'SIN_PPI' && itemHasPpi) return false;

      const hasDesconocidos = Boolean(item.denunciados?.some((d) => d.autoresDesconocidos));
      const hasIdentificados = Boolean(item.denunciados?.some((d) => !d.autoresDesconocidos));
      if (autoresFilter === 'DESCONOCIDOS' && !hasDesconocidos) return false;
      if (autoresFilter === 'CONOCIDOS' && !hasIdentificados) return false;

      if (!q) return true;

      const denText = [
        item.denunciante?.apellido,
        item.denunciante?.nombre,
        item.denunciante?.dni,
        item.denunciante?.ocupacion,
        item.denunciante?.domicilio
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const denunciadosText = (item.denunciados || [])
        .map((d) =>
          d.autoresDesconocidos
            ? 'autores desconocidos'
            : `${d.apellido} ${d.nombre} ${d.dni} ${d.ocupacion} ${d.domicilio} ${d.jerarquia || ''} ${d.prestacionServicio || ''}`
        )
        .join(' ')
        .toLowerCase();

      const haystack = [
        item.fecha,
        item.tipoDiligencia,
        item.nroActuacion,
        item.anio,
        `${item.nroActuacion}/${item.anio}`,
        item.letras,
        ...(item.tipoDiligencia === 'Sumario de Prevención' ? item.delitos || [] : []),
        item.tipoDiligencia === 'Sumario de Prevención' ? item.caratula : '',
        item.juzgado,
        item.resumen,
        denText,
        denunciadosText
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [denuncias, tipoTab, searchTerm, delitoFilter, juzgadoFilter, anioFilter, ppiFilter, autoresFilter]);

  const sortedList = useMemo(() => {
    const dir = tablePrefs.sortAsc ? 1 : -1;
    const field = tablePrefs.sortField;
    return [...filteredList].sort((a, b) => {
      switch (field) {
        case 'fecha':
          return (parseDdmmyyyyTimestamp(a.fecha) - parseDdmmyyyyTimestamp(b.fecha)) * dir;
        case 'tipoDiligencia':
          return compareStringsNatural(a.tipoDiligencia, b.tipoDiligencia) * dir;
        case 'nroActuacion': {
          const ya = Number(a.anio) || 0;
          const yb = Number(b.anio) || 0;
          if (ya !== yb) return (ya - yb) * dir;
          return compareStringsNatural(a.nroActuacion, b.nroActuacion) * dir;
        }
        case 'delitos':
          return compareStringsNatural((a.delitos || []).join(', '), (b.delitos || []).join(', ')) * dir;
        case 'caratula':
          return compareStringsNatural(a.caratula, b.caratula) * dir;
        case 'juzgado':
          return compareStringsNatural(a.juzgado, b.juzgado) * dir;
        case 'denunciante': {
          const da = `${a.denunciante?.apellido || ''} ${a.denunciante?.nombre || ''}`;
          const dbName = `${b.denunciante?.apellido || ''} ${b.denunciante?.nombre || ''}`;
          return compareStringsNatural(da, dbName) * dir;
        }
        case 'denunciados': {
          const dsa = (a.denunciados || []).map((x) => (x.autoresDesconocidos ? 'Autores Desconocidos' : `${x.apellido} ${x.nombre}`)).join(', ');
          const dsb = (b.denunciados || []).map((x) => (x.autoresDesconocidos ? 'Autores Desconocidos' : `${x.apellido} ${x.nombre}`)).join(', ');
          return compareStringsNatural(dsa, dsb) * dir;
        }
        case 'resumen':
          return compareStringsNatural(a.resumen, b.resumen) * dir;
        default:
          return 0;
      }
    });
  }, [filteredList, tablePrefs.sortField, tablePrefs.sortAsc]);

  React.useEffect(() => {
    tablePrefs.setCurrentPage(1);
  }, [tipoTab, searchTerm, delitoFilter, juzgadoFilter, anioFilter, ppiFilter, autoresFilter]);

  const paginatedList = useMemo(
    () => paginateList(sortedList, tablePrefs.currentPage, tablePrefs.pageSize),
    [sortedList, tablePrefs.currentPage, tablePrefs.pageSize]
  );

  // Analytics computed on current filteredList
  const analytics = useMemo(() => {
    let sumarios = 0;
    let expedientesJud = 0;
    let conPpi = 0;
    const delitoMap = new Map<string, number>();
    const juzgadoMap = new Map<string, { juzgado: string; sumarios: number; expedientesJud: number; total: number }>();

    filteredList.forEach((d) => {
      const isExpte = d.tipoDiligencia === 'Expediente Judicial';
      if (isExpte) expedientesJud++;
      else {
        sumarios++;
        const delList = Array.isArray(d.delitos) && d.delitos.length > 0 ? d.delitos : ['Sin delito especificado'];
        delList.forEach((del) => {
          const clean = del.trim() || 'Sin delito especificado';
          delitoMap.set(clean, (delitoMap.get(clean) || 0) + 1);
        });
      }
      if (d.hasPpi || d.denunciados?.some((x) => x.esPersonalPolicial)) conPpi++;

      const jName = (d.juzgado || '').trim() || 'Sin juzgado consignado';
      const jPrev = juzgadoMap.get(jName) || { juzgado: jName, sumarios: 0, expedientesJud: 0, total: 0 };
      if (isExpte) jPrev.expedientesJud++;
      else jPrev.sumarios++;
      jPrev.total++;
      juzgadoMap.set(jName, jPrev);
    });

    const byDelito = Array.from(delitoMap.entries())
      .map(([delito, count]) => ({ delito, count }))
      .sort((a, b) => b.count - a.count);

    const byJuzgado = Array.from(juzgadoMap.values()).sort((a, b) => b.total - a.total);

    return {
      total: filteredList.length,
      sumarios,
      expedientesJud,
      conPpi,
      byDelito,
      byJuzgado
    };
  }, [filteredList]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    delitoFilter !== 'TODOS' ||
    juzgadoFilter !== 'TODOS' ||
    anioFilter !== 'TODOS' ||
    ppiFilter !== 'TODOS' ||
    autoresFilter !== 'TODOS' ||
    tipoTab !== 'TODOS';

  const resetFilters = () => {
    setTipoTab('TODOS');
    setSearchTerm('');
    setDelitoFilter('TODOS');
    setJuzgadoFilter('TODOS');
    setAnioFilter('TODOS');
    setPpiFilter('TODOS');
    setAutoresFilter('TODOS');
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    await db.denuncias.delete(deleteTarget.id);
    if (detailItem?.id === deleteTarget.id) setDetailItem(null);
    sgpManager.notify();
  };

  const buildFilterSummaryLabel = () => {
    const parts: string[] = [];
    if (tipoTab !== 'TODOS') parts.push(`Tipo: ${tipoTab}`);
    if (delitoFilter !== 'TODOS') parts.push(`Delito: ${delitoFilter}`);
    if (juzgadoFilter !== 'TODOS') parts.push(`Juzgado: ${juzgadoFilter}`);
    if (anioFilter !== 'TODOS') parts.push(`Año: ${anioFilter}`);
    if (ppiFilter !== 'TODOS') parts.push(ppiFilter === 'CON_PPI' ? 'Con PPI' : 'Sin PPI');
    if (autoresFilter !== 'TODOS') parts.push(autoresFilter === 'DESCONOCIDOS' ? 'Autores Desconocidos' : 'Identificados');
    return parts.length > 0 ? parts.join(' • ') : 'Todos los registros del módulo';
  };

  const handleOpenPdfReport = () => {
    if (!perms.canExport) return;
    const doc = generateDenunciasReportDoc(
      institutionalConfig,
      filteredList,
      buildFilterSummaryLabel(),
      pdfFormat
    );
    setPdfPreview({
      blob: doc.output('blob'),
      title: 'Reporte Estadístico — Denuncias y Expedientes',
      filename: `SGP_Denuncias_y_Expedientes_${new Date().toISOString().slice(0, 10)}.pdf`
    });
  };

  const handleChangePdfFormat = (paperSize: SgpPaperSize, orientation: SgpOrientation) => {
    setPdfFormat({ paperSize, orientation });
    const doc = generateDenunciasReportDoc(
      institutionalConfig,
      filteredList,
      buildFilterSummaryLabel(),
      { paperSize, orientation }
    );
    setPdfPreview((prev) => (prev ? { ...prev, blob: doc.output('blob') } : null));
  };

  const handleExportCsv = () => {
    if (!perms.canExport || filteredList.length === 0) return;
    const headers = [
      'Fecha',
      'Tipo de Diligencia',
      'N°',
      'Año',
      'Letras',
      'Delitos Imputados',
      'Carátula',
      'Juzgado',
      'Denunciante',
      'DNI Denunciante',
      'Ocupación Denunciante',
      'Domicilio Denunciante',
      'Denunciados',
      'Personal Policial (PPI)',
      'Resumen'
    ];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredList.map((item) => {
      const denuncianteStr = [item.denunciante?.apellido, item.denunciante?.nombre].filter(Boolean).join(', ');
      const denunciadosStr = (item.denunciados || [])
        .map((d) => {
          if (d.autoresDesconocidos) return 'Autores Desconocidos';
          const base = `${[d.apellido, d.nombre].filter(Boolean).join(', ')}${d.dni ? ` (DNI ${d.dni})` : ''}`;
          return d.esPersonalPolicial ? `${base} [PPI: ${d.jerarquia || ''} - ${d.prestacionServicio || ''}]` : base;
        })
        .join(' | ');
      const hasPpi = item.hasPpi || item.denunciados?.some((d) => d.esPersonalPolicial) ? 'Sí' : 'No';
      const delitosStr = item.tipoDiligencia === 'Expediente Judicial' ? '' : (item.delitos || []).join(', ');
      return [
        item.fecha,
        item.tipoDiligencia,
        item.nroActuacion,
        item.anio,
        item.letras,
        delitosStr,
        item.tipoDiligencia === 'Expediente Judicial' ? '' : item.caratula,
        item.juzgado,
        denuncianteStr,
        item.denunciante?.dni || '',
        item.denunciante?.ocupacion || '',
        item.denunciante?.domicilio || '',
        denunciadosStr,
        hasPpi,
        item.resumen
      ]
        .map(esc)
        .join(';');
    });
    const csv = '\uFEFF' + [headers.map(esc).join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `denuncias_y_expedientes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Denuncias y Expedientes
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Registro discriminado de Sumarios de Prevención (con tipificación de delitos) y Expedientes Judiciales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCharts((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
              showCharts
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Gráficos
          </button>

          {perms.canExport && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredList.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                CSV
              </button>
              <button
                type="button"
                onClick={handleOpenPdfReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Reporte PDF
              </button>
            </>
          )}

          {perms.canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setIsFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nuevo Registro
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Actuaciones</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {counts.total}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sumarios de Prevención</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {counts.sumarios}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Expedientes Judiciales</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            {counts.expedientesJud}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Con Personal Policial (PPI)</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {counts.conPpi}
          </div>
        </div>
      </div>

      {/* Interactive Analytics & Charts Panel */}
      {showCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Chart 1: Donut Sumarios vs Expedientes Judiciales */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Tipo de Diligencia
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {analytics.total} actuaciones
              </span>
            </div>

            <div className="flex items-center gap-4 my-auto">
              <div className="relative w-28 h-28 shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="currentColor"
                    strokeWidth="14"
                    className="text-slate-200 dark:text-slate-800 fill-none"
                  />
                  {(() => {
                    const tot = analytics.total || 1;
                    const c = 2 * Math.PI * 38;
                    const pSum = (analytics.sumarios / tot) * c;
                    const pExp = (analytics.expedientesJud / tot) * c;
                    return (
                      <>
                        {analytics.sumarios > 0 && (
                          <circle
                            cx="50"
                            cy="50"
                            r="38"
                            stroke="#2563EB"
                            strokeWidth="14"
                            strokeDasharray={`${pSum} ${c - pSum}`}
                            strokeDashoffset="0"
                            className="fill-none"
                          />
                        )}
                        {analytics.expedientesJud > 0 && (
                          <circle
                            cx="50"
                            cy="50"
                            r="38"
                            stroke="#4F46E5"
                            strokeWidth="14"
                            strokeDasharray={`${pExp} ${c - pExp}`}
                            strokeDashoffset={`-${pSum}`}
                            className="fill-none"
                          />
                        )}
                      </>
                    );
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {analytics.total}
                  </span>
                  <span className="text-[9px] font-bold uppercase text-slate-400">Total</span>
                </div>
              </div>

              <div className="space-y-2 text-xs flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 shrink-0" />
                    <span className="text-slate-700 dark:text-slate-300 truncate">Sumarios Prev.</span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                    {analytics.sumarios} ({analytics.total > 0 ? Math.round((analytics.sumarios / analytics.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 shrink-0" />
                    <span className="text-slate-700 dark:text-slate-300 truncate">Exptes. Jud.</span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                    {analytics.expedientesJud} ({analytics.total > 0 ? Math.round((analytics.expedientesJud / analytics.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Con PPI</span>
                  <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                    {analytics.conPpi}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Chart 2: Sumarios Discriminados por Delito */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Sumarios por Delito
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {analytics.byDelito.length} tipos
              </span>
            </div>

            {analytics.byDelito.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-6 text-center">
                Sin sumarios registrados en el filtro actual.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.byDelito.slice(0, 5).map((d, idx) => {
                  const maxD = analytics.byDelito[0]?.count || 1;
                  const pct = Math.max(8, Math.round((d.count / maxD) * 100));
                  const barColors = ['bg-blue-600', 'bg-teal-600', 'bg-indigo-600', 'bg-amber-600', 'bg-slate-600'];
                  return (
                    <div key={d.delito} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                          {d.delito}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                          {d.count}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColors[idx % barColors.length]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chart 3: Actuaciones por Juzgado */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Distribución por Juzgado
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {analytics.byJuzgado.length} juzgados
              </span>
            </div>

            {analytics.byJuzgado.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-6 text-center">
                Sin actuaciones por juzgado en el filtro actual.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.byJuzgado.slice(0, 5).map((j) => {
                  const maxJ = analytics.byJuzgado[0]?.total || 1;
                  const sumPct = (j.sumarios / maxJ) * 100;
                  const expPct = (j.expedientesJud / maxJ) * 100;
                  return (
                    <div key={j.juzgado} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                          {j.juzgado}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
                          <span className="text-blue-600 dark:text-blue-400 font-bold">{j.sumarios}</span>
                          {' / '}
                          <span className="text-indigo-600 dark:text-indigo-400 font-bold">{j.expedientesJud}</span>
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                        <div className="h-full bg-blue-600" style={{ width: `${sumPct}%` }} />
                        <div className="h-full bg-indigo-600" style={{ width: `${expPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Discrimination Tabs & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Segmented Discrimination Control */}
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-0.5">
            {(
              [
                { id: 'TODOS', label: `Todos (${counts.total})` },
                { id: 'Sumario de Prevención', label: `Sumarios de Prevención (${counts.sumarios})` },
                { id: 'Expediente Judicial', label: `Expedientes Judiciales (${counts.expedientesJud})` }
              ] as { id: TipoTab; label: string }[]
            ).map((tab) => {
              const active = tipoTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTipoTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search + Filter Toggle */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 lg:max-w-xl">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por N°, delito, carátula, denunciante, denunciado, DNI o juzgado..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                showFilters ||
                delitoFilter !== 'TODOS' ||
                juzgadoFilter !== 'TODOS' ||
                anioFilter !== 'TODOS' ||
                ppiFilter !== 'TODOS' ||
                autoresFilter !== 'TODOS'
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Filtros
            </button>

            <TableColumnManager
              orderedColumns={tablePrefs.orderedColumns}
              hiddenColumns={tablePrefs.hiddenColumns}
              onToggleVisibility={tablePrefs.toggleColumnVisibility}
              onMoveColumn={tablePrefs.moveColumn}
              onReorderColumns={tablePrefs.reorderColumns}
              onReset={tablePrefs.resetPreferences}
              sortField={tablePrefs.sortField}
              sortAsc={tablePrefs.sortAsc}
              onSortChange={tablePrefs.toggleSort}
            />

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Limpiar filtros"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpiar
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Delito (Sumarios)
              </label>
              <select
                value={delitoFilter}
                onChange={(e) => setDelitoFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
              >
                <option value="TODOS">Todos los Delitos</option>
                {delitoOptions.map((del) => (
                  <option key={del} value={del}>{del}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Juzgado
              </label>
              <select
                value={juzgadoFilter}
                onChange={(e) => setJuzgadoFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
              >
                <option value="TODOS">Todos los Juzgados</option>
                {juzgadoOptions.map((j) => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Año
              </label>
              <select
                value={anioFilter}
                onChange={(e) => setAnioFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
              >
                <option value="TODOS">Todos los Años</option>
                {anioOptions.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Personal Policial (PPI)
              </label>
              <select
                value={ppiFilter}
                onChange={(e) => setPpiFilter(e.target.value as any)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
              >
                <option value="TODOS">Todos</option>
                <option value="CON_PPI">Con Personal Policial (PPI)</option>
                <option value="SIN_PPI">Sin Personal Policial</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Identificación de Denunciados
              </label>
              <select
                value={autoresFilter}
                onChange={(e) => setAutoresFilter(e.target.value as any)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
              >
                <option value="TODOS">Todos</option>
                <option value="CONOCIDOS">Con Denunciado Identificado</option>
                <option value="DESCONOCIDOS">Autores Desconocidos</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Results */}
      {filteredList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <FileText className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {denuncias.length === 0
              ? 'Aún no hay Denuncias ni Expedientes cargados'
              : 'No se encontraron registros con los filtros aplicados'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {denuncias.length === 0
              ? 'Utilice el botón "Nuevo Registro" para cargar un Sumario de Prevención o Expediente Judicial.'
              : 'Ajuste los criterios de búsqueda o limpie los filtros para visualizar los registros.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Desktop Responsive Table */}
          <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {tablePrefs.visibleColumns.map((col) =>
                      col.sortable !== false ? (
                        <SortableHeader
                          key={col.id}
                          label={col.label}
                          field={col.id}
                          currentSortField={tablePrefs.sortField}
                          sortAsc={tablePrefs.sortAsc}
                          onSort={tablePrefs.toggleSort}
                          className="py-3 px-3 whitespace-nowrap"
                        />
                      ) : (
                        <th key={col.id} className="py-3 px-3 whitespace-nowrap">
                          {col.label}
                        </th>
                      )
                    )}
                    <th className="py-3 px-3 text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paginatedList.map((item) => {
                    const isSumario = item.tipoDiligencia === 'Sumario de Prevención';
                    const denuncianteName = [item.denunciante?.apellido, item.denunciante?.nombre].filter(Boolean).join(', ') || 'Sin datos';
                    const delitos = isSumario && Array.isArray(item.delitos) ? item.delitos : [];

                    const renderCell = (colId: string) => {
                      switch (colId) {
                        case 'fecha':
                          return (
                            <td key={colId} className="py-3 px-3 whitespace-nowrap font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                              {item.fecha || '-'}
                            </td>
                          );
                        case 'tipoDiligencia':
                          return (
                            <td key={colId} className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-tight ${
                                  isSumario
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                                }`}
                              >
                                {item.tipoDiligencia}
                              </span>
                            </td>
                          );
                        case 'nroActuacion':
                          return (
                            <td key={colId} className="py-3 px-3 whitespace-nowrap">
                              <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                N° {item.nroActuacion}/{item.anio}
                              </div>
                              {item.letras && (
                                <div className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                  {item.letras}
                                </div>
                              )}
                            </td>
                          );
                        case 'delitos':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[200px]">
                              {delitos.length > 0 ? (
                                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                                  {delitos.join(' · ')}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          );
                        case 'caratula':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[240px]">
                              {isSumario && item.caratula ? (
                                <div className="font-semibold text-slate-900 dark:text-white line-clamp-2" title={item.caratula}>
                                  {item.caratula}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          );
                        case 'juzgado':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[200px] text-slate-700 dark:text-slate-300">
                              <div className="line-clamp-2" title={item.juzgado}>{item.juzgado || '-'}</div>
                            </td>
                          );
                        case 'denunciante':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[210px]">
                              <div className="font-medium text-slate-900 dark:text-white">{denuncianteName}</div>
                              {item.denunciante?.dni && (
                                <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                  DNI {item.denunciante.dni}
                                </div>
                              )}
                              {(item.denunciante?.ocupacion || item.denunciante?.domicilio) && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={[item.denunciante.ocupacion, item.denunciante.domicilio].filter(Boolean).join(' · ')}>
                                  {[item.denunciante.ocupacion, item.denunciante.domicilio].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                          );
                        case 'denunciados':
                          return (
                            <td key={colId} className="py-3 px-3 space-y-1 max-w-[240px]">
                              {(item.denunciados || []).map((den, i) => (
                                <div key={den.id || i} className="leading-snug">
                                  {den.autoresDesconocidos ? (
                                    <span className="font-medium text-slate-500 dark:text-slate-400">
                                      Autores Desconocidos
                                    </span>
                                  ) : (
                                    <span className="font-medium text-slate-900 dark:text-white">
                                      {[den.apellido, den.nombre].filter(Boolean).join(', ') || 'Sin nombre'}
                                      {den.dni ? ` · DNI ${den.dni}` : ''}
                                    </span>
                                  )}
                                  {den.esPersonalPolicial && (
                                    <div className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                      <ShieldAlert className="w-3 h-3 shrink-0" />
                                      PPI: {den.jerarquia} — {den.prestacionServicio}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </td>
                          );
                        case 'resumen':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[240px]">
                              <div className="text-slate-600 dark:text-slate-300 line-clamp-2" title={item.resumen}>
                                {item.resumen || '-'}
                              </div>
                            </td>
                          );
                        case 'contenidoDenuncia':
                          return (
                            <td key={colId} className="py-3 px-3 max-w-[260px]">
                              <div className="text-slate-600 dark:text-slate-400 line-clamp-2" title={item.contenidoDenuncia}>
                                {item.contenidoDenuncia || '-'}
                              </div>
                            </td>
                          );
                        default:
                          return <td key={colId} className="py-3 px-3">-</td>;
                      }
                    };

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top"
                      >
                        {tablePrefs.visibleColumns.map((col) => renderCell(col.id))}

                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailItem(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                              title="Ver detalle"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {perms.canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setIsFormOpen(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors"
                                title="Editar"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {perms.canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                                title="Eliminar"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={sortedList.length}
              currentPage={tablePrefs.currentPage}
              pageSize={tablePrefs.pageSize}
              onPageChange={tablePrefs.setCurrentPage}
              onPageSizeChange={tablePrefs.setPageSize}
              itemLabel="registros"
            />
          </div>

          {/* Mobile Card View (no horizontal scrolling) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {paginatedList.map((item) => {
              const isSumario = item.tipoDiligencia === 'Sumario de Prevención';
              const denuncianteName = [item.denunciante?.apellido, item.denunciante?.nombre].filter(Boolean).join(', ') || 'Sin datos';
              const delitos = isSumario && Array.isArray(item.delitos) ? item.delitos : [];
              return (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          isSumario
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                            : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                        }`}
                      >
                        {item.tipoDiligencia}
                      </span>
                      <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                        N° {item.nroActuacion}/{item.anio} {item.letras}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {item.fecha}
                    </span>
                  </div>

                  {delitos.length > 0 && (
                    <div className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      Delitos: {delitos.join(' · ')}
                    </div>
                  )}

                  {isSumario && item.caratula && (
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {item.caratula}
                    </div>
                  )}

                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Juzgado:</span> {item.juzgado}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Denunciante:</span> {denuncianteName}
                    {item.denunciante?.dni ? ` (DNI ${item.denunciante.dni})` : ''}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="font-semibold">Denunciado(s):</span>
                    {(item.denunciados || []).map((den, i) => (
                      <div key={den.id || i} className="pl-2">
                        •{' '}
                        {den.autoresDesconocidos
                          ? 'Autores Desconocidos'
                          : `${[den.apellido, den.nombre].filter(Boolean).join(', ')}${den.dni ? ` (DNI ${den.dni})` : ''}`}
                        {den.esPersonalPolicial && (
                          <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            PPI: {den.jerarquia} — {den.prestacionServicio}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {item.resumen && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      <span className="font-semibold">Resumen:</span> {item.resumen}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailItem(item)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      Ver
                    </button>
                    {perms.canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setIsFormOpen(true);
                        }}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300"
                      >
                        Editar
                      </button>
                    )}
                    {perms.canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <TablePagination
                totalItems={sortedList.length}
                currentPage={tablePrefs.currentPage}
                pageSize={tablePrefs.pageSize}
                onPageChange={tablePrefs.setCurrentPage}
                onPageSizeChange={tablePrefs.setPageSize}
                itemLabel="registros"
                compact
              />
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/90">
              <div className="flex items-center gap-2.5">
                {detailItem.tipoDiligencia === 'Sumario de Prevención' ? (
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Scale className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                )}
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {detailItem.tipoDiligencia} N° {detailItem.nroActuacion}/{detailItem.anio}{' '}
                    {detailItem.letras}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Fecha: {detailItem.fecha} · {delegacionMap.get(detailItem.delegacionId)?.nombre || `Delegación #${detailItem.delegacionId}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Juzgado</div>
                  <div className="mt-1 font-medium text-slate-900 dark:text-white">{detailItem.juzgado}</div>
                </div>
                {detailItem.tipoDiligencia === 'Sumario de Prevención' && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Carátula</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">{detailItem.caratula || '—'}</div>
                  </div>
                )}
              </div>

              {detailItem.tipoDiligencia === 'Sumario de Prevención' &&
                Array.isArray(detailItem.delitos) &&
                detailItem.delitos.length > 0 && (
                  <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                    <div className="text-[11px] font-bold uppercase text-blue-700 dark:text-blue-300">
                      Delitos Imputados
                    </div>
                    <div className="mt-1 font-semibold text-xs sm:text-sm text-slate-900 dark:text-white">
                      {detailItem.delitos.join(' • ')}
                    </div>
                  </div>
                )}

              {/* Denunciante */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  Denunciante
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div><span className="font-semibold text-slate-500">Apellido y Nombre:</span> <span className="text-slate-900 dark:text-white">{[detailItem.denunciante?.apellido, detailItem.denunciante?.nombre].filter(Boolean).join(', ') || '—'}</span></div>
                  <div><span className="font-semibold text-slate-500">DNI:</span> <span className="font-mono tabular-nums text-slate-900 dark:text-white">{detailItem.denunciante?.dni || '—'}</span></div>
                  <div><span className="font-semibold text-slate-500">Ocupación:</span> <span className="text-slate-900 dark:text-white">{detailItem.denunciante?.ocupacion || '—'}</span></div>
                  <div><span className="font-semibold text-slate-500">Domicilio:</span> <span className="text-slate-900 dark:text-white">{detailItem.denunciante?.domicilio || '—'}</span></div>
                </div>
              </div>

              {/* Denunciados */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <UserX className="w-4 h-4" />
                  Denunciado(s) ({detailItem.denunciados?.length || 0})
                </div>
                <div className="space-y-2">
                  {(detailItem.denunciados || []).map((d, i) => (
                    <div
                      key={d.id || i}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                    >
                      {d.autoresDesconocidos ? (
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Autores Desconocidos
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          <div><span className="font-semibold text-slate-500">Apellido y Nombre:</span> <span className="text-slate-900 dark:text-white">{[d.apellido, d.nombre].filter(Boolean).join(', ') || '—'}</span></div>
                          <div><span className="font-semibold text-slate-500">DNI:</span> <span className="font-mono tabular-nums text-slate-900 dark:text-white">{d.dni || '—'}</span></div>
                          <div><span className="font-semibold text-slate-500">Ocupación:</span> <span className="text-slate-900 dark:text-white">{d.ocupacion || '—'}</span></div>
                          <div><span className="font-semibold text-slate-500">Domicilio:</span> <span className="text-slate-900 dark:text-white">{d.domicilio || '—'}</span></div>
                        </div>
                      )}
                      {d.esPersonalPolicial && (
                        <div className="mt-2 pt-2 border-t border-amber-200 dark:border-amber-900/50 flex flex-wrap items-center gap-3 text-amber-800 dark:text-amber-300 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Personal Policial (PPI)
                          </span>
                          <span>Jerarquía: {d.jerarquia || '—'}</span>
                          <span>Prestación de Servicio: {d.prestacionServicio || '—'}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Resumen */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Resumen de lo Ocurrido
                </div>
                <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {detailItem.resumen || 'Sin resumen consignado.'}
                </p>
              </div>

              {detailItem.contenidoDenuncia && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Contenido Completo de la Denuncia
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line max-h-48 overflow-y-auto leading-relaxed">
                    {detailItem.contenidoDenuncia}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Form Modal */}
      <DenunciaFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingItem(null);
        }}
        onSaved={() => {}}
        initialData={editingItem}
        catalogs={catalogs}
        delegaciones={delegaciones}
        activeDelegacionId={activeDelegacionId}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Eliminar Actuación"
        message={
          deleteTarget
            ? `¿Confirma que desea eliminar el registro ${deleteTarget.tipoDiligencia} N° ${deleteTarget.nroActuacion}/${deleteTarget.anio}? Esta acción no se puede deshacer.`
            : ''
        }
        confirmText="Eliminar"
        danger
      />

      {/* PDF Preview Modal */}
      {pdfPreview && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreview.blob}
          title={pdfPreview.title}
          filename={pdfPreview.filename}
          paperSize={pdfFormat.paperSize}
          orientation={pdfFormat.orientation}
          onChangeFormat={handleChangePdfFormat}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
};
