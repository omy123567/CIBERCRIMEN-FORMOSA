import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  AlertTriangle,
  Clock,
  CheckCircle,
  XCircle,
  FileText,
  Search,
  Filter,
  Users,
  Shield,
  Download,
  RotateCcw,
  Plus,
  AlertCircle
} from 'lucide-react';
import { Personal, Licencia, DynamicCatalog, InstitutionalConfig } from '../../types/sgp';
import { calcularCuatrienioPersonal, calcularEscalaDiasAnuales } from '../../utils/licenciasCuatrienio';
import { LicenciasModal } from '../personal/LicenciasModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TablePagination } from '../common/TablePagination';
import { TableColumnManager, SortableHeader } from '../common/TableColumnManager';
import {
  useTablePreferences,
  TableColumnDef,
  parseDdmmyyyyTimestamp,
  compareStringsNatural,
  paginateList
} from '../../hooks/useTablePreferences';
import { exportIndividualJson } from '../../utils/sgpBackupZip';
import { exportPersonalRosterPDF } from '../../utils/sgpPdfGenerator';
import { sgpManager } from '../../db/dexieDb';
import { usePermissions } from '../../context/PermissionsContext';

const CUATRIENIO_COLUMNS: TableColumnDef[] = [
  { id: 'efectivo', label: 'Efectivo / Jerarquía', sortable: true },
  { id: 'dni', label: 'D.N.I.', sortable: true, defaultVisible: false },
  { id: 'plaza', label: 'Plaza', sortable: true, defaultVisible: false },
  { id: 'grupo', label: 'Sección', sortable: true },
  { id: 'fechaIngreso', label: 'Ingreso', sortable: true },
  { id: 'antiguedad', label: 'Antigüedad', sortable: true },
  { id: 'escalaBase', label: 'Escala Base', sortable: true },
  { id: 'cuatrienio', label: 'Cuatrienio Activo', sortable: false },
  { id: 'saldoTotal', label: 'Saldo Total', sortable: true }
];

const HISTORIAL_COLUMNS: TableColumnDef[] = [
  { id: 'efectivo', label: 'Efectivo', sortable: true },
  { id: 'tipoLicencia', label: 'Tipo Licencia', sortable: true },
  { id: 'anioPeriodo', label: 'Año Imputado', sortable: true },
  { id: 'fechaSalida', label: 'Fecha Inicio', sortable: true },
  { id: 'fechaReanudacion', label: 'Fecha Fin', sortable: true },
  { id: 'diasHabilesTomados', label: 'Días Gozados', sortable: true },
  { id: 'estado', label: 'Estado', sortable: true },
  { id: 'observaciones', label: 'Observaciones', sortable: true }
];

