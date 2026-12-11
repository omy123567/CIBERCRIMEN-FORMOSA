import React, { useState, useRef, useEffect } from 'react';
import {
  Columns3,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  RotateCcw,
  GripVertical,
  Check
} from 'lucide-react';
import { TableColumnDef } from '../../hooks/useTablePreferences';

interface TableColumnManagerProps {
  orderedColumns: TableColumnDef[];
  hiddenColumns: string[];
  onToggleVisibility: (colId: string) => void;
  onMoveColumn: (colId: string, direction: 'up' | 'down') => void;
  onReorderColumns: (fromId: string, toId: string) => void;
  onReset: () => void;
  sortField?: string;
  sortAsc?: boolean;
  onSortChange?: (colId: string) => void;
}

export const TableColumnManager: React.FC<TableColumnManagerProps> = ({
  orderedColumns,
  hiddenColumns,
  onToggleVisibility,
  onMoveColumn,
  onReorderColumns,
  onReset,
  sortField,
  sortAsc,
  onSortChange
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const hiddenSet = new Set(hiddenColumns);
  const visibleCount = orderedColumns.length - hiddenColumns.length;

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors shadow-2xs ${
          isOpen
            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
        title="Mostrar/ocultar campos del formulario, reordenar columnas y cambiar orden de la tabla"
      >
        <Columns3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        <span>Columnas y Orden</span>
        <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {visibleCount}/{orderedColumns.length}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Columnas Visibles y Orden
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Arrastra o usa las flechas para cambiar el orden en la tabla
              </div>
            </div>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              title="Restablecer columnas y orden predeterminado"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restablecer</span>
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto p-2 space-y-1">
            {orderedColumns.map((col, idx) => {
              const isVisible = !hiddenSet.has(col.id);
              const isSorted = sortField === col.id;
              return (
                <div
                  key={col.id}
                  draggable
                  onDragStart={() => setDraggedId(col.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                  }}
                  onDrop={() => {
                    if (draggedId && draggedId !== col.id) {
                      onReorderColumns(draggedId, col.id);
                    }
                    setDraggedId(null);
                  }}
                  onDragEnd={() => setDraggedId(null)}
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl border text-xs transition-colors ${
                    draggedId === col.id
                      ? 'opacity-50 border-blue-400 bg-blue-50 dark:bg-blue-950/30'
                      : isVisible
                      ? 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      : 'border-transparent bg-slate-50/70 dark:bg-slate-950/40 text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab shrink-0" />
                    <button
                      type="button"
                      onClick={() => onToggleVisibility(col.id)}
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                        isVisible
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                      }`}
                      title={isVisible ? 'Ocultar columna' : 'Mostrar columna'}
                    >
                      {isVisible && <Check className="w-3 h-3" />}
                    </button>
                    <span
                      onClick={() => onToggleVisibility(col.id)}
                      className={`truncate cursor-pointer select-none font-medium ${
                        isVisible ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400 line-through'
                      }`}
                    >
                      {col.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {col.sortable !== false && onSortChange && (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.id)}
                        className={`p-1 rounded-md transition-colors ${
                          isSorted
                            ? 'bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        title={
                          isSorted
                            ? sortAsc
                              ? 'Ordenado Ascendente (clic para invertir)'
                              : 'Ordenado Descendente (clic para invertir)'
                            : 'Ordenar filas por esta columna'
                        }
                      >
                        {isSorted ? (
                          sortAsc ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onMoveColumn(col.id, 'up')}
                      disabled={idx === 0}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Mover columna a la izquierda"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveColumn(col.id, 'down')}
                      disabled={idx === orderedColumns.length - 1}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Mover columna a la derecha"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface SortableHeaderProps {
  label: string;
  field: string;
  currentSortField: string;
  sortAsc: boolean;
  onSort: (field: string) => void;
  className?: string;
}

export const SortableHeader: React.FC<SortableHeaderProps> = ({
  label,
  field,
  currentSortField,
  sortAsc,
  onSort,
  className = ''
}) => {
  const isActive = currentSortField === field;
  return (
    <th
      onClick={() => onSort(field)}
      className={`cursor-pointer select-none group hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors ${className}`}
      title={`Ordenar por ${label}`}
    >
      <div className="inline-flex items-center gap-1">
        <span>{label}</span>
        {isActive ? (
          sortAsc ? (
            <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
          ) : (
            <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 opacity-35 group-hover:opacity-80 shrink-0" />
        )}
      </div>
    </th>
  );
};
