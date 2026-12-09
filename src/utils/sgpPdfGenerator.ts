import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  InstitutionalConfig,
  Expediente,
  Personal,
  Movil,
  Reparacion,
  Recargo,
  Charla,
  Licencia,
  PersonalCustomFields,
  DenunciaRegistro
} from '../types/sgp';
import { CuatrienioResumen } from './licenciasCuatrienio';
import {
  renderDonutChartPng,
  renderHorizontalBarsPng,
  renderGroupedBarsPng,
  PDF_CHART_PALETTE
} from './pdfCharts';
import { getInformeTecnicoSerie } from './informeTecnicoHelper';

export type SgpPaperSize = 'a4' | 'legal' | 'letter';
export type SgpOrientation = 'portrait' | 'landscape';

export interface SgpPdfOptions {
  paperSize?: SgpPaperSize;
  orientation?: SgpOrientation;
  visibleColumns?: Record<string, boolean>;
}

export interface PersonalRosterOptions extends SgpPdfOptions {
  discriminarGrupos?: boolean;
  estadoRevista?: 'ALL' | 'DISPONIBLE' | 'LICENCIA';
}

export function safeText(val: any, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s.length > 0 ? s : fallback;
}

function ensurePdfSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 16) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawChartInBox(
  doc: jsPDF,
  dataUrl: string,
  x: number,
  y: number,
  boxW: number,
  boxH: number
) {
  try {
    const props = (doc as any).getImageProperties?.(dataUrl);
    if (props && props.width > 0 && props.height > 0) {
      const ratio = props.width / props.height;
      let drawW = boxW;
      let drawH = boxW / ratio;
      if (drawH > boxH) {
        drawH = boxH;
        drawW = boxH * ratio;
      }
      const offsetX = x + (boxW - drawW) / 2;
      const offsetY = y + (boxH - drawH) / 2;
      doc.addImage(dataUrl, 'PNG', offsetX, offsetY, drawW, drawH);
      return;
    }
  } catch {
    // fallback below
  }
  doc.addImage(dataUrl, 'PNG', x, y, boxW, boxH);
}

/**
 * Draws the official Formosa police letterhead with dual logos and centered typography
 */
export function drawSgpHeader(
  doc: jsPDF,
  config?: InstitutionalConfig,
  reportTitle?: string,
  subTitle?: string
): number {
  const cfg = config || ({} as InstitutionalConfig);
  const pageWidth = doc.internal.pageSize.getWidth();

  const leftLogo = cfg.logoLeftUrl || '/logo-policia-formosa.png';
  const rightLogo = cfg.logoRightUrl || cfg.logoDataUrl || '/logo-sisdic.png';
  const mottoLeft = cfg.mottoLeft ?? '"La seguridad pública es una construcción colectiva"';
  const mottoRight = cfg.mottoRight ?? 'D.G.P.C.';

  // 1. Left Logo (Escudo Policía de Formosa)
  try {
    if (leftLogo && (leftLogo.startsWith('data:image') || typeof Image !== 'undefined')) {
      doc.addImage(leftLogo, 'PNG', 14, 7, 18, 18);
    } else {
      throw new Error('Not loaded');
    }
  } catch {
    doc.setDrawColor(30, 58, 138);
    doc.circle(23, 16, 8);
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text('POLICÍA', 23, 16.5, { align: 'center' });
  }

  if (mottoLeft) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5);
    doc.setTextColor(100, 116, 139);
    const splitMotto = doc.splitTextToSize(safeText(mottoLeft), 28);
    doc.text(splitMotto, 23, 27, { align: 'center' });
  }

  // 2. Right Logo (Escudo D.G.P.C.)
  const rightX = pageWidth - 14 - 18;
  try {
    if (rightLogo && (rightLogo.startsWith('data:image') || typeof Image !== 'undefined')) {
      doc.addImage(rightLogo, 'PNG', rightX, 7, 18, 18);
    } else {
      throw new Error('Not loaded');
    }
  } catch {
    doc.setDrawColor(30, 58, 138);
    doc.circle(rightX + 9, 16, 8);
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text('D.G.P.C.', rightX + 9, 16.5, { align: 'center' });
  }

  if (mottoRight) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(mottoRight), rightX + 9, 27, { align: 'center' });
  }

  // 3. Center Typography (Deep Police Blue #1E3A8A, Centered)
  const centerX = pageWidth / 2;
  let endHeaderY = 32;

  if (cfg.headerLines && cfg.headerLines.length > 0) {
    let lineY = 10;
    cfg.headerLines.forEach((line) => {
      const fontSize =
        line.size === 'XL' ? 9.5 : line.size === 'LG' ? 8.5 : line.size === 'MD' ? 7.5 : line.size === 'SM' ? 6.5 : 5.5;

      const [r, g, b] =
        line.color === 'AZUL_POLICIAL'
          ? [30, 58, 138]
          : line.color === 'GRIS_OSCURO'
          ? [51, 65, 85]
          : line.color === 'GRIS_SUAVE'
          ? [100, 116, 139]
          : [15, 23, 42];

      const lineText = safeText(line.text, '');
      if (lineText) {
        doc.setFont('helvetica', line.bold ? 'bold' : 'normal');
        doc.setFontSize(fontSize);
        doc.setTextColor(r, g, b);
        doc.text(lineText, centerX, lineY, { align: 'center' });

        if (line.underline) {
          const textW = doc.getTextWidth(lineText);
          doc.setDrawColor(r, g, b);
          doc.setLineWidth(0.3);
          doc.line(centerX - textW / 2, lineY + 0.8, centerX + textW / 2, lineY + 0.8);
        }
      }

      lineY += fontSize >= 9 ? 4.5 : fontSize >= 8 ? 4.2 : fontSize >= 7 ? 3.8 : 3.3;
    });
    endHeaderY = Math.max(lineY + 1.5, 31);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(cfg.policeForce || 'POLICÍA DE LA PROVINCIA DE FORMOSA').toUpperCase(), centerX, 11, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(safeText(cfg.division || 'DIVISIÓN INVESTIGACIÓN CIBERCRIMEN').toUpperCase(), centerX, 15.5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    const subText = safeText(cfg.subdivision || 'DELEGACIÓN POLICÍA CIENTÍFICA LAGUNA BLANCA').toUpperCase();
    doc.text(subText, centerX, 19.5, { align: 'center' });
    const subW = doc.getTextWidth(subText);
    doc.setDrawColor(30, 58, 138);
    doc.setLineWidth(0.3);
    doc.line(centerX - subW / 2, 20.3, centerX + subW / 2, 20.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      safeText(cfg.addressLine1 || 'Calle San Martín e H. Irigoyen - Bº Centro - Laguna Blanca - C.P. 3613'),
      centerX,
      24,
      { align: 'center' }
    );
    doc.text(
      safeText(cfg.addressLine2 || 'Tel.: 3704-040169 / E-mail: pol.delgcrimlagunablanca@formosa.gov.ar'),
      centerX,
      27.5,
      { align: 'center' }
    );
    endHeaderY = 31;
  }

  // Thin dividing line
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(14, endHeaderY + 1, pageWidth - 14, endHeaderY + 1);

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText(reportTitle, 'REPORTE OFICIAL'), 14, endHeaderY + 7);

  if (subTitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(safeText(subTitle), 14, endHeaderY + 11.5);
    return endHeaderY + 16;
  }

  return endHeaderY + 12;
}

/**
 * Draws official signature block without seal
 */
export function drawSgpSignatureBlock(doc: jsPDF, config?: InstitutionalConfig, startY?: number) {
  const cfg = config || ({} as InstitutionalConfig);
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const y = startY && startY < pageHeight - 35 ? startY + 14 : pageHeight - 25;

  const boxWidth = 70;
  const rightX = pageWidth - 14 - boxWidth;

  // Clean signature line without any stamp seal
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.5);
  doc.line(rightX, y, rightX + boxWidth, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 58, 138);
  const footerTitle = safeText(cfg.footerTitle, 'Jefe Delegación D.D.P.C.L.B.');
  doc.text(footerTitle, rightX + boxWidth / 2, y + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  const footerName = safeText(cfg.footerName, 'Firma y Sello de la Superioridad');
  doc.text(footerName, rightX + boxWidth / 2, y + 8.5, { align: 'center' });
  doc.text('Firma y Aclaración', rightX + boxWidth / 2, y + 12.5, { align: 'center' });

  const footerText = safeText(cfg.textoPiePaginaPdf, '');
  if (footerText) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(footerText, 14, pageHeight - 6);
  }
}

/**
 * Calculate Antiguedad helper
 */
export function calculateAntiguedad(fechaIngreso?: string): number {
  if (!fechaIngreso) return 0;
  let anioIngreso = 0;
  if (fechaIngreso.includes('/')) {
    const parts = fechaIngreso.split('/');
    anioIngreso = parseInt(parts[2] || parts[0], 10);
  } else if (fechaIngreso.includes('-')) {
    const parts = fechaIngreso.split('-');
    anioIngreso = parseInt(parts[0], 10);
  }
  if (!anioIngreso || isNaN(anioIngreso)) return 0;
  const diff = new Date().getFullYear() - anioIngreso;
  return diff > 0 ? diff : 0;
}

/**
 * Calculate Age helper
 */
export function calculateEdad(fechaNacimiento?: string): string {
  if (!fechaNacimiento) return '-';
  let anioNac = 0;
  if (fechaNacimiento.includes('/')) {
    const parts = fechaNacimiento.split('/');
    anioNac = parseInt(parts[2], 10);
  } else if (fechaNacimiento.includes('-')) {
    const parts = fechaNacimiento.split('-');
    anioNac = parseInt(parts[0], 10);
  }
  if (!anioNac || isNaN(anioNac)) return '-';
  const age = new Date().getFullYear() - anioNac;
  return age > 0 ? `${age} años` : '-';
}

/* =========================================================================================
   1. DASHBOARD EXECUTIVE REPORT
   ========================================================================================= */

export interface DashboardDelitoStat {
  delito: string;
  count: number;
  conPpi?: number;
}

export interface DashboardDenunciasSummary {
  total: number;
  sumarios: number;
  expedientesJud: number;
  conPpi: number;
  byDelito?: DashboardDelitoStat[];
  byJuzgado: { juzgado: string; sumarios: number; expedientesJud: number; total: number }[];
}

