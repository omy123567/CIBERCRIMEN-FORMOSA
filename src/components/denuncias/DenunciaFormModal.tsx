import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  Plus,
  Trash2,
  ShieldAlert,
  UserCheck,
  UserX,
  Scale,
  FileText,
  AlertCircle
} from 'lucide-react';
import {
  DenunciaRegistro,
  DenunciaDiligenciaTipo,
  DenunciaDenunciante,
  DenunciaDenunciado,
  DynamicCatalog,
  SisPolDelegacion
} from '../../types/sgp';
import { db, sgpManager } from '../../db/dexieDb';

interface DenunciaFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (saved: DenunciaRegistro, isEdit: boolean) => void;
  initialData?: DenunciaRegistro | null;
  catalogs: DynamicCatalog[];
  delegaciones: SisPolDelegacion[];
  activeDelegacionId: number;
}

function todayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function ddmmyyyyToIso(val: string): string {
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const parts = val.split('/');
  if (parts.length === 3) {
    const [d, m, y] = parts;
    if (y && m && d) return `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return '';
}

function isoToDdmmyyyy(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return iso;
}

export function suggestLetrasForDelegacion(del?: SisPolDelegacion): string {
  if (!del) return 'D.I.C.';
  const code = (del.codigo || '').toUpperCase();
  const city = (del.ciudad || '').toUpperCase();
  const name = (del.nombre || '').toUpperCase();
  if (code.includes('LB') || city.includes('LAGUNA BLANCA') || name.includes('LAGUNA BLANCA')) return 'D.I.C.L.B';
  if (code.includes('CAP') || city.includes('CAPITAL') || name.includes('CAPITAL')) return 'D.I.C.';
  if (code.includes('CLO') || city.includes('CLORINDA') || name.includes('CLORINDA')) return 'D.I.C.CLO';
  if (code.includes('LOM') || city.includes('LOMITAS') || name.includes('LOMITAS')) return 'D.I.C.LOM';
  if (code.includes('PIR') || city.includes('PIRAN') || name.includes('PIRAN')) return 'D.I.C.PIR';
  const suffix = code.replace(/^D(G)?PC-?/i, '').replace(/[^A-Z0-9]/g, '');
  return suffix ? `D.I.C.${suffix}` : 'D.I.C.';
}

function createEmptyDenunciado(idx: number): DenunciaDenunciado {
  return {
    id: `den-${Date.now()}-${idx}`,
    autoresDesconocidos: false,
    apellido: '',
    nombre: '',
    dni: '',
    ocupacion: '',
    domicilio: '',
    esPersonalPolicial: false,
    jerarquia: '',
    prestacionServicio: ''
  };
}

export const DenunciaFormModal: React.FC<DenunciaFormModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  initialData,
  catalogs,
  delegaciones,
  activeDelegacionId
}) => {
  const isEdit = Boolean(initialData?.id);

  const juzgados = useMemo(
    () => Array.from(new Set(catalogs.filter((c) => c.category === 'Juzgado').map((c) => c.value))),
    [catalogs]
  );
  const jerarquias = useMemo(
    () => Array.from(new Set(catalogs.filter((c) => c.category === 'Jerarquias').map((c) => c.value))),
    [catalogs]
  );

  const [fecha, setFecha] = useState<string>(todayFormatted());
  const [tipoDiligencia, setTipoDiligencia] = useState<DenunciaDiligenciaTipo>('Sumario de Prevención');
  const [nroActuacion, setNroActuacion] = useState<string>('');
  const [anio, setAnio] = useState<string>(String(new Date().getFullYear()));
  const [letras, setLetras] = useState<string>('');
  const [caratula, setCaratula] = useState<string>('');
  const [juzgado, setJuzgado] = useState<string>('');
  const [delegacionId, setDelegacionId] = useState<number>(activeDelegacionId || 1);

  const [denunciante, setDenunciante] = useState<DenunciaDenunciante>({
    apellido: '',
    nombre: '',
    dni: '',
    ocupacion: '',
    domicilio: ''
  });

  const [denunciados, setDenunciados] = useState<DenunciaDenunciado[]>([createEmptyDenunciado(1)]);
  const [resumen, setResumen] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (initialData) {
      setFecha(initialData.fecha || todayFormatted());
      setTipoDiligencia(initialData.tipoDiligencia || 'Sumario de Prevención');
      setNroActuacion(initialData.nroActuacion || '');
      setAnio(initialData.anio || String(new Date().getFullYear()));
      setLetras(initialData.letras || '');
      setCaratula(initialData.tipoDiligencia === 'Expediente Judicial' ? '' : (initialData.caratula || ''));
      setJuzgado(initialData.juzgado || '');
      setDelegacionId(initialData.delegacionId || activeDelegacionId || 1);
      setDenunciante({
        apellido: initialData.denunciante?.apellido || '',
        nombre: initialData.denunciante?.nombre || '',
        dni: initialData.denunciante?.dni || '',
        ocupacion: initialData.denunciante?.ocupacion || '',
        domicilio: initialData.denunciante?.domicilio || ''
      });
      setDenunciados(
        Array.isArray(initialData.denunciados) && initialData.denunciados.length > 0
          ? initialData.denunciados.map((d, idx) => ({ ...d, id: d.id || `den-${idx + 1}` }))
          : [createEmptyDenunciado(1)]
      );
      setResumen(initialData.resumen || '');
    } else {
      const targetDelId = activeDelegacionId || delegaciones[0]?.id || 1;
      const targetDel = delegaciones.find((d) => d.id === targetDelId) || delegaciones[0];
      setFecha(todayFormatted());
      setTipoDiligencia('Sumario de Prevención');
      setNroActuacion('');
      setAnio(String(new Date().getFullYear()));
      setLetras(suggestLetrasForDelegacion(targetDel));
      setCaratula('');
      setJuzgado('');
      setDelegacionId(targetDelId);
      setDenunciante({ apellido: '', nombre: '', dni: '', ocupacion: '', domicilio: '' });
      setDenunciados([createEmptyDenunciado(1)]);
      setResumen('');
    }
  }, [isOpen, initialData, activeDelegacionId, delegaciones]);

  if (!isOpen) return null;

  const handleDelegacionChange = (newDelId: number) => {
    setDelegacionId(newDelId);
    if (!isEdit && tipoDiligencia === 'Sumario de Prevención') {
      const del = delegaciones.find((d) => d.id === newDelId);
      setLetras(suggestLetrasForDelegacion(del));
    }
  };

  const handleTipoChange = (tipo: DenunciaDiligenciaTipo) => {
    setTipoDiligencia(tipo);
    if (tipo === 'Expediente Judicial') {
      setCaratula('');
    } else if (!letras.trim()) {
      const del = delegaciones.find((d) => d.id === delegacionId);
      setLetras(suggestLetrasForDelegacion(del));
    }
  };

  const updateDenunciado = (idx: number, patch: Partial<DenunciaDenunciado>) => {
    setDenunciados((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if (patch.autoresDesconocidos === true) {
          next.apellido = '';
          next.nombre = '';
          next.dni = '';
          next.ocupacion = '';
          next.domicilio = '';
        }
        if (patch.esPersonalPolicial === false) {
          next.jerarquia = '';
          next.prestacionServicio = '';
        }
        return next;
      })
    );
  };

  const addDenunciado = () => {
    setDenunciados((prev) => [...prev, createEmptyDenunciado(prev.length + 1)]);
  };

  const removeDenunciado = (idx: number) => {
    if (denunciados.length <= 1) return;
    setDenunciados((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fecha.trim() || !nroActuacion.trim() || !anio.trim() || !juzgado.trim()) {
      setErrorMsg('Complete Fecha, N°, Año y Juzgado antes de guardar.');
      return;
    }

    if (tipoDiligencia === 'Sumario de Prevención' && !caratula.trim()) {
      setErrorMsg('Ingrese la Carátula para el Sumario de Prevención.');
      return;
    }

    for (let i = 0; i < denunciados.length; i++) {
      const d = denunciados[i];
      if (!d.autoresDesconocidos && !d.apellido.trim() && !d.nombre.trim()) {
        setErrorMsg(`Complete Apellido o Nombre en el Denunciado #${i + 1}, o marque "Autores Desconocidos".`);
        return;
      }
      if (d.esPersonalPolicial && (!d.jerarquia?.trim() || !d.prestacionServicio?.trim())) {
        setErrorMsg(`Complete Jerarquía y Prestación de Servicio en el Denunciado #${i + 1} (Personal Policial).`);
        return;
      }
    }

    const cleanDenunciados = denunciados.map((d) => ({
      ...d,
      apellido: d.autoresDesconocidos ? '' : d.apellido.trim(),
      nombre: d.autoresDesconocidos ? '' : d.nombre.trim(),
      dni: d.autoresDesconocidos ? '' : d.dni.replace(/\D/g, ''),
      ocupacion: d.autoresDesconocidos ? '' : d.ocupacion.trim(),
      domicilio: d.autoresDesconocidos ? '' : d.domicilio.trim(),
      jerarquia: d.esPersonalPolicial ? (d.jerarquia || '').trim() : '',
      prestacionServicio: d.esPersonalPolicial ? (d.prestacionServicio || '').trim() : ''
    }));

    const payload: DenunciaRegistro = {
      ...(initialData?.id ? { id: initialData.id } : {}),
      fecha: fecha.trim(),
      tipoDiligencia,
      nroActuacion: nroActuacion.trim(),
      anio: anio.trim(),
      letras: letras.trim(),
      caratula: tipoDiligencia === 'Expediente Judicial' ? '' : caratula.trim(),
      juzgado: juzgado.trim(),
      denunciante: {
        apellido: denunciante.apellido.trim(),
        nombre: denunciante.nombre.trim(),
        dni: denunciante.dni.replace(/\D/g, ''),
        ocupacion: denunciante.ocupacion.trim(),
        domicilio: denunciante.domicilio.trim()
      },
      denunciados: cleanDenunciados,
      resumen: resumen.trim(),
      hasPpi: cleanDenunciados.some((d) => d.esPersonalPolicial),
      delegacionId: delegacionId || 1
    };

    setSaving(true);
    try {
      let savedId = initialData?.id;
      if (isEdit && initialData?.id) {
        await db.denuncias.put({ ...payload, id: initialData.id });
      } else {
        savedId = await db.denuncias.add(payload);
      }

      // Auto-sync Denunciante & identified Denunciados into Personas module
      const refTag =
        tipoDiligencia === 'Sumario de Prevención'
          ? `Sum. Prev. N° ${payload.nroActuacion}/${payload.anio}${payload.letras ? ` ${payload.letras}` : ''}`
          : `Expte. Jud. N° ${payload.nroActuacion}/${payload.anio}${payload.letras ? ` ${payload.letras}` : ''}`;

      const denName = [payload.denunciante.apellido, payload.denunciante.nombre].filter(Boolean).join(', ');
      if (denName || payload.denunciante.dni) {
        const obsParts = [
          'Rol: Denunciante',
          payload.denunciante.ocupacion ? `Ocupación: ${payload.denunciante.ocupacion}` : '',
          payload.denunciante.domicilio ? `Domicilio: ${payload.denunciante.domicilio}` : ''
        ].filter(Boolean);
        await sgpManager.upsertPersona({
          apellidoNombre: denName || `DNI ${payload.denunciante.dni}`,
          dni: payload.denunciante.dni,
          observaciones: obsParts.join(' · '),
          fechaRegistro: payload.fecha,
          expedientesVinculados: [refTag],
          delegacionId: payload.delegacionId
        });
      }

      for (const d of cleanDenunciados) {
        if (d.autoresDesconocidos) continue;
        const dName = [d.apellido, d.nombre].filter(Boolean).join(', ');
        if (!dName && !d.dni) continue;
        const obsParts = [
          `Rol: Denunciado${d.esPersonalPolicial ? ' (Personal Policial)' : ''}`,
          d.ocupacion ? `Ocupación: ${d.ocupacion}` : '',
          d.domicilio ? `Domicilio: ${d.domicilio}` : '',
          d.esPersonalPolicial && d.jerarquia ? `Jerarquía: ${d.jerarquia}` : '',
          d.esPersonalPolicial && d.prestacionServicio ? `Prestación: ${d.prestacionServicio}` : ''
        ].filter(Boolean);
        await sgpManager.upsertPersona({
          apellidoNombre: dName || `DNI ${d.dni}`,
          dni: d.dni,
          observaciones: obsParts.join(' · '),
          fechaRegistro: payload.fecha,
          expedientesVinculados: [refTag],
          delegacionId: payload.delegacionId
        });
      }

      sgpManager.notify();
      onSaved({ ...payload, id: savedId }, isEdit);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar el registro.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 shrink-0">
              {tipoDiligencia === 'Sumario de Prevención' ? <FileText className="w-5 h-5" /> : <Scale className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {isEdit ? 'Editar Registro de Denuncia / Expediente' : 'Nuevo Registro — Denuncias y Expedientes'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Carga unificada con sincronización automática hacia Personas y Causas PPI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-6">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. Diligencia y Datos Principales */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                1. Tipo de Diligencia y Actuación
              </h3>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                {(['Sumario de Prevención', 'Expediente Judicial'] as DenunciaDiligenciaTipo[]).map((tipo) => {
                  const active = tipoDiligencia === tipo;
                  return (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => handleTipoChange(tipo)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        active
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tipo}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Fecha *
                </label>
                <input
                  type="date"
                  value={ddmmyyyyToIso(fecha)}
                  onChange={(e) => setFecha(isoToDdmmyyyy(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  N° {tipoDiligencia === 'Sumario de Prevención' ? 'Sumario' : 'Expediente'} *
                </label>
                <input
                  type="text"
                  value={nroActuacion}
                  onChange={(e) => setNroActuacion(e.target.value)}
                  placeholder="Ej. 142"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Año *
                </label>
                <input
                  type="text"
                  value={anio}
                  onChange={(e) => setAnio(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="2026"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Letras (Siglas Delegación)
                </label>
                <input
                  type="text"
                  value={letras}
                  onChange={(e) => setLetras(e.target.value.toUpperCase())}
                  placeholder={tipoDiligencia === 'Sumario de Prevención' ? 'Ej. D.I.C.L.B o D.I.C.' : 'Opcional'}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Juzgado Interviniente *
                </label>
                <input
                  type="text"
                  list="denuncias-juzgados-list"
                  value={juzgado}
                  onChange={(e) => setJuzgado(e.target.value)}
                  placeholder="Seleccionar o escribir juzgado"
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
                <datalist id="denuncias-juzgados-list">
                  {juzgados.map((j) => (
                    <option key={j} value={j} />
                  ))}
                </datalist>
              </div>

              {delegaciones.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Delegación
                  </label>
                  <select
                    value={delegacionId}
                    onChange={(e) => handleDelegacionChange(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                  >
                    {delegaciones.map((del) => (
                      <option key={del.id} value={del.id}>
                        {del.codigo} — {del.ciudad}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {tipoDiligencia === 'Sumario de Prevención' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Carátula *
                </label>
                <input
                  type="text"
                  value={caratula}
                  onChange={(e) => setCaratula(e.target.value)}
                  placeholder="Ej. S/ Presunta Infracción / Lesiones / Averiguación de Ilícito..."
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
            )}
          </section>

          {/* 2. Denunciante */}
          <section className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              2. Datos del Denunciante
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Apellido</label>
                <input
                  type="text"
                  value={denunciante.apellido}
                  onChange={(e) => setDenunciante((p) => ({ ...p, apellido: e.target.value }))}
                  placeholder="Apellido"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nombre</label>
                <input
                  type="text"
                  value={denunciante.nombre}
                  onChange={(e) => setDenunciante((p) => ({ ...p, nombre: e.target.value }))}
                  placeholder="Nombres"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">DNI</label>
                <input
                  type="text"
                  value={denunciante.dni}
                  onChange={(e) => setDenunciante((p) => ({ ...p, dni: e.target.value.replace(/\D/g, '') }))}
                  placeholder="Sin puntos"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ocupación</label>
                <input
                  type="text"
                  value={denunciante.ocupacion}
                  onChange={(e) => setDenunciante((p) => ({ ...p, ocupacion: e.target.value }))}
                  placeholder="Ej. Comerciante / Empleado"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Domicilio</label>
                <input
                  type="text"
                  value={denunciante.domicilio}
                  onChange={(e) => setDenunciante((p) => ({ ...p, domicilio: e.target.value }))}
                  placeholder="Calle, número, barrio, localidad"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                />
              </div>
            </div>
          </section>

          {/* 3. Denunciado(s) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <UserX className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                3. Denunciado(s) / Imputado(s) ({denunciados.length})
              </h3>
              <button
                type="button"
                onClick={addDenunciado}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar otro Denunciado
              </button>
            </div>

            <div className="space-y-3">
              {denunciados.map((den, idx) => (
                <div
                  key={den.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Denunciado #{idx + 1}
                    </span>

                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={den.autoresDesconocidos}
                          onChange={(e) => updateDenunciado(idx, { autoresDesconocidos: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>Autores Desconocidos</span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={den.esPersonalPolicial}
                          onChange={(e) => updateDenunciado(idx, { esPersonalPolicial: e.target.checked })}
                          className="w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="inline-flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Es Personal Policial (PPI)
                        </span>
                      </label>

                      {denunciados.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeDenunciado(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors"
                          title="Quitar denunciado"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {!den.autoresDesconocidos ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Apellido</label>
                        <input
                          type="text"
                          value={den.apellido}
                          onChange={(e) => updateDenunciado(idx, { apellido: e.target.value })}
                          placeholder="Apellido"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nombre</label>
                        <input
                          type="text"
                          value={den.nombre}
                          onChange={(e) => updateDenunciado(idx, { nombre: e.target.value })}
                          placeholder="Nombres"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">DNI</label>
                        <input
                          type="text"
                          value={den.dni}
                          onChange={(e) => updateDenunciado(idx, { dni: e.target.value.replace(/\D/g, '') })}
                          placeholder="Sin puntos"
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ocupación</label>
                        <input
                          type="text"
                          value={den.ocupacion}
                          onChange={(e) => updateDenunciado(idx, { ocupacion: e.target.value })}
                          placeholder="Ocupación"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Domicilio</label>
                        <input
                          type="text"
                          value={den.domicilio}
                          onChange={(e) => updateDenunciado(idx, { domicilio: e.target.value })}
                          placeholder="Calle, número, barrio, localidad"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
                      Registrado como <span className="font-bold">Autores Desconocidos</span> (sin imputado identificado).
                    </div>
                  )}

                  {den.esPersonalPolicial && (
                    <div className="pt-2 border-t border-amber-200/70 dark:border-amber-900/50 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1">
                          Jerarquía Policial *
                        </label>
                        <input
                          type="text"
                          list={`denuncias-jerarquias-${idx}`}
                          value={den.jerarquia || ''}
                          onChange={(e) => updateDenunciado(idx, { jerarquia: e.target.value })}
                          placeholder="Ej. Cabo 1° / Oficial Principal"
                          required
                          className="w-full px-3 py-2 text-sm rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-hidden"
                        />
                        <datalist id={`denuncias-jerarquias-${idx}`}>
                          {jerarquias.map((j) => (
                            <option key={j} value={j} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1">
                          Prestación de Servicio *
                        </label>
                        <input
                          type="text"
                          value={den.prestacionServicio || ''}
                          onChange={(e) => updateDenunciado(idx, { prestacionServicio: e.target.value })}
                          placeholder="Dependencia / Unidad donde presta servicio"
                          required
                          className="w-full px-3 py-2 text-sm rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-hidden"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 4. Resumen */}
          <section className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              4. Resumen del Hecho / Actuación
            </label>
            <textarea
              rows={4}
              value={resumen}
              onChange={(e) => setResumen(e.target.value)}
              placeholder="Síntesis circunstanciada de la denuncia o expediente judicial..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-hidden resize-y"
            />
          </section>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white shadow-xs transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : isEdit ? 'Guardar Cambios' : 'Registrar Actuación'}
          </button>
        </div>
      </div>
    </div>
  );
};
