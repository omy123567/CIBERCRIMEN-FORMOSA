import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Download,
  Trash2,
  Calendar,
  Clock,
  MapPin,
  User,
  FileText,
  Search,
  Filter,
  BarChart3,
  List,
  LayoutGrid,
  Table as TableIcon,
  Layers,
  Users,
  Edit3
} from 'lucide-react';
import { Recargo, Personal, DynamicCatalog, InstitutionalConfig } from '../../types/sgp';
import { generateRecargoPlanillaDoc, SgpPaperSize, SgpOrientation } from '../../utils/sgpPdfGenerator';
import { exportIndividualJson } from '../../utils/sgpBackupZip';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';
import { TablePagination } from '../common/TablePagination';
import { TableColumnManager, SortableHeader } from '../common/TableColumnManager';
import {
  TableColumnDef,
  useTablePreferences,
  parseDdmmyyyyTimestamp,
  compareStringsNatural,
  paginateList
} from '../../hooks/useTablePreferences';

interface RecargosModuleProps {
  recargos: Recargo[];
  personalList: Personal[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  onRefresh: () => void;
}

type RecargosViewMode =
  | 'cards'
  | 'table'
  | 'compact'
  | 'byDate'
  | 'byType'
  | 'byOfficer'
  | 'summary';

const RECARGO_COLUMNS: TableColumnDef[] = [
  { id: 'fecha', label: 'Fecha', sortable: true, defaultVisible: true },
  { id: 'personalJerarquia', label: 'Jerarquía', sortable: true, defaultVisible: true },
  { id: 'personalNombre', label: 'Personal Asignado', sortable: true, defaultVisible: true },
  { id: 'tipoRecargo', label: 'Tipo de Recargo', sortable: true, defaultVisible: true },
  { id: 'lugarDestino', label: 'Lugar / Destino', sortable: true, defaultVisible: true },
  { id: 'horarioDesde', label: 'Desde', sortable: true, defaultVisible: true },
  { id: 'horarioHasta', label: 'Hasta', sortable: true, defaultVisible: true },
  { id: 'totalHoras', label: 'Total Horas', sortable: true, defaultVisible: true },
  { id: 'observaciones', label: 'Observaciones', sortable: true, defaultVisible: true }
];

export const RecargosModule: React.FC<RecargosModuleProps> = ({
  recargos,
  personalList,
  catalogs,
  institutionalConfig,
  delegacionId,
  onRefresh
}) => {
  const perms = usePermissions();
  const [viewMode, setViewMode] = useState<RecargosViewMode>('table');
  const [showFilters, setShowFilters] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterPersonal, setFilterPersonal] = useState<string>('');

  const tablePrefs = useTablePreferences('recargos', RECARGO_COLUMNS, 'fecha', false);