export function generateSgpDashboardReportDoc(
  config?: InstitutionalConfig,
  yearSelected = '2026',
  periodLabel = 'Período Oficial',
  stats?: {
    totalExpedientes?: number;
    enTramite?: number;
    elevados?: number;
    vencidos?: number;
    totalPersonasResguardo?: number;
    ppiCount?: number;
    movilesOperativos?: number;
    movilesTaller?: number;
  },
  reqDistribution: { req: string; count: number }[] = [],
  courtDistribution: { court: string; count: number }[] = [],
  options?: SgpPdfOptions,
  denunciasSummary?: DashboardDenunciasSummary
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - 28;

  const st = stats || {
    totalExpedientes: 0,
    enTramite: 0,
    elevados: 0,
    vencidos: 0,
    totalPersonasResguardo: 0,
    ppiCount: 0,
    movilesOperativos: 0,
    movilesTaller: 0
  };

  const reqList = Array.isArray(reqDistribution) ? reqDistribution : [];
  const courtList = Array.isArray(courtDistribution) ? courtDistribution : [];

  const startY = drawSgpHeader(
    doc,
    config,
    `INFORME ESTADÍSTICO DE GESTIÓN POLICIAL - AÑO ${yearSelected}`,
    `Período: ${periodLabel} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
  );

  const summaryRows: any[][] = [
    ['Expedientes Totales Registrados', `${st.totalExpedientes ?? 0}`, `Causas ingresadas año ${yearSelected}`],
    ['Expedientes en Trámite Activo', `${st.enTramite ?? 0}`, `En diligenciamiento por la instrucción`],
    ['Expedientes Diligenciados / Elevados', `${st.elevados ?? 0}`, `Elevados con nota y recibo formal`],
    ['Expedientes Vencidos', `${st.vencidos ?? 0}`, (st.vencidos ?? 0) > 0 ? 'ALERTA: Plazo judicial caducado' : 'Sin atrasos'],
    ['Personas en Resguardo de Evidencia', `${st.totalPersonasResguardo ?? 0}`, 'Suma estricta por personas vinculadas'],
    ['Causas con Personal Policial Involucrado (PPI)', `${st.ppiCount ?? 0}`, 'Sujetas a informe sumarial interno'],
    ['Parque Automotor Operativo', `${st.movilesOperativos ?? 0} operativos`, `${st.movilesTaller ?? 0} en taller mecánico`]
  ];

  if (denunciasSummary) {
    summaryRows.push([
      'Denuncias y Expedientes (Sumarios / Exptes. Jud.)',
      `${denunciasSummary.total}`,
      `Sumarios Prev.: ${denunciasSummary.sumarios} | Exptes. Jud.: ${denunciasSummary.expedientesJud} | PPI: ${denunciasSummary.conPpi}`
    ]);
  }

  autoTable(doc, {
    startY,
    head: [['Indicador Operativo', 'Cómputo Oficial', 'Situación / Regla']],
    body: summaryRows,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.3 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 7;

  // Embedded Chart 1: Tareas Operativas + Estado de Expedientes
  const reqBarImg = renderHorizontalBarsPng(
    'Gráfico: Distribución por Tipo de Requerimiento',
    reqList.map((r, i) => ({
      label: safeText(r.req, 'Requerimiento'),
      value: r.count ?? 0,
      color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
    })),
    'Sin requerimientos registrados'
  );
  const expDonutImg = renderDonutChartPng(
    'Estado de Expedientes Judiciales',
    [
      { label: 'En Trámite', value: st.enTramite ?? 0, color: '#2563EB' },
      { label: 'Elevados / Dilig.', value: st.elevados ?? 0, color: '#0D9488' },
      { label: 'Vencidos', value: st.vencidos ?? 0, color: '#BE123C' }
    ],
    'EXPEDIENTES'
  );

  if (reqBarImg || expDonutImg) {
    const chartH = orientation === 'landscape' ? 44 : 42;
    currentY = ensurePdfSpace(doc, currentY, chartH + 4);
    const halfW = (contentW - 4) / 2;
    if (expDonutImg && reqBarImg) {
      drawChartInBox(doc, expDonutImg, 14, currentY, halfW, chartH);
      drawChartInBox(doc, reqBarImg, 14 + halfW + 4, currentY, halfW, chartH);
    } else if (reqBarImg) {
      drawChartInBox(doc, reqBarImg, 14, currentY, contentW, chartH);
    } else if (expDonutImg) {
      drawChartInBox(doc, expDonutImg, 14, currentY, halfW, chartH);
    }
    currentY += chartH + 6;
  }

  currentY = ensurePdfSpace(doc, currentY, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 138);
  doc.text('DISTRIBUCIÓN POR TIPO DE REQUERIMIENTO (Cómputo de Personas en Resguardos)', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Tipo de Requerimiento Operativo / Pericial', 'Cantidad / Personas']],
    body: reqList.length > 0
      ? reqList.map((r) => [safeText(r.req, 'Requerimiento'), (r.count ?? 0).toString()])
      : [['Sin requerimientos registrados', '0']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  currentY = (doc as any).lastAutoTable.finalY + 7;

  // Embedded Chart 2: Juzgados / Fiscalías (Expedientes)
  if (courtList.length > 0) {
    const courtBarImg = renderHorizontalBarsPng(
      'Gráfico: Expedientes por Juzgado / Fiscalía',
      courtList.map((c, i) => ({
        label: safeText(c.court, 'Juzgado'),
        value: c.count ?? 0,
        color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
      }))
    );
    if (courtBarImg) {
      const ch = 44;
      currentY = ensurePdfSpace(doc, currentY, ch + 4);
      drawChartInBox(doc, courtBarImg, 14, currentY, contentW, ch);
      currentY += ch + 6;
    }
  }

  currentY = ensurePdfSpace(doc, currentY, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 138);
  doc.text('DISTRIBUCIÓN POR JUZGADO / FISCALÍA INTERVINIENTE', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Juzgado / Fuero Judicial', 'Expedientes Tramitados']],
    body: courtList.length > 0
      ? courtList.map((c) => [safeText(c.court, 'Juzgado'), (c.count ?? 0).toString()])
      : [['Sin juzgados registrados', '0']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  if (denunciasSummary) {
    currentY = (doc as any).lastAutoTable.finalY + 8;
    const delitoStats = Array.isArray(denunciasSummary.byDelito) ? denunciasSummary.byDelito : [];

    // Embedded Charts 3 & 4: Denuncias (Sumarios vs Exptes Jud) + Sumarios por Delito
    const denDonutImg = renderDonutChartPng(
      'Denuncias: Sumarios vs Exptes. Judiciales',
      [
        { label: 'Sumarios de Prevención', value: denunciasSummary.sumarios, color: '#2563EB' },
        { label: 'Expedientes Judiciales', value: denunciasSummary.expedientesJud, color: '#4F46E5' }
      ],
      'ACTUACIONES'
    );
    const delitosImg = renderHorizontalBarsPng(
      'Gráfico: Sumarios Discriminados por Delito',
      delitoStats.map((d, i) => ({
        label: d.delito,
        value: d.count,
        color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
      })),
      'Sin sumarios discriminados por delito'
    );

    if (denDonutImg || delitosImg) {
      const ch = 44;
      currentY = ensurePdfSpace(doc, currentY, ch + 6);
      const halfW = (contentW - 4) / 2;
      if (denDonutImg && delitosImg) {
        drawChartInBox(doc, denDonutImg, 14, currentY, halfW, ch);
        drawChartInBox(doc, delitosImg, 14 + halfW + 4, currentY, halfW, ch);
      } else if (denDonutImg) {
        drawChartInBox(doc, denDonutImg, 14, currentY, halfW, ch);
      } else if (delitosImg) {
        drawChartInBox(doc, delitosImg, 14, currentY, contentW, ch);
      }
      currentY += ch + 6;
    }

    // Table: Sumarios discriminados por Delito
    currentY = ensurePdfSpace(doc, currentY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(`SUMARIOS DE PREVENCIÓN DISCRIMINADOS POR DELITO (Total Sumarios: ${denunciasSummary.sumarios})`, 14, currentY);

    const totalDelitoMentions = delitoStats.reduce((acc, d) => acc + d.count, 0) || 1;
    autoTable(doc, {
      startY: currentY + 3,
      head: [['Delito Imputado', 'Sumarios', 'Participación (%)', 'Con PPI']],
      body: delitoStats.length > 0
        ? delitoStats.map((d) => [
            safeText(d.delito, 'Sin especificar'),
            String(d.count),
            `${Math.round((d.count / totalDelitoMentions) * 100)}%`,
            String(d.conPpi ?? 0)
          ])
        : [['Sin delitos registrados en Sumarios de Prevención', '0', '0%', '0']],
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7, cellPadding: 2 }
    });

    currentY = (doc as any).lastAutoTable.finalY + 7;

    // Embedded Chart 5: Denuncias por Juzgado (Grouped Bars)
    if (denunciasSummary.byJuzgado.length > 0) {
      const jImg = renderGroupedBarsPng(
        'Gráfico: Actuaciones de Denuncias por Juzgado',
        ['Sumarios Prev.', 'Exptes. Jud.'],
        ['#2563EB', '#4F46E5'],
        denunciasSummary.byJuzgado.map((j) => ({
          label: safeText(j.juzgado, 'Juzgado'),
          v1: j.sumarios,
          v2: j.expedientesJud
        }))
      );
      if (jImg) {
        const ch = 46;
        currentY = ensurePdfSpace(doc, currentY, ch + 4);
        drawChartInBox(doc, jImg, 14, currentY, contentW, ch);
        currentY += ch + 6;
      }
    }

    currentY = ensurePdfSpace(doc, currentY, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text(
      `DENUNCIAS Y EXPEDIENTES POR JUZGADO (Sumarios: ${denunciasSummary.sumarios} | Exptes. Judiciales: ${denunciasSummary.expedientesJud})`,
      14,
      currentY
    );

    autoTable(doc, {
      startY: currentY + 3,
      head: [['Juzgado Interviniente', 'Sumarios de Prevención', 'Expedientes Judiciales', 'Total']],
      body: denunciasSummary.byJuzgado.length > 0
        ? denunciasSummary.byJuzgado.map((j) => [
            safeText(j.juzgado, 'Juzgado'),
            String(j.sumarios),
            String(j.expedientesJud),
            String(j.total)
          ])
        : [['Sin denuncias registradas en el período', '0', '0', '0']],
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7, cellPadding: 2 }
    });
  }

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable.finalY);
  return doc;
}

export function exportSgpDashboardReportPDF(
  config?: InstitutionalConfig,
  yearSelected = '2026',
  periodLabel = 'Período Oficial',
  stats?: any,
  reqDistribution?: any,
  courtDistribution?: any,
  options?: SgpPdfOptions,
  denunciasSummary?: DashboardDenunciasSummary
) {
  const doc = generateSgpDashboardReportDoc(config, yearSelected, periodLabel, stats, reqDistribution, courtDistribution, options, denunciasSummary);
  doc.save(`SGP_Informe_Gestion_${yearSelected}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   2. EXPEDIENTES LOGBOOK REPORT
   ========================================================================================= */

export function generateExpedientesLogbookDoc(
  config?: InstitutionalConfig,
  expedientesList: Expediente[] = [],
  filterTitle = 'Libro de Registro de Expedientes y Tareas Judiciales',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const list = Array.isArray(expedientesList) ? expedientesList : [];

  const startY = drawSgpHeader(
    doc,
    config,
    'LIBRO DE REGISTRO DE EXPEDIENTES JUDICIALES Y EVIDENCIAS',
    `${filterTitle} • Total Causas: ${list.length} • Dependencia Oficial`
  );

  const rows = list.map((e) => {
    let custom: any = {};
    try {
      custom = e.customFieldsJson ? JSON.parse(e.customFieldsJson) : {};
    } catch {
      // ignore
    }

    const expAnio = `${e.nroExpediente || '-'}/${e.anio || '-'}`;
    const fecha = e.fechaIngreso || '-';

    let oficioTexto = '-';
    if (custom.oficioNro) {
      oficioTexto = `${custom.oficioNro}/${custom.oficioAnio || e.anio || ''}/${custom.oficioLetras || 'S/L'}`;
    } else if (custom.oficioOrigen) {
      oficioTexto = custom.oficioOrigen;
    } else if (e.tipoOficio === 'Sin Oficio') {
      oficioTexto = 'SIN OFICIO';
    } else {
      oficioTexto = e.tipoOficio || '-';
    }

    const juzgado = e.juzgado || '-';
    const dependencia = e.dependenciaSolicitante || custom.dependenciaSolicitante || (e as any).dependenciaOrigen || e.dependencia || '-';
    const tipoReq = custom.informeTecnicoNro && getInformeTecnicoSerie(e.tipoRequerimiento)
      ? `${e.tipoRequerimiento || '-'}\nInf. Téc. N° ${custom.informeTecnicoNro}/${e.anio || ''}`
      : (e.tipoRequerimiento || '-');

    let resumen = custom.resumen || e.caratula || '-';
    if (custom.evidencePersons && custom.evidencePersons.length > 0 && !resumen.includes('Resguardo')) {
      const pText = custom.evidencePersons.map((p: any) => `${p.fullName || ''} (DNI ${p.dni || ''})`).join(', ');
      resumen = `${resumen} | Personas: ${pText}`;
    }

    let tarea = '-';
    if (custom.tareaRealizada) {
      tarea = custom.tareaRealizada;
    } else if (custom.isTareaRealizadaEjecutada) {
      tarea = 'EJECUTADA / REALIZADA';
    } else if (e.estado === 'Diligenciado' || e.estado === 'Elevado') {
      tarea = 'DILIGENCIADA';
    } else {
      tarea = 'En trámite';
    }

    const allCols: { key: string; header: string; val: string }[] = [
      { key: 'expediente', header: 'Expediente/Año', val: expAnio },
      { key: 'fecha', header: 'Fecha', val: fecha },
      { key: 'oficio', header: 'Oficio/Año/Letra', val: oficioTexto },
      { key: 'juzgado', header: 'Juzgado', val: juzgado },
      { key: 'dependencia', header: 'Dependencia', val: dependencia },
      { key: 'tipoReq', header: 'Tipo Req.', val: tipoReq },
      { key: 'resumen', header: 'Resumen', val: resumen },
      { key: 'tarea', header: 'Tarea realizada', val: tarea }
    ];

    const activeCols = options?.visibleColumns
      ? allCols.filter(c => options.visibleColumns![c.key] !== false)
      : allCols;

    return activeCols.map(c => c.val);
  });

  const isPortrait = orientation === 'portrait';

  const defaultColHeaders = [
    { key: 'expediente', header: 'Expediente/Año' },
    { key: 'fecha', header: 'Fecha' },
    { key: 'oficio', header: 'Oficio/Año/Letra' },
    { key: 'juzgado', header: 'Juzgado' },
    { key: 'dependencia', header: 'Dependencia' },
    { key: 'tipoReq', header: 'Tipo Req.' },
    { key: 'resumen', header: 'Resumen' },
    { key: 'tarea', header: 'Tarea realizada' }
  ];

  const finalHeaders = (options?.visibleColumns
    ? defaultColHeaders.filter(c => options.visibleColumns![c.key] !== false)
    : defaultColHeaders
  ).map(c => c.header);

  // Embedded statistical charts for Expedientes logbook
  let tableStartY = startY;
  if (list.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const contentW = pageW - 28;
    const enTramite = list.filter((e) => e.estado === 'En Trámite').length;
    const dilig = list.filter((e) => e.estado === 'Diligenciado' || e.estado === 'Elevado').length;
    const otrosEst = Math.max(0, list.length - enTramite - dilig);
    const reqCounts = new Map<string, number>();
    list.forEach((e) => {
      const r = safeText(e.tipoRequerimiento, 'Otros');
      reqCounts.set(r, (reqCounts.get(r) || 0) + 1);
    });
    const reqArr = Array.from(reqCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length] }));

    const donutImg = renderDonutChartPng(
      'Estado de Expedientes',
      [
        { label: 'En Trámite', value: enTramite, color: '#2563EB' },
        { label: 'Diligenciados / Elevados', value: dilig, color: '#0D9488' },
        ...(otrosEst > 0 ? [{ label: 'Otros Estados', value: otrosEst, color: '#64748B' }] : [])
      ],
      'CAUSAS'
    );
    const barsImg = renderHorizontalBarsPng('Distribución por Requerimiento', reqArr);

    const chartH = 38;
    const halfW = (contentW - 4) / 2;
    if (donutImg && barsImg) {
      drawChartInBox(doc, donutImg, 14, tableStartY, halfW, chartH);
      drawChartInBox(doc, barsImg, 14 + halfW + 4, tableStartY, halfW, chartH);
      tableStartY += chartH + 5;
    }
  }

  autoTable(doc, {
    startY: tableStartY,
    head: [finalHeaders.length > 0 ? finalHeaders : ['Expediente/Año', 'Resumen']],
    body: rows.length > 0
      ? rows
      : [[...finalHeaders.map(() => '-')]],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: isPortrait ? 5.5 : 6.5, cellPadding: isPortrait ? 1.5 : 2, overflow: 'linebreak' },
    didParseCell: (data) => {
      // Highlight PPI rows with celeste
      if (data.section === 'body' && rows.length > 0) {
        const item = list[data.row.index];
        if (item) {
          try {
            const parsed = item.customFieldsJson ? JSON.parse(item.customFieldsJson) : {};
            if (parsed.isPPI) {
              data.cell.styles.fillColor = [224, 242, 254];
              data.cell.styles.textColor = [12, 74, 110];
            }
          } catch {
            // ignore
          }
        }
      }
    }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || tableStartY + 20);
  return doc;
}

