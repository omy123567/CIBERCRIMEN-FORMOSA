import React, { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  Users,
  Car,
  AlertTriangle,
  Clock,
  ShieldAlert,
  CheckCircle2,
  Calendar,
  Download,
  Filter,
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  Activity,
  Printer,
  ChevronRight,
  Shield,
  GripVertical,
  BellRing,
  MapPin,
  School
} from 'lucide-react';
import {
  Expediente,
  Personal,
  Movil,
  Reparacion,
  Charla,
  DynamicCatalog,
  InstitutionalConfig,
  DenunciaRegistro
} from '../../types/sgp';
import { db } from '../../db/dexieDb';
import {
  generateSgpDashboardReportDoc,
  exportSgpDashboardReportPDF,
  SgpPaperSize,
  SgpOrientation
} from '../../utils/sgpPdfGenerator';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import { usePermissions } from '../../context/PermissionsContext';
import { getUpcomingCharlasReminders } from '../../utils/charlaReminders';

interface ExecutiveDashboardProps {
  expedientes: Expediente[];
  denuncias?: DenunciaRegistro[];
  personalList: Personal[];
  moviles: Movil[];
  reparaciones: Reparacion[];
  charlas?: Charla[];
  catalogs: DynamicCatalog[];
  institutionalConfig: InstitutionalConfig;
  selectedYear: string;
  onSelectYear: (year: string) => void;
  onNavigate: (module: string) => void;
}

