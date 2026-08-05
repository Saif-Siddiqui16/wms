import React, { useState, useEffect, useCallback } from 'react';
import {
  Table, Button, Input, Tag, Select, message, DatePicker, Checkbox, Space,
  Dropdown, Modal, Tooltip, Popconfirm, Badge
} from 'antd';
import {
  PlusOutlined, SearchOutlined, EyeOutlined, ReloadOutlined,
  DownloadOutlined, SettingOutlined, CaretDownOutlined, CheckSquareOutlined,
  AppstoreOutlined, CloseOutlined, FilterOutlined, PrinterOutlined, UploadOutlined,
  ArrowUpOutlined, ArrowDownOutlined
} from '@ant-design/icons';
import PackingSlipPrint from '../../components/PackingSlipPrint';
import { formatCurrency, formatDate, getStatusColor, formatCustomerName } from '../../utils';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import dayjs from 'dayjs';

const { RangePicker } = DatePicker;

// ─── Constants ────────────────────────────────────────────────────────────────
const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'NEW', label: 'New' },
  { value: 'ALLOCATED', label: 'Allocated' },
  { value: 'PRINTED', label: 'Printed' },
  { value: 'PICKING', label: 'Picking' },
  { value: 'PICKED', label: 'Picked' },
  { value: 'PACKING', label: 'Packing' },
  { value: 'PACKED', label: 'Packed' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'BACKORDER', label: 'Back Order' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const CHANNEL_OPTIONS = [
  { value: 'all', label: 'All Channels' },
  { value: 'DIRECT', label: 'Direct' },
  { value: 'MANUAL', label: 'Manual Input' },
  { value: 'AMAZON_MFN', label: 'Amazon MFN' },
  { value: 'SHOPIFY', label: 'Shopify' },
  { value: 'EBAY', label: 'eBay' }
];

const BULK_ACTIONS = [
  { value: 'allocate_stock', label: 'Allocate Stock' },
  { value: 'print_packing_slip', label: 'Print Packing Slip' },
  { value: 'mark_despatched', label: 'Mark Despatched' },
  { value: 'confirm', label: 'Mark Confirmed' },
  { value: 'place_on_backorder', label: 'Place On BackOrder' },
  { value: 'mark_picked', label: 'Mark Picked' },
  { value: 'cancel', label: 'Cancel' },
  { value: 'uncancel', label: 'UnCancel' },
  { value: 'add_tag', label: 'Add Order Tag' },
  { value: 'remove_tag', label: 'Remove Order Tag' },
  { value: 'export_csv', label: 'Export Orders To CSV' },
  { value: 'delete', label: 'Delete' },
];

// Columns that have been removed from the UI and should be purged from localStorage
const REMOVED_COLUMN_KEYS = [
  'totalItems', 'company', 'assignedTo', 'batchId', 'buyerId', 'externalRef',
  'customField2', 'customField3', 'paidDate', 'premiumPrograms', 'rate',
  'shipFrom', 'shippingAccount', 'zone', 'tote', 'warehouse'
];

const ALL_COLUMNS = [
  { key: 'age', label: 'Age' },
  { key: 'allocationStatus', label: 'Allocation Status' },
  { key: 'amountPaid', label: 'Amount Paid' },
  { key: 'buyer', label: 'Buyer' },
  { key: 'carrier', label: 'Carrier' },
  { key: 'client', label: 'Client' },
  { key: 'confirmation', label: 'Confirmation' },
  { key: 'country', label: 'Country' },
  { key: 'requiredDespatchDate', label: 'Deliver By' },
  { key: 'trackingStatus', label: 'Fulfillment Status' },
  { key: 'gift', label: 'Gift' },
  { key: 'holdUntil', label: 'Hold Until' },
  { key: 'itemName', label: 'Item Name' },
  { key: 'skus', label: 'Item SKU' },
  { key: 'notes', label: 'Notes' },
  { key: 'orderDate', label: 'Order Date' },
  { key: 'orderNumber', label: 'Order #' },
  { key: 'totalAmount', label: 'Order Total' },
  { key: 'package', label: 'Package' },
  { key: 'packingSlipPrinted', label: 'Packing Slip Printed' },
  { key: 'pickListPrinted', label: 'Pick List Printed' },
  { key: 'recipient', label: 'Customer' },
  { key: 'requestedShippingService', label: 'Requested Service' },
  { key: 'courierService', label: 'Service' },
  { key: 'shipBy', label: 'Ship By' },
  { key: 'requiredDeliveryDate', label: 'Ship Date' },
  { key: 'shippingPaid', label: 'Shipping Paid' },
  { key: 'source', label: 'Source' },
  { key: 'state', label: 'State' },
  { key: 'status', label: 'Status' },
  { key: 'store', label: 'Store' },
  { key: 'tags', label: 'Tags' },
  { key: 'taxPaid', label: 'Tax Paid' },
  { key: 'totalWeight', label: 'Weight' }
];

const DEFAULT_VISIBLE = [
  'orderNumber', 'client', 'recipient', 'country', 'status', 'age', 'skus', 'totalAmount', 'notes'
];

const CHANNEL_COLORS = {
  AMAZON_MFN: '#FF9900',
  AMAZON: '#FF9900',
  EBAY: '#86B817',
  SHOPIFY: '#96BF48',
  WOOCOMMERCE: '#7F54B3',
  DIRECT: '#6B7280',
  MANUAL: '#4B5563',
  QUICKBOOKS: '#2CA01C',
  ONBUY: '#00A896',
};

function ChannelBadge({ channel }) {
  const c = (channel || 'DIRECT').toUpperCase();
  const color = CHANNEL_COLORS[c] || '#6B7280';
  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shadow-sm"
      style={{ backgroundColor: color }}
      title={c}
    >
      {c[0]}
    </div>
  );
}

function StatusTag({ status }) {
  const s = (status || '').toUpperCase();
  const colorMap = {
    DRAFT: 'default',
    NEW: 'default',
    CONFIRMED: 'blue',
    ALLOCATED: 'blue',
    PRINTED: 'orange',
    PICKING_IN_PROGRESS: 'cyan',
    PICKING: 'cyan',
    PICKED: 'geekblue',
    PACKING_IN_PROGRESS: 'purple',
    PACKING: 'purple',
    PACKED: 'volcano',
    SHIPPED: 'green',
    DISPATCHED: 'green',
    DELIVERED: 'success',
    CANCELLED: 'red',
    BACKORDER: 'orange',
  };
  const labelMap = {
    PICKING_IN_PROGRESS: 'PICKING',
    PACKING_IN_PROGRESS: 'PACKING',
    SHIPPED: 'DISPATCHED',
  };
  return (
    <Tag color={colorMap[s] || 'default'} className="text-xs font-semibold uppercase">
      {labelMap[s] || s}
    </Tag>
  );
}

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