export function exportExpedientesLogbookPDF(
  config: InstitutionalConfig,
  expedientesList: Expediente[],
  filterTitle = 'Libro de Registro de Expedientes y Tareas Judiciales',
  options?: SgpPdfOptions
) {
  const doc = generateExpedientesLogbookDoc(config, expedientesList, filterTitle, options);
  doc.save(`SGP_Libro_Expedientes_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   3. PERSONAL ROSTER REPORT (WITH DELEGACION & GROUP DISCRIMINATION)
   ========================================================================================= */

export function generatePersonalRosterDoc(
  config?: InstitutionalConfig,
  personalList: Personal[] = [],
  options?: PersonalRosterOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const list = Array.isArray(personalList) ? personalList : [];

  // Filter by Estado de Revista
  let filtered = [...list];
  if (options?.estadoRevista === 'DISPONIBLE') {
    filtered = filtered.filter((p) => p.disponible);
  } else if (options?.estadoRevista === 'LICENCIA') {
    filtered = filtered.filter((p) => !p.disponible);
  }

  const startY = drawSgpHeader(
    doc,
    config,
    'NÓMINA GENERAL DE PERSONAL POLICIAL Y ESTADO DE REVISTA',
    `Total de Efectivos: ${filtered.length} • Emisión: ${new Date().toLocaleDateString('es-AR')}`
  );

  let rosterStartY = startY;
  if (filtered.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const contentW = pageW - 28;
    const activos = filtered.filter((p) => p.disponible).length;
    const lic = filtered.length - activos;
    const jerMap = new Map<string, number>();
    filtered.forEach((p) => {
      const j = safeText(p.jerarquia, 'Sin jerarquía');
      jerMap.set(j, (jerMap.get(j) || 0) + 1);
    });
    const jerArr = Array.from(jerMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length] }));

    const donutImg = renderDonutChartPng(
      'Situación de Revista',
      [
        { label: 'Activos / Disponibles', value: activos, color: '#0D9488' },
        { label: 'Licencia / No Disp.', value: lic, color: '#D97706' }
      ],
      'EFECTIVOS'
    );
    const barsImg = renderHorizontalBarsPng('Distribución por Jerarquía', jerArr);
    const chartH = 38;
    const halfW = (contentW - 4) / 2;
    if (donutImg && barsImg) {
      drawChartInBox(doc, donutImg, 14, rosterStartY, halfW, chartH);
      drawChartInBox(doc, barsImg, 14 + halfW + 4, rosterStartY, halfW, chartH);
      rosterStartY += chartH + 5;
    }
  }

  const isGrouped = options?.discriminarGrupos === true;

  if (isGrouped && filtered.length > 0) {
    // Group by p.grupo
    const groupsMap = new Map<string, Personal[]>();
    filtered.forEach((p) => {
      const g = (p.grupo && p.grupo.trim()) || 'Sin Guardia / Grupo Asignado';
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g)!.push(p);
    });

    let currentY = rosterStartY;

    Array.from(groupsMap.entries()).forEach(([grupoName, members]) => {
      // Group header bar
      if (currentY > doc.internal.pageSize.getHeight() - 40) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFillColor(30, 58, 138);
      doc.rect(14, currentY, doc.internal.pageSize.getWidth() - 28, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(`GRUPO / SECCIÓN: ${grupoName.toUpperCase()} — (${members.length} Efectivos Registrados)`, 18, currentY + 4.2);

      currentY += 8;

      const groupRows = members.map((p, mIdx) => {
        let custom: any = {};
        try {
          custom = p.customFieldsJson ? JSON.parse(p.customFieldsJson) : {};
        } catch {
          // ignore
        }
        return [
          (mIdx + 1).toString(),
          safeText(p.plaza, '-'),
          safeText(p.jerarquia, '-'),
          safeText(p.apellidoNombre, '-'),
          safeText(p.dni, '-'),
          safeText(custom.cedulaProvincial || p.cedulaProvincial, '-'),
          safeText(p.fechaIngreso, '-'),
          `${calculateAntiguedad(p.fechaIngreso)} años`,
          p.disponible ? 'ACTIVO' : `LICENCIA (${p.motivoNoDisponible || '-'})`,
          custom.armaAsignada || `${custom.armaMarca || '-'} ${custom.armaSerie || ''}`,
          custom.telefono || '-'
        ];
      });

      autoTable(doc, {
        startY: currentY,
        head: [['#', 'Plaza', 'Jerarquía', 'Apellido y Nombre', 'DNI', 'Céd. Prov.', 'Ingreso', 'Antigüedad', 'Situación', 'Armamento', 'Teléfono']],
        body: groupRows,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7, fontStyle: 'bold' },
        styles: { fontSize: 6.5, cellPadding: 1.8 }
      });

      currentY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 8 : currentY + 20;
    });

    drawSgpSignatureBlock(doc, config, currentY);
  } else {
    // Single consolidated table
    const tableData = filtered.map((p, idx) => {
      let custom: any = {};
      try {
        custom = p.customFieldsJson ? JSON.parse(p.customFieldsJson) : {};
      } catch {
        // ignore
      }

      return [
        (idx + 1).toString(),
        safeText(p.plaza, '-'),
        safeText(p.jerarquia, '-'),
        safeText(p.apellidoNombre, '-'),
        safeText(p.dni, '-'),
        safeText(custom.cedulaProvincial || p.cedulaProvincial, '-'),
        safeText(p.grupo, '-'),
        safeText(p.fechaIngreso, '-'),
        `${calculateAntiguedad(p.fechaIngreso)} años`,
        p.disponible ? 'ACTIVO' : `LICENCIA (${p.motivoNoDisponible || '-'})`,
        custom.armaAsignada || `${custom.armaMarca || '-'} ${custom.armaSerie || ''}`,
        custom.telefono || '-'
      ];
    });

    autoTable(doc, {
      startY: rosterStartY,
      head: [['#', 'Plaza', 'Jerarquía', 'Apellido y Nombre', 'DNI', 'Céd. Prov.', 'Grupo / Guardia', 'Ingreso', 'Antigüedad', 'Situación', 'Armamento', 'Teléfono']],
      body: tableData.length > 0
        ? tableData
        : [['-', '-', '-', 'Sin personal policial registrado', '-', '-', '-', '-', '-', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 6.5, cellPadding: 1.8 }
    });

    drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || rosterStartY + 20);
  }

  return doc;
}

export function exportPersonalRosterPDF(
  config?: InstitutionalConfig,
  personalList: Personal[] = [],
  options?: PersonalRosterOptions
) {
  const doc = generatePersonalRosterDoc(config, personalList, options);
  doc.save(`SGP_Nomina_Personal_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   4. FICHA INDIVIDUAL DE PERSONAL (LEGAJO COMPLETO CON TODOS LOS DATOS)
   ========================================================================================= */

export function generateFichaPersonalDoc(
  config: InstitutionalConfig,
  personal: Personal,
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();

  let custom: PersonalCustomFields = {};
  try {
    custom = personal.customFieldsJson ? JSON.parse(personal.customFieldsJson) : {};
  } catch {
    // ignore
  }

  const cedulaProv = custom.cedulaProvincial || personal.cedulaProvincial || '-';

  const startY = drawSgpHeader(
    doc,
    config,
    'FICHA DE LEGAJO INDIVIDUAL Y HOJA DE SERVICIO POLICIAL',
    `Efectivo: ${personal.jerarquia} ${personal.apellidoNombre} • Plaza N°: ${personal.plaza} • DNI: ${personal.dni} • Céd. Prov.: ${cedulaProv}`
  );

  // Photo Frame (top right below header)
  const photoW = 28;
  const photoH = 34;
  const photoX = pageWidth - 14 - photoW;
  const photoY = startY;

  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.4);
  doc.rect(photoX, photoY, photoW, photoH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('FOTOGRAFÍA 4x4', photoX + photoW / 2, photoY + 15, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.text('REGISTRO OFICIAL', photoX + photoW / 2, photoY + 19, { align: 'center' });

  // Section 1: Datos Personales y Civiles
  const antiguedad = calculateAntiguedad(personal.fechaIngreso);
  const edad = calculateEdad(personal.fechaNacimiento);

  autoTable(doc, {
    startY,
    margin: { right: photoW + 20 },
    head: [['I. DATOS CIVILES Y DE CONTACTO', 'INFORMACIÓN REGISTRADA']],
    body: [
      ['Apellido y Nombres', personal.apellidoNombre],
      ['D.N.I. N°', personal.dni],
      ['N° Cédula Provincial', cedulaProv],
      ['Fecha de Nacimiento', `${personal.fechaNacimiento || '-'} (${edad})`],
      ['Sexo / Estado Civil', `${custom.sexo || '-'} • ${custom.estadoCivil || '-'}`],
      ['Domicilio Real', `${custom.domicilio || '-'} - ${custom.localidad || '-'}`],
      ['Teléfono de Contacto', custom.telefono || '-'],
      ['Correo Electrónico', custom.email || '-'],
      ['Contacto de Emergencia', personal.contactoEmergencia || '-']
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' } }
  });

  let nextY = Math.max((doc as any).lastAutoTable.finalY + 5, photoY + photoH + 5);

  // Section 2: Situación Policial y Revista
  autoTable(doc, {
    startY: nextY,
    head: [['II. SITUACIÓN INSTITUCIONAL Y ESTADO DE REVISTA', 'DETALLE OFICIAL']],
    body: [
      ['Jerarquía Policial', personal.jerarquia],
      ['N° de Plaza / Legajo', personal.plaza],
      ['Credencial / Chapa Policial', custom.numeroCredencial || custom.chapaPlaca || personal.plaza],
      ['Destino / Dependencia', config.subdivision || 'Delegación Policía Científica Laguna Blanca'],
      ['Sección / Guardia / Grupo', personal.grupo || 'Sin asignar'],
      ['Fecha de Ingreso a la Fuerza', `${personal.fechaIngreso || '-'} (Antigüedad Oficial: ${antiguedad} años)`],
      ['Estado Actual de Revista', personal.disponible ? 'ACTIVO / DISPONIBLE PARA EL SERVICIO' : `NO DISPONIBLE / LICENCIA (${personal.motivoNoDisponible || '-'})`]
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }
  });

  nextY = (doc as any).lastAutoTable.finalY + 5;

  // Section 3: Equipamiento Provisto a Cargo
  const armaDesc = custom.armaAsignada || (custom.armaMarca ? `${custom.armaMarca} ${custom.armaModelo || ''} (Serie: ${custom.armaSerie || '-'})` : 'Sin armamento asignado');
  const armaEstadoTxt = custom.armaRetenidaSecuestrada || custom.armaEstado === 'RETENIDA' ? `RETENIDA / SECUESTRADA (${custom.motivoRetencionArma || '-'})` : 'ASIGNADA EN PODER DEL EFECTIVO';
  const chalecoDesc = custom.chalecoAsignado || (custom.chalecoSerie ? `Serie: ${custom.chalecoSerie} • Talle: ${custom.chalecoTalla || '-'} • Estado: ${custom.chalecoEstado || 'ASIGNADO'}` : 'Sin chaleco provisto');
  const licenciaDesc = custom.licenciaConducirNumero ? `N° ${custom.licenciaConducirNumero} • Cat: ${(custom.licenciaConducirCategorias || []).join(', ') || '-'} • Vence: ${custom.licenciaConducirVencimiento || '-'} (${custom.licenciaConducirEstado || '-'})` : 'Sin registro de licencia';

  autoTable(doc, {
    startY: nextY,
    head: [['III. EQUIPAMIENTO Y PROVISTO A CARGO', 'ESPECIFICACIÓN TÉCNICA']],
    body: [
      ['Armamento Provisto', armaDesc],
      ['Situación del Arma', armaEstadoTxt],
      ['Chaleco Balístico', chalecoDesc],
      ['Licencia de Conducir', licenciaDesc]
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }
  });

  nextY = (doc as any).lastAutoTable.finalY + 5;

  // Section 4: Documentación Anexada en Legajo
  const docsText =
    custom.documentosAdjuntos && custom.documentosAdjuntos.length > 0
      ? custom.documentosAdjuntos.map((d, i) => `${i + 1}. [${d.tipo}] ${d.nombre || 'Documento adjunto'}`).join('  |  ')
      : 'No se registran archivos anexados en este legajo digital.';

  autoTable(doc, {
    startY: nextY,
    head: [['IV. CONSTANCIAS Y DOCUMENTACIÓN ANEXADA AL LEGAJO']],
    body: [[docsText]],
    theme: 'plain',
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 58, 138], fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: 6.5, cellPadding: 2 }
  });

  // Dual Signatures: Agente Policial + Jefe de Dependencia
  const sigY = (doc as any).lastAutoTable.finalY + 12;
  const colW = (pageWidth - 28 - 20) / 2;
  const leftSigX = 14;
  const rightSigX = 14 + colW + 20;

  // Left Signature
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(leftSigX, sigY, leftSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  doc.text('Firma y Aclaración del Funcionario Policial', leftSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(`D.N.I. N° ${personal.dni} • Plaza ${personal.plaza}`, leftSigX + colW / 2, sigY + 8, { align: 'center' });

  // Right Signature
  doc.line(rightSigX, sigY, rightSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  const cfg = config || ({} as InstitutionalConfig);
  doc.text(safeText(cfg.footerTitle, 'Jefe Delegación D.D.P.C.L.B.'), rightSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(safeText(cfg.footerName, 'Firma y Sello de la Superioridad'), rightSigX + colW / 2, sigY + 8, { align: 'center' });
  doc.text('Firma y Sello de la Superioridad', rightSigX + colW / 2, sigY + 11.5, { align: 'center' });

  if (cfg.textoPiePaginaPdf) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(safeText(cfg.textoPiePaginaPdf), 14, doc.internal.pageSize.getHeight() - 6);
  }

  return doc;
}

export function exportFichaPersonalPDF(
  config: InstitutionalConfig,
  personal: Personal,
  options?: SgpPdfOptions
) {
  const doc = generateFichaPersonalDoc(config, personal, options);
  doc.save(`SGP_Ficha_Legajo_${personal.plaza}_${personal.apellidoNombre.replace(/[^a-zA-Z]/g, '_')}.pdf`);
}

/* =========================================================================================
   5. FICHA ESTILO FORMULARIO EN BLANCO (PARA RELLENAR A MANO)
   ========================================================================================= */

export function generateFichaFormularioBlancoDoc(
  config: InstitutionalConfig,
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();

  const startY = drawSgpHeader(
    doc,
    config,
    'FORMULARIO DE LEGAJO POLICIAL - REGISTRO OFICIAL (RELLENO MANUAL)',
    'PLANILLA NORMALIZADA PARA RELEVAMIENTO DE DATOS PERSONALES, FUNCIONALES Y EQUIPAMIENTO'
  );

  // Photo Frame
  const photoW = 28;
  const photoH = 34;
  const photoX = pageWidth - 14 - photoW;
  const photoY = startY;

  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.4);
  doc.rect(photoX, photoY, photoW, photoH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PEGAR', photoX + photoW / 2, photoY + 14, { align: 'center' });
  doc.text('FOTOGRAFÍA 4x4', photoX + photoW / 2, photoY + 18, { align: 'center' });

  // Section 1: Datos Personales en Blanco
  autoTable(doc, {
    startY,
    margin: { right: photoW + 20 },
    head: [['I. DATOS CIVILES Y DE CONTACTO', 'ESPACIO PARA RELLENO MANUAL (LETRA IMPRENTA)']],
    body: [
      ['Apellido(s)', '.........................................................................................................'],
      ['Nombre(s)', '.........................................................................................................'],
      ['D.N.I. N°', '................................................   Sexo:  [  ] M     [  ] F     [  ] Otro'],
      ['N° Cédula Provincial', '................................................   C.U.I.L. N°: ...............................'],
      ['Grupo Sanguíneo', '................................................   Est. Civil: ...............................'],
      ['Fecha Nacimiento', '........ / ........ / .............   Edad: ..........   Nacionalidad: ......................'],
      ['Domicilio Real', '.........................................................................................................'],
      ['Localidad / Barrio', '.........................................................................................................'],
      ['Teléfono Personal', '................................................   E-mail: .......................................'],
      ['Contacto Emergencia', '................................................ (Parentezco: .........................)']
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' } }
  });

  let nextY = Math.max((doc as any).lastAutoTable.finalY + 5, photoY + photoH + 5);

  // Section 2: Situación Policial en Blanco
  autoTable(doc, {
    startY: nextY,
    head: [['II. SITUACIÓN INSTITUCIONAL Y ESTADO DE REVISTA', 'DATOS DE DESTINO Y SERVICIO']],
    body: [
      ['Jerarquía Actual', '........................................................................................................................................'],
      ['N° Plaza / Legajo', '................................................   Credencial Policial N°: ....................................................'],
      ['Destino / Dependencia', '........................................................................................................................................'],
      ['Guardia / Sección / Grupo', '........................................................................................................................................'],
      ['Fecha de Ingreso Policial', '........ / ........ / .............   Antigüedad Computada: ................ años'],
      ['Situación de Revista', '[  ] Efectivo Activo     [  ] Licencia Médica     [  ] Otra Licencia     [  ] Disponibilidad']
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }
  });

  nextY = (doc as any).lastAutoTable.finalY + 5;

  // Section 3: Equipamiento a Cargo en Blanco
  autoTable(doc, {
    startY: nextY,
    head: [['III. EQUIPAMIENTO Y ARMAMENTO PROVISTO A CARGO', 'DETALLE TÉCNICO Y ESTADO']],
    body: [
      ['Arma Provista (Marca/Modelo)', 'Marca: ................................................   Modelo: ................................................'],
      ['N° Serie y Calibre', 'Serie N°: ...........................................   Calibre: ................................................'],
      ['Situación del Arma', '[  ] En Mano / Asignada     [  ] Retenida Preventiva     [  ] En Sala de Armas'],
      ['Chaleco Balístico', 'Serie N°: ...................................   Talle: ..............   Vto: ........ / ........ / ............'],
      ['Licencia de Conducir', 'N°: ...................................   Cat: .............................   Vto: ........ / ........ / ............']
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.8 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }
  });

  nextY = (doc as any).lastAutoTable.finalY + 5;

  // Section 4: Observaciones
  autoTable(doc, {
    startY: nextY,
    head: [['IV. OBSERVACIONES Y DOCUMENTACIÓN ENTREGADA']],
    body: [
      ['...................................................................................................................................................................................................................'],
      ['...................................................................................................................................................................................................................']
    ],
    theme: 'plain',
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 58, 138], fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  // Dual Signatures
  const sigY = (doc as any).lastAutoTable.finalY + 12;
  const colW = (pageWidth - 28 - 20) / 2;
  const leftSigX = 14;
  const rightSigX = 14 + colW + 20;

  // Left
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(leftSigX, sigY, leftSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  doc.text('Firma y Aclaración del Funcionario Policial', leftSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('Aclaración de Firma: ............................................................', leftSigX + colW / 2, sigY + 8, { align: 'center' });

  // Right
  doc.line(rightSigX, sigY, rightSigX + colW, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 58, 138);
  const cfg = config || ({} as InstitutionalConfig);
  doc.text(safeText(cfg.footerTitle, 'Jefe Delegación D.D.P.C.L.B.'), rightSigX + colW / 2, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(safeText(cfg.footerName, 'Firma y Sello de la Superioridad'), rightSigX + colW / 2, sigY + 8, { align: 'center' });
  doc.text('Firma y Sello de la Superioridad', rightSigX + colW / 2, sigY + 11.5, { align: 'center' });

  if (cfg.textoPiePaginaPdf) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(safeText(cfg.textoPiePaginaPdf), 14, doc.internal.pageSize.getHeight() - 6);
  }

  return doc;
}

export function exportFichaFormularioBlancoPDF(
  config: InstitutionalConfig,
  options?: SgpPdfOptions
) {
  const doc = generateFichaFormularioBlancoDoc(config, options);
  doc.save(`SGP_Formulario_Blanco_Legajo_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   6. MOVILES Y REPARACIONES REPORT
   ========================================================================================= */

export function generateMovilFichaTecnicaDoc(
  config?: InstitutionalConfig,
  movil: Movil = {} as Movil,
  reparaciones: Reparacion[] = [],
  options?: {
    includeIdentification?: boolean;
    includeCondition?: boolean;
    includeService?: boolean;
    includeRto?: boolean;
    includeInsurance?: boolean;
    includeRepairs?: boolean;
    includeSignature?: boolean;
    includeObservations?: boolean;
    conGraficos?: boolean;
    repairPeriod?: 'all' | 'weekly' | 'monthly' | 'annual' | 'custom';
    customStartDate?: string;
    customEndDate?: string;
    paperSize?: SgpPaperSize;
    orientation?: SgpOrientation;
  }
): jsPDF {
  const opt = options || {};
  const repList = Array.isArray(reparaciones) ? reparaciones : [];
  const paperSize = opt.paperSize || 'a4';
  const orientation = opt.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Title: Centered bold blue "FICHA TÉCNICA VEHICULAR"
  let currentY = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(30, 58, 138); // #1e3a8a
  doc.text('FICHA TÉCNICA VEHICULAR', pageWidth / 2, currentY, { align: 'center' });
  currentY += 8;

  // Helper to draw a section box with light blue header bar matching image_7d11dec7.png
  const drawSectionHeader = (title: string, yPos: number): number => {
    if (yPos > pageHeight - 35) {
      doc.addPage();
      yPos = 18;
    }
    const headerHeight = 7;
    doc.setFillColor(235, 243, 254); // Soft light blue #ebf3fe
    doc.setDrawColor(191, 219, 254); // Light blue border #bfdbfe
    doc.setLineWidth(0.4);
    doc.roundedRect(marginX, yPos, contentWidth, headerHeight, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(title, marginX + 4, yPos + 4.8);
    return yPos + headerHeight + 3;
  };

  // Section I: IDENTIFICACIÓN Y DATOS REGISTRALES
  if (opt.includeIdentification !== false) {
    currentY = drawSectionHeader('I. IDENTIFICACIÓN Y DATOS REGISTRALES', currentY);

    const isMoto = movil.marca?.toLowerCase().includes('honda') ||
                   movil.modelo?.toLowerCase().includes('tornado') ||
                   movil.identificador?.toLowerCase().includes('moto') ||
                   parseInt(movil.kmActual || '0', 10) > 0;
    const tipoMovilDesc = isMoto && movil.modelo?.toLowerCase().includes('tornado') ? 'Motocicleta' : 'Automóvil / Patrullero';
    const anioModelo = '2022';

    const col1X = marginX + 4;
    const col2X = marginX + (contentWidth / 2);
    const lineHeight = 5.2;

    doc.setFontSize(7.8);
    
    // Row 1
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Interno Policial:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(`N° ${safeText(movil.identificador, '-')}`, col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Dominio (Patente):', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.dominio, '-'), col2X + 36, currentY);
    currentY += lineHeight;

    // Row 2
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Tipo de Móvil:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(tipoMovilDesc, col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Año / Modelo:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(anioModelo, col2X + 36, currentY);
    currentY += lineHeight;

    // Row 3
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Marca:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.marca, '-'), col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Modelo:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.modelo, '-'), col2X + 36, currentY);
    currentY += lineHeight;

    // Row 4
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Chasis N°:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.chasis, '-'), col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Motor N°:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.motor, '-'), col2X + 36, currentY);
    currentY += lineHeight;

    // Row 5
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Dependencia Asig.:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(config?.subdivision, 'Delegación Policía Científica Laguna Blanca'), col1X + 32, currentY);
    currentY += lineHeight + 3;
  }

  // Section II: ESTADO OPERATIVO Y CONDICIÓN MECÁNICA
  if (opt.includeCondition !== false) {
    currentY = drawSectionHeader('II. ESTADO OPERATIVO Y CONDICIÓN MECÁNICA', currentY);

    const col1X = marginX + 4;
    const col2X = marginX + (contentWidth / 2);
    const lineHeight = 5.2;

    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Estado de Revista:', col1X, currentY);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.condicion?.toUpperCase(), 'EN SERVICIO'), col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Condición General:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text('BUENO', col2X + 36, currentY);
    currentY += lineHeight + 3;
  }

  // Section III: MANTENIMIENTO PREVENTIVO (SERVICE)
  if (opt.includeService !== false) {
    currentY = drawSectionHeader('III. MANTENIMIENTO PREVENTIVO (SERVICE)', currentY);

    const col1X = marginX + 4;
    const col2X = marginX + (contentWidth / 2);
    const lineHeight = 5.2;

    const kmAct = parseInt(movil.kmActual || '0', 10);
    const kmProx = parseInt(movil.kmProximoService || '0', 10);
    const kmUlt = parseInt(movil.kmUltimoService || '0', 10);
    const diff = kmProx - kmAct;

    doc.setFontSize(7.8);

    // Row 1
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Odómetro Actual:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(`${kmAct.toLocaleString('es-AR')} Km`, col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Próximo Service (+3000):', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(`${kmProx.toLocaleString('es-AR')} Km`, col2X + 40, currentY);
    currentY += lineHeight;

    // Row 2
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Último Service:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text('15/09/2026', col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Km Último Service:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(`${kmUlt.toLocaleString('es-AR')} Km`, col2X + 40, currentY);
    currentY += lineHeight;

    // Diagnóstico Service
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Diagnóstico Service:', col1X, currentY);

    if (diff > 0) {
      doc.setFont('helvetica', 'bold'); doc.setTextColor(21, 128, 61); // Green #15803d
      doc.text(`Faltan ${diff.toLocaleString('es-AR')} Km para el próximo servis`, col1X + 32, currentY);
    } else {
      doc.setFont('helvetica', 'bold'); doc.setTextColor(185, 28, 28); // Red #b91c1c
      doc.text(`¡SERVIS VENCIDO HACE ${Math.abs(diff).toLocaleString('es-AR')} KM!`, col1X + 32, currentY);
    }
    currentY += lineHeight + 1;

    // Progress bar (when conGraficos is true or undefined)
    if (opt.conGraficos !== false) {
      const barX = marginX + 4;
      const barW = contentWidth - 8;
      const barH = 3;

      // Track
      doc.setFillColor(241, 245, 249); // #f1f5f9
      doc.roundedRect(barX, currentY, barW, barH, 1.5, 1.5, 'F');

      // Filled Progress
      const cycleTotal = Math.max(kmProx - kmUlt, 3000);
      const cycleDone = Math.min(Math.max(kmAct - kmUlt, 0), cycleTotal);
      const progressRatio = Math.min(Math.max(cycleDone / cycleTotal, 0.05), 1);
      const filledW = barW * progressRatio;

      doc.setFillColor(37, 99, 235); // Blue #2563eb
      doc.roundedRect(barX, currentY, filledW, barH, 1.5, 1.5, 'F');
      currentY += barH + 4;
    } else {
      currentY += 2;
    }
  }

  // Section IV: VERIFICACIÓN TÉCNICA VEHICULAR (RTO / VTV)
  if (opt.includeRto !== false) {
    currentY = drawSectionHeader('IV. VERIFICACIÓN TÉCNICA VEHICULAR (RTO / VTV)', currentY);
    const col1X = marginX + 4;
    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);

    if (movil.vencimientoRto) {
      doc.text(`Vencimiento RTO: ${movil.vencimientoRto} • Estado: Vigente para la circulación operativa.`, col1X, currentY);
    } else {
      doc.text('No exigible para este tipo de vehículo (Motocicleta / Registro Interno)', col1X, currentY);
    }
    currentY += 6.5;
  }

  // Section V: PÓLIZA Y COBERTURA DE SEGURO AUTOMOTOR
  if (opt.includeInsurance !== false) {
    currentY = drawSectionHeader('V. PÓLIZA Y COBERTURA DE SEGURO AUTOMOTOR', currentY);

    const col1X = marginX + 4;
    const col2X = marginX + (contentWidth / 2);
    const lineHeight = 5.2;

    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Aseguradora:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.companiaSeguro, 'La Caja'), col1X + 32, currentY);

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Póliza N°:', col2X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.numeroPoliza, '-'), col2X + 36, currentY);
    currentY += lineHeight;

    doc.setFont('helvetica', 'bold'); doc.setTextColor(51, 65, 85);
    doc.text('Vencimiento Seguro:', col1X, currentY);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(safeText(movil.vencimientoSeguro, '-'), col1X + 32, currentY);
    currentY += lineHeight + 3;
  }

  // Section VI: HISTORIAL DE REPARACIONES Y MANTENIMIENTO CORRECTIVO
  if (opt.includeRepairs !== false) {
    currentY = drawSectionHeader('VI. HISTORIAL DE REPARACIONES Y MANTENIMIENTO CORRECTIVO', currentY);

    const filtered = repList.filter((r) => {
      if (opt.repairPeriod === 'all' || !opt.repairPeriod) return true;
      if (!r.fecha) return true;
      const parts = r.fecha.split('/');
      if (parts.length !== 3) return true;
      const repDate = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      const now = new Date();

      if (opt.repairPeriod === 'weekly') {
        const diffDays = (now.getTime() - repDate.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }
      if (opt.repairPeriod === 'monthly') {
        return repDate.getMonth() === now.getMonth() && repDate.getFullYear() === now.getFullYear();
      }
      if (opt.repairPeriod === 'annual') {
        return repDate.getFullYear() === now.getFullYear();
      }
      if (opt.repairPeriod === 'custom' && opt.customStartDate && opt.customEndDate) {
        const start = new Date(opt.customStartDate);
        const end = new Date(opt.customEndDate);
        return repDate >= start && repDate <= end;
      }
      return true;
    });

    const repairRows = filtered.length > 0
      ? filtered.map((r) => [
          r.fecha || '-',
          `[${(r.tallerMecanico || '').includes('Gomer') ? 'Gomería / Neumáticos' : 'Mecánica / Service'}] ${r.descripcion || '-'}`,
          r.repuestosCambiados || r.descripcion || '-',
          `${r.tallerMecanico || '-'} [Reparado] $${(r.costoTotal || 0).toLocaleString('es-AR')}`
        ])
      : [
          ['-', 'Sin reparaciones registradas en el período', '-', '-']
        ];

    autoTable(doc, {
      startY: currentY,
      margin: { left: marginX, right: marginX },
      head: [['Fecha', 'Avería / Novedad', 'Reparación / Solución', 'Taller / Estado']],
      body: repairRows,
      theme: 'grid',
      headStyles: {
        fillColor: [235, 243, 254],
        textColor: [30, 58, 138],
        fontSize: 7.5,
        fontStyle: 'bold',
        lineColor: [191, 219, 254],
        lineWidth: 0.3
      },
      styles: {
        fontSize: 7,
        cellPadding: 2,
        lineColor: [226, 232, 240],
        lineWidth: 0.2
      },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 50 },
        2: { cellWidth: 50 }
      }
    });

    currentY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 5 : currentY + 15;
  }

  // Section VII: OBSERVACIONES GENERALES Y NOVEDADES
  if (opt.includeObservations !== false) {
    currentY = drawSectionHeader('VII. OBSERVACIONES GENERALES Y NOVEDADES', currentY);
    const col1X = marginX + 4;
    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42);
    doc.text(
      safeText(movil.observaciones, 'Sin observaciones mecánicas registradas a la fecha.'),
      col1X,
      currentY
    );
    currentY += 8;
  }

  // Signature Block if requested
  if (opt.includeSignature) {
    drawSgpSignatureBlock(doc, config, currentY);
  }

  return doc;
}


export function exportMovilFichaTecnicaPDF(
  config?: InstitutionalConfig,
  movil?: Movil,
  reparaciones: Reparacion[] = [],
  options?: any
) {
  const doc = generateMovilFichaTecnicaDoc(config, movil || ({} as Movil), reparaciones, options);
  doc.save(`SGP_Ficha_Movil_${movil?.identificador || 'Vehiculo'}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   7. RECARGOS DE SERVICIO REPORT
   ========================================================================================= */

export function generateRecargoPlanillaDoc(
  config?: InstitutionalConfig,
  recargo: Recargo = {} as Recargo,
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);

  const startY = drawSgpHeader(
    doc,
    config,
    'PLANILLA DE RECARGO DE SERVICIO Y ADICIONAL',
    `Fecha: ${safeText(recargo.fecha, '-')} • Horario: ${safeText(recargo.horarioDesde, '-')} a ${safeText(recargo.horarioHasta, '-')} hs (${recargo.totalHoras ?? 0} Horas)`
  );

  autoTable(doc, {
    startY,
    head: [['Detalle del Servicio', 'Información']],
    body: [
      ['Personal Policial Designado', `${safeText(recargo.personalJerarquia, '')} ${safeText(recargo.personalNombre, '-')}`.trim()],
      ['Tipo de Recargo', safeText(recargo.tipoRecargo, '-')],
      ['Lugar / Destino de Cobertura', safeText(recargo.lugarDestino, '-')],
      ['Horario Cumplido', `${safeText(recargo.horarioDesde, '-')} a ${safeText(recargo.horarioHasta, '-')} hs`],
      ['Total de Horas Afectadas', `${recargo.totalHoras ?? 0} horas`],
      ['Observaciones', safeText(recargo.observaciones, 'Sin novedades')]
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || startY + 20);
  return doc;
}

export function exportRecargoPlanillaPDF(config?: InstitutionalConfig, recargo: Recargo = {} as Recargo, options?: SgpPdfOptions) {
  const doc = generateRecargoPlanillaDoc(config, recargo, options);
  doc.save(`SGP_Recargo_${(recargo.fecha || 'Fecha').replace(/\//g, '-')}_${(recargo.personalNombre || 'Personal').replace(/[^a-zA-Z]/g, '_')}.pdf`);
}

/* =========================================================================================
   8. CHARLAS Y PREVENCIÓN REPORT
   ========================================================================================= */

export function generateCharlasDoc(
  config?: InstitutionalConfig,
  charlasList: Charla[] = [],
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const list = Array.isArray(charlasList) ? charlasList : [];

  const startY = drawSgpHeader(
    doc,
    config,
    'REGISTRO OFICIAL DE CHARLAS Y ACTIVIDADES PREVENTIVAS',
    `Total de Actividades: ${list.length} • Emisión: ${new Date().toLocaleDateString('es-AR')}`
  );

  const rows = list.map((c, i) => [
    (i + 1).toString(),
    safeText(c.fecha, '-'),
    safeText(c.hora ? `${c.hora} hs` : '-', '-'),
    safeText(c.localidad, '-'),
    safeText(c.lugarInstitucion, '-'),
    safeText(c.temaTratado, '-'),
    safeText(c.personalDesignado, '-'),
    safeText(c.observaciones, '-')
  ]);

  let charlasY = startY;
  if (list.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const locMap = new Map<string, number>();
    list.forEach((c) => {
      const loc = safeText(c.localidad, 'Sin localidad');
      locMap.set(loc, (locMap.get(loc) || 0) + 1);
    });
    const locItems = Array.from(locMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length] }));
    const chartImg = renderHorizontalBarsPng('Gráfico: Charlas Preventivas por Localidad', locItems);
    if (chartImg) {
      const ch = 36;
      drawChartInBox(doc, chartImg, 14, charlasY, pageW - 28, ch);
      charlasY += ch + 5;
    }
  }

  autoTable(doc, {
    startY: charlasY,
    head: [['#', 'Fecha', 'Hora', 'Localidad', 'Lugar / Institución', 'Tema', 'Disertante Designado', 'Observaciones']],
    body: rows.length > 0 ? rows : [['-', '-', '-', '-', 'Sin actividades registradas', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || charlasY + 20);
  return doc;
}

export function exportCharlasPDF(config?: InstitutionalConfig, charlasList: Charla[] = [], options?: SgpPdfOptions) {
  const doc = generateCharlasDoc(config, charlasList, options);
  doc.save(`SGP_Charlas_Prevencion_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   9. CUATRIENIO DE LICENCIAS REPORT
   ========================================================================================= */

export function generateCuatrienioDoc(
  config?: InstitutionalConfig,
  personal: Personal = {} as Personal,
  cuatrienio: CuatrienioResumen = {} as CuatrienioResumen,
  licencias: Licencia[] = [],
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const licList = Array.isArray(licencias) ? licencias : [];

  const startY = drawSgpHeader(
    doc,
    config,
    'ESTADO DE LICENCIAS Y CUATRIENIO POLICIAL INDIVIDUAL',
    `Efectivo: ${safeText(personal.jerarquia, '')} ${safeText(personal.apellidoNombre, 'Personal')} • DNI: ${safeText(personal.dni, '-')} • Plaza: ${safeText(personal.plaza, '-')}`
  );

  autoTable(doc, {
    startY,
    head: [['Dato Funcional', 'Valor Oficial']],
    body: [
      ['Fecha de Ingreso Policial', safeText(personal.fechaIngreso, '-')],
      ['Antigüedad Oficial', `${cuatrienio.antiguedadAnios ?? 0} años calendario (Cálculo estricto)`],
      ['Escala Anual Correspondiente', `${cuatrienio.escalaDiasBase ?? 0} días hábiles`],
      ['Total Días Disponibles (Cuatrienio)', `${cuatrienio.totalSaldoDisponible ?? 0} días hábiles`]
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 },
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold' } }
  });

  let currentY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 8 : startY + 30;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 138);
  doc.text('ESTADO DETALLADO DEL CUATRIENIO (4 Períodos Independientes)', 14, currentY);

  const periods = Array.isArray(cuatrienio.periodos) ? cuatrienio.periodos : [];
  const periodRows = periods.map((p) => [
    `Período ${p.anio}`,
    `${p.diasAsignados ?? 0} días`,
    `${p.diasTomados ?? 0} días`,
    `${p.diasDevueltos ?? 0} días`,
    `${p.saldoRestante ?? 0} días`,
    p.estado || '-'
  ]);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Período Anual', 'Asignados', 'Tomados', 'Devueltos', 'Saldo Restante', 'Estado Período']],
    body: periodRows.length > 0 ? periodRows : [['-', '-', '-', '-', '-', 'Sin períodos calculados']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  let afterCuatY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 6 : currentY + 20;
  if (periods.length > 0) {
    const pageW = doc.internal.pageSize.getWidth();
    const cuatImg = renderGroupedBarsPng(
      'Gráfico: Días Asignados vs Días Tomados por Período',
      ['Días Asignados', 'Días Tomados'],
      ['#1E3A8A', '#D97706'],
      periods.map((p) => ({
        label: `Período ${p.anio}`,
        v1: p.diasAsignados ?? 0,
        v2: p.diasTomados ?? 0
      }))
    );
    if (cuatImg) {
      const ch = 40;
      afterCuatY = ensurePdfSpace(doc, afterCuatY, ch + 4);
      drawChartInBox(doc, cuatImg, 14, afterCuatY, pageW - 28, ch);
      afterCuatY += ch + 6;
    }
  }

  currentY = ensurePdfSpace(doc, afterCuatY, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 138);
  doc.text('HISTORIAL DE LICENCIAS IMPUTADAS', 14, currentY);

  const licRows = licList.map((l) => [
    safeText(l.tipoLicencia, '-'),
    (l.anioPeriodo ?? '').toString(),
    `${l.diasHabilesTomados ?? 0} días`,
    l.sumaDiasViaje ? `Sí (${l.diasPermitidosViaje ?? 0}d - Disp. ${l.disposicionViaje || '-'})` : 'No',
    l.fueInterrumpida ? `Sí (${l.diasRestantesDevueltos ?? 0}d devueltos)` : 'No',
    safeText(l.observaciones, '-')
  ]);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Tipo Licencia', 'Período', 'Días Tomados', 'Días Viaje', 'Interrumpida', 'Observaciones']],
    body: licRows.length > 0 ? licRows : [['Sin licencias registradas para este efectivo', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || currentY + 20);
  return doc;
}

export function exportCuatrienioLicenciasPDF(
  config?: InstitutionalConfig,
  personal: Personal = {} as Personal,
  cuatrienio: CuatrienioResumen = {} as CuatrienioResumen,
  licencias: Licencia[] = [],
  options?: SgpPdfOptions
) {
  const doc = generateCuatrienioDoc(config, personal, cuatrienio, licencias, options);
  doc.save(`SGP_Cuatrienio_${(personal.apellidoNombre || 'Personal').replace(/[^a-zA-Z]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   10. TAREAS REALIZADAS Y AUDITORÍA OPERATIVA CONSOLIDADAS
   ========================================================================================= */

export interface TareasReportItem {
  fecha: string;
  submodulo: string;
  referencia: string;
  titulo: string;
  descripcion: string;
  personalResponsable: string;
  destinoOrganismo: string;
  magnitud?: string;
}

export interface TareasReportStats {
  total: number;
  peritajes: number;
  charlas: number;
  totalAsistentes: number;
  requerimientosElevados?: number;
  ppi?: number;
  recargos?: number;
  moviles?: number;
  folios?: number;
  totalHorasRecargo?: number;
  totalCostoReparaciones?: number;
}

export function generateTareasRealizadasReportDoc(
  config?: InstitutionalConfig,
  tasks: TareasReportItem[] = [],
  stats?: Partial<TareasReportStats>,
  periodLabel: string = 'Período Completo',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);

  const pageWidth = orientation === 'landscape' ? 297 : 210;
  const pageHeight = orientation === 'landscape' ? 210 : 297;

  const st: TareasReportStats = {
    total: stats?.total ?? tasks.length,
    peritajes: stats?.peritajes ?? 0,
    charlas: stats?.charlas ?? 0,
    totalAsistentes: stats?.totalAsistentes ?? 0,
    requerimientosElevados: stats?.requerimientosElevados ?? 0
  };

  const startY = drawSgpHeader(
    doc,
    config,
    'INFORME OFICIAL DE TAREAS REALIZADAS',
    `Tipo de Requerimiento & Charlas de Prevención • ${periodLabel} • Emisión: ${new Date().toLocaleDateString('es-AR')} ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`
  );

  // Executive KPI summary cards (drawn with rounded rectangles)
  const cardY = startY + 2;
  const cardWidth = (pageWidth - 28 - 15) / 4;
  const cardHeight = 15;

  const kpis = [
    { title: 'TOTAL TAREAS', val: st.total.toString(), desc: 'Tareas diligenciadas', fill: [30, 58, 138] },
    { title: 'TIPOS DE REQUERIMIENTO', val: st.peritajes.toString(), desc: `${st.requerimientosElevados || 0} con elevación judicial`, fill: [14, 116, 144] },
    { title: 'CHARLAS PREVENTIVAS', val: st.charlas.toString(), desc: 'Jornadas comunitarias', fill: [79, 70, 229] },
    { title: 'REQUERIMIENTOS ELEVADOS', val: `${st.requerimientosElevados || 0}`, desc: 'Diligenciados / concluidos', fill: [15, 118, 110] }
  ];

  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (cardWidth + 5);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD');

    // Accent line on left
    doc.setFillColor(kpi.fill[0], kpi.fill[1], kpi.fill[2]);
    doc.roundedRect(x, cardY, 2.5, cardHeight, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.title, x + 5, cardY + 4.5);

    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.val, x + 5, cardY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184);
    doc.text(kpi.desc, x + 5, cardY + 13);
  });

  // Vector Distribution Chart (Percentage Bars)
  const chartY = cardY + cardHeight + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 58, 138);
  doc.text('DISTRIBUCIÓN OPERATIVA DE TAREAS (TIPO DE REQUERIMIENTO vs CHARLAS):', 14, chartY + 2);

  const submodDist = [
    { name: 'Tipo de Requerimiento', count: st.peritajes, color: [14, 116, 144] },
    { name: 'Charlas de Prevención', count: st.charlas, color: [79, 70, 229] }
  ];

  const totalCount = Math.max(st.total, 1);
  const barStartX = 14;
  const barTotalWidth = pageWidth - 28;
  const barY = chartY + 4;
  const barH = 5;

  let accX = barStartX;
  submodDist.forEach(s => {
    const fraction = s.count / totalCount;
    const w = fraction * barTotalWidth;
    if (w > 0.5) {
      doc.setFillColor(s.color[0], s.color[1], s.color[2]);
      doc.rect(accX, barY, w, barH, 'F');
      accX += w;
    }
  });

  // Chart Legend
  const legendY = barY + barH + 3;
  let legX = 14;
  submodDist.forEach(s => {
    const pct = ((s.count / totalCount) * 100).toFixed(0);
    doc.setFillColor(s.color[0], s.color[1], s.color[2]);
    doc.rect(legX, legendY - 2.5, 3, 3, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const label = `${s.name}: ${s.count} (${pct}%)`;
    doc.text(label, legX + 4.5, legendY);
    legX += doc.getTextWidth(label) + 12;
  });

  // Table of Tasks
  const tableStartY = legendY + 5;

  const defaultTareaCols = [
    { key: 'fecha', header: 'Fecha' },
    { key: 'submodulo', header: 'Categoría' },
    { key: 'referencia', header: 'Identificador / Causa' },
    { key: 'titulo', header: 'Requerimiento / Asunto / Tema' },
    { key: 'personalResponsable', header: 'Efectivo Responsable' },
    { key: 'destinoOrganismo', header: 'Destino / Juzgado' },
    { key: 'magnitud', header: 'Estado / Horario' }
  ];

  const activeHeaders = (options?.visibleColumns
    ? defaultTareaCols.filter(c => options.visibleColumns![c.key] !== false)
    : defaultTareaCols
  ).map(c => c.header);

  const tableBody = tasks.length > 0
    ? tasks.map(t => {
        const itemCols = [
          { key: 'fecha', val: safeText(t.fecha, '-') },
          { key: 'submodulo', val: safeText(t.submodulo, '-') },
          { key: 'referencia', val: safeText(t.referencia, '-') },
          { key: 'titulo', val: safeText(t.titulo, '-') },
          { key: 'personalResponsable', val: safeText(t.personalResponsable, '-') },
          { key: 'destinoOrganismo', val: safeText(t.destinoOrganismo, '-') },
          { key: 'magnitud', val: safeText(t.magnitud, '-') }
        ];
        return (options?.visibleColumns
          ? itemCols.filter(c => options.visibleColumns![c.key] !== false)
          : itemCols
        ).map(c => c.val);
      })
    : [[...activeHeaders.map(() => '-')]];

  autoTable(doc, {
    startY: tableStartY,
    head: [activeHeaders.length > 0 ? activeHeaders : ['Fecha', 'Tarea']],
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: 'bold',
      halign: 'left'
    },
    styles: {
      fontSize: 6.8,
      cellPadding: 2,
      overflow: 'linebreak',
      textColor: [30, 41, 59]
    },
    columnStyles: {
      0: { cellWidth: 20, halign: 'center' },
      1: { cellWidth: 34 },
      2: { cellWidth: 30 },
      3: { cellWidth: 'auto' },
      4: { cellWidth: 36 },
      5: { cellWidth: 36 },
      6: { cellWidth: 26, halign: 'center' }
    },
    didDrawPage: (data) => {
      // Bottom footer pagination on each page
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Sistema Integral de Seguridad y Delitos Informáticos Complejos (S.I.S.D.I.C.) • Página ${data.pageNumber} de ${doc.getNumberOfPages()}`,
        pageWidth / 2,
        pageHeight - 5,
        { align: 'center' }
      );
    }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || tableStartY + 50;
  drawSgpSignatureBlock(doc, config, finalY + 8);

  return doc;
}

export function exportTareasRealizadasReportPDF(
  config?: InstitutionalConfig,
  tasks: TareasReportItem[] = [],
  stats?: Partial<TareasReportStats>,
  periodLabel: string = 'Período Completo',
  options?: SgpPdfOptions
) {
  const doc = generateTareasRealizadasReportDoc(config, tasks, stats, periodLabel, options);
  doc.save(`SGP_Tareas_Realizadas_${periodLabel.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/* =========================================================================================
   11. DENUNCIAS Y EXPEDIENTES JUDICIALES REPORT (CON GRÁFICOS)
   ========================================================================================= */

export function generateDenunciasReportDoc(
  config?: InstitutionalConfig,
  denunciasList: DenunciaRegistro[] = [],
  filterTitle = 'Informe Estadístico y Nómina de Denuncias y Expedientes',
  options?: SgpPdfOptions
): jsPDF {
  const paperSize = options?.paperSize || 'a4';
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF(orientation, 'mm', paperSize);
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - 28;
  const list = Array.isArray(denunciasList) ? denunciasList : [];

  let sumariosCount = 0;
  let expedientesJudCount = 0;
  let conPpiCount = 0;
  let autoresDescCount = 0;

  const delitoMap = new Map<string, { count: number; conPpi: number }>();
  const juzgadoMap = new Map<string, { sumarios: number; expedientesJud: number; total: number }>();

  list.forEach((d) => {
    const isExpteJud = d.tipoDiligencia === 'Expediente Judicial';
    const isPpi = Boolean(d.hasPpi || d.denunciados?.some((x) => x.esPersonalPolicial));
    const hasDesc = Boolean(d.denunciados?.some((x) => x.autoresDesconocidos));

    if (isExpteJud) expedientesJudCount++;
    else {
      sumariosCount++;
      const delitos = Array.isArray(d.delitos) && d.delitos.length > 0 ? d.delitos : ['Sin delito especificado'];
      delitos.forEach((delName) => {
        const clean = safeText(delName, 'Sin delito especificado');
        const prev = delitoMap.get(clean) || { count: 0, conPpi: 0 };
        prev.count++;
        if (isPpi) prev.conPpi++;
        delitoMap.set(clean, prev);
      });
    }

    if (isPpi) conPpiCount++;
    if (hasDesc) autoresDescCount++;

    const jName = safeText(d.juzgado, 'Sin juzgado consignado');
    const jPrev = juzgadoMap.get(jName) || { sumarios: 0, expedientesJud: 0, total: 0 };
    if (isExpteJud) jPrev.expedientesJud++;
    else jPrev.sumarios++;
    jPrev.total++;
    juzgadoMap.set(jName, jPrev);
  });

  const delitoStats = Array.from(delitoMap.entries())
    .map(([delito, v]) => ({ delito, count: v.count, conPpi: v.conPpi }))
    .sort((a, b) => b.count - a.count);

  const juzgadoStats = Array.from(juzgadoMap.entries())
    .map(([juzgado, v]) => ({ juzgado, ...v }))
    .sort((a, b) => b.total - a.total);

  const startY = drawSgpHeader(
    doc,
    config,
    'REPORTE ESTADÍSTICO — DENUNCIAS Y EXPEDIENTES',
    `${filterTitle} • Total: ${list.length} | Sumarios Prev.: ${sumariosCount} | Exptes. Jud.: ${expedientesJudCount} • Emisión: ${new Date().toLocaleDateString('es-AR')}`
  );

  // KPIs Summary Table
  autoTable(doc, {
    startY,
    head: [['Indicador del Módulo', 'Cantidad', 'Detalle Operativo']],
    body: [
      ['Total de Actuaciones Analizadas', String(list.length), filterTitle],
      ['Sumarios de Prevención', String(sumariosCount), `Delitos discriminados: ${delitoStats.length} categorías`],
      ['Expedientes Judiciales', String(expedientesJudCount), 'Oficios / Diligencias sin carátula de sumario'],
      ['Con Personal Policial Involucrado (PPI)', String(conPpiCount), 'Sincronizados con Causas PPI'],
      ['Con Autores Desconocidos', String(autoresDescCount), 'Actuaciones sin imputado identificado']
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 },
    columnStyles: { 1: { cellWidth: 26, halign: 'center', fontStyle: 'bold' } }
  });

  let currentY = ((doc as any).lastAutoTable?.finalY || startY + 25) + 6;

  // Charts row 1: Donut (Sumarios vs Exptes Jud) + Horizontal Bars (Sumarios por Delito)
  const donutImg = renderDonutChartPng(
    'Discriminación por Tipo de Diligencia',
    [
      { label: 'Sumarios de Prevención', value: sumariosCount, color: '#2563EB' },
      { label: 'Expedientes Judiciales', value: expedientesJudCount, color: '#4F46E5' }
    ],
    'REGISTROS'
  );
  const delitosImg = renderHorizontalBarsPng(
    'Sumarios Discriminados por Delito',
    delitoStats.map((d, i) => ({
      label: d.delito,
      value: d.count,
      color: PDF_CHART_PALETTE[i % PDF_CHART_PALETTE.length]
    })),
    'Sin delitos registrados'
  );

  if (donutImg || delitosImg) {
    const ch = 44;
    currentY = ensurePdfSpace(doc, currentY, ch + 5);
    const halfW = (contentW - 4) / 2;
    if (donutImg && delitosImg) {
      drawChartInBox(doc, donutImg, 14, currentY, halfW, ch);
      drawChartInBox(doc, delitosImg, 14 + halfW + 4, currentY, halfW, ch);
    } else if (donutImg) {
      drawChartInBox(doc, donutImg, 14, currentY, halfW, ch);
    } else if (delitosImg) {
      drawChartInBox(doc, delitosImg, 14, currentY, contentW, ch);
    }
    currentY += ch + 6;
  }

  // Table: Sumarios por Delito
  const totalDelitoMentions = delitoStats.reduce((acc, d) => acc + d.count, 0) || 1;
  currentY = ensurePdfSpace(doc, currentY, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  doc.text('I. SUMARIOS DE PREVENCIÓN DISCRIMINADOS POR DELITO', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Delito', 'Sumarios', 'Participación (%)', 'Con PPI']],
    body: delitoStats.length > 0
      ? delitoStats.map((d) => [
          d.delito,
          String(d.count),
          `${Math.round((d.count / totalDelitoMentions) * 100)}%`,
          String(d.conPpi)
        ])
      : [['Sin delitos registrados en sumarios', '0', '0%', '0']],
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;

  // Chart row 2: Actuaciones por Juzgado (Grouped Bars)
  if (juzgadoStats.length > 0) {
    const jImg = renderGroupedBarsPng(
      'Actuaciones por Juzgado (Sumarios vs Expedientes Judiciales)',
      ['Sumarios Prev.', 'Exptes. Jud.'],
      ['#2563EB', '#4F46E5'],
      juzgadoStats.map((j) => ({
        label: j.juzgado,
        v1: j.sumarios,
        v2: j.expedientesJud
      }))
    );
    if (jImg) {
      const ch = 46;
      currentY = ensurePdfSpace(doc, currentY, ch + 5);
      drawChartInBox(doc, jImg, 14, currentY, contentW, ch);
      currentY += ch + 6;
    }
  }

  currentY = ensurePdfSpace(doc, currentY, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  doc.text('II. DISTRIBUCIÓN POR JUZGADO INTERVINIENTE', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Juzgado Interviniente', 'Sumarios de Prevención', 'Expedientes Judiciales', 'Total']],
    body: juzgadoStats.length > 0
      ? juzgadoStats.map((j) => [j.juzgado, String(j.sumarios), String(j.expedientesJud), String(j.total)])
      : [['Sin juzgados registrados', '0', '0', '0']],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2 }
  });

  currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;
  currentY = ensurePdfSpace(doc, currentY, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  doc.text(`III. NÓMINA DETALLADA DE ACTUACIONES (${list.length})`, 14, currentY);

  const detailRows = list.map((item) => {
    const isSumario = item.tipoDiligencia === 'Sumario de Prevención';
    const delitosTxt = isSumario && Array.isArray(item.delitos) && item.delitos.length > 0
      ? `Delitos: ${item.delitos.join(', ')}\n`
      : '';
    const caratulaTxt = isSumario ? safeText(item.caratula, '-') : '(Expte. Judicial sin carátula)';
    const denName = [item.denunciante?.apellido, item.denunciante?.nombre].filter(Boolean).join(', ') || '-';
    const denFull = item.denunciante?.dni ? `${denName}\nDNI ${item.denunciante.dni}` : denName;
    const denunciadosStr = (item.denunciados || [])
      .map((d) => {
        if (d.autoresDesconocidos) return 'Autores Desconocidos';
        const base = `${[d.apellido, d.nombre].filter(Boolean).join(', ') || 'Sin nombre'}${d.dni ? ` (DNI ${d.dni})` : ''}`;
        return d.esPersonalPolicial ? `${base} [PPI: ${d.jerarquia || ''}]` : base;
      })
      .join(' | ');
    const resumenText = safeText(item.resumen, '-');

    return [
      safeText(item.fecha, '-'),
      isSumario ? 'Sumario Prev.' : 'Expte. Jud.',
      `N° ${item.nroActuacion}/${item.anio}${item.letras ? ` ${item.letras}` : ''}`,
      `${delitosTxt}${caratulaTxt}`,
      safeText(item.juzgado, '-'),
      denFull,
      denunciadosStr || '-',
      resumenText
    ];
  });

  autoTable(doc, {
    startY: currentY + 3,
    head: [['Fecha', 'Tipo', 'N° / Año / Letras', 'Delitos / Carátula', 'Juzgado', 'Denunciante', 'Denunciado(s)', 'Resumen']],
    body: detailRows.length > 0 ? detailRows : [['-', '-', '-', 'Sin registros en el filtro aplicado', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: orientation === 'portrait' ? 5.5 : 6.4, cellPadding: 1.8, overflow: 'linebreak' }
  });

  drawSgpSignatureBlock(doc, config, (doc as any).lastAutoTable?.finalY || currentY + 20);
  return doc;
}

export function exportDenunciasReportPDF(
  config?: InstitutionalConfig,
  denunciasList: DenunciaRegistro[] = [],
  filterTitle = 'Informe Estadístico y Nómina de Denuncias y Expedientes',
  options?: SgpPdfOptions
) {
  const doc = generateDenunciasReportDoc(config, denunciasList, filterTitle, options);
  doc.save(`SGP_Denuncias_y_Expedientes_${new Date().toISOString().slice(0, 10)}.pdf`);
}


