import { useState, useEffect, useMemo, useCallback } from 'react';
import { PageSizeOption } from '../components/common/TablePagination';

export interface TableColumnDef {
  id: string;
  label: string;
  sortable?: boolean;
  defaultVisible?: boolean;
}

interface StoredTablePrefs {
  pageSize?: PageSizeOption;
  columnOrder?: string[];
  hiddenColumns?: string[];
  sortField?: string;
  sortAsc?: boolean;
}

export function parseDdmmyyyyTimestamp(dateStr?: string): number {
  if (!dateStr) return 0;
  const trimmed = String(dateStr).trim();
  const slashParts = trimmed.split('/');
  if (slashParts.length === 3) {
    const d = parseInt(slashParts[0], 10);
    const m = parseInt(slashParts[1], 10) - 1;
    const y = parseInt(slashParts[2], 10);
    if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
      return new Date(y, m, d).getTime();
    }
  }
  const isoParts = trimmed.split('-');
  if (isoParts.length === 3) {
    const y = parseInt(isoParts[0], 10);
    const m = parseInt(isoParts[1], 10) - 1;
    const d = parseInt(isoParts[2], 10);
    if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
      return new Date(y, m, d).getTime();
    }
  }
  const parsed = Date.parse(trimmed);
  return isNaN(parsed) ? 0 : parsed;
}

export function compareStringsNatural(a?: string | number | null, b?: string | number | null): number {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  return sa.localeCompare(sb, 'es', { numeric: true, sensitivity: 'base' });
}

export function paginateList<T>(items: T[], page: number, pageSize: PageSizeOption): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function useTablePreferences(
  tableKey: string,
  columns: TableColumnDef[],
  defaultSortField: string,
  defaultSortAsc = false
) {
  const storageKey = `sgp_table_prefs_v1_${tableKey}`;
  const defaultOrder = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaultHidden = useMemo(
    () => columns.filter((c) => c.defaultVisible === false).map((c) => c.id),
    [columns]
  );

  const loadInitial = (): Required<StoredTablePrefs> => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed: StoredTablePrefs = JSON.parse(raw);
        const validIds = new Set(defaultOrder);
        const cleanedOrder = (parsed.columnOrder || []).filter((id) => validIds.has(id));
        defaultOrder.forEach((id) => {
          if (!cleanedOrder.includes(id)) cleanedOrder.push(id);
        });
        const cleanedHidden = (parsed.hiddenColumns || []).filter((id) => validIds.has(id));
        const pageSize: PageSizeOption =
          parsed.pageSize === 50 || parsed.pageSize === 100 ? parsed.pageSize : 20;
        return {
          pageSize,
          columnOrder: cleanedOrder,
          hiddenColumns: cleanedHidden,
          sortField: parsed.sortField && validIds.has(parsed.sortField) ? parsed.sortField : defaultSortField,
          sortAsc: typeof parsed.sortAsc === 'boolean' ? parsed.sortAsc : defaultSortAsc
        };
      }
    } catch {
      // ignore invalid storage
    }
    return {
      pageSize: 20,
      columnOrder: defaultOrder,
      hiddenColumns: defaultHidden,
      sortField: defaultSortField,
      sortAsc: defaultSortAsc
    };
  };

  const initial = loadInitial();
  const [pageSize, setPageSize] = useState<PageSizeOption>(initial.pageSize);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [columnOrder, setColumnOrder] = useState<string[]>(initial.columnOrder);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(initial.hiddenColumns);
  const [sortField, setSortField] = useState<string>(initial.sortField);
  const [sortAsc, setSortAsc] = useState<boolean>(initial.sortAsc);

  useEffect(() => {
    try {
      const payload: StoredTablePrefs = {
        pageSize,
        columnOrder,
        hiddenColumns,
        sortField,
        sortAsc
      };
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [storageKey, pageSize, columnOrder, hiddenColumns, sortField, sortAsc]);

  const orderedColumns = useMemo(() => {
    const map = new Map(columns.map((c) => [c.id, c]));
    return columnOrder.map((id) => map.get(id)).filter(Boolean) as TableColumnDef[];
  }, [columns, columnOrder]);

  const visibleColumns = useMemo(() => {
    const hiddenSet = new Set(hiddenColumns);
    return orderedColumns.filter((c) => !hiddenSet.has(c.id));
  }, [orderedColumns, hiddenColumns]);

  const toggleSort = useCallback((field: string) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortAsc((prevAsc) => !prevAsc);
        return prevField;
      }
      setSortAsc(true);
      return field;
    });
    setCurrentPage(1);
  }, []);

  const toggleColumnVisibility = useCallback(
    (colId: string) => {
      setHiddenColumns((prev) => {
        const isHidden = prev.includes(colId);
        if (isHidden) {
          return prev.filter((id) => id !== colId);
        }
        // Keep at least 1 column visible
        const currentlyVisibleCount = columns.length - prev.length;
        if (currentlyVisibleCount <= 1) return prev;
        return [...prev, colId];
      });
    },
    [columns.length]
  );

  const moveColumn = useCallback((colId: string, direction: 'up' | 'down') => {
    setColumnOrder((prev) => {
      const idx = prev.indexOf(colId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  }, []);

  const reorderColumns = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    setColumnOrder((prev) => {
      const fromIdx = prev.indexOf(fromId);
      const toIdx = prev.indexOf(toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, item);
      return copy;
    });
  }, []);

  const resetPreferences = useCallback(() => {
    setColumnOrder(defaultOrder);
    setHiddenColumns(defaultHidden);
    setSortField(defaultSortField);
    setSortAsc(defaultSortAsc);
    setCurrentPage(1);
  }, [defaultOrder, defaultHidden, defaultSortField, defaultSortAsc]);

  return {
    pageSize,
    setPageSize,
    currentPage,
    setCurrentPage,
    orderedColumns,
    visibleColumns,
    hiddenColumns,
    sortField,
    sortAsc,
    toggleSort,
    toggleColumnVisibility,
    moveColumn,
    reorderColumns,
    resetPreferences
  };
}