interface LicenciasModuleProps {
  personalList: Personal[];
  licencias: Licencia[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  delegacionId?: number;
  onNavigate?: (module: string) => void;
  onRefresh: () => void;
  anioBase?: number;
}

export const LicenciasModule: React.FC<LicenciasModuleProps> = ({
  personalList,
  licencias,
  catalogs,
  institutionalConfig,
  delegacionId,
  onNavigate,
  onRefresh,
  anioBase = 2026
}) => {
  const perms = usePermissions();
  const [activeTab, setActiveTab] = useState<'cuatrienios' | 'historial'>('cuatrienios');
  const [showFilters, setShowFilters] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterGrupo, setFilterGrupo] = useState('');
  const [filterEstado, setFilterEstado] = useState<'TODOS' | 'CON_SALDO' | 'SIN_SALDO' | 'CON_VENCIDAS'>('TODOS');

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm.trim()) count++;
    if (filterGrupo) count++;
    if (filterEstado !== 'TODOS') count++;
    return count;
  }, [searchTerm, filterGrupo, filterEstado]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterGrupo('');
    setFilterEstado('TODOS');
  };

  // Modals
  const [selectedForLicencia, setSelectedForLicencia] = useState<Personal | null>(null);
  const [confirmBulkVencer, setConfirmBulkVencer] = useState(false);

  const grupos = catalogs.filter((c) => c.category === 'Grupos').map((c) => c.value);

  // Cuatrienio calculation for all personal
  const personalWithCuatrienio = useMemo(() => {
    return personalList.map((person) => {
      const pLicencias = licencias.filter((l) => l.personalId === person.id);
      const cuatrienio = calcularCuatrienioPersonal(person, pLicencias, anioBase);
      const tieneVencidas = cuatrienio.periodos.some((p) => p.estado === 'VENCIDA');
      const tieneSaldo = cuatrienio.totalSaldoDisponible > 0;
      return {
        person,
        cuatrienio,
        pLicencias,
        tieneVencidas,
        tieneSaldo
      };
    });
  }, [personalList, licencias, anioBase]);

  // Filtered
  const filteredList = useMemo(() => {
    return personalWithCuatrienio.filter(({ person, tieneSaldo, tieneVencidas }) => {
      if (filterGrupo && person.grupo !== filterGrupo) return false;
      if (filterEstado === 'CON_SALDO' && !tieneSaldo) return false;
      if (filterEstado === 'SIN_SALDO' && tieneSaldo) return false;
      if (filterEstado === 'CON_VENCIDAS' && !tieneVencidas) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const nameMatch = person.apellidoNombre.toLowerCase().includes(q);
        const dniMatch = person.dni.includes(q);
        let cpValue = (person.cedulaProvincial || '').toLowerCase();
        if (!cpValue && person.customFieldsJson) {
          try {
            const parsed = JSON.parse(person.customFieldsJson);
            cpValue = (parsed.cedulaProvincial || '').toLowerCase();
          } catch {}
        }
        const cpMatch = cpValue.includes(q);
        const plazaMatch = person.plaza.toLowerCase().includes(q);
        const jerMatch = person.jerarquia.toLowerCase().includes(q);
        return nameMatch || dniMatch || cpMatch || plazaMatch || jerMatch;
      }
      return true;
    });
  }, [personalWithCuatrienio, filterGrupo, filterEstado, searchTerm]);

  const cuatrieniosPrefs = useTablePreferences('licencias_cuatrienios', CUATRIENIO_COLUMNS, 'efectivo', true);
  const historialPrefs = useTablePreferences('licencias_historial', HISTORIAL_COLUMNS, 'fechaSalida', false);

  useEffect(() => {
    cuatrieniosPrefs.setCurrentPage(1);
  }, [searchTerm, filterGrupo, filterEstado]);

  const sortedCuatrienios = useMemo(() => {
    const dir = cuatrieniosPrefs.sortAsc ? 1 : -1;
    return [...filteredList].sort((a, b) => {
      switch (cuatrieniosPrefs.sortField) {
        case 'efectivo':
          return compareStringsNatural(a.person.apellidoNombre, b.person.apellidoNombre) * dir;
        case 'dni':
          return compareStringsNatural(a.person.dni, b.person.dni) * dir;
        case 'plaza':
          return compareStringsNatural(a.person.plaza, b.person.plaza) * dir;
        case 'grupo':
          return compareStringsNatural(a.person.grupo, b.person.grupo) * dir;
        case 'fechaIngreso':
          return (parseDdmmyyyyTimestamp(a.person.fechaIngreso) - parseDdmmyyyyTimestamp(b.person.fechaIngreso)) * dir;
        case 'antiguedad':
          return (a.cuatrienio.antiguedadAnios - b.cuatrienio.antiguedadAnios) * dir;
        case 'escalaBase':
          return (a.cuatrienio.escalaDiasBase - b.cuatrienio.escalaDiasBase) * dir;
        case 'saldoTotal':
          return (a.cuatrienio.totalSaldoDisponible - b.cuatrienio.totalSaldoDisponible) * dir;
        default:
          return 0;
      }
    });
  }, [filteredList, cuatrieniosPrefs.sortField, cuatrieniosPrefs.sortAsc]);

  const paginatedCuatrienios = useMemo(
    () => paginateList(sortedCuatrienios, cuatrieniosPrefs.currentPage, cuatrieniosPrefs.pageSize),
    [sortedCuatrienios, cuatrieniosPrefs.currentPage, cuatrieniosPrefs.pageSize]
  );

  const sortedHistorial = useMemo(() => {
    const dir = historialPrefs.sortAsc ? 1 : -1;
    return [...licencias].sort((a, b) => {
      const personA = personalList.find((p) => p.id === a.personalId);
      const personB = personalList.find((p) => p.id === b.personalId);
      switch (historialPrefs.sortField) {
        case 'efectivo':
          return compareStringsNatural(personA?.apellidoNombre || String(a.personalId), personB?.apellidoNombre || String(b.personalId)) * dir;
        case 'tipoLicencia':
          return compareStringsNatural(a.tipoLicencia, b.tipoLicencia) * dir;
        case 'anioPeriodo':
          return ((Number(a.anioPeriodo) || 0) - (Number(b.anioPeriodo) || 0)) * dir;
        case 'fechaSalida':
          return (parseDdmmyyyyTimestamp(a.fechaSalida) - parseDdmmyyyyTimestamp(b.fechaSalida)) * dir;
        case 'fechaReanudacion':
          return (parseDdmmyyyyTimestamp(a.fechaReanudacion) - parseDdmmyyyyTimestamp(b.fechaReanudacion)) * dir;
        case 'diasHabilesTomados':
          return ((a.diasHabilesTomados || 0) - (b.diasHabilesTomados || 0)) * dir;
        case 'estado':
          return ((a.fueInterrumpida ? 1 : 0) - (b.fueInterrumpida ? 1 : 0)) * dir;
        case 'observaciones':
          return compareStringsNatural(a.observaciones, b.observaciones) * dir;
        default:
          return 0;
      }
    });
  }, [licencias, personalList, historialPrefs.sortField, historialPrefs.sortAsc]);

  const paginatedHistorial = useMemo(
    () => paginateList(sortedHistorial, historialPrefs.currentPage, historialPrefs.pageSize),
    [sortedHistorial, historialPrefs.currentPage, historialPrefs.pageSize]
  );


  // Actions
  const handleSaveLicencia = async (lic: Licencia) => {
    if (!perms.canCreate) return;
    const db = (await import('../../db/dexieDb')).db;
    await db.licencias.add(lic);
    sgpManager.notify();
    onRefresh();
  };

  const handleUpdatePeriodStatus = async (
    personalId: number,
    anio: number,
    newStatus: 'AUTOMÁTICO' | 'MANUAL' | 'VENCIDA' | 'SIN DÍAS'
  ) => {
    if (!perms.canEdit) return;
    const db = (await import('../../db/dexieDb')).db;
    const p = await db.personal.get(personalId);
    if (!p) return;

    let custom: any = {};
    try {
      custom = p.customFieldsJson ? JSON.parse(p.customFieldsJson) : {};
    } catch {
      // ignore
    }

    if (!custom.periodosManuales) custom.periodosManuales = {};
    custom.periodosManuales[anio.toString()] = {
      dias: custom.periodosManuales[anio.toString()]?.dias || 0,
      estado: newStatus
    };

    p.customFieldsJson = JSON.stringify(custom);
    await db.personal.put(p);
    sgpManager.notify();
    onRefresh();
  };

  const handleVencerAnteriores = async (personalId: number, currentYear: number) => {
    if (!perms.canResetCounters) return;
    const db = (await import('../../db/dexieDb')).db;
    const p = await db.personal.get(personalId);
    if (!p) return;

    let custom: any = {};
    try {
      custom = p.customFieldsJson ? JSON.parse(p.customFieldsJson) : {};
    } catch {
      // ignore
    }

    if (!custom.periodosManuales) custom.periodosManuales = {};

    for (let y = currentYear - 3; y < currentYear; y++) {
      custom.periodosManuales[y.toString()] = {
        dias: 0,
        estado: 'VENCIDA'
      };
    }

    p.customFieldsJson = JSON.stringify(custom);
    await db.personal.put(p);
    sgpManager.notify();
    onRefresh();
  };

  const handleBulkVencerAnteriores = async () => {
    if (!perms.canResetCounters) return;
    const db = (await import('../../db/dexieDb')).db;
    const all = await db.personal.toArray();

    for (const p of all) {
      if (!p.id) continue;
      let custom: any = {};
      try {
        custom = p.customFieldsJson ? JSON.parse(p.customFieldsJson) : {};
      } catch {
        // ignore
      }

      if (!custom.periodosManuales) custom.periodosManuales = {};
      for (let y = anioBase - 3; y < anioBase; y++) {
        custom.periodosManuales[y.toString()] = {
          dias: 0,
          estado: 'VENCIDA'
        };
      }
      p.customFieldsJson = JSON.stringify(custom);
      await db.personal.put(p);
    }

    sgpManager.notify();
    setConfirmBulkVencer(false);
    onRefresh();
  };

  const handleInterruptLicencia = async (licenciaId: number, devueltos: number, motivo: string) => {
    if (!perms.canEdit) return;
    const db = (await import('../../db/dexieDb')).db;
    const lic = await db.licencias.get(licenciaId);
    if (lic) {
      lic.fueInterrumpida = true;
      lic.diasRestantesDevueltos = devueltos;
      lic.motivoInterrupcion = motivo;
      lic.fechaInterrupcion = new Date().toLocaleDateString('es-AR');
      await db.licencias.put(lic);
      sgpManager.notify();
      onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {/* Submodule Parent Navigation Breadcrumb */}
      {onNavigate && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-2xl text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-blue-900 dark:text-blue-200">Módulo Padre:</span>
            <button
              onClick={() => onNavigate('personal')}
              className="font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              ← Volver a Personal & Legajos
            </button>
            <span className="text-slate-400">/</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 shadow-2xs">
              Submódulo: Licencias & Cuatrienios
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Gestión especializada de descansos y licencias reglamentarias</span>
          </div>
        </div>
      )}

      {/* Module Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-6 h-6 text-blue-600" />
            <span>Módulo de Licencias Policiales & Cuatrienio</span>
          </h1>
          <p className="text-xs text-slate-500">
            Control de 4 períodos independientes, escalas por antigüedad estricta en años calendario y registro de goce
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {perms.canExport && (
            <button
              onClick={() => exportIndividualJson('Licencias', licencias)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
          )}

          {perms.canResetCounters && (
            <button
              onClick={() => setConfirmBulkVencer(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 border border-rose-200 dark:border-rose-900 rounded-xl shadow-xs"
              title={`Marcar vencidos períodos anteriores a ${anioBase} para toda la fuerza`}
            >
              <XCircle className="w-3.5 h-3.5 text-rose-600" />
              <span>Vencer &lt; {anioBase} (Global)</span>
            </button>
          )}
        </div>
      </div>


      {/* Main Tabs Navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6 text-xs font-bold">
        <button
          onClick={() => setActiveTab('cuatrienios')}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'cuatrienios'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Cuatrienios por Efectivo ({personalList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('historial')}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'historial'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Historial de Licencias ({licencias.length})</span>
        </button>
      </div>

      {activeTab === 'cuatrienios' && (
        <div className="space-y-4">
          {/* Filter Bar with Hide/Show Toggle */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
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

              <div className="flex items-center gap-3 flex-wrap">
                <div className="text-slate-400 text-xs tabular-nums">
                  Mostrando <strong className="text-slate-700 dark:text-slate-200 font-mono">{paginatedCuatrienios.length}</strong> de <span className="font-mono">{sortedCuatrienios.length}</span> efectivos
                </div>
                <TableColumnManager
                  orderedColumns={cuatrieniosPrefs.orderedColumns}
                  hiddenColumns={cuatrieniosPrefs.hiddenColumns}
                  onToggleVisibility={cuatrieniosPrefs.toggleColumnVisibility}
                  onMoveColumn={cuatrieniosPrefs.moveColumn}
                  onReorderColumns={cuatrieniosPrefs.reorderColumns}
                  onReset={cuatrieniosPrefs.resetPreferences}
                  sortField={cuatrieniosPrefs.sortField}
                  sortAsc={cuatrieniosPrefs.sortAsc}
                  onSortChange={cuatrieniosPrefs.toggleSort}
                />
              </div>
            </div>

            {showFilters && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs transition-all">
                <div className="relative sm:col-span-6">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar por apellido, nombre, DNI o plaza..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <select
                    value={filterGrupo}
                    onChange={(e) => setFilterGrupo(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                  >
                    <option value="">Todas las Secciones</option>
                    {grupos.map((g, i) => (
                      <option key={i} value={g}>{g}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <select
                    value={filterEstado}
                    onChange={(e) => setFilterEstado(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white font-medium"
                  >
                    <option value="TODOS">Todos los Estados de Licencia</option>
                    <option value="CON_SALDO">Con Saldo Disponible</option>
                    <option value="SIN_SALDO">Sin Saldo (Agotado)</option>
                    <option value="CON_VENCIDAS">Con Períodos Vencidos</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Cuatrienios Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    {cuatrieniosPrefs.visibleColumns.map((col) => {
                      const alignClass =
                        col.id === 'antiguedad' || col.id === 'escalaBase'
                          ? 'text-center'
                          : col.id === 'saldoTotal'
                          ? 'text-right'
                          : '';
                      const label =
                        col.id === 'cuatrienio'
                          ? `Cuatrienio Activo (${anioBase - 3} - ${anioBase})`
                          : col.label;
                      if (!col.sortable) {
                        return (
                          <th key={col.id} className={`py-3 px-3 whitespace-nowrap ${alignClass}`}>
                            {label}
                          </th>
                        );
                      }
                      return (
                        <SortableHeader
                          key={col.id}
                          label={label}
                          field={col.id}
                          currentSortField={cuatrieniosPrefs.sortField}
                          sortAsc={cuatrieniosPrefs.sortAsc}
                          onSort={cuatrieniosPrefs.toggleSort}
                          className={`py-3 px-3 whitespace-nowrap ${alignClass}`}
                        />
                      );
                    })}
                    <th className="py-3 px-3 text-right whitespace-nowrap">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {paginatedCuatrienios.map(({ person, cuatrienio }) => {
                    const renderCell = (colId: string) => {
                      switch (colId) {
                        case 'efectivo':
                          return (
                            <td key={colId} className="py-3 px-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {person.apellidoNombre}
                              </div>
                              <div className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                                {person.jerarquia} • DNI: {person.dni} • Plaza: {person.plaza}
                              </div>
                            </td>
                          );
                        case 'dni':
                          return (
                            <td key={colId} className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {person.dni}
                            </td>
                          );
                        case 'plaza':
                          return (
                            <td key={colId} className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {person.plaza || '-'}
                            </td>
                          );
                        case 'grupo':
                          return (
                            <td key={colId} className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">
                              {person.grupo}
                            </td>
                          );
                        case 'fechaIngreso':
                          return (
                            <td key={colId} className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {person.fechaIngreso}
                            </td>
                          );
                        case 'antiguedad':
                          return (
                            <td key={colId} className="py-3 px-3 text-center font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {cuatrienio.antiguedadAnios} años
                            </td>
                          );
                        case 'escalaBase':
                          return (
                            <td key={colId} className="py-3 px-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              <span className="font-bold">{cuatrienio.escalaDiasBase}</span> d/año
                              {cuatrienio.antiguedadAnios >= 10 && (
                                <span className="text-[10px] text-blue-600 block">+5 inv.</span>
                              )}
                            </td>
                          );
                        case 'cuatrienio':
                          return (
                            <td key={colId} className="py-3 px-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {cuatrienio.periodos.map((p) => {
                                  let badgeStyle = 'bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200 border-blue-200';
                                  if (p.estado === 'VENCIDA') badgeStyle = 'bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-200';
                                  if (p.estado === 'SIN DÍAS' || p.saldoRestante === 0) badgeStyle = 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 border-slate-200';

                                  return (
                                    <div
                                      key={p.anio}
                                      className={`px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums ${badgeStyle}`}
                                      title={`Año ${p.anio}: ${p.diasAsignados}d otorgados, ${p.diasTomados}d tomados, saldo ${p.saldoRestante}d (${p.estado})`}
                                    >
                                      <span className="font-bold">{p.anio}:</span> {p.saldoRestante}d
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        case 'saldoTotal':
                          return (
                            <td key={colId} className="py-3 px-3 text-right whitespace-nowrap">
                              <span className="font-mono tabular-nums font-black text-sm text-emerald-600 dark:text-emerald-400">
                                {cuatrienio.totalSaldoDisponible} d
                              </span>
                            </td>
                          );
                        default:
                          return <td key={colId} className="py-3 px-3">-</td>;
                      }
                    };

                    return (
                      <tr key={person.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        {cuatrieniosPrefs.visibleColumns.map((col) => renderCell(col.id))}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => setSelectedForLicencia(person)}
                            className="px-3 py-1.5 text-xs font-bold text-blue-600 hover:text-white hover:bg-blue-600 border border-blue-600/30 rounded-xl transition-all"
                          >
                            {perms.canCreate || perms.canEdit || perms.canResetCounters ? 'Gestionar' : 'Ver Cuatrienio'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {sortedCuatrienios.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs italic">
                No se encontraron registros de cuatrienio que coincidan con la búsqueda.
              </div>
            ) : (
              <TablePagination
                totalItems={sortedCuatrienios.length}
                currentPage={cuatrieniosPrefs.currentPage}
                pageSize={cuatrieniosPrefs.pageSize}
                onPageChange={cuatrieniosPrefs.setCurrentPage}
                onPageSizeChange={cuatrieniosPrefs.setPageSize}
                itemLabel="efectivos"
              />
            )}
          </div>
        </div>
      )}

      {/* Historial Tab */}
      {activeTab === 'historial' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <div className="text-slate-400 tabular-nums">
              Mostrando <strong className="text-slate-700 dark:text-slate-200 font-mono">{paginatedHistorial.length}</strong> de <span className="font-mono">{sortedHistorial.length}</span> licencias registradas
            </div>
            <TableColumnManager
              orderedColumns={historialPrefs.orderedColumns}
              hiddenColumns={historialPrefs.hiddenColumns}
              onToggleVisibility={historialPrefs.toggleColumnVisibility}
              onMoveColumn={historialPrefs.moveColumn}
              onReorderColumns={historialPrefs.reorderColumns}
              onReset={historialPrefs.resetPreferences}
              sortField={historialPrefs.sortField}
              sortAsc={historialPrefs.sortAsc}
              onSortChange={historialPrefs.toggleSort}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    {historialPrefs.visibleColumns.map((col) => (
                      <SortableHeader
                        key={col.id}
                        label={col.label}
                        field={col.id}
                        currentSortField={historialPrefs.sortField}
                        sortAsc={historialPrefs.sortAsc}
                        onSort={historialPrefs.toggleSort}
                        className={`py-3 px-3 whitespace-nowrap ${col.id === 'diasHabilesTomados' ? 'text-right' : ''}`}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {paginatedHistorial.map((lic) => {
                    const person = personalList.find((p) => p.id === lic.personalId);

                    const renderHistCell = (colId: string) => {
                      switch (colId) {
                        case 'efectivo':
                          return (
                            <td key={colId} className="py-2.5 px-3">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {person ? person.apellidoNombre : `ID ${lic.personalId}`}
                              </span>
                              {person && (
                                <span className="text-[10px] text-slate-500 block">
                                  {person.jerarquia} • DNI: {person.dni}
                                </span>
                              )}
                            </td>
                          );
                        case 'tipoLicencia':
                          return (
                            <td key={colId} className="py-2.5 px-3">
                              <span className="font-semibold text-blue-600 dark:text-blue-400">
                                {lic.tipoLicencia}
                              </span>
                            </td>
                          );
                        case 'anioPeriodo':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-mono tabular-nums font-bold">
                              {lic.anioPeriodo || '-'}
                            </td>
                          );
                        case 'fechaSalida':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              {lic.fechaSalida || '-'}
                            </td>
                          );
                        case 'fechaReanudacion':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              {lic.fechaReanudacion || '-'}
                            </td>
                          );
                        case 'diasHabilesTomados':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {lic.diasHabilesTomados} d
                            </td>
                          );
                        case 'estado':
                          return (
                            <td key={colId} className="py-2.5 px-3 whitespace-nowrap">
                              {lic.fueInterrumpida ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                  Interrumpida ({lic.diasRestantesDevueltos}d dev.)
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                  Cumplida
                                </span>
                              )}
                            </td>
                          );
                        case 'observaciones':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate">
                              {lic.observaciones || '-'}
                            </td>
                          );
                        default:
                          return <td key={colId} className="py-2.5 px-3">-</td>;
                      }
                    };

                    return (
                      <tr key={lic.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        {historialPrefs.visibleColumns.map((col) => renderHistCell(col.id))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {sortedHistorial.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs italic">
                No hay licencias registradas en la base de datos.
              </div>
            ) : (
              <TablePagination
                totalItems={sortedHistorial.length}
                currentPage={historialPrefs.currentPage}
                pageSize={historialPrefs.pageSize}
                onPageChange={historialPrefs.setCurrentPage}
                onPageSizeChange={historialPrefs.setPageSize}
                itemLabel="licencias"
              />
            )}
          </div>
        </div>
      )}

      {/* Modal Cuatrienio Individual */}
      {selectedForLicencia && (
        <LicenciasModal
          isOpen={!!selectedForLicencia}
          onClose={() => setSelectedForLicencia(null)}
          personal={selectedForLicencia}
          licencias={licencias.filter((l) => l.personalId === selectedForLicencia.id)}
          onSaveLicencia={handleSaveLicencia}
          onUpdatePeriodStatus={handleUpdatePeriodStatus}
          onVencerAnteriores={handleVencerAnteriores}
          onInterruptLicencia={handleInterruptLicencia}
          institutionalConfig={institutionalConfig}
          anioBase={anioBase}
        />
      )}

      {/* Bulk Expire Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmBulkVencer}
        onClose={() => setConfirmBulkVencer(false)}
        onConfirm={handleBulkVencerAnteriores}
        title={`Vencer Períodos Anteriores a ${anioBase} (Global)`}
        message={`¿Está seguro de marcar como VENCIDOS todos los períodos anteriores al año ${anioBase} para toda la fuerza policial? Esta acción actualizará los cuatrienios de todos los efectivos dejando su saldo en 0 para dichos años caducos.`}
        danger={true}
      />
    </div>
  );
};