  // Form State (Create / Edit)
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecargo, setEditingRecargo] = useState<Recargo | null>(null);
  const [personalId, setPersonalId] = useState<number>(personalList[0]?.id || 0);
  const [fecha, setFecha] = useState(new Date().toLocaleDateString('es-AR'));
  const [horarioDesde, setHorarioDesde] = useState('18:00');
  const [horarioHasta, setHorarioHasta] = useState('00:00');
  const [totalHoras, setTotalHoras] = useState('6');
  const [tipoRecargo, setTipoRecargo] = useState('');
  const [lugarDestino, setLugarDestino] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);

  // PDF Preview State
  const [previewPdfBlob, setPdfPreviewBlob] = useState<{
    blob: Blob;
    title: string;
    filename: string;
    rec: Recargo;
    paperSize: SgpPaperSize;
    orientation: SgpOrientation;
  } | null>(null);

  const handleOpenPlanillaPdf = (
    rec: Recargo,
    paperSize: SgpPaperSize = 'a4',
    orientation: SgpOrientation = 'portrait'
  ) => {
    if (!perms.canExport) return;
    const doc = generateRecargoPlanillaDoc(institutionalConfig, rec, { paperSize, orientation });
    const blob = doc.output('blob');
    setPdfPreviewBlob({
      blob,
      title: `Planilla de Recargo de Servicio - ${rec.personalNombre}`,
      filename: `SGP_Recargo_${rec.fecha.replace(/\//g, '-')}_${rec.personalNombre.replace(/[^a-zA-Z]/g, '_')}.pdf`,
      rec,
      paperSize,
      orientation
    });
  };

  const tiposRecargo = useMemo(
    () => catalogs.filter((c) => c.category === 'Tipos de Recargo').map((c) => c.value),
    [catalogs]
  );

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm.trim()) count++;
    if (filterType) count++;
    if (filterPersonal) count++;
    return count;
  }, [searchTerm, filterType, filterPersonal]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterType('');
    setFilterPersonal('');
  };

  // Filter & sort
  const processedRecargos = useMemo(() => {
    const list = recargos.filter((r) => {
      if (filterType && r.tipoRecargo !== filterType) return false;
      if (filterPersonal && r.personalId?.toString() !== filterPersonal) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const hay = [
          r.personalNombre,
          r.personalJerarquia,
          r.lugarDestino,
          r.tipoRecargo,
          r.fecha,
          r.horarioDesde,
          r.horarioHasta,
          r.observaciones
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    const dir = tablePrefs.sortAsc ? 1 : -1;
    const field = tablePrefs.sortField;
    list.sort((a, b) => {
      switch (field) {
        case 'fecha':
          return (parseDdmmyyyyTimestamp(a.fecha) - parseDdmmyyyyTimestamp(b.fecha)) * dir;
        case 'personalJerarquia':
          return compareStringsNatural(a.personalJerarquia, b.personalJerarquia) * dir;
        case 'personalNombre':
          return compareStringsNatural(a.personalNombre, b.personalNombre) * dir;
        case 'tipoRecargo':
          return compareStringsNatural(a.tipoRecargo, b.tipoRecargo) * dir;
        case 'lugarDestino':
          return compareStringsNatural(a.lugarDestino, b.lugarDestino) * dir;
        case 'horarioDesde':
          return compareStringsNatural(a.horarioDesde, b.horarioDesde) * dir;
        case 'horarioHasta':
          return compareStringsNatural(a.horarioHasta, b.horarioHasta) * dir;
        case 'totalHoras':
          return ((parseFloat(a.totalHoras) || 0) - (parseFloat(b.totalHoras) || 0)) * dir;
        case 'observaciones':
          return compareStringsNatural(a.observaciones, b.observaciones) * dir;
        default:
          return 0;
      }
    });

    return list;
  }, [recargos, filterType, filterPersonal, searchTerm, tablePrefs.sortField, tablePrefs.sortAsc]);

  useEffect(() => {
    tablePrefs.setCurrentPage(1);
  }, [filterType, filterPersonal, searchTerm, viewMode]);

  const paginatedRecargos = useMemo(
    () => paginateList(processedRecargos, tablePrefs.currentPage, tablePrefs.pageSize),
    [processedRecargos, tablePrefs.currentPage, tablePrefs.pageSize]
  );

  // Total Hours Accumulator (filtered vs global)
  const totalHorasFiltered = useMemo(
    () => processedRecargos.reduce((acc, r) => acc + (parseFloat(r.totalHoras) || 0), 0),
    [processedRecargos]
  );

  // Grouped by Type
  const groupedByType = useMemo(() => {
    const map: Record<string, { count: number; hours: number; items: Recargo[] }> = {};
    processedRecargos.forEach((r) => {
      const type = r.tipoRecargo || 'Otro';
      if (!map[type]) map[type] = { count: 0, hours: 0, items: [] };
      map[type].count++;
      map[type].hours += parseFloat(r.totalHoras) || 0;
      map[type].items.push(r);
    });
    return Object.entries(map).sort((a, b) => b[1].hours - a[1].hours);
  }, [processedRecargos]);

  // Grouped by Officer
  const groupedByOfficer = useMemo(() => {
    const map: Record<string, { jerarquia: string; name: string; count: number; hours: number; items: Recargo[] }> = {};
    processedRecargos.forEach((r) => {
      const key = `${r.personalJerarquia || ''} ${r.personalNombre}`.trim();
      if (!map[key]) {
        map[key] = {
          jerarquia: r.personalJerarquia,
          name: r.personalNombre,
          count: 0,
          hours: 0,
          items: []
        };
      }
      map[key].count++;
      map[key].hours += parseFloat(r.totalHoras) || 0;
      map[key].items.push(r);
    });
    return Object.values(map).sort((a, b) => b.hours - a.hours);
  }, [processedRecargos]);

  // Grouped by Date (Agenda view)
  const groupedByDate = useMemo(() => {
    const map: Record<string, { fecha: string; ts: number; count: number; hours: number; items: Recargo[] }> = {};
    processedRecargos.forEach((r) => {
      const f = r.fecha || 'Sin fecha';
      if (!map[f]) {
        map[f] = {
          fecha: f,
          ts: parseDdmmyyyyTimestamp(f),
          count: 0,
          hours: 0,
          items: []
        };
      }
      map[f].count++;
      map[f].hours += parseFloat(r.totalHoras) || 0;
      map[f].items.push(r);
    });
    return Object.values(map).sort((a, b) => b.ts - a.ts);
  }, [processedRecargos]);

  // Grouped by Location (for Summary view)
  const groupedByLocation = useMemo(() => {
    const map: Record<string, { lugar: string; count: number; hours: number }> = {};
    processedRecargos.forEach((r) => {
      const lugar = r.lugarDestino || 'Sin destino';
      if (!map[lugar]) map[lugar] = { lugar, count: 0, hours: 0 };
      map[lugar].count++;
      map[lugar].hours += parseFloat(r.totalHoras) || 0;
    });
    return Object.values(map).sort((a, b) => b.hours - a.hours);
  }, [processedRecargos]);

  const openCreateModal = () => {
    setEditingRecargo(null);
    setPersonalId(personalList[0]?.id || 0);
    setFecha(new Date().toLocaleDateString('es-AR'));
    setHorarioDesde('18:00');
    setHorarioHasta('00:00');
    setTotalHoras('6');
    setTipoRecargo(tiposRecargo[0] || 'Seguridad en Cancha / Evento');
    setLugarDestino('');
    setObservaciones('');
    setIsFormOpen(true);
  };

  const openEditModal = (rec: Recargo) => {
    setEditingRecargo(rec);
    setPersonalId(rec.personalId || personalList[0]?.id || 0);
    setFecha(rec.fecha || '');
    setHorarioDesde(rec.horarioDesde || '');
    setHorarioHasta(rec.horarioHasta || '');
    setTotalHoras(rec.totalHoras || '');
    setTipoRecargo(rec.tipoRecargo || tiposRecargo[0] || '');
    setLugarDestino(rec.lugarDestino || '');
    setObservaciones(rec.observaciones || '');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRecargo ? !perms.canEdit : !perms.canCreate) return;
    const person = personalList.find((p) => p.id === Number(personalId));
    if (!person && !editingRecargo) return;

    const db = (await import('../../db/dexieDb')).db;
    const payload: Recargo = {
      ...(editingRecargo?.id ? { id: editingRecargo.id } : {}),
      personalId: person ? person.id || 0 : editingRecargo!.personalId,
      personalNombre: person ? person.apellidoNombre : editingRecargo!.personalNombre,
      personalJerarquia: person ? person.jerarquia : editingRecargo!.personalJerarquia,
      fecha: fecha.trim(),
      horarioDesde: horarioDesde.trim(),
      horarioHasta: horarioHasta.trim(),
      totalHoras: totalHoras.trim(),
      tipoRecargo: tipoRecargo || tiposRecargo[0] || 'Operativo de Prevención',
      lugarDestino: lugarDestino.trim(),
      observaciones: observaciones.trim(),
      delegacionId: person?.delegacionId || editingRecargo?.delegacionId || delegacionId || 1
    };

    if (editingRecargo?.id) {
      await db.recargos.put(payload);
    } else {
      await db.recargos.add(payload);
    }
    sgpManager.notify();
    setIsFormOpen(false);
    setEditingRecargo(null);
    onRefresh();
  };

  const handleDelete = async () => {
    if (!perms.canDelete) return;
    if (deleteTargetId) {
      const db = (await import('../../db/dexieDb')).db;
      await db.recargos.delete(deleteTargetId);
      sgpManager.notify();
      setDeleteTargetId(null);
      onRefresh();
    }
  };

  const viewOptions: { id: RecargosViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'table', label: 'Tabla', icon: <TableIcon className="w-3.5 h-3.5" /> },
    { id: 'cards', label: 'Tarjetas', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'compact', label: 'Lista Compacta', icon: <List className="w-3.5 h-3.5" /> },
    { id: 'byDate', label: 'Agenda / Fechas', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'byOfficer', label: 'Por Efectivo', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'byType', label: 'Por Tipo', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'summary', label: 'Estadísticas', icon: <BarChart3 className="w-3.5 h-3.5" /> }
  ];

  const paginatedByType = useMemo(
    () => paginateList(groupedByType, tablePrefs.currentPage, tablePrefs.pageSize),
    [groupedByType, tablePrefs.currentPage, tablePrefs.pageSize]
  );

  const paginatedByOfficer = useMemo(
    () => paginateList(groupedByOfficer, tablePrefs.currentPage, tablePrefs.pageSize),
    [groupedByOfficer, tablePrefs.currentPage, tablePrefs.pageSize]
  );

  const paginatedByDate = useMemo(
    () => paginateList(groupedByDate, tablePrefs.currentPage, tablePrefs.pageSize),
    [groupedByDate, tablePrefs.currentPage, tablePrefs.pageSize]
  );

  return (
    <div className="space-y-6">
      {/* Title & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-6 h-6 text-blue-600" />
            <span>Recargos Operativos y Servicios Extraordinarios</span>
          </h1>
          <p className="text-xs text-slate-500">
            Afectación de servicios adicionales, puestos fijos, prevención y eventos deportivos
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {perms.canExport && (
            <button
              onClick={() => exportIndividualJson('Recargos', recargos)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
          )}

          {perms.canCreate && (
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Programar Recargo</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter, View Switcher & Column Controls */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs"
            >
              <Filter className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{showFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-mono">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {viewMode === 'table' && (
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
            )}

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold underline underline-offset-2 ml-1"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          <div className="text-xs text-slate-500 tabular-nums">
            <span>Filtrados: </span>
            <span className="font-bold font-mono text-slate-900 dark:text-white">{processedRecargos.length}</span> de{' '}
            <span className="font-mono">{recargos.length}</span> servicios |{' '}
            <span className="font-bold font-mono text-blue-600 dark:text-blue-400">{totalHorasFiltered} hs</span>
          </div>
        </div>

        {/* Multi-view Switcher */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl overflow-x-auto">
          {viewOptions.map((opt) => {
            const active = viewMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs transition-all">
            <div className="relative sm:col-span-5">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por efectivo, jerarquía, lugar, servicio, observación o fecha..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              >
                <option value="">Todos los Tipos de Recargo</option>
                {tiposRecargo.map((t, idx) => (
                  <option key={idx} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <select
                value={filterPersonal}
                onChange={(e) => setFilterPersonal(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              >
                <option value="">Todos los Efectivos Designados</option>
                {personalList.map((p) => (
                  <option key={p.id} value={p.id?.toString()}>
                    {p.jerarquia} {p.apellidoNombre} ({p.plaza})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {processedRecargos.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-14 text-center space-y-2">
          <Clock className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            No se encontraron recargos de servicio
          </p>
          <p className="text-xs text-slate-400">
            Ajuste los filtros de búsqueda o programe un nuevo recargo operativo.
          </p>
        </div>
      ) : (
        <>
          {/* VISTA 1: TABLA DETALLADA CON ORDEN Y COLUMNAS CONFIGURABLES */}
          {viewMode === 'table' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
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
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {paginatedRecargos.map((rec) => {
                      const renderCell = (colId: string) => {
                        switch (colId) {
                          case 'fecha':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-mono tabular-nums font-semibold whitespace-nowrap text-slate-900 dark:text-white">
                                {rec.fecha || '-'}
                              </td>
                            );
                          case 'personalJerarquia':
                            return (
                              <td key={colId} className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300 font-medium">
                                {rec.personalJerarquia || '-'}
                              </td>
                            );
                          case 'personalNombre':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                {rec.personalNombre || '-'}
                              </td>
                            );
                          case 'tipoRecargo':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-medium text-blue-600 dark:text-blue-400">
                                {rec.tipoRecargo || '-'}
                              </td>
                            );
                          case 'lugarDestino':
                            return (
                              <td key={colId} className="py-2.5 px-3 text-slate-700 dark:text-slate-300 max-w-[220px] truncate" title={rec.lugarDestino}>
                                {rec.lugarDestino || '-'}
                              </td>
                            );
                          case 'horarioDesde':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                                {rec.horarioDesde || '-'}
                              </td>
                            );
                          case 'horarioHasta':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                                {rec.horarioHasta || '-'}
                              </td>
                            );
                          case 'totalHoras':
                            return (
                              <td key={colId} className="py-2.5 px-3 font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                                {rec.totalHoras} hs
                              </td>
                            );
                          case 'observaciones':
                            return (
                              <td key={colId} className="py-2.5 px-3 text-slate-500 truncate max-w-xs" title={rec.observaciones}>
                                {rec.observaciones || '-'}
                              </td>
                            );
                          default:
                            return <td key={colId} className="py-2.5 px-3">-</td>;
                        }
                      };

                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          {tablePrefs.visibleColumns.map((col) => renderCell(col.id))}
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {perms.canExport && (
                                <button
                                  onClick={() => handleOpenPlanillaPdf(rec)}
                                  className="text-xs text-blue-600 hover:text-blue-800 dark:text-blue-400 font-semibold"
                                  title="Abrir vista preliminar de planilla de recargo"
                                >
                                  Planilla PDF
                                </button>
                              )}
                              {perms.canEdit && (
                                <button
                                  onClick={() => openEditModal(rec)}
                                  className="p-1 text-slate-500 hover:text-amber-600 rounded"
                                  title="Editar recargo"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {perms.canDelete && (
                                <button
                                  onClick={() => rec.id && setDeleteTargetId(rec.id)}
                                  className="p-1 text-rose-500 hover:text-rose-700 rounded"
                                  title="Eliminar recargo"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!perms.canExport && !perms.canEdit && !perms.canDelete && (
                                <span className="text-[11px] text-slate-400">-</span>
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
                totalItems={processedRecargos.length}
                currentPage={tablePrefs.currentPage}
                pageSize={tablePrefs.pageSize}
                onPageChange={tablePrefs.setCurrentPage}
                onPageSizeChange={tablePrefs.setPageSize}
                itemLabel="servicios"
              />
            </div>
          )}

          {/* VISTA 2: TARJETAS */}
          {viewMode === 'cards' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {paginatedRecargos.map((rec) => (
                  <div
                    key={rec.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between">
                        <div>
                          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase font-mono tabular-nums">
                            {rec.fecha}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {rec.tipoRecargo}
                          </h3>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-bold px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          {rec.totalHoras} hs
                        </span>
                      </div>

                      <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl space-y-1.5 text-xs">
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-bold text-slate-900 dark:text-white">
                            {rec.personalJerarquia} {rec.personalNombre}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-mono tabular-nums">{rec.horarioDesde} a {rec.horarioHasta} hs</span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="truncate">{rec.lugarDestino}</span>
                        </div>
                      </div>

                      {rec.observaciones && (
                        <p className="text-[11px] text-slate-500 italic mt-2">
                          "{rec.observaciones}"
                        </p>
                      )}
                    </div>

                    {(perms.canExport || perms.canEdit || perms.canDelete) && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        {perms.canExport ? (
                          <button
                            onClick={() => handleOpenPlanillaPdf(rec)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-lg transition-colors"
                            title="Abrir vista preliminar de planilla de recargo"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Planilla PDF</span>
                          </button>
                        ) : (
                          <span />
                        )}

                        <div className="flex items-center gap-1">
                          {perms.canEdit && (
                            <button
                              onClick={() => openEditModal(rec)}
                              className="p-1.5 text-slate-400 hover:text-amber-600 rounded-lg"
                              title="Editar"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button
                              onClick={() => rec.id && setDeleteTargetId(rec.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                              title="Eliminar"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <TablePagination
                  totalItems={processedRecargos.length}
                  currentPage={tablePrefs.currentPage}
                  pageSize={tablePrefs.pageSize}
                  onPageChange={tablePrefs.setCurrentPage}
                  onPageSizeChange={tablePrefs.setPageSize}
                  itemLabel="servicios"
                />
              </div>
            </div>
          )}

          {/* VISTA 3: LISTA COMPACTA */}
          {viewMode === 'compact' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRecargos.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-xs transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300 w-24 shrink-0">
                        {rec.fecha}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 w-24 shrink-0">
                        {rec.horarioDesde}–{rec.horarioHasta}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {rec.personalJerarquia} {rec.personalNombre}
                        </span>
                        <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {rec.tipoRecargo}
                        </span>
                        <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {rec.lugarDestino}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {rec.totalHoras} hs
                      </span>
                      {perms.canExport && (
                        <button
                          onClick={() => handleOpenPlanillaPdf(rec)}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg"
                          title="Planilla PDF"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}
                      {perms.canEdit && (
                        <button
                          onClick={() => openEditModal(rec)}
                          className="p-1.5 text-slate-400 hover:text-amber-600 rounded-lg"
                          title="Editar"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {perms.canDelete && (
                        <button
                          onClick={() => rec.id && setDeleteTargetId(rec.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          title="Eliminar"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <TablePagination
                totalItems={processedRecargos.length}
                currentPage={tablePrefs.currentPage}
                pageSize={tablePrefs.pageSize}
                onPageChange={tablePrefs.setCurrentPage}
                onPageSizeChange={tablePrefs.setPageSize}
                itemLabel="servicios"
              />
            </div>
          )}

          {/* VISTA 4: AGENDA / POR FECHA */}
          {viewMode === 'byDate' && (
            <div className="space-y-4">
              {paginatedByDate.map((day) => (
                <div
                  key={day.fecha}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
                >
                  <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                        {day.fecha}
                      </span>
                      <span className="text-xs text-slate-500">
                        ({day.count} {day.count === 1 ? 'servicio' : 'servicios'})
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                      {day.hours} hs totales
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {day.items.map((r) => (
                      <div key={r.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md shrink-0">
                            {r.horarioDesde} – {r.horarioHasta}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {r.personalJerarquia} {r.personalNombre}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-semibold text-blue-600 dark:text-blue-400">{r.tipoRecargo}</span>
                              {r.lugarDestino ? ` • ${r.lugarDestino}` : ''}
                              {r.observaciones ? ` • ${r.observaciones}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                            {r.totalHoras} hs
                          </span>
                          {perms.canExport && (
                            <button
                              onClick={() => handleOpenPlanillaPdf(r)}
                              className="px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md"
                            >
                              PDF
                            </button>
                          )}
                          {perms.canEdit && (
                            <button
                              onClick={() => openEditModal(r)}
                              className="p-1 text-slate-400 hover:text-amber-600"
                              title="Editar"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <TablePagination
                  totalItems={groupedByDate.length}
                  currentPage={tablePrefs.currentPage}
                  pageSize={tablePrefs.pageSize}
                  onPageChange={tablePrefs.setCurrentPage}
                  onPageSizeChange={tablePrefs.setPageSize}
                  itemLabel="fechas"
                />
              </div>
            </div>
          )}

          {/* VISTA 5: AGRUPADO POR TIPO DE RECARGO */}
          {viewMode === 'byType' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {paginatedByType.map(([type, data]) => (
                  <div
                    key={type}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {type}
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          {data.count} servicios asignados
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300">
                        {data.hours} hs acumuladas
                      </span>
                    </div>

                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {data.items.map((r) => (
                        <div
                          key={r.id}
                          className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {r.personalJerarquia} {r.personalNombre}
                            </span>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2">
                              <span className="font-mono">{r.fecha}</span>
                              <span>•</span>
                              <span>{r.lugarDestino}</span>
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-blue-600">{r.totalHoras} hs</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <TablePagination
                  totalItems={groupedByType.length}
                  currentPage={tablePrefs.currentPage}
                  pageSize={tablePrefs.pageSize}
                  onPageChange={tablePrefs.setCurrentPage}
                  onPageSizeChange={tablePrefs.setPageSize}
                  itemLabel="tipos de recargo"
                />
              </div>
            </div>
          )}

          {/* VISTA 6: AGRUPADO POR EFECTIVO */}
          {viewMode === 'byOfficer' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {paginatedByOfficer.map((off, idx) => (
                  <div
                    key={idx}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div>
                        <span className="text-[11px] text-blue-600 font-bold uppercase">{off.jerarquia}</span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {off.name}
                        </h3>
                      </div>
                      <div className="text-right">
                        <span className="text-base font-extrabold text-blue-600 font-mono tabular-nums block">
                          {off.hours} hs
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">{off.count} servicios</span>
                      </div>
                    </div>

                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                      {off.items.map((r) => (
                        <div key={r.id} className="text-xs p-2 bg-slate-50 dark:bg-slate-800/40 rounded-lg flex justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-medium text-slate-800 dark:text-slate-200 block truncate">{r.tipoRecargo}</span>
                            <span className="text-[10px] text-slate-400 block truncate">{r.fecha} • {r.lugarDestino}</span>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 shrink-0">{r.totalHoras} hs</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <TablePagination
                  totalItems={groupedByOfficer.length}
                  currentPage={tablePrefs.currentPage}
                  pageSize={tablePrefs.pageSize}
                  onPageChange={tablePrefs.setCurrentPage}
                  onPageSizeChange={tablePrefs.setPageSize}
                  itemLabel="efectivos"
                />
              </div>
            </div>
          )}

          {/* VISTA 7: ESTADÍSTICAS Y DISTRIBUCIÓN DE HORAS */}
          {viewMode === 'summary' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Servicios Filtrados</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {processedRecargos.length}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Total Horas Acumuladas</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {totalHorasFiltered} hs
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Promedio Hs / Servicio</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    {processedRecargos.length > 0 ? (totalHorasFiltered / processedRecargos.length).toFixed(1) : '0.0'} hs
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Efectivos Afectados</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {groupedByOfficer.length}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Horas por Tipo de Recargo
                  </h3>
                  <div className="space-y-2.5">
                    {groupedByType.slice(0, 8).map(([type, d]) => {
                      const maxH = groupedByType[0]?.[1]?.hours || 1;
                      const pct = Math.max(8, Math.round((d.hours / maxH) * 100));
                      return (
                        <div key={type} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{type}</span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                              {d.hours} hs ({d.count})
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Carga Horaria por Efectivo
                  </h3>
                  <div className="space-y-2.5">
                    {groupedByOfficer.slice(0, 8).map((o, idx) => {
                      const maxH = groupedByOfficer[0]?.hours || 1;
                      const pct = Math.max(8, Math.round((o.hours / maxH) * 100));
                      return (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                              {o.jerarquia} {o.name}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                              {o.hours} hs ({o.count})
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Principales Destinos / Coberturas
                  </h3>
                  <div className="space-y-2.5">
                    {groupedByLocation.slice(0, 8).map((loc, idx) => {
                      const maxH = groupedByLocation[0]?.hours || 1;
                      const pct = Math.max(8, Math.round((loc.hours / maxH) * 100));
                      return (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{loc.lugar}</span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                              {loc.hours} hs ({loc.count})
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Form Modal (Create / Edit) */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {editingRecargo ? 'Editar Recargo de Servicio' : 'Programar Recargo de Servicio'}
            </h3>

            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Personal Asignado (*)
                </label>
                <select
                  value={personalId}
                  onChange={(e) => setPersonalId(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {personalList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.jerarquia} {p.apellidoNombre} ({p.grupo})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha (DD/MM/AAAA)
                  </label>
                  <input
                    type="text"
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Recargo
                  </label>
                  <select
                    value={tipoRecargo}
                    onChange={(e) => setTipoRecargo(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {tiposRecargo.map((t, i) => (
                      <option key={i} value={t}>{t}</option>
                    ))}
                    {tipoRecargo && !tiposRecargo.includes(tipoRecargo) && (
                      <option value={tipoRecargo}>{tipoRecargo}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Desde</label>
                  <input
                    type="time"
                    value={horarioDesde}
                    onChange={(e) => setHorarioDesde(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Hasta</label>
                  <input
                    type="time"
                    value={horarioHasta}
                    onChange={(e) => setHorarioHasta(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Total Hs</label>
                  <input
                    type="text"
                    value={totalHoras}
                    onChange={(e) => setTotalHoras(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Lugar / Destino de Cobertura
                </label>
                <input
                  type="text"
                  value={lugarDestino}
                  onChange={(e) => setLugarDestino(e.target.value)}
                  placeholder="ej. Cancha Club Atlético / Puesto Fijo Fronterizo"
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingRecargo(null);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-500"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
                >
                  {editingRecargo ? 'Guardar Cambios' : 'Guardar Recargo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteTargetId !== null}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={handleDelete}
        title="Eliminar Recargo"
        message="¿Está seguro de que desea eliminar este recargo de servicio?"
        danger={true}
      />

      {/* PDF Document Preview Modal */}
      {previewPdfBlob && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={previewPdfBlob.blob}
          title={previewPdfBlob.title}
          filename={previewPdfBlob.filename}
          paperSize={previewPdfBlob.paperSize}
          orientation={previewPdfBlob.orientation}
          onChangeFormat={(newSize, newOrient) => {
            handleOpenPlanillaPdf(previewPdfBlob.rec, newSize, newOrient);
          }}
          onClose={() => setPdfPreviewBlob(null)}
        />
      )}
    </div>
  );
};