// ─── Main Component ────────────────────────────────────────────────────────────
export default function SalesOrders() {
  const navigate = useNavigate();
  const { token, user } = useAuthStore();

  // Column Widths resizing state & persistence
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('sales_orders_column_widths');
    return saved ? JSON.parse(saved) : {};
  });

  const handleResize = (key) => (width) => {
    setColWidths((prev) => {
      const next = { ...prev, [key]: width };
      localStorage.setItem('sales_orders_column_widths', JSON.stringify(next));
      return next;
    });
  };

  const components = {
    header: {
      cell: ResizableHeaderCell,
    },
  };

  // Data
  const [orders, setOrders] = useState([]);
  const [printOrder, setPrintOrder] = useState(null);
  const [printOrders, setPrintOrders] = useState([]);

  const handlePrintPackingSlip = async (order) => {
    if (!order || !order.id) return;
    const status = (order.status || '').toUpperCase();
    if (['NEW', 'DRAFT', 'BACKORDER'].includes(status)) {
      message.error('Packing slip cannot be printed until stock has been allocated.');
      return;
    }
    setLoading(true);
    try {
      await apiRequest(`/api/orders/sales/${order.id}/printed`, { method: 'POST' }, token);
      const res = await apiRequest(`/api/orders/sales/${order.id}`, { method: 'GET' }, token);
      const fullOrder = res?.data ?? res;
      setPrintOrders([]);
      setPrintOrder(fullOrder);
      fetchOrders();
      setTimeout(() => {
        window.print();
        setLoading(false);
      }, 800);
    } catch (err) {
      message.error('Failed to load full order details for printing');
      setLoading(false);
    }
  };
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [courierFilter, setCourierFilter] = useState('');
  const [courierServiceFilter, setCourierServiceFilter] = useState('');
  const [dateRange, setDateRange] = useState(null);
  const [useRequiredDespatch, setUseRequiredDespatch] = useState(false);
  const [clients, setClients] = useState([]);
  const [clientFilter, setClientFilter] = useState('all');

  // Column visibility
  const [visibleCols, setVisibleCols] = useState(() => {
    const saved = localStorage.getItem('sales_orders_visible_columns');
    if (saved) {
      let parsed = JSON.parse(saved);
      // Remove any deprecated/removed column keys (company, totalItems/Quantity)
      parsed = parsed.filter(k => !REMOVED_COLUMN_KEYS.includes(k));
      // Auto-migrate to ensure that client, country, and status columns are present
      if (!parsed.includes('client') || !parsed.includes('country') || !parsed.includes('status')) {
        const merged = Array.from(new Set([...parsed, 'client', 'country', 'status']));
        localStorage.setItem('sales_orders_visible_columns', JSON.stringify(merged));
        return new Set(merged);
      }
      localStorage.setItem('sales_orders_visible_columns', JSON.stringify(parsed));
      return new Set(parsed);
    }
    return new Set(DEFAULT_VISIBLE);
  });
  const [colModalOpen, setColModalOpen] = useState(false);
  const [tempCols, setTempCols] = useState(new Set(visibleCols));

  const [orderedCols, setOrderedCols] = useState(() => {
    const saved = localStorage.getItem('sales_orders_column_order');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const currentKeys = ALL_COLUMNS.map(c => c.key);
        const filtered = parsed.filter(k => currentKeys.includes(k));
        const missing = currentKeys.filter(k => !filtered.includes(k));
        return [...filtered, ...missing];
      } catch (e) {}
    }
    return ALL_COLUMNS.map(c => c.key);
  });
  const [tempColOrder, setTempColOrder] = useState([...orderedCols]);

  const moveColumn = (index, direction) => {
    const nextOrder = [...tempColOrder];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= nextOrder.length) return;
    const temp = nextOrder[index];
    nextOrder[index] = nextOrder[targetIndex];
    nextOrder[targetIndex] = temp;
    setTempColOrder(nextOrder);
  };

  // CSV Import States & Handlers
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvLoading, setCsvLoading] = useState(false);

  const parseCSV = (text) => {
    const lines = text.split(/\r?\n/);
    if (lines.length === 0) return [];
    const headers = lines[0].split(',').map(h => h.replace(/^["']|["']$/g, '').trim());
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const values = [];
      let current = '';
      let inQuotes = false;
      for (let j = 0; j < line.length; j++) {
        const char = line[j];
        if (char === '"' || char === "'") {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          values.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      values.push(current.trim());

      const rowObj = {};
      headers.forEach((header, idx) => {
        rowObj[header] = values[idx] !== undefined ? values[idx].replace(/^["']|["']$/g, '') : '';
      });
      rows.push(rowObj);
    }
    return rows;
  };

  const handleCsvImport = async (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      const text = e.target.result;
      try {
        setCsvLoading(true);
        const rows = parseCSV(text);
        if (rows.length === 0) {
          message.error('No rows found in CSV');
          return;
        }

        const res = await apiRequest('/api/orders/sales/import-csv', {
          method: 'POST',
          body: JSON.stringify({ rows })
        }, token);

        if (res?.success) {
          message.success(`Successfully imported ${res.count} order(s)!`);
          setCsvModalOpen(false);
          fetchOrders();
        } else {
          message.error(res?.message || 'Import failed');
        }
      } catch (err) {
        message.error(err?.data?.message || err?.message || 'CSV Import failed. Check SKU stock and columns.');
      } finally {
        setCsvLoading(false);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const headers = [
      'Order Number', 'Recipient Name', 'Address Line 1', 'Address Line 2', 'Address Line 3',
      'Town', 'County', 'Postcode', 'Country', 'Phone', 'Email',
      'SKU', 'Quantity', 'Unit Price',
      'Courier Name', 'Courier Service', 'Requested Shipping Service',
      'Order Date', 'Required Delivery Date', 'Priority', 'Sales Channel',
      'Order Type', 'Reference Number', 'Notes', 'No. of Parcels', 'Tags', 'External Ref'
    ];
    const sampleRow = [
      'ORD-SAMPLE-1', 'Jane Doe', '120 Park Lane', 'Apartment 3', '',
      'London', 'Greater London', 'W1K 7AA', 'UNITED KINGDOM', '+44 7123 456789', 'jane@example.com',
      'SKU123', '2', '10.50',
      'DPD', 'DPD Next Day', 'Express',
      '2026-06-20', '2026-06-22', 'HIGH', 'DIRECT',
      'RETAIL_B2C', 'REF-9988', 'Please wrap carefully', '1', 'VIP, Fragile', 'EXT-9988'
    ];
    const csvContent = [headers.join(','), sampleRow.join(',')].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'WMS_Orders_Import_Template.csv';
    a.click();
  };

  // Bulk actions
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [bulkAction, setBulkAction] = useState('mark_despatched');
  const [tagInput, setTagInput] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [allocatingAll, setAllocatingAll] = useState(false);
  const [syncingReservations, setSyncingReservations] = useState(false);

  // ─── Fetch orders ────────────────────────────────────────────────────────────
  const fetchOrders = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', page);
      params.set('pageSize', pageSize);
      if (searchText) params.set('search', searchText);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (channelFilter !== 'all') params.set('salesChannel', channelFilter);
      if (clientFilter && clientFilter !== 'all') params.set('clientId', clientFilter);
      if (courierFilter) params.set('courierName', courierFilter);
      if (courierServiceFilter) params.set('courierService', courierServiceFilter);
      if (dateRange?.[0]) params.set('startDate', dateRange[0].format('YYYY-MM-DD'));
      if (dateRange?.[1]) params.set('endDate', dateRange[1].format('YYYY-MM-DD'));
      if (useRequiredDespatch) params.set('useRequiredDespatch', 'true');

      const res = await apiRequest(`/api/orders/sales?${params.toString()}`, { method: 'GET' }, token);
      const items = Array.isArray(res?.data?.items) ? res.data.items : Array.isArray(res?.data) ? res.data : [];
      setOrders(items);
      setTotal(res?.data?.total ?? items.length);
    } catch (err) {
      message.error(err?.message || 'Failed to load orders');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [token, page, pageSize, searchText, statusFilter, channelFilter, clientFilter, courierFilter, courierServiceFilter, dateRange, useRequiredDespatch]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  useEffect(() => {
    if (!token) return;
    apiRequest('/api/orders/customers', { method: 'GET' }, token)
      .then(res => setClients(Array.isArray(res?.data) ? res.data : res || []))
      .catch(() => setClients([]));
  }, [token]);

  const handleSearch = () => { setPage(1); fetchOrders(); };
  const handleReset = () => {
    setSearchText(''); setStatusFilter('all'); setChannelFilter('all'); setClientFilter('all');
    setCourierFilter(''); setCourierServiceFilter(''); setDateRange(null);
    setUseRequiredDespatch(false); setPage(1);
  };

  // ─── Bulk action handler ─────────────────────────────────────────────────────
  const handleBulkGo = async () => {
    if (!selectedRowKeys.length) return message.warning('Please select at least one order first');

    if (bulkAction === 'print_packing_slip') {
      const selected = orders.filter(o => selectedRowKeys.includes(o.id));
      const allocated = selected.filter(o => !['NEW', 'DRAFT', 'BACKORDER'].includes((o.status || '').toUpperCase()));
      
      if (allocated.length === 0) {
        message.warning('None of the selected orders have allocated stock. Packing slips can only be printed for allocated orders.');
        return;
      }

      setLoading(true);
      try {
        const fullOrders = await Promise.all(
          allocated.map(async (o) => {
            await apiRequest(`/api/orders/sales/${o.id}/printed`, { method: 'POST' }, token).catch(() => {});
            const res = await apiRequest(`/api/orders/sales/${o.id}`, { method: 'GET' }, token);
            return res?.data ?? res;
          })
        );
        setPrintOrder(null);
        setPrintOrders(fullOrders);
        fetchOrders();
        
        if (allocated.length < selected.length) {
          message.info(`${selected.length - allocated.length} order(s) skipped (no stock allocated).`);
        }

        setTimeout(() => {
          window.print();
          setLoading(false);
        }, 800);
      } catch (err) {
        message.error('Failed to load details for some selected orders');
        setLoading(false);
      }
      return;
    }

    if (bulkAction === 'export_csv') {
      const selected = orders.filter(o => selectedRowKeys.includes(o.id));
      const headers = ['Order Number', 'External Ref', 'Customer', 'Channel', 'SKUs', 'Order Date',
        'Despatch Date', 'Postcode', 'Country', 'Courier', 'Courier Service',
        'Requested Shipping', 'Status', 'Tracking', 'Total'];
      const csv = [headers.join(','),
      ...selected.map(o => [
        `"${o.orderNumber || ''}"`,
        `"${o.externalRef || ''}"`,
        `"${o.recipientName || ''}"`,
        `"${o.salesChannel || ''}"`,
        `"${(o.OrderItems || []).map(i => i.Product?.sku).filter(Boolean).join('; ')}"`,
        `"${o.orderDate || ''}"`,
        `"${o.requiredDespatchDate || ''}"`,
        `"${o.postcode || ''}"`,
        `"${o.country || ''}"`,
        `"${o.courierName || ''}"`,
        `"${o.courierService || ''}"`,
        `"${o.requestedShippingService || ''}"`,
        `"${o.status || ''}"`,
        `"${o.trackingNumber || ''}"`,
        o.totalAmount || 0,
      ].join(','))
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `orders_${dayjs().format('YYYYMMDD')}.csv`; a.click();
      return;
    }

    let tagValue = undefined;
    if (bulkAction === 'add_tag' || bulkAction === 'remove_tag') {
      if (!tagInput.trim()) return message.warning('Please enter a tag value');
      tagValue = tagInput.trim();
    }

    if (bulkAction === 'delete') {
      Modal.confirm({
        title: `Delete ${selectedRowKeys.length} order(s)?`,
        content: 'This cannot be undone.',
        okText: 'Delete', okType: 'danger',
        onOk: () => executeBulk(tagValue),
      });
      return;
    }

    await executeBulk(tagValue);
  };

  const executeBulk = async (tag) => {
    setBulkLoading(true);
    try {
      const res = await apiRequest('/api/orders/sales/bulk-action', {
        method: 'POST',
        body: JSON.stringify({ action: bulkAction, ids: selectedRowKeys, tag }),
      }, token);
      if (res?.success) {
        message.success(`${res.data?.affected || selectedRowKeys.length} order(s) updated`);
        setSelectedRowKeys([]);
        fetchOrders();
      } else {
        message.error(res?.message || 'Bulk action failed');
      }
    } catch (err) {
      message.error(err?.message || 'Bulk action failed');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleAllocateAll = async () => {
    Modal.confirm({
      title: 'Allocate Stock for All Pending Orders?',
      content: 'This will automatically allocate physical stock locations to all DRAFT and BACKORDER orders in FIFO order (by order date).',
      okText: 'Allocate All',
      okType: 'primary',
      onOk: async () => {
        setAllocatingAll(true);
        try {
          const res = await apiRequest('/api/orders/sales/allocate-all', { method: 'POST' }, token);
          if (res?.success) {
            const { total, successCount, backorderCount, errorCount } = res.data || {};
            message.success(`Successfully allocated ${successCount} order(s). ${backorderCount} order(s) remain on backorder. ${errorCount} order(s) had errors.`);
            fetchOrders();
          } else {
            message.error(res?.message || 'Allocate All failed');
          }
        } catch (err) {
          message.error(err?.message || 'Allocate All failed');
        } finally {
          setAllocatingAll(false);
        }
      }
    });
  };

  const handleSyncReservations = async () => {
    Modal.confirm({
      title: 'Recalculate & Sync Reservations?',
      content: 'This will rebuild all product stock reservations from active sales orders. Run this to fix any inventory display inconsistencies.',
      okText: 'Sync Now',
      okType: 'danger',
      onOk: async () => {
        setSyncingReservations(true);
        try {
          const res = await apiRequest('/api/orders/sales/sync-reservations', { method: 'POST' }, token);
          if (res?.success) {
            message.success(res.message || 'Reservations synced successfully!');
            fetchOrders();
          } else {
            message.error(res?.message || 'Sync failed');
          }
        } catch (err) {
          message.error(err?.message || 'Sync failed');
        } finally {
          setSyncingReservations(false);
        }
      }
    });
  };


  // ─── Column definitions ───────────────────────────────────────────────────────
  const colDefs = {
    age: {
      title: 'Age', key: 'age', width: 95,
      render: (_, r) => {
        const orderDate = r.orderDate || r.createdAt;
        const ageInDays = dayjs().diff(dayjs(orderDate), 'day');
        const color = ageInDays > 7 ? 'text-red-500 font-semibold' : 'text-gray-500';
        return <span className={color}>{ageInDays} days</span>;
      }
    },
    allocationStatus: {
      title: 'Allocation Status', key: 'allocationStatus', width: 130,
      render: (_, r) => {
        const hasPick = r.PickLists && r.PickLists.length > 0;
        return <span className="text-xs">{hasPick ? 'Allocated' : 'Unallocated'}</span>;
      }
    },
    amountPaid: {
      title: 'Amount Paid', key: 'amountPaid', width: 100, align: 'right',
      render: (_, r) => <span className="text-xs">{formatCurrency(r.totalAmount || 0)}</span>
    },
    assignedTo: {
      title: 'Assigned To', key: 'assignedTo', width: 120,
      render: (_, r) => {
        const names = (r.PackingTasks || []).map(t => t.User?.name).filter(Boolean);
        return <span className="text-xs text-gray-500">{names.length ? names.join(', ') : '—'}</span>;
      }
    },
    batchId: {
      title: 'Batch', dataIndex: 'batchId', key: 'batchId', width: 85,
      render: v => <span className="text-gray-500 text-xs">{v != null ? v : 0}</span>
    },
    buyer: {
      title: 'Buyer', key: 'buyer', width: 120,
      render: (_, r) => <span className="text-xs">{formatCustomerName(r)}</span>
    },
    buyerId: {
      title: 'Buyer ID', key: 'buyerId', width: 100,
      render: () => <span className="text-xs font-mono">—</span>
    },
    carrier: {
      title: 'Carrier', key: 'carrier', width: 100,
      render: (_, r) => <span className="text-xs">{r.courierName || '—'}</span>
    },
    client: {
      title: 'Client', key: 'client', width: 120,
      render: (_, r) => <span className="text-xs font-semibold text-slate-700">{r.Client?.name || r.client?.name || '—'}</span>
    },
    confirmation: {
      title: 'Confirmation', key: 'confirmation', width: 100,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    country: {
      title: 'Country', key: 'country', width: 100,
      render: (_, r) => <span className="text-xs">{r.country || r.Client?.country || r.client?.country || '—'}</span>
    },
    externalRef: {
      title: 'Custom Field 1', dataIndex: 'externalRef', key: 'externalRef', width: 120,
      render: v => <span className="font-mono text-xs text-gray-500">{v || '—'}</span>
    },
    customField2: {
      title: 'Custom Field 2', key: 'customField2', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    customField3: {
      title: 'Custom Field 3', key: 'customField3', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    requiredDespatchDate: {
      title: 'Deliver By', dataIndex: 'requiredDespatchDate', key: 'requiredDespatchDate', width: 130,
      render: v => <span className="text-xs">{v ? formatDate(v) : '—'}</span>
    },
    trackingStatus: {
      title: 'Fulfillment Status', dataIndex: 'trackingStatus', key: 'trackingStatus', width: 130,
      render: v => <span className="text-xs text-gray-500">{v || 'Not Supported'}</span>
    },
    gift: {
      title: 'Gift', key: 'gift', width: 80, align: 'center',
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    holdUntil: {
      title: 'Hold Until', key: 'holdUntil', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    itemName: {
      title: 'Item Name', key: 'itemName', width: 200, ellipsis: true,
      render: (_, r) => {
        const names = (r.OrderItems || r.orderItems || []).map(i => i.Product?.name || i.product?.name).filter(Boolean);
        if (!names.length) return <span className="text-gray-400 text-xs">—</span>;
        return (
          <Tooltip title={names.join(', ')}>
            <span className="text-xs text-slate-700 truncate block max-w-[190px]">{names.join(', ')}</span>
          </Tooltip>
        );
      }
    },
    skus: {
      title: 'Item SKU', key: 'skus', width: 180, ellipsis: true,
      render: (_, r) => {
        const items = (r.OrderItems || r.orderItems || []);
        if (!items.length) return <span className="text-gray-400 text-xs">—</span>;
        const lines = items.map(i => {
          const sku = i.Product?.sku || i.product?.sku || '—';
          const qty = i.quantity || 1;
          return `${sku} (×${Math.round(Number(qty))})`;
        });
        return (
          <Tooltip title={lines.join('\n')}>
            <div className="font-mono text-xs text-blue-700 leading-tight">
              {lines.slice(0, 2).map((l, i) => <div key={i}>{l}</div>)}
              {lines.length > 2 && <div className="text-gray-400 text-[10px] font-sans">+{lines.length - 2} more</div>}
            </div>
          </Tooltip>
        );
      }
    },
    notes: {
      title: 'Notes', key: 'notes', width: 65, align: 'center',
      render: (_, r) => {
        const parts = [];
        if (r.notes) parts.push(`General: ${r.notes}`);
        const nfb = r.notesFromBuyer || r.notes_from_buyer;
        if (nfb) parts.push(`From Buyer: ${nfb}`);
        const ntb = r.notesToBuyer || r.notes_to_buyer;
        if (ntb) parts.push(`To Buyer: ${ntb}`);
        const gn = r.giftNote || r.gift_note;
        if (gn) parts.push(`Gift: ${gn}`);
        const inote = r.internalNotes || r.internal_notes;
        if (inote) parts.push(`Internal: ${inote}`);
        
        if (parts.length === 0) return <span className="text-gray-300">—</span>;
        
        return (
          <Tooltip title={
            <div style={{ whiteSpace: 'pre-line' }}>
              {parts.join('\n')}
            </div>
          }>
            <span className="text-blue-500 cursor-help text-xs">💬</span>
          </Tooltip>
        );
      }
    },
    orderDate: {
      title: 'Order Date', dataIndex: 'orderDate', key: 'orderDate', width: 120,
      render: (v, r) => <span className="text-xs">{formatDate(v || r.createdAt)}</span>
    },
    orderNumber: {
      title: 'Order #', dataIndex: 'orderNumber', key: 'orderNumber', width: 140,
      render: (v, r) => <Link to={`/sales-orders/${r.id}`} className="text-blue-600 font-mono text-xs hover:underline font-semibold">{v || '—'}</Link>
    },
    totalAmount: {
      title: 'Order Total', dataIndex: 'totalAmount', key: 'totalAmount', width: 100, align: 'right',
      render: v => <span className="font-semibold text-xs text-slate-800">{formatCurrency(v)}</span>
    },
    package: {
      title: 'Package', key: 'package', width: 100,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    packingSlipPrinted: {
      title: 'Packing Slip', key: 'packingSlipPrinted', width: 140, align: 'center',
      render: (_, r) => {
        const isAllocated = !['NEW', 'DRAFT', 'BACKORDER'].includes((r.status || '').toUpperCase());
        if (!isAllocated) {
          return (
            <Tooltip title="Stock must be allocated before printing packing slip">
              <Button
                type="link"
                size="small"
                icon={<PrinterOutlined />}
                disabled
                onClick={(e) => e.stopPropagation()}
              >
                Print
              </Button>
            </Tooltip>
          );
        }
        return (
          <Button
            type="link"
            size="small"
            icon={<PrinterOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              handlePrintPackingSlip(r);
            }}
          >
            Print
          </Button>
        );
      }
    },
    paidDate: {
      title: 'Paid Date', key: 'paidDate', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    pickListPrinted: {
      title: 'Pick List Printed', key: 'pickListPrinted', width: 130, align: 'center',
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    premiumPrograms: {
      title: 'Premium Programs', key: 'premiumPrograms', width: 130,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    // totalItems (Quantity) column removed - quantity is already visible inside the Item SKU column
    rate: {
      title: 'Rate', key: 'rate', width: 90, align: 'right',
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    recipient: {
      title: 'Customer', key: 'recipient', width: 180,
      render: (_, r) => {
        const name = formatCustomerName(r);
        const addressText = `${r.country || '—'} ${r.postcode || ''}`;
        return (
          <div>
            <span className="font-semibold text-slate-700 flex items-center gap-1">
              {r.salesChannel === 'DIRECT' ? '👤' : '🏢'} {name}
            </span>
            <div className="text-[10px] text-gray-400 truncate max-w-[170px]">{addressText}</div>
          </div>
        );
      }
    },
    requestedShippingService: {
      title: 'Requested Service', dataIndex: 'requestedShippingService', key: 'requestedShippingService', width: 170, ellipsis: true,
      render: v => <span className="text-xs text-gray-700 font-medium">{v || '—'}</span>
    },
    courierService: {
      title: 'Service', key: 'courierService', width: 180, ellipsis: true,
      render: (_, r) => {
        const n = (r.courierName || '').toUpperCase();
        let color = 'bg-slate-100 text-slate-700 border border-slate-200';
        let label = r.courierName || '—';
        if (n.includes('DPD')) {
          color = 'bg-red-600 text-white font-black';
          label = 'DPD';
        } else if (n.includes('ROYAL') || n.includes('MAIL')) {
          color = 'bg-red-500 text-white font-semibold';
          label = 'RM';
        } else if (n.includes('DHL')) {
          color = 'bg-amber-400 text-red-700 font-black';
          label = 'DHL';
        } else if (n.includes('UPS')) {
          color = 'bg-amber-800 text-amber-100 font-bold';
          label = 'UPS';
        } else if (n.includes('FEDEX')) {
          color = 'bg-violet-700 text-white font-bold';
          label = 'FedEx';
        }
        return (
          <div className="flex items-center gap-1.5">
            {r.courierName && <span className={`text-[9px] px-1 py-0.5 rounded scale-90 ${color}`} style={{ display: 'inline-block' }}>{label}</span>}
            <span className="text-[11px] text-gray-600 truncate max-w-[120px]">{r.courierService || '—'}</span>
          </div>
        );
      }
    },
    shipBy: {
      title: 'Ship By', key: 'shipBy', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    requiredDeliveryDate: {
      title: 'Ship Date', dataIndex: 'requiredDeliveryDate', key: 'requiredDeliveryDate', width: 130,
      render: v => <span className="text-xs">{v ? formatDate(v) : '—'}</span>
    },
    shipFrom: {
      title: 'Ship From', key: 'shipFrom', width: 120,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    shippingAccount: {
      title: 'Shipping Account', key: 'shippingAccount', width: 130,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    shippingPaid: {
      title: 'Shipping Paid', key: 'shippingPaid', width: 100, align: 'right',
      render: () => <span className="text-gray-500 font-mono text-xs">£0.00</span>
    },
    source: {
      title: 'Source', key: 'source', width: 100,
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    state: {
      title: 'State', key: 'state', width: 100,
      render: (_, r) => <span className="text-xs">{r.county || r.Client?.state || '—'}</span>
    },
    status: {
      title: 'Status', dataIndex: 'status', key: 'status', width: 130,
      render: s => <StatusTag status={s} />
    },
    store: {
      title: 'Store', key: 'store', width: 100,
      render: (_, r) => <span className="text-xs">{r.salesChannel || '—'}</span>
    },
    tags: {
      title: 'Tags', dataIndex: 'tags', key: 'tags', width: 110,
      render: v => v ? <Tag color="cyan" className="text-xs">{v}</Tag> : <span className="text-gray-300 text-xs">—</span>
    },
    taxPaid: {
      title: 'Tax Paid', key: 'taxPaid', width: 100, align: 'right',
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    tote: {
      title: 'Tote', key: 'tote', width: 80, align: 'center',
      render: () => <span className="text-gray-400 text-xs">—</span>
    },
    warehouse: {
      title: 'Warehouse Location', key: 'warehouse', width: 130,
      render: (_, r) => {
        const fromItems = (r.OrderItems || []).map(i => i.Warehouse?.name).filter(Boolean);
        const fromPickLists = (r.PickLists || []).map(p => p.Warehouse?.name).filter(Boolean);
        const all = [...new Set([...fromItems, ...fromPickLists])];
        return all.length
          ? <Tooltip title={all.join(', ')}><span className="text-xs">{all[0]}</span></Tooltip>
          : <span className="text-gray-400 text-xs">—</span>;
      }
    },
    totalWeight: {
      title: 'Weight', key: 'totalWeight', width: 90, align: 'right',
      render: (_, r) => {
        const direct = Number(r.totalWeight || 0);
        if (direct > 0) return <span className="text-xs">{direct.toFixed(2)} kg</span>;
        const calc = (r.OrderItems || []).reduce((s, i) => s + (Number(i.Product?.weight || 0) * (i.quantity || 1)), 0);
        return <span className="text-xs text-gray-400">{calc > 0 ? `${calc.toFixed(2)} kg` : '—'}</span>;
      }
    },
    zone: {
      title: 'Zone', key: 'zone', width: 90,
      render: () => <span className="text-gray-400 text-xs">—</span>
    }
  };

  const handleReorderColumns = (dragKey, dropKey) => {
    const nextOrder = [...orderedCols];
    const dragIdx = nextOrder.indexOf(dragKey);
    const dropIdx = nextOrder.indexOf(dropKey);

    if (dragIdx > -1 && dropIdx > -1) {
      nextOrder.splice(dragIdx, 1);
      nextOrder.splice(dropIdx, 0, dragKey);
      setOrderedCols(nextOrder);
      localStorage.setItem('sales_orders_column_order', JSON.stringify(nextOrder));
      message.success('Columns reordered successfully');
    }
  };

  const columns = orderedCols
    .filter(key => visibleCols.has(key))
    .map(key => {
      const c = ALL_COLUMNS.find(col => col.key === key);
      if (!c) return null;
      const def = colDefs[c.key] || {
        title: c.label,
        key: c.key,
        width: 120,
        render: () => <span className="text-gray-400 text-xs">—</span>
      };
      const currentWidth = colWidths[c.key] ?? def.width ?? 120;
      return {
        ...def,
        title: def.title ?? c.label,
        width: currentWidth,
        onHeaderCell: (column) => ({
          width: column.width,
          onResize: handleResize(c.key),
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
              handleReorderColumns(dragKey, dropKey);
            }
          }
        }),
      };
    })
    .filter(Boolean);

  return (
    <MainLayout>
      <div className="space-y-4 pb-10">

        {/* ── Header ── */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AppstoreOutlined className="text-2xl text-blue-600" />
            <div>
              <h1 className="text-2xl font-semibold text-slate-800">Orders</h1>
              <p className="text-gray-400 text-xs mt-0.5">Manage and track all sales orders across channels</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button icon={<ReloadOutlined />} onClick={fetchOrders} loading={loading} className="rounded-lg h-9 text-xs">
              Sync
            </Button>
            <Button
              type="primary"
              className="bg-emerald-600 border-emerald-600 hover:bg-emerald-700 hover:border-emerald-700 rounded-lg h-9 text-xs"
              loading={allocatingAll}
              onClick={handleAllocateAll}
            >
              Allocate All Orders
            </Button>
            <Button
              icon={<UploadOutlined />}
              onClick={() => setCsvModalOpen(true)}
              className="rounded-lg h-9 text-xs border-slate-200 hover:border-blue-500 hover:text-blue-500 flex items-center gap-1.5 transition-colors"
            >
              Import CSV
            </Button>
      
            <Link to="/sales-orders/new">
              <Button type="primary" icon={<PlusOutlined />} className="rounded-lg h-9 bg-blue-600 border-blue-600 text-xs">
                New Order
              </Button>
            </Link>
          </div>
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {/* Order Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Order Status</label>
              <Select value={statusFilter} onChange={setStatusFilter} options={STATUS_OPTIONS}
                className="w-full h-9 [&_.ant-select-selector]:h-9 [&_.ant-select-selector]:items-center" />
            </div>

            {/* Client Filter */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Client</label>
              <Select
                value={clientFilter}
                onChange={val => { setClientFilter(val); setPage(1); }}
                options={[
                  { value: 'all', label: 'All Clients' },
                  ...clients.map(c => ({ value: c.id, label: c.name }))
                ]}
                className="w-full h-9 [&_.ant-select-selector]:h-9 [&_.ant-select-selector]:items-center"
              />
            </div>

            {/* Channel */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Channel</label>
              <Select value={channelFilter} onChange={setChannelFilter} options={CHANNEL_OPTIONS}
                className="w-full h-9 [&_.ant-select-selector]:h-9 [&_.ant-select-selector]:items-center" />
            </div>

            {/* Courier Service */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Courier Service</label>
              <Input placeholder="e.g. Royal Mail..." value={courierServiceFilter}
                onChange={e => setCourierServiceFilter(e.target.value)} onPressEnter={handleSearch}
                className="rounded-lg h-9 text-xs" allowClear />
            </div>

            {/* Courier */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Courier</label>
              <Input placeholder="e.g. DPD, Royal Mail..." value={courierFilter}
                onChange={e => setCourierFilter(e.target.value)} onPressEnter={handleSearch}
                className="rounded-lg h-9 text-xs" allowClear />
            </div>

            {/* Date Range */}
            <div className="col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-500">
                  {useRequiredDespatch ? 'Required Despatch Date' : 'From — To'}
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <Checkbox
                    checked={useRequiredDespatch}
                    onChange={e => setUseRequiredDespatch(e.target.checked)}
                    className="text-xs"
                  />
                  <span className="text-xs text-gray-500">Required Despatch</span>
                </label>
              </div>
              <RangePicker value={dateRange} onChange={setDateRange} className="w-full rounded-lg h-9" />
            </div>

            {/* Search */}
            <div className="col-span-2 sm:col-span-3 md:col-span-4 lg:col-span-5">
              <label className="block text-xs font-semibold text-gray-500 mb-1">Search</label>
              <Input
                prefix={<SearchOutlined className="text-gray-400" />}
                placeholder="Search by Order#, SKU, Customer name, Postcode, External Ref, Country..."
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
                onPressEnter={handleSearch}
                className="rounded-lg h-9 text-xs"
                allowClear
              />
            </div>

            {/* Actions */}
            <div className="flex items-end gap-2">
              <Button onClick={handleReset} className="rounded-lg h-9 text-xs flex-1">Clear</Button>
              <Button type="primary" onClick={handleSearch} className="rounded-lg h-9 bg-blue-600 border-blue-600 text-xs flex-1">
                Filter
              </Button>
            </div>
          </div>
        </div>

        {/* ── Bulk Actions + Column Visibility bar ── */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3 flex items-center gap-3 flex-wrap">
          {/* Bulk actions */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500 whitespace-nowrap">Bulk Actions</span>
            <Select
              value={bulkAction}
              onChange={setBulkAction}
              className="w-52 h-8 text-xs [&_.ant-select-selector]:h-8 [&_.ant-select-selector]:items-center"
              options={BULK_ACTIONS}
            />
            {(bulkAction === 'add_tag' || bulkAction === 'remove_tag') && (
              <Input
                placeholder="Tag value..."
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                className="rounded-lg h-8 text-xs w-32"
              />
            )}
            <Button
              type="primary"
              className="bg-blue-600 border-blue-600 hover:bg-blue-700 h-8 text-xs rounded-lg font-semibold"
              onClick={handleBulkGo}
              loading={bulkLoading}
            >
              Go
            </Button>
          </div>

          {/* Selected count */}
          <div className="flex-1 text-xs text-gray-500">
            {selectedRowKeys.length > 0
              ? <span className="font-semibold text-blue-600">{selectedRowKeys.length} order(s) selected</span>
              : <span>Selected 0 orders</span>
            }
          </div>

          {/* Column Visibility */}
          <Button 
            icon={<SettingOutlined />} 
            className="h-8 text-xs rounded-lg flex items-center gap-1"
            onClick={() => {
              setTempCols(new Set(visibleCols));
              setTempColOrder([...orderedCols]);
              setColModalOpen(true);
            }}
          >
            Column visibility <CaretDownOutlined className="text-[10px]" />
          </Button>

          {/* Download CSV */}
          <Button
            icon={<DownloadOutlined />}
            className="h-8 text-xs rounded-lg"
            onClick={() => {
              if (!orders.length) return message.warning('No data to export');
              const headers = ['Order Number', 'External Ref', 'Customer', 'Channel', 'SKUs',
                'Order Date', 'Despatch Date', 'Postcode', 'Country', 'Courier', 'Courier Service',
                'Requested Shipping', 'Status', 'Tracking', 'Total'];
              const csv = [headers.join(','),
              ...orders.map(o => [
                `"${o.orderNumber || ''}"`, `"${o.externalRef || ''}"`,
                `"${o.Client?.name || ''}"`, `"${o.salesChannel || ''}"`,
                `"${(o.OrderItems || []).map(i => i.Product?.sku).filter(Boolean).join('; ')}"`,
                `"${o.orderDate || ''}"`, `"${o.requiredDespatchDate || ''}"`,
                `"${o.postcode || ''}"`, `"${o.country || ''}"`,
                `"${o.courierName || ''}"`, `"${o.courierService || ''}"`,
                `"${o.requestedShippingService || ''}"`, `"${o.status || ''}"`,
                `"${o.trackingNumber || ''}"`, o.totalAmount || 0,
              ].join(','))
              ].join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = `orders_${dayjs().format('YYYYMMDD')}.csv`;
              a.click();
            }}
          >
            Download CSV
          </Button>
        </div>

        {/* ── Table ── */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <Table
            rowKey="id"
            bordered
            components={components}
            columns={columns}
            dataSource={orders}
            loading={loading}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
              columnWidth: 40,
            }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '25', '50', '100'],
              showTotal: t => `Displaying 1 - ${Math.min(pageSize, t)} of ${t} records`,
              onChange: (p, ps) => { setPage(p); setPageSize(ps); },
            }}
            scroll={{ x: 'max-content' }}
            className="bordered-spreadsheet-table"
            size="small"
            onRow={record => ({
              onDoubleClick: () => {
                navigate(`/sales-orders/${record.id}`);
              },
            })}
          />
        </div>

        {/* Manage Columns Modal */}
        <Modal
          title={<span className="text-base font-bold text-slate-800">Manage Columns</span>}
          open={colModalOpen}
          onCancel={() => setColModalOpen(false)}
          width={450}
          footer={[
            <Button key="cancel" onClick={() => setColModalOpen(false)} className="rounded-lg text-xs font-semibold px-4">
              Cancel
            </Button>,
            <Button 
              key="save" 
              type="primary" 
              className="rounded-lg text-xs font-semibold px-4 bg-blue-600 border-blue-600 hover:bg-blue-700 hover:border-blue-700"
              style={{ backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#fff' }}
              onClick={() => {
                setVisibleCols(new Set(tempCols));
                setOrderedCols([...tempColOrder]);
                localStorage.setItem('sales_orders_visible_columns', JSON.stringify([...tempCols]));
                localStorage.setItem('sales_orders_column_order', JSON.stringify([...tempColOrder]));
                setColModalOpen(false);
                message.success('Columns updated successfully');
              }}
            >
              Save Columns
            </Button>
          ]}
        >
          <div className="flex justify-between items-center mb-3 text-xs border-b pb-2">
            <Space split={<span className="text-gray-300">|</span>}>
              <span 
                onClick={() => setTempCols(new Set(ALL_COLUMNS.map(c => c.key)))} 
                className="text-blue-600 hover:text-blue-800 cursor-pointer font-medium hover:underline"
              >
                Select All
              </span>
              <span 
                onClick={() => setTempCols(new Set())} 
                className="text-blue-600 hover:text-blue-800 cursor-pointer font-medium hover:underline"
              >
                Deselect All
              </span>
            </Space>
            <span className="text-gray-500 font-semibold">{tempCols.size} selected</span>
          </div>

          <div className="grid grid-cols-1 gap-1.5 max-h-[420px] overflow-y-auto pr-1 border border-slate-200 rounded-lg p-3 bg-white">
            {tempColOrder.map((key, idx) => {
              const c = ALL_COLUMNS.find(col => col.key === key);
              if (!c) return null;
              return (
                <div key={c.key} className="hover:bg-slate-100/50 px-2 py-1 rounded transition-colors flex items-center justify-between border-b border-slate-100/30 last:border-b-0">
                  <Checkbox
                    checked={tempCols.has(c.key)}
                    onChange={(e) => {
                      const next = new Set(tempCols);
                      if (e.target.checked) {
                        next.add(c.key);
                      } else {
                        next.delete(c.key);
                      }
                      setTempCols(next);
                    }}
                    className="text-xs font-normal text-slate-700 flex-1"
                  >
                    {c.label}
                  </Checkbox>
                  <Space size={2}>
                    <Button 
                      size="small" 
                      type="text" 
                      icon={<ArrowUpOutlined className="text-xs text-slate-500 hover:text-slate-800" />} 
                      disabled={idx === 0}
                      onClick={() => moveColumn(idx, -1)}
                      className="flex items-center justify-center w-6 h-6 rounded-md hover:bg-slate-200 animate-none"
                    />
                    <Button 
                      size="small" 
                      type="text" 
                      icon={<ArrowDownOutlined className="text-xs text-slate-500 hover:text-slate-800" />} 
                      disabled={idx === tempColOrder.length - 1}
                      onClick={() => moveColumn(idx, 1)}
                      className="flex items-center justify-center w-6 h-6 rounded-md hover:bg-slate-200 animate-none"
                    />
                  </Space>
                </div>
              );
            })}
          </div>
        </Modal>

        {/* Dynamic Spreadsheet Style Override */}
        <style dangerouslySetInnerHTML={{__html: `
          .bordered-spreadsheet-table .ant-table {
            border: 1px solid #e2e8f0 !important;
            border-radius: 8px !important;
            overflow: hidden !important;
          }
          .bordered-spreadsheet-table .ant-table-container {
            border-top-left-radius: 8px !important;
            border-top-right-radius: 8px !important;
          }
          .bordered-spreadsheet-table .ant-table-thead > tr > th {
            background-color: #f8fafc !important;
            color: #475569 !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            padding: 5px 8px !important;
            border-right: 1px solid #e2e8f0 !important;
            border-bottom: 1px solid #e2e8f0 !important;
            white-space: nowrap !important;
            text-transform: uppercase !important;
            letter-spacing: 0.05em !important;
          }
          .bordered-spreadsheet-table .ant-table-thead > tr > th:last-child {
            border-right: none !important;
          }
          .bordered-spreadsheet-table .ant-table-tbody > tr > td {
            padding: 5px 8px !important;
            font-size: 11px !important;
            border-right: 1px solid #e2e8f0 !important;
            border-bottom: 1px solid #e2e8f0 !important;
            white-space: nowrap !important;
          }
          .bordered-spreadsheet-table .ant-table-tbody > tr > td:last-child {
            border-right: none !important;
          }
          .bordered-spreadsheet-table .ant-table-tbody > tr:last-child > td {
            border-bottom: none !important;
          }
          .bordered-spreadsheet-table .ant-table-tbody > tr {
            cursor: pointer !important;
            transition: background-color 0.15s ease !important;
          }
          .bordered-spreadsheet-table .ant-table-tbody > tr:hover > td {
            background-color: #eff6ff !important;
          }
        `}} />

        <PackingSlipPrint order={printOrder} orders={printOrders} />

        {/* CSV Import Modal */}
        <Modal
          title={
            <div className="flex items-center gap-2 text-slate-800">
              <UploadOutlined className="text-blue-600 text-lg" />
              <span className="text-base font-bold">Import Orders from CSV</span>
            </div>
          }
          open={csvModalOpen}
          onCancel={() => setCsvModalOpen(false)}
          width={580}
          footer={[
            <Button key="download" onClick={handleDownloadTemplate} icon={<DownloadOutlined />} className="rounded-lg text-xs font-semibold px-4 border-slate-200">
              Download Template
            </Button>,
            <Button key="cancel" onClick={() => setCsvModalOpen(false)} className="rounded-lg text-xs font-semibold px-4">
              Cancel
            </Button>
          ]}
        >
          <div className="space-y-4 py-3">
            <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">CSV Upload Instructions</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Import bulk sales orders into the system. You can group multiple products/SKUs under a single order by using the same <strong>Order Number</strong> across multiple rows.
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                If the order number matches an existing open order, the items will be appended to it. If it doesn't exist, a new order will be created. The system will automatically allocate stock from the default locations.
              </p>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800 flex items-start gap-2">
                <span className="text-base">⚠️</span>
                <span>
                  Please ensure that all listed product SKUs are valid and have sufficient stock available, or the orders may be imported with backorder status.
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-2xl p-8 bg-slate-50/50 hover:bg-slate-50 transition-all cursor-pointer relative group">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleCsvImport(file);
                    e.target.value = null; // Reset file input so same file can be uploaded again if needed
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                disabled={csvLoading}
              />
              {csvLoading ? (
                <div className="flex flex-col items-center space-y-2">
                  <ReloadOutlined className="animate-spin text-3xl text-blue-600" />
                  <span className="text-sm font-semibold text-slate-600">Processing CSV File...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center space-y-2 text-center">
                  <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 group-hover:scale-110 transition-transform">
                    <UploadOutlined className="text-xl" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-700 block">Click or Drag CSV to upload</span>
                    <span className="text-xs text-slate-400 block mt-0.5">Supports standard CSV files (.csv)</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>

      </div>
    </MainLayout>
  );
}
