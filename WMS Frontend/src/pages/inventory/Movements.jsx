import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Tag, Button, Modal, Form, Input, InputNumber, Select, message, DatePicker, Space, Checkbox, Popover, Divider } from 'antd';
import { PlusOutlined, ReloadOutlined, EyeOutlined, SearchOutlined, DatabaseOutlined, DownloadOutlined, SettingOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';
import { formatDate } from '../../utils';
import dayjs from 'dayjs';

const { RangePicker } = DatePicker;

const FLOW_OPTIONS = [
  { value: 'IN', label: 'IN' },
  { value: 'PENDING_IN', label: 'PENDING_IN' },
  { value: 'OUT', label: 'OUT' },
  { value: 'TRANSFER', label: 'TRANSFER' },
  { value: 'ALLOCATE', label: 'ALLOCATE' },
  { value: 'DEALLOCATE', label: 'DEALLOCATE' },
];

const ADJUSTMENT_TYPES = [
  { value: 'INCREASE', label: 'Increase' },
  { value: 'DECREASE', label: 'Decrease' },
];

const REASON_OPTIONS = [
  { value: 'Physical Count', label: 'Physical Count' },
  { value: 'Purchase Receipt', label: 'Purchase Receipt' },
  { value: 'Damaged', label: 'Damaged / Waste' },
  { value: 'Theft', label: 'Shrinkage / Theft' },
  { value: 'Expired', label: 'Expired' },
  { value: 'Other', label: 'Other' },
];

const getEventColor = (type) => {
  const colors = {
    IN: 'green',
    PENDING_IN: 'orange',
    OUT: 'red',
    TRANSFER: 'blue',
    ALLOCATE: 'orange',
    DEALLOCATE: 'purple'
  };
  return colors[type] || 'default';
};

const locationLabel = (loc) => {
  if (!loc) return '—';
  if (loc.code) return loc.code;
  const parts = [loc.aisle, loc.rack, loc.shelf, loc.bin].filter(Boolean);
  return parts.length ? parts.join('-') : loc.name || '—';
};

const ResizableHeaderCell = (props) => {
  const { onResize, width, children, ...restProps } = props;
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  if (!width) {
    return <th {...restProps} style={{ ...restProps.style, cursor: restProps.draggable ? 'grab' : 'auto' }}>{children}</th>;
  }

  return (
    <th
      {...restProps}
      style={{
        ...restProps.style,
        position: 'relative',
        userSelect: isDragging ? 'none' : 'auto',
        cursor: restProps.draggable ? 'grab' : 'auto',
      }}
    >
      {children}
      <div
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          width: '6px',
          height: '100%',
          cursor: 'col-resize',
          zIndex: 10,
          background: isHovered || isDragging ? '#3b82f6' : 'transparent',
          transition: 'background 0.2s',
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
          const startX = e.clientX;
          const startWidth = width;

          const handleMouseMove = (moveEvent) => {
            const nextWidth = Math.max(startWidth + (moveEvent.clientX - startX), 60);
            onResize(nextWidth);
          };

          const handleMouseUp = () => {
            setIsDragging(false);
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
          };

          document.addEventListener('mousemove', handleMouseMove);
          document.addEventListener('mouseup', handleMouseUp);
        }}
      />
    </th>
  );
};