type PeriodFilter = 'today' | 'week' | 'month' | 'year' | 'all';

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  expedientes,
  denuncias = [],
  personalList,
  moviles,
  reparaciones,
  charlas: charlasProp,
  catalogs,
  institutionalConfig,
  selectedYear,
  onSelectYear,
  onNavigate
}) => {
  const perms = usePermissions();
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [localCharlas, setLocalCharlas] = useState<Charla[]>([]);
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<{ blob: Blob; title: string; filename: string } | null>(null);

  // Reorderable KPI Cards
  const [kpiCardOrder, setKpiCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('sispol_dashboard_kpi_order');
      if (saved) return JSON.parse(saved);
    } catch {}
    return ['escalamientos', 'resguardo', 'descarga', 'ppi', 'falta_oficio'];
  });
  const [draggedKpi, setDraggedKpi] = useState<string | null>(null);
  const [dragOverKpi, setDragOverKpi] = useState<string | null>(null);

  const handleKpiDragStart = (e: React.DragEvent, id: string) => {
    setDraggedKpi(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleKpiDragOver = (e: React.DragEvent, id: string) => {
    if (!draggedKpi || draggedKpi === id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverKpi(id);
  };

  const handleKpiDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedKpi || draggedKpi === targetId) {
      setDraggedKpi(null);
      setDragOverKpi(null);
      return;
    }
    const current = [...kpiCardOrder];
    const srcIdx = current.indexOf(draggedKpi);
    const tgtIdx = current.indexOf(targetId);
    if (srcIdx !== -1 && tgtIdx !== -1) {
      const [removed] = current.splice(srcIdx, 1);
      current.splice(tgtIdx, 0, removed);
      setKpiCardOrder(current);
      localStorage.setItem('sispol_dashboard_kpi_order', JSON.stringify(current));
    }
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  const handleKpiDragEnd = () => {
    setDraggedKpi(null);
    setDragOverKpi(null);
  };

  useEffect(() => {
    if (!charlasProp) {
      db.charlas.toArray().then((c) => setLocalCharlas(c || []));
    }
  }, [charlasProp]);

  const charlas = useMemo(() => charlasProp ?? localCharlas, [charlasProp, localCharlas]);

  // Upcoming Charlas Reminders (today and next 14 days, regardless of historical period filter)
  const upcomingCharlas = useMemo(
    () => getUpcomingCharlasReminders(charlas, 14),
    [charlas]
  );

  // Available Years
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    years.add('2026');
    years.add('2025');
    years.add('2024');
    expedientes.forEach((e) => {
      if (e.anio) years.add(e.anio);
    });
    denuncias.forEach((d) => {
      if (d.anio) years.add(d.anio);
    });
    return Array.from(years).sort().reverse();
  }, [expedientes, denuncias]);

  // Filter expedientes by Selected Year and Period
  const filteredExpedientes = useMemo(() => {
    return expedientes.filter((e) => {
      if (selectedYear && e.anio !== selectedYear) return false;
      if (period === 'all') return true;
      if (!e.fechaIngreso) return true;

      const parts = e.fechaIngreso.split('/');
      if (parts.length !== 3) return true;
      const ingDate = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (period === 'today') {
        return (
          ingDate.getDate() === today.getDate() &&
          ingDate.getMonth() === today.getMonth() &&
          ingDate.getFullYear() === today.getFullYear()
        );
      }
      if (period === 'week') {
        const diffDays = (today.getTime() - ingDate.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }
      if (period === 'month') {
        return ingDate.getMonth() === today.getMonth() && ingDate.getFullYear() === today.getFullYear();
      }
      if (period === 'year') {
        return ingDate.getFullYear().toString() === selectedYear;
      }

      return true;
    });
  }, [expedientes, selectedYear, period]);

  // Filter Denuncias y Expedientes by Selected Year and Period
  const filteredDenuncias = useMemo(() => {
    return (denuncias || []).filter((d) => {
      const recordYear = d.anio || (d.fecha ? d.fecha.split('/')[2] : '');
      if (selectedYear && recordYear && recordYear !== selectedYear) return false;
      if (period === 'all') return true;
      if (!d.fecha) return true;

      const parts = d.fecha.split('/');
      if (parts.length !== 3) return true;
      const recDate = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (period === 'today') {
        return (
          recDate.getDate() === today.getDate() &&
          recDate.getMonth() === today.getMonth() &&
          recDate.getFullYear() === today.getFullYear()
        );
      }
      if (period === 'week') {
        const diffDays = (today.getTime() - recDate.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }
      if (period === 'month') {
        return recDate.getMonth() === today.getMonth() && recDate.getFullYear() === today.getFullYear();
      }
      if (period === 'year') {
        return recDate.getFullYear().toString() === selectedYear;
      }
      return true;
    });
  }, [denuncias, selectedYear, period]);

  const denunciasStats = useMemo(() => {
    let sumariosCount = 0;
    let expedientesJudCount = 0;
    let conPpiCount = 0;
    const delitoMap: Record<string, { delito: string; count: number; conPpi: number }> = {};
    const juzgadoMap: Record<string, { juzgado: string; sumarios: number; expedientesJud: number; total: number }> = {};

    filteredDenuncias.forEach((d) => {
      const isExpteJud = d.tipoDiligencia === 'Expediente Judicial';
      const isPpi = Boolean(d.hasPpi || d.denunciados?.some((x) => x.esPersonalPolicial));
      if (isExpteJud) {
        expedientesJudCount++;
      } else {
        sumariosCount++;
        const delitosList =
          Array.isArray(d.delitos) && d.delitos.length > 0 ? d.delitos : ['Sin delito especificado'];
        delitosList.forEach((delName) => {
          const clean = (delName || '').trim() || 'Sin delito especificado';
          if (!delitoMap[clean]) {
            delitoMap[clean] = { delito: clean, count: 0, conPpi: 0 };
          }
          delitoMap[clean].count++;
          if (isPpi) delitoMap[clean].conPpi++;
        });
      }

      if (isPpi) {
        conPpiCount++;
      }

      const jName = (d.juzgado || '').trim() || 'Sin juzgado consignado';
      if (!juzgadoMap[jName]) {
        juzgadoMap[jName] = { juzgado: jName, sumarios: 0, expedientesJud: 0, total: 0 };
      }
      if (isExpteJud) juzgadoMap[jName].expedientesJud++;
      else juzgadoMap[jName].sumarios++;
      juzgadoMap[jName].total++;
    });

    const byDelito = Object.values(delitoMap).sort((a, b) => b.count - a.count);
    const byJuzgado = Object.values(juzgadoMap).sort((a, b) => b.total - a.total);
    return {
      total: filteredDenuncias.length,
      sumariosCount,
      expedientesJudCount,
      conPpiCount,
      byDelito,
      byJuzgado
    };
  }, [filteredDenuncias]);

  // Period label for report
  const periodLabel = useMemo(() => {
    const now = new Date();
    if (period === 'today') return `Diario (${now.toLocaleDateString('es-AR')})`;
    if (period === 'week') return `Semanal (Últimos 7 días - ${now.toLocaleDateString('es-AR')})`;
    if (period === 'month') return `Mensual (${now.toLocaleString('es-AR', { month: 'long', year: 'numeric' })})`;
    if (period === 'year') return `Anual (Año ${selectedYear})`;
    return `Histórico Consolidado (${selectedYear})`;
  }, [period, selectedYear]);

  // Filter Charlas by period
  const filteredCharlas = useMemo(() => {
    return charlas.filter((c) => {
      if (!c.fecha) return true;
      if (period === 'all') return true;
      const parts = c.fecha.split('/');
      if (parts.length !== 3) return true;
      const chDate = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (period === 'today') {
        return (
          chDate.getDate() === today.getDate() &&
          chDate.getMonth() === today.getMonth() &&
          chDate.getFullYear() === today.getFullYear()
        );
      }
      if (period === 'week') {
        const diffDays = (today.getTime() - chDate.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }
      if (period === 'month') {
        return chDate.getMonth() === today.getMonth() && chDate.getFullYear() === today.getFullYear();
      }
      if (period === 'year') {
        return chDate.getFullYear().toString() === selectedYear;
      }
      return true;
    });
  }, [charlas, period, selectedYear]);

  // Specific Task breakdown and metrics
  const taskAnalysis = useMemo(() => {
    let escalamientosCount = 0;
    let escalamientosConRecibo = 0;
    let escalamientosSinRecibo = 0;

    let totalPersonasResguardo = 0;
    let totalExpedientesResguardo = 0;

    let descargaFilmicaCount = 0;
    let resguardoConEscalamientoCount = 0;
    let otrasTareasCount = 0;

    let ppiCount = 0;
    let ppiConOficio = 0;
    let ppiSinOficio = 0;

    let faltaOficioCount = 0;
    let conOficioCount = 0;

    filteredExpedientes.forEach((exp) => {
      let custom: any = {};
      try {
        custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
      } catch {
        // ignore
      }

      const isFO = !!custom.isFaltaOficio;
      if (isFO) faltaOficioCount++;
      else conOficioCount++;

      const isPPI = !!custom.isPPI;
      if (isPPI) {
        ppiCount++;
        if (isFO) ppiSinOficio++;
        else ppiConOficio++;
      }

      const reqLower = (exp.tipoRequerimiento || '').toLowerCase();

      if (reqLower.includes('escalamiento') && !reqLower.includes('resguardo')) {
        escalamientosCount++;
        if (custom.imagenReciboUri || exp.estado === 'Elevado') {
          escalamientosConRecibo++;
        } else {
          escalamientosSinRecibo++;
        }
      } else if (reqLower.includes('resguardo') && reqLower.includes('escalamiento')) {
        resguardoConEscalamientoCount++;
        const pCount = custom.evidencePersons?.length || 1;
        totalPersonasResguardo += pCount;
        totalExpedientesResguardo++;
      } else if (reqLower.includes('resguardo') || reqLower.includes('evidencia')) {
        const pCount = custom.evidencePersons?.length || 1;
        totalPersonasResguardo += pCount;
        totalExpedientesResguardo++;
      } else if (reqLower.includes('film') || reqLower.includes('descarga') || reqLower.includes('camara')) {
        descargaFilmicaCount++;
      } else {
        otrasTareasCount++;
      }
    });

    const totalActividades =
      escalamientosCount +
      totalPersonasResguardo +
      resguardoConEscalamientoCount +
      descargaFilmicaCount +
      otrasTareasCount;

    return {
      escalamientosCount,
      escalamientosConRecibo,
      escalamientosSinRecibo,
      totalPersonasResguardo,
      totalExpedientesResguardo,
      descargaFilmicaCount,
      resguardoConEscalamientoCount,
      otrasTareasCount,
      totalActividades,
      ppiCount,
      ppiConOficio,
      ppiSinOficio,
      faltaOficioCount,
      conOficioCount
    };
  }, [filteredExpedientes]);

  // Section B: Dependencies with greatest intervention matrix
  const dependencyMatrix = useMemo(() => {
    const map: Record<
      string,
      {
        dependencia: string;
        escalam: number;
        resgEvid: number;
        resgCEsc: number;
        descFilm: number;
        otras: number;
        total: number;
      }
    > = {};

    filteredExpedientes.forEach((exp) => {
      const dep = exp.dependenciaSolicitante?.trim() || 'Comisaría Laguna Blanca';
      if (!map[dep]) {
        map[dep] = {
          dependencia: dep,
          escalam: 0,
          resgEvid: 0,
          resgCEsc: 0,
          descFilm: 0,
          otras: 0,
          total: 0
        };
      }

      let custom: any = {};
      try {
        custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
      } catch {
        // ignore
      }

      const reqLower = (exp.tipoRequerimiento || '').toLowerCase();
      if (reqLower.includes('escalamiento') && !reqLower.includes('resguardo')) {
        map[dep].escalam++;
        map[dep].total++;
      } else if (reqLower.includes('resguardo') && reqLower.includes('escalamiento')) {
        const p = custom.evidencePersons?.length || 1;
        map[dep].resgCEsc += p;
        map[dep].total += p;
      } else if (reqLower.includes('resguardo') || reqLower.includes('evidencia')) {
        const p = custom.evidencePersons?.length || 1;
        map[dep].resgEvid += p;
        map[dep].total += p;
      } else if (reqLower.includes('film') || reqLower.includes('descarga')) {
        map[dep].descFilm++;
        map[dep].total++;
      } else {
        map[dep].otras++;
        map[dep].total++;
      }
    });

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredExpedientes]);

  // Section C: Courts with highest activity matrix
  const courtMatrix = useMemo(() => {
    const map: Record<
      string,
      {
        juzgado: string;
        escalam: number;
        resgEvid: number;
        resgCEsc: number;
        descFilm: number;
        otras: number;
        total: number;
      }
    > = {};

    filteredExpedientes.forEach((exp) => {
      const court = exp.juzgado?.trim() || 'Juzgado Penal 1-Clorinda';
      if (!map[court]) {
        map[court] = {
          juzgado: court,
          escalam: 0,
          resgEvid: 0,
          resgCEsc: 0,
          descFilm: 0,
          otras: 0,
          total: 0
        };
      }

      let custom: any = {};
      try {
        custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
      } catch {
        // ignore
      }

      const reqLower = (exp.tipoRequerimiento || '').toLowerCase();
      if (reqLower.includes('escalamiento') && !reqLower.includes('resguardo')) {
        map[court].escalam++;
        map[court].total++;
      } else if (reqLower.includes('resguardo') && reqLower.includes('escalamiento')) {
        const p = custom.evidencePersons?.length || 1;
        map[court].resgCEsc += p;
        map[court].total += p;
      } else if (reqLower.includes('resguardo') || reqLower.includes('evidencia')) {
        const p = custom.evidencePersons?.length || 1;
        map[court].resgEvid += p;
        map[court].total += p;
      } else if (reqLower.includes('film') || reqLower.includes('descarga')) {
        map[court].descFilm++;
        map[court].total++;
      } else {
        map[court].otras++;
        map[court].total++;
      }
    });

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredExpedientes]);

  // Section D: Breakdown by requirement type (Con Oficio vs Falta Oficio)
  const reqComparison = useMemo(() => {
    const map: Record<
      string,
      {
        req: string;
        conOficio: number;
        faltaOficio: number;
        totalCasos: number;
        entregados: number;
      }
    > = {};

    filteredExpedientes.forEach((exp) => {
      const req = exp.tipoRequerimiento || 'Otros';
      if (!map[req]) {
        map[req] = { req, conOficio: 0, faltaOficio: 0, totalCasos: 0, entregados: 0 };
      }

      let custom: any = {};
      try {
        custom = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
      } catch {
        // ignore
      }

      map[req].totalCasos++;
      if (custom.isFaltaOficio) {
        map[req].faltaOficio++;
      } else {
        map[req].conOficio++;
      }

      if (exp.estado === 'Elevado' || exp.estado === 'Diligenciado') {
        map[req].entregados++;
      }
    });

    return Object.values(map).sort((a, b) => b.totalCasos - a.totalCasos);
  }, [filteredExpedientes]);

  const handlePrint = () => {
    if (!perms.canExport) return;
    window.print();
  };

  const [dashboardPdfFormat, setDashboardPdfFormat] = useState<{ paperSize: SgpPaperSize; orientation: SgpOrientation }>({
    paperSize: 'a4',
    orientation: 'portrait'
  });

  const buildDashboardDoc = (paperSize: SgpPaperSize, orientation: SgpOrientation) => {
    return generateSgpDashboardReportDoc(
      institutionalConfig,
      selectedYear,
      periodLabel,
      {
        totalExpedientes: filteredExpedientes.length,
        enTramite: filteredExpedientes.filter((e) => e.estado === 'En Trámite').length,
        elevados: filteredExpedientes.filter((e) => e.estado === 'Elevado' || e.estado === 'Diligenciado').length,
        vencidos: 0,
        totalPersonasResguardo: taskAnalysis.totalPersonasResguardo,
        ppiCount: taskAnalysis.ppiCount,
        movilesOperativos: moviles.filter((m) => m.condicion === 'En Servicio').length,
        movilesTaller: moviles.filter((m) => m.condicion === 'Taller').length
      },
      [
        { req: 'Escalamiento de Datos', count: taskAnalysis.escalamientosCount },
        { req: 'Resguardo de Evidencia', count: taskAnalysis.totalPersonasResguardo },
        { req: 'Resguardo C/ Escalamiento', count: taskAnalysis.resguardoConEscalamientoCount },
        { req: 'Descarga de Filmaciones', count: taskAnalysis.descargaFilmicaCount },
        { req: 'Otras Tareas', count: taskAnalysis.otrasTareasCount }
      ],
      courtMatrix.map((c) => ({ court: c.juzgado, count: c.total })),
      { paperSize, orientation },
      {
        total: denunciasStats.total,
        sumarios: denunciasStats.sumariosCount,
        expedientesJud: denunciasStats.expedientesJudCount,
        conPpi: denunciasStats.conPpiCount,
        byDelito: denunciasStats.byDelito,
        byJuzgado: denunciasStats.byJuzgado
      }
    );
  };

  const handleExportPDF = () => {
    if (!perms.canExport) return;
    const doc = buildDashboardDoc(dashboardPdfFormat.paperSize, dashboardPdfFormat.orientation);
    const blob = doc.output('blob');
    setPdfPreviewBlob({
      blob,
      title: `Informe Estadístico de Gestión Operativa - Año ${selectedYear}`,
      filename: `SGP_Informe_Gestion_${selectedYear}_${new Date().toISOString().slice(0, 10)}.pdf`
    });
  };

  const handleChangeDashboardPdfFormat = (size: SgpPaperSize, orient: SgpOrientation) => {
    setDashboardPdfFormat({ paperSize: size, orientation: orient });
    const doc = buildDashboardDoc(size, orient);
    setPdfPreviewBlob((prev) => (prev ? { ...prev, blob: doc.output('blob') } : null));
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 print:p-0 print:space-y-4">
      {/* Top Filter and Actions Bar (Hidden during printing) */}
      <div className="print:hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tracking-wider uppercase">
            SGP / SISPOL • D.D.P.C.L.B. LAGUNA BLANCA
          </span>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
            Reporte Ejecutivo y Estadísticas Operativas
          </h1>
          <p className="text-xs text-slate-500">
            Informe oficial con métricas de resguardos por persona, dependencias, juzgados y PPI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Year selector */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <Calendar className="w-4 h-4 text-slate-500 ml-1" />
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Año:</span>
            <select
              value={selectedYear}
              onChange={(e) => onSelectYear(e.target.value)}
              className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold text-xs px-2.5 py-1 rounded-lg border-0 shadow-xs cursor-pointer focus:outline-none"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Temporal filter */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {(['today', 'week', 'month', 'year', 'all'] as PeriodFilter[]).map((p) => {
              const labels: Record<PeriodFilter, string> = {
                today: 'Hoy',
                week: 'Semana',
                month: 'Mes',
                year: 'Año',
                all: 'Histórico'
              };
              return (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    period === p
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {labels[p]}
                </button>
              );
            })}
          </div>

          {/* Export buttons */}
          {perms.canExport && (
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors shadow-xs"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir</span>
              </button>

              <button
                onClick={handleExportPDF}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-md active:scale-95"
              >
                <Download className="w-4 h-4" />
                <span>Exportar PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          EVENT REMINDERS WIDGET: CHARLAS Y PREVENCIÓN COMUNITARIA
         ========================================================================= */}
      {upcomingCharlas.length > 0 && (
        <div className="print:hidden bg-gradient-to-r from-amber-50 via-white to-blue-50 dark:from-amber-950/30 dark:via-slate-900 dark:to-blue-950/30 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300">
                <BellRing className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Recordatorio de Charlas y Prevención Comunitaria</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-600 text-white">
                    {upcomingCharlas.length} {upcomingCharlas.length === 1 ? 'próxima' : 'próximas'}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Eventos programados para hoy y los próximos 14 días
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('charlas')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 rounded-xl transition-colors self-start sm:self-auto"
            >
              <span>Abrir Charlas</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {upcomingCharlas.map((item) => {
              const ch = item.charla;
              const badgeCls =
                item.status === 'today'
                  ? 'bg-rose-600 text-white animate-pulse'
                  : item.status === 'tomorrow'
                  ? 'bg-amber-500 text-white'
                  : 'bg-blue-600 text-white';

              return (
                <div
                  key={item.key}
                  onClick={() => onNavigate('charlas')}
                  className="cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-xl p-3.5 space-y-2 shadow-2xs transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      {ch.fecha} {ch.hora ? `• ${ch.hora} hs` : ''}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full font-mono ${badgeCls}`}>
                      {item.label}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                    {ch.temaTratado}
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 truncate">
                      <School className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="font-semibold truncate">{ch.lugarInstitucion}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{ch.localidad}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">Disertante: {ch.personalDesignado || '-'}</span>
                    </div>
                  </div>

                  {ch.observaciones && (
                    <p className="text-[10px] text-slate-500 italic line-clamp-2 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                      {ch.observaciones}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =========================================================================
          OFFICIAL INSTITUTIONAL REPORT CONTAINER (Styled like image_cc972327.png)
         ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-7 print:border-none print:shadow-none print:p-0">
        
        {/* Header Document Titles */}
        <div className="text-center space-y-1 pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-wide uppercase">
            REPORTE OFICIAL RÁPIDO DE GESTIÓN Y ESTADÍSTICA SGP
          </h2>
          <div className="text-xs text-slate-500 font-medium">
            Período de Gestión: <span className="font-semibold text-slate-700 dark:text-slate-300">{periodLabel}</span>
          </div>
        </div>

        {/* Banner: Resumen General Operativo */}
        <div className="space-y-1">
          <h3 className="text-xs font-black text-blue-900 dark:text-blue-300 uppercase tracking-wider">
            RESUMEN GENERAL OPERATIVO Y ESTADÍSTICA DE REGISTROS
          </h3>
          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 font-semibold bg-slate-50 dark:bg-slate-800/40 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
            PERÍODO: {periodLabel} | EXPEDIENTES REGISTRADOS: {filteredExpedientes.length} (Sin Oficio: {taskAnalysis.faltaOficioCount} | Total: {filteredExpedientes.length}) | DENUNCIAS Y EXPEDIENTES: {denunciasStats.total} (Sumarios: {denunciasStats.sumariosCount} · Exptes. Jud.: {denunciasStats.expedientesJudCount}) | PPI: {taskAnalysis.ppiCount + denunciasStats.conPpiCount} | CHARLAS: {filteredCharlas.length}
          </div>
        </div>

        {/* =========================================================================
            SECTION A. CANTIDADES TOTALES CONSOLIDADAS Y GRÁFICO DE TAREAS OPERATIVAS
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border-l-4 border-blue-600">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
                A. CANTIDADES TOTALES CONSOLIDADAS Y GRÁFICO DE TAREAS OPERATIVAS
              </h4>
              <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 select-none">
                <GripVertical className="w-3 h-3" />
                <span>Tarjetas arrastrables (organizar orden)</span>
              </span>
            </div>
          </div>

          {/* 5 KPI Cards Reorderable by Drag and Drop */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {kpiCardOrder.map((key) => {
              const isDragging = draggedKpi === key;
              const isOver = dragOverKpi === key;

              const renderCardContent = () => {
                switch (key) {
                  case 'escalamientos':
                    return (
                      <>
                        <div className="h-1.5 bg-indigo-600 w-full" />
                        <div className="p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
                              ESCALAMIENTOS
                            </span>
                            <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                          </div>
                          <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 block mt-0.5">
                            {taskAnalysis.escalamientosCount}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                            {taskAnalysis.escalamientosSinRecibo} S/R | {taskAnalysis.escalamientosConRecibo} C/R
                          </span>
                        </div>
                      </>
                    );
                  case 'resguardo':
                    return (
                      <>
                        <div className="h-1.5 bg-teal-600 w-full" />
                        <div className="p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
                              RESG. EVIDENCIA
                            </span>
                            <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                          </div>
                          <span className="text-2xl font-black text-teal-600 dark:text-teal-400 block mt-0.5">
                            {taskAnalysis.totalPersonasResguardo}
                          </span>
                          <span className="text-[10px] text-teal-700 dark:text-teal-300 font-mono font-bold mt-0.5 block">
                            {taskAnalysis.totalPersonasResguardo} Pers. | {taskAnalysis.totalExpedientesResguardo} Exp.
                          </span>
                        </div>
                      </>
                    );
                  case 'descarga':
                    return (
                      <>
                        <div className="h-1.5 bg-amber-500 w-full" />
                        <div className="p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
                              DESCARGA FÍLMICA
                            </span>
                            <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                          </div>
                          <span className="text-2xl font-black text-amber-600 dark:text-amber-400 block mt-0.5">
                            {taskAnalysis.descargaFilmicaCount}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                            Filmaciones
                          </span>
                        </div>
                      </>
                    );
                  case 'ppi':
                    return (
                      <div
                        onClick={() => onNavigate?.('ppi')}
                        className="cursor-pointer hover:border-sky-400 dark:hover:border-sky-600 transition-all hover:scale-[1.01]"
                        title="Ver Módulo Especial de Causas PPI"
                      >
                        <div className="h-1.5 bg-sky-500 w-full" />
                        <div className="p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
                              PERS. POLICIAL INVOL.
                            </span>
                            <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                          </div>
                          <span className="text-2xl font-black text-sky-600 dark:text-sky-400 block mt-0.5">
                            {taskAnalysis.ppiCount}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                            {taskAnalysis.ppiConOficio} C/Of | {taskAnalysis.ppiSinOficio} S/Of
                          </span>
                        </div>
                      </div>
                    );
                  case 'falta_oficio':
                    return (
                      <>
                        <div className="h-1.5 bg-orange-600 w-full" />
                        <div className="p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
                              FALTA DE OFICIO
                            </span>
                            <GripVertical className="w-3 h-3 text-slate-400 opacity-50 group-hover:opacity-100" />
                          </div>
                          <span className="text-2xl font-black text-orange-600 dark:text-orange-400 block mt-0.5">
                            {taskAnalysis.faltaOficioCount}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                            Pendientes
                          </span>
                        </div>
                      </>
                    );
                  default:
                    return null;
                }
              };

              return (
                <div
                  key={key}
                  draggable={true}
                  onDragStart={(e) => handleKpiDragStart(e, key)}
                  onDragOver={(e) => handleKpiDragOver(e, key)}
                  onDrop={(e) => handleKpiDrop(e, key)}
                  onDragEnd={handleKpiDragEnd}
                  className={`group bg-white dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs cursor-grab active:cursor-grabbing transition-all select-none ${
                    isDragging ? 'opacity-40 scale-95' : 'opacity-100'
                  } ${isOver ? 'ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30' : ''}`}
                >
                  {renderCardContent()}
                </div>
              );
            })}
          </div>

          {/* Horizontal Progress Bars + Donut Chart Center */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 items-center">
            {/* Left 2 cols: Progress bars */}
            <div className="md:col-span-2 space-y-3">
              {/* Task 1: Escalamiento */}
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Escalamiento de Datos</span>
                  <span className="font-mono font-bold text-blue-600">{taskAnalysis.escalamientosCount}</span>
                </div>
                <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${taskAnalysis.totalActividades > 0 ? (taskAnalysis.escalamientosCount / taskAnalysis.totalActividades) * 100 : 0}%`
                    }}
                  />
                </div>
              </div>

              {/* Task 2: Resguardo de Evidencia */}
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Resguardo de Evidencia</span>
                  <span className="font-mono font-bold text-teal-600">{taskAnalysis.totalPersonasResguardo}</span>
                </div>
                <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${taskAnalysis.totalActividades > 0 ? (taskAnalysis.totalPersonasResguardo / taskAnalysis.totalActividades) * 100 : 0}%`
                    }}
                  />
                </div>
              </div>

              {/* Task 3: Resguardo de Evidencia C/ Escalamiento */}
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Resguardo de Evidencia C/ Escalamiento</span>
                  <span className="font-mono font-bold text-indigo-600">{taskAnalysis.resguardoConEscalamientoCount}</span>
                </div>
                <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${taskAnalysis.totalActividades > 0 ? (taskAnalysis.resguardoConEscalamientoCount / taskAnalysis.totalActividades) * 100 : 0}%`
                    }}
                  />
                </div>
              </div>

              {/* Task 4: Descarga de Filmaciones */}
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Descarga de Filmaciones</span>
                  <span className="font-mono font-bold text-purple-600">{taskAnalysis.descargaFilmicaCount}</span>
                </div>
                <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${taskAnalysis.totalActividades > 0 ? (taskAnalysis.descargaFilmicaCount / taskAnalysis.totalActividades) * 100 : 0}%`
                    }}
                  />
                </div>
              </div>

              {/* Task 5: Otras Tareas */}
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Otras Tareas Registradas</span>
                  <span className="font-mono font-bold text-amber-600">{taskAnalysis.otrasTareasCount}</span>
                </div>
                <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all duration-500"
                    style={{
                      width: `${taskAnalysis.totalActividades > 0 ? (taskAnalysis.otrasTareasCount / taskAnalysis.totalActividades) * 100 : 0}%`
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right col: Donut Chart with Total Center */}
            <div className="flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="relative w-36 h-36 flex items-center justify-center">
                {/* SVG Donut Circle */}
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" stroke="currentColor" strokeWidth="16" className="text-slate-200 dark:text-slate-700 fill-none" />
                  {(() => {
                    const total = taskAnalysis.totalActividades || 1;
                    const c = 2 * Math.PI * 40; // ~251.32

                    const pEsc = (taskAnalysis.escalamientosCount / total) * c;
                    const pResg = (taskAnalysis.totalPersonasResguardo / total) * c;
                    const pDesc = (taskAnalysis.descargaFilmicaCount / total) * c;

                    return (
                      <>
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          stroke="#2563EB"
                          strokeWidth="16"
                          strokeDasharray={`${pEsc} ${c - pEsc}`}
                          strokeDashoffset="0"
                          className="fill-none transition-all"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          stroke="#0D9488"
                          strokeWidth="16"
                          strokeDasharray={`${pResg} ${c - pResg}`}
                          strokeDashoffset={`-${pEsc}`}
                          className="fill-none transition-all"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          stroke="#9333EA"
                          strokeWidth="16"
                          strokeDasharray={`${pDesc} ${c - pDesc}`}
                          strokeDashoffset={`-${pEsc + pResg}`}
                          className="fill-none transition-all"
                        />
                      </>
                    );
                  })()}
                </svg>

                {/* Center Label */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                    {taskAnalysis.totalActividades}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    TOTAL
                  </span>
                </div>
              </div>

              {/* Mini Legend */}
              <div className="mt-3 space-y-1 text-[10px] text-slate-600 dark:text-slate-400 w-full px-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    <span>Escalamiento de Datos</span>
                  </div>
                  <span className="font-mono font-bold">
                    {taskAnalysis.totalActividades > 0
                      ? `${Math.round((taskAnalysis.escalamientosCount / taskAnalysis.totalActividades) * 100)}%`
                      : '0%'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-teal-600" />
                    <span>Resguardo de Evidencia</span>
                  </div>
                  <span className="font-mono font-bold">
                    {taskAnalysis.totalActividades > 0
                      ? `${Math.round((taskAnalysis.totalPersonasResguardo / taskAnalysis.totalActividades) * 100)}%`
                      : '0%'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-600" />
                    <span>Descarga de Filmaciones</span>
                  </div>
                  <span className="font-mono font-bold">
                    {taskAnalysis.totalActividades > 0
                      ? `${Math.round((taskAnalysis.descargaFilmicaCount / taskAnalysis.totalActividades) * 100)}%`
                      : '0%'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION B. DISTRIBUCIÓN POR DEPENDENCIA O DESTINO (CON GRÁFICO ESTADÍSTICO)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border-l-4 border-blue-600">
            <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
              B. DISTRIBUCIÓN POR DEPENDENCIA O DESTINO (CON GRÁFICO ESTADÍSTICO)
            </h4>
          </div>

          <div>
            <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-2">
              GRÁFICO: DEPENDENCIAS CON MAYOR INTERVENCIÓN
            </h5>
            <div className="space-y-2">
              {dependencyMatrix.slice(0, 4).map((d, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-44 truncate">
                    {d.dependencia}
                  </span>
                  <div className="flex-1 h-5 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden relative">
                    <div
                      className={`h-full rounded-md flex items-center px-2 text-[10px] font-bold text-white transition-all ${
                        i === 0 ? 'bg-blue-600' : i === 1 ? 'bg-teal-600' : 'bg-indigo-600'
                      }`}
                      style={{
                        width: `${Math.max(12, (d.total / (dependencyMatrix[0]?.total || 1)) * 100)}%`
                      }}
                    >
                      {d.total} casos
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Matrix Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-blue-100/60 dark:bg-blue-950/40 text-[10px] font-bold text-blue-900 dark:text-blue-300 uppercase border-b border-blue-200 dark:border-blue-900">
                  <th className="p-2.5">Dependencia / Unidad</th>
                  <th className="p-2.5 text-center">Escalam.</th>
                  <th className="p-2.5 text-center">Resg. Evid.</th>
                  <th className="p-2.5 text-center">Resg. C/Esc</th>
                  <th className="p-2.5 text-center">Desc. Film</th>
                  <th className="p-2.5 text-center">Otras</th>
                  <th className="p-2.5 text-right font-black">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dependencyMatrix.map((d, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{d.dependencia}</td>
                    <td className="p-2.5 text-center font-mono">{d.escalam}</td>
                    <td className="p-2.5 text-center font-mono font-bold text-teal-600">{d.resgEvid}</td>
                    <td className="p-2.5 text-center font-mono">{d.resgCEsc}</td>
                    <td className="p-2.5 text-center font-mono">{d.descFilm}</td>
                    <td className="p-2.5 text-center font-mono">{d.otras}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-blue-700 dark:text-blue-400">{d.total}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-bold text-xs border-t-2 border-slate-300 dark:border-slate-700">
                  <td className="p-2.5 uppercase text-slate-900 dark:text-white">TOTAL ACUMULADO</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.escalamientosCount}</td>
                  <td className="p-2.5 text-center font-mono text-teal-600">{taskAnalysis.totalPersonasResguardo}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.resguardoConEscalamientoCount}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.descargaFilmicaCount}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.otrasTareasCount}</td>
                  <td className="p-2.5 text-right font-mono font-black text-blue-700 dark:text-blue-300">
                    {taskAnalysis.totalActividades}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* =========================================================================
            SECTION C. INFLUENCIA Y ESTADÍSTICA POR JUZGADOS / ÓRGANOS JUDICIALES
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border-l-4 border-blue-600">
            <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
              C. INFLUENCIA Y ESTADÍSTICA POR JUZGADOS / ÓRGANOS JUDICIALES (CON GRÁFICO)
            </h4>
          </div>

          <div>
            <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-2">
              GRÁFICO: JUZGADOS CON MAYOR ACTIVIDAD REGISTRADA
            </h5>
            <div className="space-y-2">
              {courtMatrix.slice(0, 4).map((c, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-44 truncate">
                    {c.juzgado}
                  </span>
                  <div className="flex-1 h-5 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden relative">
                    <div
                      className={`h-full rounded-md flex items-center px-2 text-[10px] font-bold text-white transition-all ${
                        i === 0 ? 'bg-indigo-700' : 'bg-blue-600'
                      }`}
                      style={{
                        width: `${Math.max(12, (c.total / (courtMatrix[0]?.total || 1)) * 100)}%`
                      }}
                    >
                      {c.total} req.
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Courts Matrix Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-blue-100/60 dark:bg-blue-950/40 text-[10px] font-bold text-blue-900 dark:text-blue-300 uppercase border-b border-blue-200 dark:border-blue-900">
                  <th className="p-2.5">Juzgado / Unidad judicial</th>
                  <th className="p-2.5 text-center">Escalam.</th>
                  <th className="p-2.5 text-center">Resg. Evid.</th>
                  <th className="p-2.5 text-center">Resg. C/Esc</th>
                  <th className="p-2.5 text-center">Desc. Film</th>
                  <th className="p-2.5 text-center">Otras</th>
                  <th className="p-2.5 text-right font-black">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {courtMatrix.map((c, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{c.juzgado}</td>
                    <td className="p-2.5 text-center font-mono">{c.escalam}</td>
                    <td className="p-2.5 text-center font-mono font-bold text-teal-600">{c.resgEvid}</td>
                    <td className="p-2.5 text-center font-mono">{c.resgCEsc}</td>
                    <td className="p-2.5 text-center font-mono">{c.descFilm}</td>
                    <td className="p-2.5 text-center font-mono">{c.otras}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-blue-700 dark:text-blue-400">{c.total}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-bold text-xs border-t-2 border-slate-300 dark:border-slate-700">
                  <td className="p-2.5 uppercase text-slate-900 dark:text-white">TOTAL ACUMULADO</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.escalamientosCount}</td>
                  <td className="p-2.5 text-center font-mono text-teal-600">{taskAnalysis.totalPersonasResguardo}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.resguardoConEscalamientoCount}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.descargaFilmicaCount}</td>
                  <td className="p-2.5 text-center font-mono">{taskAnalysis.otrasTareasCount}</td>
                  <td className="p-2.5 text-right font-mono font-black text-blue-700 dark:text-blue-300">
                    {taskAnalysis.totalActividades}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* =========================================================================
            SECTION D. DISCRIMINADO POR TIPO DE REQUERIMIENTO (CON OFICIO VS FALTA OFICIO)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border-l-4 border-blue-600">
            <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
              D. DISCRIMINADO POR TIPO DE REQUERIMIENTO (CON OFICIO VS. FALTA OFICIO - CON GRÁFICOS)
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            {/* Donut of Con Oficio vs Falta Oficio */}
            <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" stroke="#E2E8F0" strokeWidth="16" className="fill-none" />
                  {(() => {
                    const total = filteredExpedientes.length || 1;
                    const c = 2 * Math.PI * 40;
                    const pCon = (taskAnalysis.conOficioCount / total) * c;
                    return (
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="#16A34A"
                        strokeWidth="16"
                        strokeDasharray={`${pCon} ${c - pCon}`}
                        className="fill-none"
                      />
                    );
                  })()}
                </svg>
                <div className="absolute inset-0 flex items-center justify-center font-mono font-black text-lg text-slate-800 dark:text-white">
                  {filteredExpedientes.length}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600" />
                  <span className="font-bold text-emerald-800 dark:text-emerald-400">
                    CON OFICIO: {taskAnalysis.conOficioCount} ({filteredExpedientes.length > 0 ? Math.round((taskAnalysis.conOficioCount / filteredExpedientes.length) * 100) : 0}%)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-orange-600" />
                  <span className="font-bold text-orange-700 dark:text-orange-400">
                    FALTA DE OFICIO: {taskAnalysis.faltaOficioCount} ({filteredExpedientes.length > 0 ? Math.round((taskAnalysis.faltaOficioCount / filteredExpedientes.length) * 100) : 0}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Comparison Table */}
            <div className="md:col-span-2 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold text-slate-600 uppercase border-b">
                    <th className="p-2">Tipo de Requerimiento</th>
                    <th className="p-2 text-center text-emerald-700">Con Oficio</th>
                    <th className="p-2 text-center text-orange-700">Falta Oficio</th>
                    <th className="p-2 text-center font-bold">Total Casos</th>
                    <th className="p-2 text-center text-blue-700">Entregados</th>
                    <th className="p-2">Gráfico Comparativo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {reqComparison.map((r, i) => (
                    <tr key={i}>
                      <td className="p-2 text-slate-800 dark:text-slate-200">{r.req}</td>
                      <td className="p-2 text-center font-mono text-emerald-700 font-bold">{r.conOficio}</td>
                      <td className="p-2 text-center font-mono text-orange-700 font-bold">{r.faltaOficio}</td>
                      <td className="p-2 text-center font-mono font-bold">{r.totalCasos}</td>
                      <td className="p-2 text-center font-mono text-blue-700">{r.entregados}</td>
                      <td className="p-2 w-32">
                        <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                          <div
                            className="h-full bg-emerald-600"
                            style={{
                              width: `${(r.conOficio / (r.totalCasos || 1)) * 100}%`
                            }}
                          />
                          <div
                            className="h-full bg-orange-500"
                            style={{
                              width: `${(r.faltaOficio / (r.totalCasos || 1)) * 100}%`
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t">
                    <td className="p-2 uppercase">TOTAL CONSOLIDADO</td>
                    <td className="p-2 text-center font-mono text-emerald-700">{taskAnalysis.conOficioCount}</td>
                    <td className="p-2 text-center font-mono text-orange-700">{taskAnalysis.faltaOficioCount}</td>
                    <td className="p-2 text-center font-mono">{filteredExpedientes.length}</td>
                    <td className="p-2 text-center font-mono text-blue-700">
                      {reqComparison.reduce((acc, curr) => acc + curr.entregados, 0)}
                    </td>
                    <td className="p-2">
                      <div className="h-2 w-full bg-emerald-600 rounded-full" />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* =========================================================================
            SECTION F. ESTADÍSTICA DE CHARLAS OPERATIVAS REALIZADAS
           ========================================================================= */}
        <div className="space-y-3">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border-l-4 border-blue-600">
            <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
              F. CHARLAS Y PREVENCIÓN COMUNITARIA (TOTAL: {filteredCharlas.length} CHARLAS)
            </h4>
          </div>

          {filteredCharlas.length === 0 ? (
            <p className="text-xs text-slate-500 italic pl-3">
              No se registran charlas en el período para ninguna localidad.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-1">
              {filteredCharlas.map((ch) => (
                <div
                  key={ch.id}
                  className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="font-bold text-slate-800 dark:text-slate-200">{ch.temaTratado}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Fecha: {ch.fecha} {ch.hora ? `• Hora: ${ch.hora} hs` : ''} • Localidad: {ch.localidad}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                    Lugar / Institución: {ch.lugarInstitucion}
                  </div>
                  <div className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                    Disertante Designado: {ch.personalDesignado || '-'}
                  </div>
                  {ch.observaciones && (
                    <div className="text-[11px] text-slate-500 italic">
                      Obs.: {ch.observaciones}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* =========================================================================
            SECTION G. APARTADO: CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (PPI)
           ========================================================================= */}
        <div className="space-y-3">
          <div className="bg-sky-50 dark:bg-sky-950/40 px-3 py-1.5 rounded-lg border-l-4 border-sky-500">
            <h4 className="text-xs font-bold text-sky-900 dark:text-sky-200 uppercase">
              G. APARTADO: CAUSAS CON PERSONAL POLICIAL INVOLUCRADO (TOTAL: {taskAnalysis.ppiCount} CASOS)
            </h4>
          </div>

          <div className="text-xs font-mono font-bold text-sky-700 dark:text-sky-400 pl-3">
            RESUMEN PPI: {taskAnalysis.ppiCount} causas identificadas | Con Oficio: {taskAnalysis.ppiConOficio} | Falta Oficio: {taskAnalysis.ppiSinOficio}
          </div>

          {taskAnalysis.ppiCount === 0 ? (
            <p className="text-xs text-slate-500 italic pl-3">
              No se registran causas con personal policial involucrado en el período seleccionado.
            </p>
          ) : (
            <div className="space-y-2 pl-1">
              {filteredExpedientes
                .filter((e) => e.customFieldsJson?.includes('"isPPI":true'))
                .map((exp) => {
                  let c: any = {};
                  try {
                    c = exp.customFieldsJson ? JSON.parse(exp.customFieldsJson) : {};
                  } catch {
                    // ignore
                  }
                  return (
                    <div
                      key={exp.id}
                      onClick={() => onNavigate?.('ppi')}
                      className="p-3 bg-sky-50/50 dark:bg-sky-950/20 rounded-xl border border-sky-200 dark:border-sky-900/60 text-xs flex justify-between items-center cursor-pointer hover:bg-sky-100/60 dark:hover:bg-sky-900/30 transition-colors"
                      title="Haga clic para ver en el Módulo Especial PPI"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold font-mono text-sky-800 dark:text-sky-300">
                            Expte N° {exp.nroExpediente}/{exp.anio}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            • Efectivo: {c.ppiJerarquia || ''} {c.ppiApellidoNombre || 'Sin Asignar'} (Plaza: {c.ppiPlaza || 'S/P'})
                          </span>
                        </div>
                        <span className="text-slate-700 dark:text-slate-300 block mt-0.5">
                          {exp.caratula}
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Juzgado: {exp.juzgado} • Instr: {exp.personalAsignado || 'S/D'} • Requerimiento: {exp.tipoRequerimiento}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200 whitespace-nowrap ml-2">
                        {exp.estado}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        {/* =========================================================================
            SECTION H. ESTADÍSTICAS DE DENUNCIAS Y EXPEDIENTES (SUMARIOS / JUDICIALES / JUZGADOS)
           ========================================================================= */}
        <div className="space-y-4">
          <div className="bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
              H. DENUNCIAS Y EXPEDIENTES — SUMARIOS DE PREVENCIÓN, EXPEDIENTES JUDICIALES Y JUZGADOS
            </h4>
            <button
              type="button"
              onClick={() => onNavigate?.('denuncias')}
              className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline flex items-center gap-1"
            >
              <span>Ver módulo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Actuaciones</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {denunciasStats.total}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Sumarios de Prevención</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {denunciasStats.sumariosCount}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Expedientes Judiciales</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                {denunciasStats.expedientesJudCount}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Con Pers. Policial (PPI)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {denunciasStats.conPpiCount}
              </div>
            </div>
          </div>

          {/* Gráficos de Denuncias: Donut Tipo de Diligencia + Sumarios por Delito */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" stroke="#E2E8F0" strokeWidth="16" className="fill-none dark:stroke-slate-700" />
                  {(() => {
                    const total = denunciasStats.total || 1;
                    const c = 2 * Math.PI * 40;
                    const pSum = (denunciasStats.sumariosCount / total) * c;
                    const pExp = (denunciasStats.expedientesJudCount / total) * c;
                    return (
                      <>
                        {denunciasStats.sumariosCount > 0 && (
                          <circle
                            cx="50"
                            cy="50"
                            r="40"
                            stroke="#2563EB"
                            strokeWidth="16"
                            strokeDasharray={`${pSum} ${c - pSum}`}
                            strokeDashoffset="0"
                            className="fill-none"
                          />
                        )}
                        {denunciasStats.expedientesJudCount > 0 && (
                          <circle
                            cx="50"
                            cy="50"
                            r="40"
                            stroke="#4F46E5"
                            strokeWidth="16"
                            strokeDasharray={`${pExp} ${c - pExp}`}
                            strokeDashoffset={`-${pSum}`}
                            className="fill-none"
                          />
                        )}
                      </>
                    );
                  })()}
                </svg>
                <div className="absolute inset-0 flex items-center justify-center font-mono tabular-nums font-black text-lg text-slate-800 dark:text-white">
                  {denunciasStats.total}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-blue-600 shrink-0" />
                  <span className="font-bold text-blue-700 dark:text-blue-400">
                    SUMARIOS: {denunciasStats.sumariosCount} ({denunciasStats.total > 0 ? Math.round((denunciasStats.sumariosCount / denunciasStats.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-indigo-600 shrink-0" />
                  <span className="font-bold text-indigo-700 dark:text-indigo-400">
                    EXPTES. JUD.: {denunciasStats.expedientesJudCount} ({denunciasStats.total > 0 ? Math.round((denunciasStats.expedientesJudCount / denunciasStats.total) * 100) : 0}%)
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-2 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                  GRÁFICO: SUMARIOS DE PREVENCIÓN DISCRIMINADOS POR DELITO
                </h5>
                <span className="text-[10px] font-mono tabular-nums text-slate-500">
                  {denunciasStats.sumariosCount} sumarios
                </span>
              </div>
              {denunciasStats.byDelito.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Sin sumarios registrados en el período.</p>
              ) : (
                <div className="space-y-2">
                  {denunciasStats.byDelito.slice(0, 6).map((item, idx) => {
                    const maxVal = denunciasStats.byDelito[0]?.count || 1;
                    const colors = ['bg-blue-600', 'bg-teal-600', 'bg-indigo-600', 'bg-amber-600', 'bg-sky-600', 'bg-slate-600'];
                    return (
                      <div key={item.delito} className="flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-40 truncate">
                          {item.delito}
                        </span>
                        <div className="flex-1 h-4 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-hidden">
                          <div
                            className={`h-full rounded-md flex items-center px-2 text-[10px] font-bold text-white ${colors[idx % colors.length]}`}
                            style={{ width: `${Math.max(10, (item.count / maxVal) * 100)}%` }}
                          >
                            {item.count}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {denunciasStats.byDelito.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-blue-100/60 dark:bg-blue-950/40 text-[10px] font-bold text-blue-900 dark:text-blue-300 uppercase border-b border-blue-200 dark:border-blue-900">
                    <th className="p-2.5">Delito Imputado (Sumarios de Prevención)</th>
                    <th className="p-2.5 text-center">Sumarios</th>
                    <th className="p-2.5 text-center">Participación (%)</th>
                    <th className="p-2.5 text-right">Con PPI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(() => {
                    const totalDel = denunciasStats.byDelito.reduce((acc, d) => acc + d.count, 0) || 1;
                    return denunciasStats.byDelito.map((row) => (
                      <tr key={row.delito} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{row.delito}</td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                          {row.count}
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {Math.round((row.count / totalDel) * 100)}%
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                          {row.conPpi}
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          )}

          {denunciasStats.byJuzgado.length === 0 ? (
            <p className="text-xs text-slate-500 italic pl-1">
              No se registran Denuncias ni Expedientes Judiciales en el período seleccionado.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <h5 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-2">
                  GRÁFICO: DENUNCIAS Y EXPEDIENTES POR JUZGADO INTERVINIENTE
                </h5>
                <div className="space-y-2">
                  {denunciasStats.byJuzgado.slice(0, 6).map((j) => {
                    const maxJ = denunciasStats.byJuzgado[0]?.total || 1;
                    const sumPct = (j.sumarios / maxJ) * 100;
                    const expPct = (j.expedientesJud / maxJ) * 100;
                    return (
                      <div key={j.juzgado} className="flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-44 truncate">
                          {j.juzgado}
                        </span>
                        <div className="flex-1 h-5 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden flex">
                          {j.sumarios > 0 && (
                            <div
                              className="h-full bg-blue-600 flex items-center justify-center text-[10px] font-bold text-white px-1.5"
                              style={{ width: `${Math.max(8, sumPct)}%` }}
                              title={`Sumarios: ${j.sumarios}`}
                            >
                              {j.sumarios}
                            </div>
                          )}
                          {j.expedientesJud > 0 && (
                            <div
                              className="h-full bg-indigo-600 flex items-center justify-center text-[10px] font-bold text-white px-1.5"
                              style={{ width: `${Math.max(8, expPct)}%` }}
                              title={`Expedientes Judiciales: ${j.expedientesJud}`}
                            >
                              {j.expedientesJud}
                            </div>
                          )}
                        </div>
                        <span className="text-xs font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 w-10 text-right">
                          {j.total}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-blue-100/60 dark:bg-blue-950/40 text-[10px] font-bold text-blue-900 dark:text-blue-300 uppercase border-b border-blue-200 dark:border-blue-900">
                      <th className="p-2.5">Juzgado Interviniente</th>
                      <th className="p-2.5 text-center">Sumarios de Prevención</th>
                      <th className="p-2.5 text-center">Expedientes Judiciales</th>
                      <th className="p-2.5 text-right font-black">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {denunciasStats.byJuzgado.map((row) => (
                      <tr key={row.juzgado} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{row.juzgado}</td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                          {row.sumarios}
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                          {row.expedientesJud}
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {row.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-bold text-xs border-t-2 border-slate-300 dark:border-slate-700">
                      <td className="p-2.5 uppercase text-slate-900 dark:text-white">TOTAL ACUMULADO</td>
                      <td className="p-2.5 text-center font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {denunciasStats.sumariosCount}
                      </td>
                      <td className="p-2.5 text-center font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                        {denunciasStats.expedientesJudCount}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-black text-slate-900 dark:text-white">
                        {denunciasStats.total}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PDF Document Preview Modal */}
      {pdfPreviewBlob && (
        <PdfPreviewModal
          isOpen={true}
          pdfBlob={pdfPreviewBlob.blob}
          title={pdfPreviewBlob.title}
          filename={pdfPreviewBlob.filename}
          paperSize={dashboardPdfFormat.paperSize}
          orientation={dashboardPdfFormat.orientation}
          onChangeFormat={handleChangeDashboardPdfFormat}
          onClose={() => setPdfPreviewBlob(null)}
        />
      )}
    </div>
  );
};