export default function Movements() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [ledger, setLedger] = useState([]);
  const [totalItems, setTotalItems] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Filter States
  const [searchText, setSearchText] = useState('');
  const [skuFilter, setSkuFilter] = useState('');
  const [referenceFilter, setReferenceFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState([]);
  const [warehouseFilter, setWarehouseFilter] = useState(undefined);
  const [clientFilter, setClientFilter] = useState(undefined);
  const [dateRange, setDateRange] = useState(null);

  // Modals & Forms States
  const [viewingLog, setViewingLog] = useState(null);
  const [adjustmentModalOpen, setAdjustmentModalOpen] = useState(false);
  const [savingAdjustment, setSavingAdjustment] = useState(false);

  // Entities for Adjustment form
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [locations, setLocations] = useState([]);
  const [clients, setClients] = useState([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);

  const [adjustmentForm] = Form.useForm();

  // --- Column Customization State ---
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem('movements_visible_cols');
    return saved ? JSON.parse(saved) : ['sku', 'client', 'warehouse', 'location', 'qty', 'newStockLevel', 'newAllocatedLevel', 'newOnHandLevel', 'newOffHandLevel', 'reference', 'flow', 'reason', 'user', 'date'];
  });

  const [columnWidths, setColumnWidths] = useState(() => {
    const saved = localStorage.getItem('movements_col_widths');
    return saved ? JSON.parse(saved) : {
      sku: 140, client: 140, warehouse: 180, location: 180, qty: 100, newStockLevel: 130,
      newAllocatedLevel: 150, newOnHandLevel: 140, newOffHandLevel: 140,
      reference: 130, flow: 120, reason: 220, user: 180, date: 150, actions: 100
    };
  });

  const [columnOrder, setColumnOrder] = useState(() => {
    const saved = localStorage.getItem('movements_column_order');
    return saved ? JSON.parse(saved) : ['sku', 'client', 'warehouse', 'location', 'qty', 'newStockLevel', 'newAllocatedLevel', 'newOnHandLevel', 'newOffHandLevel', 'reference', 'flow', 'reason', 'user', 'date'];
  });

  useEffect(() => {
    localStorage.setItem('movements_visible_cols', JSON.stringify(visibleColumns));
  }, [visibleColumns]);

  useEffect(() => {
    localStorage.setItem('movements_col_widths', JSON.stringify(columnWidths));
  }, [columnWidths]);

  useEffect(() => {
    localStorage.setItem('movements_column_order', JSON.stringify(columnOrder));
  }, [columnOrder]);

  const handleMovementsReset = () => {
    localStorage.removeItem('movements_visible_cols');
    localStorage.removeItem('movements_col_widths');
    localStorage.removeItem('movements_column_order');
    window.location.reload();
  };

  const moveMovementsColumn = (index, direction) => {
    const nextOrder = [...columnOrder];
    const targetIndex = index + direction;
    if (targetIndex >= 0 && targetIndex < nextOrder.length) {
      const temp = nextOrder[index];
      nextOrder[index] = nextOrder[targetIndex];
      nextOrder[targetIndex] = temp;
      setColumnOrder(nextOrder);
    }
  };

  const handleMovementsResize = (key) => (width) => {
    setColumnWidths((prev) => {
      const next = { ...prev, [key]: width };
      localStorage.setItem('movements_col_widths', JSON.stringify(next));
      return next;
    });
  };

  const handleReorderMovementsColumns = (dragKey, dropKey) => {
    const nextOrder = [...columnOrder];
    const dragIdx = nextOrder.indexOf(dragKey);
    const dropIdx = nextOrder.indexOf(dropKey);

    if (dragIdx > -1 && dropIdx > -1) {
      nextOrder.splice(dragIdx, 1);
      nextOrder.splice(dropIdx, 0, dragKey);
      setColumnOrder(nextOrder);
      localStorage.setItem('movements_column_order', JSON.stringify(nextOrder));
      message.success('Columns reordered successfully');
    }
  };

  const movementsLabels = {
    sku: 'SKU',
    client: 'Client',
    warehouse: 'Warehouse',
    location: 'Location (Bin)',
    qty: 'Quantity',
    newStockLevel: 'New StockLevel',
    newAllocatedLevel: 'New Allocated Level',
    newOnHandLevel: 'New OnHand Level',
    newOffHandLevel: 'New OffHand Level',
    reference: 'Reference',
    flow: 'Flow',
    reason: 'Reason',
    user: 'User',
    date: 'Date',
  };

  const settingsContent = (
    <div className="w-80 p-2 max-h-[80vh] overflow-y-auto">
      <div className="font-bold mb-3 flex items-center gap-2 sticky top-0 bg-white z-10 pb-2 border-b">
        <SettingOutlined className="text-blue-500" />
        Table Customization
      </div>

      <div className="space-y-4 pt-2">
        <div>
          <div className="text-[11px] text-gray-400 uppercase font-bold mb-3 flex justify-between items-center">
            <span>Visible Columns &amp; Widths (px)</span>
            <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleMovementsReset}>Reset Defaults</Button>
          </div>
          <div className="space-y-2">
            {columnOrder.map((key, idx) => {
              const label = movementsLabels[key] || key;
              return (
                <div key={key} className="flex items-center justify-between gap-2 p-1 hover:bg-gray-50 rounded">
                  <Checkbox
                    checked={visibleColumns.includes(key)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...visibleColumns, key]
                        : visibleColumns.filter(c => c !== key);
                      setVisibleColumns(next);
                    }}
                  >
                    <span className="text-xs font-medium">{label}</span>
                  </Checkbox>
                  <div className="flex items-center gap-1">
                    {visibleColumns.includes(key) && (
                      <InputNumber
                        size="small"
                        min={40}
                        max={600}
                        value={columnWidths[key] || 100}
                        onChange={(v) => setColumnWidths(prev => ({ ...prev, [key]: v }))}
                        className="w-16 rounded text-[11px] mr-1"
                      />
                    )}
                    <Button
                      size="small"
                      type="text"
                      icon={<ArrowUpOutlined className="text-[10px]" />}
                      disabled={idx === 0}
                      onClick={() => moveMovementsColumn(idx, -1)}
                      className="w-6 h-6 p-0 flex items-center justify-center"
                    />
                    <Button
                      size="small"
                      type="text"
                      icon={<ArrowDownOutlined className="text-[10px]" />}
                      disabled={idx === columnOrder.length - 1}
                      onClick={() => moveMovementsColumn(idx, 1)}
                      className="w-6 h-6 p-0 flex items-center justify-center"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <Divider className="my-2" />

        <div>
          <div className="text-[11px] text-gray-400 uppercase font-bold mb-2">Presets</div>
          <Space className="w-full">
            <Button size="small" onClick={() => {
              const next = {};
              Object.keys(columnWidths).forEach(k => next[k] = Math.max(40, Math.round(columnWidths[k] * 0.8)));
              setColumnWidths(next);
            }}>Compact All</Button>
            <Button size="small" onClick={() => {
              const next = {};
              Object.keys(columnWidths).forEach(k => next[k] = Math.min(600, Math.round(columnWidths[k] * 1.2)));
              setColumnWidths(next);
            }}>Wide All</Button>
          </Space>
        </div>
      </div>
    </div>
  );

  const fetchLedger = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', currentPage);
      params.set('pageSize', pageSize);

      if (searchText) params.set('search', searchText);
      if (skuFilter) params.set('sku', skuFilter);
      if (referenceFilter) params.set('referenceId', referenceFilter);
      if (eventTypeFilter && eventTypeFilter.length > 0) params.set('eventType', eventTypeFilter.join(','));
      if (warehouseFilter) params.set('warehouseId', warehouseFilter);
      if (clientFilter) params.set('clientId', clientFilter);
      if (dateRange?.[0]) params.set('startDate', dateRange[0].format('YYYY-MM-DD'));
      if (dateRange?.[1]) params.set('endDate', dateRange[1].format('YYYY-MM-DD'));

      const res = await apiRequest(`/api/inventory/ledger?${params.toString()}`, { method: 'GET' }, token);
      if (res?.success) {
        setLedger(Array.isArray(res?.data?.items) ? res.data.items : []);
        setTotalItems(res?.data?.total || 0);
      } else {
        setLedger([]);
        setTotalItems(0);
      }
    } catch (err) {
      setLedger([]);
      setTotalItems(0);
      message.error(err?.message || 'Failed to load inventory ledger.');
    } finally {
      setLoading(false);
    }
  }, [
    token, currentPage, pageSize, searchText, skuFilter, referenceFilter,
    eventTypeFilter, warehouseFilter, clientFilter, dateRange
  ]);

  // Fetch setup data for adjustment form
  const fetchProducts = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest('/api/inventory/products', { method: 'GET' }, token);
      setProducts(Array.isArray(res?.data) ? res.data : []);
    } catch (_) { }
  }, [token]);

  const fetchWarehouses = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest('/api/warehouses', { method: 'GET' }, token);
      setWarehouses(Array.isArray(res?.data) ? res.data : []);
    } catch (_) { }
  }, [token]);

  const fetchClients = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest('/api/orders/customers', { method: 'GET' }, token);
      setClients(Array.isArray(res?.data) ? res.data : []);
    } catch (_) { }
  }, [token]);

  const fetchLocations = useCallback(async (whId) => {
    if (!token || !whId) {
      setLocations([]);
      return;
    }
    try {
      const res = await apiRequest(`/api/locations?warehouseId=${whId}`, { method: 'GET' }, token);
      setLocations(Array.isArray(res?.data) ? res.data : []);
    } catch (_) { }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchLedger();
    }
  }, [token, fetchLedger]);

  useEffect(() => {
    if (token) {
      fetchProducts();
      fetchWarehouses();
      fetchClients();
    }
  }, [token, fetchProducts, fetchWarehouses, fetchClients]);

  useEffect(() => {
    if (selectedWarehouseId) {
      fetchLocations(selectedWarehouseId);
    } else {
      setLocations([]);
    }
  }, [selectedWarehouseId, fetchLocations]);

  const handleSearchSubmit = () => {
    setCurrentPage(1);
    fetchLedger();
  };

  const handleResetFilters = () => {
    setSearchText('');
    setSkuFilter('');
    setReferenceFilter('');
    setEventTypeFilter([]);
    setWarehouseFilter(undefined);
    setClientFilter(undefined);
    setDateRange(null);
    setCurrentPage(1);
  };

  const handleCreateAdjustment = async (values) => {
    setSavingAdjustment(true);
    try {
      await apiRequest('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          type: values.adjustmentType,
          productId: values.productId,
          clientId: values.clientId,
          locationId: values.locationId,
          quantity: values.quantity,
          warehouseId: values.warehouseId,
          reason: values.reason,
          notes: values.notes || undefined,
          batchNumber: values.batchNumber || undefined,
          bestBeforeDate: values.bestBeforeDate ? values.bestBeforeDate.format('YYYY-MM-DD') : undefined,
        }),
      }, token);
      message.success('Inventory adjustment created successfully.');
      adjustmentForm.resetFields();
      setSelectedWarehouseId(null);
      setAdjustmentModalOpen(false);
      fetchLedger();
    } catch (err) {
      message.error(err?.message || err?.data?.message || 'Adjustment failed.');
    } finally {
      setSavingAdjustment(false);
    }
  };

  const handleDownloadReport = () => {
    let csvContent = 'SKU,Client,Warehouse,Quantity,New StockLevel,New Allocated Level,New OnHand Level,New OffHand Level,Reference,Flow,Reason,User,Date\n';
    ledger.forEach(item => {
      const sku = item.Product?.sku || '';
      const client = item.Client?.name || '';
      const warehouse = item.Warehouse?.name || item.fulfillmentCentre || '';
      const qty = Math.abs(Math.round(Number(item.quantity || 0)));
      const newStock = item.newStockLevel !== null ? item.newStockLevel : '';
      const newAllocated = item.newAllocatedLevel !== null ? item.newAllocatedLevel : '';
      const newOnHand = item.newOnHandLevel !== null ? item.newOnHandLevel : '';
      const newOffHand = item.newOffHandLevel !== null ? item.newOffHandLevel : '';
      const reference = item.referenceId || '';
      const flow = item.type || '';
      const reason = (item.reason || '').replace(/"/g, '""');
      const user = item.User?.email || item.User?.name || '';
      const dateStr = dayjs(item.createdAt).format('YYYY-MM-DD HH:mm:ss');

      csvContent += `"${sku}","${client}","${warehouse}",${qty},${newStock},${newAllocated},${newOnHand},${newOffHand},"${reference}","${flow}","${reason}","${user}","${dateStr}"\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Inventory_Ledger_${dayjs().format('YYYYMMDD')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const allColumnDefs = [
    {
      title: 'SKU',
      key: 'sku',
      width: columnWidths.sku,
      sorter: (a, b) => String(a.Product?.sku || '').localeCompare(String(b.Product?.sku || '')),
      render: (_, r) => <span className="font-medium text-gray-700 font-mono text-xs">{r.Product?.sku || '—'}</span>,
    },
    {
      title: 'Client',
      key: 'client',
      width: columnWidths.client || 140,
      sorter: (a, b) => String(a.Client?.name || '').localeCompare(String(b.Client?.name || '')),
      render: (_, r) => <span className="text-gray-700 text-xs font-normal">{r.Client?.name || '—'}</span>,
    },
    {
      title: 'Warehouse',
      key: 'warehouse',
      width: columnWidths.warehouse,
      sorter: (a, b) => String(a.Warehouse?.name || '').localeCompare(String(b.Warehouse?.name || '')),
      render: (_, r) => {
        if (r.type === 'TRANSFER' && r.fromWarehouse && r.toWarehouse) {
          const fromWh = r.fromWarehouse.name || r.fromWarehouse.code || `WH ${r.fromWarehouseId}`;
          const toWh = r.toWarehouse.name || r.toWarehouse.code || `WH ${r.toWarehouseId}`;
          return (
            <span className="text-gray-700 text-xs font-normal">
              {fromWh} <span className="text-slate-400">→</span> {toWh}
            </span>
          );
        }
        return <span className="text-gray-700 text-xs font-normal">{r.Warehouse?.name || r.fulfillmentCentre || '—'}</span>;
      }
    },
    {
      title: 'Location (Bin)',
      key: 'location',
      width: columnWidths.location,
      render: (_, r) => {
        if (r.type === 'TRANSFER' && r.fromLocation && r.toLocation) {
          const fromLabel = r.fromLocation.name || r.fromLocation.code || `Bin ${r.fromLocationId}`;
          const toLabel = r.toLocation.name || r.toLocation.code || `Bin ${r.toLocationId}`;
          return (
            <span className="text-gray-700 text-xs">
              <Tag color="blue" className="m-0 text-[10px]">{fromLabel}</Tag>
              <span className="mx-1 text-slate-400">→</span>
              <Tag color="indigo" className="m-0 text-[10px]">{toLabel}</Tag>
            </span>
          );
        }
        return (
          <span className="text-gray-700 text-xs font-normal">
            {r.Location?.name || r.Location?.code ? (
              <Tag color="warning" className="font-bold border-none m-0 py-0.5 px-2 rounded-md text-[10px]">
                📍 {r.Location?.name || r.Location?.code}
              </Tag>
            ) : '—'}
          </span>
        );
      }
    },
    {
      title: 'Quantity',
      dataIndex: 'quantity',
      key: 'qty',
      width: columnWidths.qty,
      align: 'right',
      sorter: (a, b) => Math.abs(Number(a.quantity || 0)) - Math.abs(Number(b.quantity || 0)),
      render: (v) => <span className="text-gray-700 font-medium text-xs">{Math.abs(Math.round(Number(v || 0)))}</span>,
    },
    {
      title: 'New StockLevel',
      dataIndex: 'newStockLevel',
      key: 'newStockLevel',
      width: columnWidths.newStockLevel,
      align: 'right',
      sorter: (a, b) => (Number(a.newStockLevel) || 0) - (Number(b.newStockLevel) || 0),
      render: (v) => <span className="text-gray-700 font-normal text-xs">{v !== null ? v : '—'}</span>,
    },
    {
      title: 'New Allocated Level',
      dataIndex: 'newAllocatedLevel',
      key: 'newAllocatedLevel',
      width: columnWidths.newAllocatedLevel,
      align: 'right',
      sorter: (a, b) => (Number(a.newAllocatedLevel) || 0) - (Number(b.newAllocatedLevel) || 0),
      render: (v) => <span className="text-gray-700 font-normal text-xs">{v !== null ? v : '—'}</span>,
    },
    {
      title: 'New OnHand Level',
      dataIndex: 'newOnHandLevel',
      key: 'newOnHandLevel',
      width: columnWidths.newOnHandLevel,
      align: 'right',
      sorter: (a, b) => (Number(a.newOnHandLevel) || 0) - (Number(b.newOnHandLevel) || 0),
      render: (v) => <span className="text-gray-700 font-normal text-xs">{v !== null ? v : '—'}</span>,
    },
    {
      title: 'New OffHand Level',
      dataIndex: 'newOffHandLevel',
      key: 'newOffHandLevel',
      width: columnWidths.newOffHandLevel,
      align: 'right',
      sorter: (a, b) => (Number(a.newOffHandLevel) || 0) - (Number(b.newOffHandLevel) || 0),
      render: (v) => <span className="text-gray-700 font-normal text-xs">{v !== null ? v : '—'}</span>,
    },
    {
      title: 'Reference',
      dataIndex: 'referenceId',
      key: 'reference',
      width: columnWidths.reference,
      sorter: (a, b) => String(a.referenceId || '').localeCompare(String(b.referenceId || '')),
      render: (v) => <span className="text-gray-700 font-mono text-xs">{v || '—'}</span>,
    },
    {
      title: 'Flow',
      dataIndex: 'type',
      key: 'flow',
      width: columnWidths.flow,
      align: 'center',
      sorter: (a, b) => String(a.type || '').localeCompare(String(b.type || '')),
      render: (t) => <Tag color={getEventColor(t)} className="font-bold text-xs uppercase">{t || '—'}</Tag>,
    },
    {
      title: 'Reason',
      dataIndex: 'reason',
      key: 'reason',
      width: columnWidths.reason,
      ellipsis: true,
      sorter: (a, b) => String(a.reason || '').localeCompare(String(b.reason || '')),
      render: (v) => <span className="text-gray-700 text-xs font-normal">{v || '—'}</span>,
    },
    {
      title: 'User',
      key: 'user',
      width: columnWidths.user,
      ellipsis: true,
      sorter: (a, b) => String(a.User?.email || a.User?.name || '').localeCompare(String(b.User?.email || b.User?.name || '')),
      render: (_, r) => <span className="text-gray-600 text-xs font-normal">{r.User?.email || r.User?.name || '—'}</span>,
    },
    {
      title: 'Date',
      dataIndex: 'createdAt',
      key: 'date',
      width: columnWidths.date,
      sorter: (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
      render: (v) => (
        <div>
          <div className="font-normal text-gray-700 text-xs">{formatDate(v)}</div>
          <div className="text-gray-400 text-xs mt-0.5">{dayjs(v).format('HH:mm:ss')}</div>
        </div>
      ),
    },
    {
      title: 'ExtraInfo',
      key: 'actions',
      width: columnWidths.actions,
      fixed: 'right',
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<EyeOutlined />}
          className="text-blue-600 p-0 text-xs"
          onClick={() => setViewingLog(r)}
        >
          View
        </Button>
      ),
    },
  ];

  const columns = [
    ...columnOrder
      .map(key => {
        const c = allColumnDefs.find(col => col.key === key);
        if (!c) return null;
        const currentWidth = columnWidths[c.key] ?? c.width ?? 120;
        return {
          ...c,
          width: currentWidth,
          onHeaderCell: (column) => ({
            width: column.width,
            onResize: handleMovementsResize(c.key),
            draggable: true,
            onDragStart: (e) => {
              e.dataTransfer.setData('text/plain', c.key);
            },
            onDragOver: (e) => {
              e.preventDefault();
            },
            onDrop: (e) => {
              const dragKey = e.dataTransfer.getData('text/plain');
              const dropKey = c.key;
              if (dragKey && dropKey && dragKey !== dropKey) {
                handleReorderMovementsColumns(dragKey, dropKey);
              }
            }
          })
        };
      })
      .filter(Boolean)
      .filter(c => visibleColumns.includes(c.key)),
    allColumnDefs.find(c => c.key === 'actions')
  ].filter(Boolean);

  const components = {
    header: {
      cell: ResizableHeaderCell,
    },
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in duration-500 pb-12">
        {/* Header Block */}
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
            <DatabaseOutlined className="text-2xl text-blue-600" />
            <div>
              <h1 className="text-2xl font-medium text-blue-600">Events</h1>
              <p className="text-gray-500 text-sm mt-0.5">Comprehensive history of receipts, shipments, transfers, and stock adjustments.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button icon={<ReloadOutlined />} onClick={fetchLedger} loading={loading} className="rounded-lg">
              Refresh
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownloadReport} className="rounded-lg">
              Download CSV
            </Button>
            <Popover content={settingsContent} trigger="click" placement="bottomRight">
              <Button icon={<SettingOutlined />} className="rounded-lg">Columns</Button>
            </Popover>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              className="bg-blue-600 border-blue-600 rounded-lg"
              onClick={() => {
                adjustmentForm.resetFields();
                setSelectedWarehouseId(null);
                setAdjustmentModalOpen(true);
              }}
            >
              New Adjustment
            </Button>
          </div>
        </div>

        {/* Filters Card */}
        <Card className="rounded-xl shadow-sm border-gray-100 p-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            {/* General search */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Search Product (Name)</label>
              <Input
                placeholder="Name..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onPressEnter={handleSearchSubmit}
                prefix={<SearchOutlined className="text-gray-400" />}
                className="rounded-lg h-9"
                allowClear
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">SKU</label>
              <Input
                placeholder="SKU..."
                value={skuFilter}
                onChange={(e) => setSkuFilter(e.target.value)}
                onPressEnter={handleSearchSubmit}
                className="rounded-lg h-9"
                allowClear
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Reference / Order #</label>
              <Input
                placeholder="Ref..."
                value={referenceFilter}
                onChange={(e) => setReferenceFilter(e.target.value)}
                onPressEnter={handleSearchSubmit}
                className="rounded-lg h-9"
                allowClear
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Flow</label>
              <Select
                mode="multiple"
                placeholder="All flows"
                maxTagCount="responsive"
                value={eventTypeFilter}
                onChange={setEventTypeFilter}
                className="w-full rounded-lg"
                allowClear
                optionLabelProp="label"
              >
                {FLOW_OPTIONS.map(opt => (
                  <Select.Option key={opt.value} value={opt.value} label={opt.label}>
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={eventTypeFilter.includes(opt.value)}
                        style={{ pointerEvents: 'none' }}
                      />
                      <span>{opt.label}</span>
                    </div>
                  </Select.Option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">FC / Warehouse</label>
              <Select
                placeholder="All warehouses"
                value={warehouseFilter}
                onChange={setWarehouseFilter}
                allowClear
                className="w-full rounded-lg h-9 [&_.ant-select-selector]:h-9"
                options={warehouses.map(w => ({ value: w.id, label: w.code || w.name }))}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Client</label>
              <Select
                placeholder="All clients"
                value={clientFilter}
                onChange={setClientFilter}
                allowClear
                className="w-full rounded-lg h-9 [&_.ant-select-selector]:h-9"
                showSearch
                optionFilterProp="label"
                options={clients.map(c => ({ value: c.id, label: c.name }))}
              />
            </div>

            <div className="col-span-1 sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-500 mb-1">Date Range</label>
              <RangePicker
                value={dateRange}
                onChange={setDateRange}
                className="w-full rounded-lg h-9"
              />
            </div>

            <div className="col-span-1 lg:col-span-8 flex justify-end gap-2 pt-2 border-t border-gray-100">
              <Button onClick={handleResetFilters} className="rounded-lg">
                Clear Filters
              </Button>
              {/* <Button type="primary" onClick={handleSearchSubmit} className="bg-blue-600 border-blue-600 rounded-lg">
                Generate Report
              </Button> */}
            </div>
          </div>
        </Card>

        {/* Ledger Table */}
        <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
          <Table
            components={components}
            columns={columns}
            dataSource={ledger}
            rowKey="id"
            loading={loading}
            pagination={{
              current: currentPage,
              pageSize,
              total: totalItems,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '25', '50', '100'],
              showTotal: (total) => `Total ${total} ledger entries`,
              onChange: (page, size) => {
                setCurrentPage(page);
                setPageSize(size);
              },
            }}
            className="[&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:whitespace-nowrap"
            scroll={{ x: 1400 }}
          />
        </Card>

        {/* View Log Detail Modal */}
        <Modal
          title="View Ledger Transaction Detail"
          open={!!viewingLog}
          onCancel={() => setViewingLog(null)}
          footer={
            <Button
              type="primary"
              className="bg-blue-600 border-blue-600 rounded-lg"
              onClick={() => setViewingLog(null)}
            >
              Close
            </Button>
          }
          width={550}
          className="rounded-xl"
        >
          {viewingLog && (
            <div className="grid grid-cols-2 gap-3 text-sm pt-3">
              <div className="text-gray-500">Transaction Date</div>
              <div>{formatDate(viewingLog.createdAt)} {dayjs(viewingLog.createdAt).format('HH:mm:ss')}</div>

              <div className="text-gray-500">Flow</div>
              <div><Tag color={getEventColor(viewingLog.type)}>{viewingLog.type || '—'}</Tag></div>

              <div className="text-gray-500">Product Title</div>
              <div className="font-semibold">{viewingLog.Product?.name || '—'}</div>

              <div className="text-gray-500">SKU</div>
              <div className="font-mono text-xs">{viewingLog.Product?.sku || '—'}</div>

              {viewingLog.type === 'TRANSFER' ? (
                <>
                  <div className="text-gray-500 font-bold text-xs uppercase tracking-wider col-span-2 mt-2 pt-2 border-t border-slate-100 text-indigo-600">Transfer Details</div>

                  <div className="text-gray-500">From Warehouse</div>
                  <div>{viewingLog.fromWarehouse?.name || viewingLog.fromWarehouse?.code || '—'}</div>

                  <div className="text-gray-500">From Location (Bin)</div>
                  <div>
                    <Tag color="blue" className="font-bold border-none m-0 py-0.5 px-2 rounded-md">
                      {viewingLog.fromLocation?.name || viewingLog.fromLocation?.code || '—'}
                    </Tag>
                  </div>

                  <div className="text-gray-500">To Warehouse</div>
                  <div>{viewingLog.toWarehouse?.name || viewingLog.toWarehouse?.code || '—'}</div>

                  <div className="text-gray-500">To Location (Bin)</div>
                  <div>
                    <Tag color="indigo" className="font-bold border-none m-0 py-0.5 px-2 rounded-md">
                      {viewingLog.toLocation?.name || viewingLog.toLocation?.code || '—'}
                    </Tag>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-gray-500">Warehouse (FC)</div>
                  <div>{viewingLog.Warehouse?.name || viewingLog.fulfillmentCentre || '—'}</div>

                  <div className="text-gray-500">Location (Bin)</div>
                  <div>
                    {viewingLog.Location?.name || viewingLog.Location?.code ? (
                      <Tag color="warning" className="font-bold border-none m-0 py-0.5 px-2 rounded-md">
                        📍 {viewingLog.Location?.name || viewingLog.Location?.code}
                      </Tag>
                    ) : '—'}
                  </div>
                </>
              )}

              <div className="text-gray-500">Client Owner</div>
              <div>{viewingLog.Client?.name || '—'}</div>

              <div className="text-gray-500">Quantity Changed</div>
              <div>
                <span className="font-semibold text-gray-700">{Math.abs(Math.round(Number(viewingLog.quantity || 0)))} units</span>
              </div>

              <div className="text-gray-500">New StockLevel</div>
              <div>{viewingLog.newStockLevel !== null ? viewingLog.newStockLevel : '—'}</div>

              <div className="text-gray-500">New Allocated Level</div>
              <div>{viewingLog.newAllocatedLevel !== null ? viewingLog.newAllocatedLevel : '—'}</div>

              <div className="text-gray-500">New OnHand Level</div>
              <div>{viewingLog.newOnHandLevel !== null ? viewingLog.newOnHandLevel : '—'}</div>

              <div className="text-gray-500">New OffHand Level</div>
              <div>{viewingLog.newOffHandLevel !== null ? viewingLog.newOffHandLevel : '—'}</div>

              <div className="text-gray-500">Reason / Notes</div>
              <div>{viewingLog.reason || '—'}</div>

              <div className="text-gray-500">Performed By</div>
              <div>{viewingLog.User?.name || 'System / Scan'} {viewingLog.User?.email && `(${viewingLog.User.email})`}</div>
            </div>
          )}
        </Modal>

        {/* Create Adjustment Modal */}
        <Modal
          title="New Inventory Adjustment"
          open={adjustmentModalOpen}
          onCancel={() => setAdjustmentModalOpen(false)}
          footer={null}
          width={520}
          className="rounded-xl"
        >
          <Form form={adjustmentForm} layout="vertical" onFinish={handleCreateAdjustment} className="pt-2">
            <Form.Item
              label="Adjustment Type"
              name="adjustmentType"
              rules={[{ required: true, message: 'Select type' }]}
            >
              <Select placeholder="Select type" allowClear className="rounded-lg" options={ADJUSTMENT_TYPES} />
            </Form.Item>

            <Form.Item
              label="Product"
              name="productId"
              rules={[{ required: true, message: 'Search and select product' }]}
            >
              <Select
                showSearch
                placeholder="Search and select product"
                allowClear
                className="rounded-lg"
                optionFilterProp="label"
                filterOption={(input, opt) => (opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku || p.id})` }))}
              />
            </Form.Item>

            <Form.Item
              label="Warehouse (FC)"
              name="warehouseId"
              rules={[{ required: true, message: 'Select warehouse' }]}
            >
              <Select
                placeholder="Select warehouse"
                allowClear
                className="rounded-lg"
                onChange={(v) => {
                  setSelectedWarehouseId(v);
                  adjustmentForm.setFieldValue('locationId', undefined);
                }}
                options={warehouses.map((w) => ({ value: w.id, label: w.name || w.code }))}
              />
            </Form.Item>

            <Form.Item
              label="Location (Bin)"
              name="locationId"
              rules={[{ required: true, message: 'Select location' }]}
            >
              <Select
                placeholder="Select location"
                allowClear
                disabled={!selectedWarehouseId}
                className="rounded-lg"
                showSearch
                optionFilterProp="label"
                options={locations.map((l) => ({ value: l.id, label: l.name || l.code }))}
              />
            </Form.Item>

            <Form.Item
              label="Client (Owner)"
              name="clientId"
              rules={[{ required: true, message: 'Select client' }]}
            >
              <Select
                placeholder="Select client"
                allowClear
                className="rounded-lg"
                showSearch
                optionFilterProp="label"
                options={clients.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Form.Item>

            <div className="grid grid-cols-2 gap-4">
              <Form.Item label="Batch Number" name="batchNumber">
                <Input placeholder="Batch #" className="rounded-lg" />
              </Form.Item>
              <Form.Item label="Expiry Date" name="bestBeforeDate">
                <DatePicker className="w-full rounded-lg" />
              </Form.Item>
            </div>

            <Form.Item
              label="Quantity"
              name="quantity"
              rules={[{ required: true, message: 'Enter quantity' }]}
            >
              <InputNumber min={1} className="w-full rounded-lg" placeholder="Quantity" />
            </Form.Item>

            <Form.Item
              label="Reason"
              name="reason"
              rules={[{ required: true, message: 'Select reason' }]}
            >
              <Select placeholder="Select reason" allowClear className="rounded-lg" options={REASON_OPTIONS} />
            </Form.Item>

            <Form.Item label="Notes (Optional)" name="notes">
              <Input.TextArea rows={3} className="rounded-lg" placeholder="Notes (Optional)" />
            </Form.Item>

            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setAdjustmentModalOpen(false)} className="rounded-lg" disabled={savingAdjustment}>
                Cancel
              </Button>
              <Button type="primary" htmlType="submit" loading={savingAdjustment} className="bg-blue-600 border-blue-600 rounded-lg">
                Create Adjustment
              </Button>
            </div>
          </Form>
        </Modal>
      </div>
    </MainLayout>
  );
}
