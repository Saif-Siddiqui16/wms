import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, DatePicker, Form, Input, InputNumber, Select, Space, Table, Typography, Upload, message, Switch } from 'antd';
import { ArrowLeftOutlined, DownloadOutlined, InboxOutlined, UploadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest, API_BASE_URL, downloadFile } from '../../api/client';

const { Text } = Typography;

function toCsvCell(value) {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function detectCsvSeparator(text) {
  const firstLine = String(text || '').split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  if (tabCount > 0 && tabCount >= commaCount && tabCount >= semiCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function parseNumber(value) {
  if (value == null) return 0;
  const cleaned = String(value).trim().replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function getValueByAliases(row, aliases) {
  for (const key of aliases) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') return row[key];
  }
  return '';
}

function parseCsvLine(line, separator = ',') {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === separator && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvText(text) {
  const separator = detectCsvSeparator(text);
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\r/g, '').trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0], separator).map((h) => h.toLowerCase().replace(/[\s_-]+/g, ''));
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i], separator);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = String(cells[idx] ?? '').trim();
    });
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
}

function validateCsvRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('CSV file is empty or invalid.');
  }
  const headerKeys = Object.keys(rows[0] || {}).map(normalizeHeader);
  const hasIdentity = ['productid', 'sku', 'productname', 'product', 'internalsku'].some((k) => headerKeys.includes(k));
  const hasQty = [
    'finalquantity',
    'emptyquantity',
    'suggestedquantity',
    'quantity',
    'orderqty',
    'editablequantity',
    'editableqty',
    'orderedcases',
    'cases',
    'caseqty',
  ].some((k) => headerKeys.includes(k));
  if (!hasIdentity || !hasQty) {
    throw new Error(
      'Invalid CSV headers. Need Product (or Product Name) or SKU or Product ID, and Editable Qty or Suggested Qty or Quantity.'
    );
  }
  const invalidQtyRow = rows.findIndex((r) => {
    const finalQty = parseNumber(
      getValueByAliases(r, [
        'finalquantity',
        'finalqty',
        'emptyquantity',
        'confirmedquantity',
        'approvedquantity',
        'editablequantity',
        'editableqty',
        'quantity',
        'orderqty',
      ])
    );
    const suggestedQty = parseNumber(getValueByAliases(r, ['suggestedquantity', 'suggestedqty', 'recommendedquantity']));
    const hasAnyIdentity = !!(
      String(getValueByAliases(r, ['productid'])).trim() ||
      String(getValueByAliases(r, ['sku', 'productsku', 'internalsku', 'itemsku'])).trim() ||
      String(getValueByAliases(r, ['productname', 'product', 'itemname'])).trim()
    );
    if (!hasAnyIdentity) return false;
    return finalQty < 0 || suggestedQty < 0;
  });
  if (invalidQtyRow >= 0) {
    throw new Error(`Invalid quantity at row ${invalidQtyRow + 2}. Quantity must be a positive number.`);
  }
}

async function readCsvFileText(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.slice(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = bytes.slice(2);
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const tmp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = tmp;
    }
    return new TextDecoder('utf-16le').decode(swapped);
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function normalizeSku(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^0+/, '');
}

function normalizeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/["']/g, '');
}

function normalizeMappedProducts(list) {
  return (Array.isArray(list) ? list : []).map((p, idx) => {
    const ps = Number(p.packSize || 1);
    const orderQty = p.orderQuantity || 0;
    return {
      rowKey: p.mappingId || p.id || `${p.productId || 'p'}-${p.supplierSku || idx}-${idx}`,
      productId: p.productId || p.Product?.id || p.product?.id,
      productName: p.productName || p.supplierProductName || p.Product?.name || p.product?.name,
      productSku: p.productSku || p.Product?.sku || p.product?.sku || p.supplierSku || '',
      internalSku: p.internalSku || p.Product?.sku || p.product?.sku || '',
      totalStock: p.totalStock || p.Product?.totalStock || p.product?.totalStock || 0,
      nearestExpiry: p.nearestExpiry || p.Product?.nearestExpiry || p.product?.nearestExpiry || null,
      nearestExpiryQty: p.nearestExpiryQty || p.Product?.nearestExpiryQty || p.product?.nearestExpiryQty || 0,
      furthestExpiry: p.furthestExpiry || p.Product?.furthestExpiry || p.product?.furthestExpiry || null,
      suggestedQuantity: Number(p.suggestedQuantity || p.Product?.reorderLevel || 1),
      orderQuantity: orderQty,
      orderCases: orderQty > 0 ? Math.floor(orderQty / ps) : 0,
      costPrice: Number(p.costPrice || 0), // mapping.costPrice is usually CASE COST
      packSize: ps,
      supplierId: p.supplierId,
    };
  });
}

export default function CreatePurchaseOrder() {
  const navigate = useNavigate();
  const { token } = useAuthStore();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [clients, setClients] = useState([]);
  const [mappedProducts, setMappedProducts] = useState([]);
  const [csvFile, setCsvFile] = useState(null);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [showOnlySelected, setShowOnlySelected] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50 });
  const selectedSupplierId = Form.useWatch('supplierId', form);
  const selectedClientId = Form.useWatch('clientId', form);
  const DRAFT_KEY = 'po-create:draft:v1';

  const fetchDependencies = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [supRes, clRes] = await Promise.all([
        apiRequest('/api/suppliers', { method: 'GET' }, token),
        apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] })),
      ]);
      setSuppliers(Array.isArray(supRes.data) ? supRes.data : []);
      setClients(Array.isArray(clRes.data) ? clRes.data : []);
    } catch (err) {
      message.error(err.message || 'Failed to load dropdown data');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchDependencies();
  }, [fetchDependencies]);
  useEffect(() => {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      form.setFieldsValue({
        clientId: parsed.clientId || undefined,
        supplierId: parsed.supplierId || undefined,
        poNumber: parsed.poNumber || undefined,
        expectedDelivery: parsed.expectedDelivery ? dayjs(parsed.expectedDelivery) : undefined,
        notes: parsed.notes || undefined,
      });
    } catch (_) {
      // ignore invalid draft
    }
  }, [form]);
  useEffect(() => {
    const syncDraft = () => {
      const values = form.getFieldsValue();
      const payload = {
        clientId: values.clientId || null,
        supplierId: values.supplierId || null,
        poNumber: values.poNumber || '',
        expectedDelivery: values.expectedDelivery ? dayjs(values.expectedDelivery).format('YYYY-MM-DD') : null,
        notes: values.notes || '',
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
    };
    const id = setInterval(syncDraft, 1200);
    return () => clearInterval(id);
  }, [form]);
  useEffect(() => {
    const onBeforeUnload = (e) => {
      const values = form.getFieldsValue();
      const hasData = !!(values?.supplierId || values?.clientId || values?.poNumber || values?.notes || values?.expectedDelivery || csvFile);
      if (!hasData) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [form, csvFile]);

  useEffect(() => {
    if (!selectedSupplierId || !token) {
      setMappedProducts([]);
      return;
    }
    const run = async () => {
      setSupplierLoading(true);
      try {
        const query = new URLSearchParams();
        if (selectedClientId) query.set('clientId', selectedClientId);

        const params = query.toString() ? `?${query.toString()}` : '';
        const res = await apiRequest(`/api/supplier-products/${selectedSupplierId}/products${params}`, { method: 'GET' }, token);
        const sorted = normalizeMappedProducts(res.data);
        sorted.sort((a, b) => String(a.internalSku || '').localeCompare(String(b.internalSku || '')));
        setMappedProducts(sorted);
      } catch (err) {
        message.error(err.message || 'Failed to load supplier mapped products');
        setMappedProducts([]);
      } finally {
        setSupplierLoading(false);
      }
    };
    run();
  }, [selectedSupplierId, selectedClientId, token]);

  const exportCsv = () => {
    if (!mappedProducts.length) {
      message.warning('No mapped products found for selected supplier');
      return;
    }
    const rows = [
      ['Internal SKU', 'Product', 'Stock (Each)', 'Shortest Expiry', 'Shortest Expiry Qty', 'Longest Expiry', 'Pack Size', 'Suggested Qty', 'Ordered Cases'],
      ...mappedProducts.map((p) => [
        p.internalSku || '',
        p.productName || '',
        p.totalStock || 0,
        p.nearestExpiry ? dayjs(p.nearestExpiry).format('DD/MM/YYYY') : 'N/A',
        p.nearestExpiryQty || 0,
        p.furthestExpiry ? dayjs(p.furthestExpiry).format('DD/MM/YYYY') : 'N/A',
        p.packSize || 1,
        p.orderCases || Math.floor(p.suggestedQuantity / (p.packSize || 1)) || 0,
        p.orderCases || '',
      ]),
    ];
    
    // Use BOM for Excel compatibility with UTF-8
    const csvContent = rows.map((r) => r.map(toCsvCell).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `po-template-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  };

  const updateTableRow = useCallback((rowKey, updates) => {
    setMappedProducts((prev) =>
      prev.map((item) => (item.rowKey === rowKey ? { ...item, ...updates } : item))
    );
  }, []);

  const poSummary = useMemo(() => {
    const selected = mappedProducts.filter(p => p.orderQuantity > 0 || p.orderCases > 0);
    const totalItems = selected.length;
    const totalUnits = selected.reduce((sum, p) => sum + Number(p.orderQuantity || 0), 0);
    const totalCases = selected.reduce((sum, p) => sum + Number(p.orderCases || 0), 0);
    // Total price should be Cases * CasePrice
    const totalPrice = selected.reduce((sum, p) => sum + (Number(p.orderCases || 0) * Number(p.costPrice || 0)), 0);
    return { totalItems, totalUnits, totalCases, totalPrice, selected };
  }, [mappedProducts]);

  const mappedColumns = useMemo(
    () => [
      {
        title: 'Product',
        dataIndex: 'productName',
        key: 'productName',
        width: 280,
        sorter: (a, b) => String(a.productName || '').localeCompare(String(b.productName || '')),
        render: (v) => <span className="text-xs font-medium">{v || '—'}</span>
      },
      {
        title: 'Internal SKU',
        dataIndex: 'internalSku',
        key: 'internalSku',
        width: 140,
        sorter: (a, b) => String(a.internalSku || '').localeCompare(String(b.internalSku || '')),
        defaultSortOrder: 'ascend',
        render: (v) => <span className="text-xs font-mono text-gray-500">{v || '—'}</span>
      },
      {
        title: 'Stock (Each)',
        dataIndex: 'totalStock',
        key: 'totalStock',
        width: 80,
        align: 'right',
        sorter: (a, b) => (a.totalStock || 0) - (b.totalStock || 0),
        render: (v) => <span className={`text-xs ${v <= 0 ? 'text-red-500 font-bold' : 'text-gray-600'}`}>{v ?? 0}</span>
      },
      {
        title: 'Shortest BB Date',
        dataIndex: 'nearestExpiry',
        key: 'nearestExpiry',
        width: 110,
        sorter: (a, b) => {
          if (!a.nearestExpiry) return 1;
          if (!b.nearestExpiry) return -1;
          return dayjs(a.nearestExpiry).unix() - dayjs(b.nearestExpiry).unix();
        },
        render: (v) => <span className="text-xs text-gray-500">{v ? dayjs(v).format('DD/MM/YYYY') : '—'}</span>
      },
      {
        title: 'Case Size',
        dataIndex: 'packSize',
        key: 'packSize',
        width: 80,
        align: 'center',
        sorter: (a, b) => (a.packSize || 1) - (b.packSize || 1),
        render: (v) => <span className="text-xs text-gray-600">{v || 1}</span>
      },
      {
        title: 'Ordered Cases',
        dataIndex: 'orderCases',
        key: 'orderCases',
        width: 90,
        align: 'right',
        sorter: (a, b) => (a.orderCases || 0) - (b.orderCases || 0),
        render: (v, r) => (
          <InputNumber
            size="small"
            min={0}
            value={v}
            onChange={(newVal) => {
              const ps = Number(r.packSize || 1);
              const qty = newVal ? newVal * ps : 0;
              updateTableRow(r.rowKey, { orderCases: newVal || 0, orderQuantity: qty });
            }}
            className="w-full text-xs font-bold text-blue-600 border-blue-200"
          />
        )
      },
      {
        title: 'Item Qty (Singles)',
        dataIndex: 'orderQuantity',
        key: 'orderQuantity',
        width: 90,
        align: 'right',
        sorter: (a, b) => (a.orderQuantity || 0) - (b.orderQuantity || 0),
        render: (v) => <span className="text-xs text-gray-400">{v || 0}</span>
      },
      {
        title: 'Case Cost',
        dataIndex: 'costPrice',
        key: 'costPrice',
        width: 90,
        align: 'right',
        sorter: (a, b) => (a.costPrice || 0) - (b.costPrice || 0),
        render: (v) => <span className="text-xs text-gray-500">£{Number(v || 0).toFixed(2)}</span>
      },
      {
        title: 'Line Total',
        key: 'lineTotal',
        width: 100,
        align: 'right',
        sorter: (a, b) => {
          const totalA = (Number(a.orderCases) || 0) * (Number(a.costPrice) || 0);
          const totalB = (Number(b.orderCases) || 0) * (Number(b.costPrice) || 0);
          return totalA - totalB;
        },
        render: (_, r) => {
          const total = (Number(r.orderCases) || 0) * (Number(r.costPrice) || 0);
          return <span className="text-xs font-bold text-gray-800">£{total.toFixed(2)}</span>;
        }
      },
    ],
    [updateTableRow]
  );

  const filteredProducts = useMemo(() => {
    if (!showOnlySelected) return mappedProducts;
    return mappedProducts.filter(p => p.orderQuantity > 0);
  }, [mappedProducts, showOnlySelected]);

  const handleCsvUploadToTable = async (file) => {
    if (!file) return;
    try {
      setUploading(true);
      const text = await readCsvFileText(file);
      const csvRows = parseCsvText(text);
      validateCsvRows(csvRows);

      const bySku = new Map();
      const byName = new Map();
      const byProductId = new Map();
      const byInternalSku = new Map();

      mappedProducts.forEach((p) => {
        const rawSku = String(p.productSku || '').trim().toLowerCase();
        const normSku = normalizeSku(p.productSku);
        const internalSkuRaw = String(p.internalSku || '').trim().toLowerCase();
        const internalSkuNorm = normalizeSku(p.internalSku);

        if (rawSku) bySku.set(rawSku, p.rowKey);
        if (normSku) bySku.set(normSku, p.rowKey);
        if (internalSkuRaw) byInternalSku.set(internalSkuRaw, p.rowKey);
        if (internalSkuNorm) byInternalSku.set(internalSkuNorm, p.rowKey);

        const nameKey = normalizeName(p.productName);
        if (nameKey) byName.set(nameKey, p.rowKey);
        if (p.productId != null) byProductId.set(String(p.productId), p.rowKey);
      });

      let matchedCount = 0;
      const newMapped = [...mappedProducts];

      csvRows.forEach((r) => {
        const productIdVal = String(getValueByAliases(r, ['productid', 'id'])).trim();
        const skuVal = getValueByAliases(r, ['sku', 'productsku', 'itemsku']);
        const internalSkuVal = getValueByAliases(r, ['internalsku', 'internal_sku', 'sku_internal']);
        const productNameVal = getValueByAliases(r, ['productname', 'product', 'itemname']);

        const finalQtyVal = getValueByAliases(r, [
          'finalquantity', 'finalqty', 'confirmedquantity', 'approvedquantity',
          'emptyquantity', 'editablequantity', 'editableqty', 'quantity', 'orderqty',
          'orderedcases', 'cases', 'caseqty'
        ]);
        const suggestedQtyVal = getValueByAliases(r, ['suggestedquantity', 'suggestedqty', 'recommendedquantity']);

        const skuRaw = String(skuVal || '').trim().toLowerCase();
        const skuNorm = normalizeSku(skuVal);
        const internalSkuRaw = String(internalSkuVal || '').trim().toLowerCase();
        const internalSkuNorm = normalizeSku(internalSkuVal);
        const nameNorm = normalizeName(productNameVal);

        const suggestedQty = parseNumber(suggestedQtyVal);
        const qtyRaw = (finalQtyVal !== undefined && finalQtyVal !== null && String(finalQtyVal).trim() !== '') 
          ? parseNumber(finalQtyVal) 
          : suggestedQty;

        if (qtyRaw < 0) return;

        const rowKey = byProductId.get(productIdVal) ||
          byInternalSku.get(internalSkuRaw) ||
          byInternalSku.get(internalSkuNorm) ||
          bySku.get(skuRaw) ||
          bySku.get(skuNorm) ||
          byName.get(nameNorm);

        if (rowKey) {
          const idx = newMapped.findIndex(p => p.rowKey === rowKey);
          if (idx >= 0) {
            const ps = Number(newMapped[idx].packSize || 1);
            // If CSV is "Ordered Cases" template, treat qty as cases. 
            // Most PO exports from suppliers are in Cases.
            const cases = qtyRaw;
            newMapped[idx] = {
              ...newMapped[idx],
              orderCases: cases,
              orderQuantity: cases * ps
            };
            matchedCount++;
          }
        }
      });

      setMappedProducts(newMapped);
      if (matchedCount > 0) {
        message.success(`Successfully updated ${matchedCount} items from CSV.`);
      } else {
        message.warning('No matching products found in the uploaded CSV.');
      }
    } catch (err) {
      message.error(err.message || 'CSV processing failed');
    } finally {
      setUploading(false);
      setCsvFile(null);
    }
  };

  const handleManualSubmit = async () => {
    const values = await form.validateFields();
    if (!token) return;

    const items = mappedProducts
      .filter((p) => p.orderQuantity > 0 || p.orderCases > 0)
      .map((p) => {
        const costPrice = Number(p.costPrice || 0);
        const ps = Number(p.packSize || 1);
        return {
          productId: p.productId,
          productName: p.productName,
          productSku: p.productSku,
          quantity: Number(p.orderQuantity),
          supplierQuantity: Number(p.orderCases),
          packSize: ps,
          // unitPrice MUST be price per SINGLE unit for backend consistency. 
          // costPrice in mapping is CASE price.
          unitPrice: costPrice / ps,
        };
      });

    if (!items.length) {
      message.warning('Please enter order quantity for at least one product in the table.');
      return;
    }

    setUploading(true);
    try {
      const createRes = await apiRequest('/api/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: values.supplierId,
          clientId: values.clientId || undefined,
          poNumber: values.poNumber || undefined,
          expectedDelivery: values.expectedDelivery ? dayjs(values.expectedDelivery).format('YYYY-MM-DD') : undefined,
          notes: values.notes || undefined,
          items,
        }),
      }, token);

      const po = createRes?.data;
      if (po?.id) {
        try {
          const pdfUrl = `${API_BASE_URL.replace(/\/$/, '')}/api/purchase-orders/${po.id}/pdf`;
          const filename = `${po.poNumber || `PO-${po.id}`}.pdf`;
          await downloadFile(pdfUrl, filename, token);
        } catch (pdfErr) {
          console.error('PDF download error:', pdfErr);
          message.warning('PO created but PDF could not be downloaded.');
        }
      }

      message.success('Purchase Order created successfully');
      localStorage.removeItem(DRAFT_KEY);
      
      // Delay navigation to allow download to trigger
      setTimeout(() => {
        navigate('/purchase-orders');
      }, 2000);
    } catch (err) {
      message.error(err.message || 'PO creation failed');
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async () => {
    const values = await form.validateFields();
    if (!csvFile) {
      message.warning('Please upload CSV first');
      return;
    }
    if (!token) return;

    setUploading(true);
    try {
      if (!mappedProducts.length) {
        throw new Error('Niche table khali hai. Pehle Supplier select karein ya check karein ki supplier ke products mapped hain.');
      }
      const formData = new FormData();
      formData.append('file', csvFile);
      formData.append('supplierId', values.supplierId);
      if (values.clientId) formData.append('clientId', values.clientId);
      if (values.poNumber) formData.append('poNumber', values.poNumber);
      if (values.expectedDelivery) formData.append('expectedDelivery', dayjs(values.expectedDelivery).format('YYYY-MM-DD'));
      if (values.notes) formData.append('notes', values.notes);

      const base = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
      let po = null;
      let uploadRes = null;
      try {
        uploadRes = await fetch(`${base}/api/purchase-orders/upload-csv`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      } catch (err) {
        console.error('Fetch failed, switching to local parser:', err);
      }

      if (!uploadRes || !uploadRes.ok) {
        const text = await readCsvFileText(csvFile);
        const csvRows = parseCsvText(text);
        validateCsvRows(csvRows);
        const bySku = new Map();
        const byName = new Map();
        const byProductId = new Map();
        mappedProducts.forEach((p) => {
          const rawSku = String(p.productSku || '').trim().toLowerCase();
          const normSku = normalizeSku(p.productSku);
          if (rawSku) bySku.set(rawSku, p);
          if (normSku) bySku.set(normSku, p);
          const nameKey = normalizeName(p.productName);
          if (nameKey) byName.set(nameKey, p);
          if (p.productId != null) byProductId.set(String(p.productId), p);
        });

        let qtyRowsFound = 0;
        let matchedRows = 0;
        const items = csvRows
          .map((r) => {
            const productIdVal = String(getValueByAliases(r, ['productid', 'id'])).trim();
            const skuVal = getValueByAliases(r, ['sku', 'productsku', 'internalsku', 'itemsku']);
            const productNameVal = getValueByAliases(r, ['productname', 'product', 'itemname']);
            const finalQtyVal = getValueByAliases(r, [
              'finalquantity',
              'finalqty',
              'confirmedquantity',
              'approvedquantity',
              'emptyquantity',
              'editablequantity',
              'editableqty',
              'quantity',
              'orderqty',
            ]);
            const suggestedQtyVal = getValueByAliases(r, ['suggestedquantity', 'suggestedqty', 'recommendedquantity']);
            const skuRaw = String(skuVal || '').trim().toLowerCase();
            const skuNorm = normalizeSku(skuVal);
            const nameNorm = normalizeName(productNameVal);

            const suggestedQty = parseNumber(suggestedQtyVal);
            // If finalQtyVal is explicitly provided (even if 0), use it. Otherwise use suggested.
            const qty = finalQtyVal !== '' ? parseNumber(finalQtyVal) : suggestedQty;

            if (finalQtyVal !== '' || suggestedQty > 0) qtyRowsFound += 1;
            const map = byProductId.get(productIdVal) || bySku.get(skuRaw) || bySku.get(skuNorm) || byName.get(nameNorm);
            if (!map) return null;
            if (qty < 0) return null; // Allow 0, but skip if not mapped or negative
            matchedRows += 1;
            const ps = Number(map.packSize || 1);
            const singlesQty = qty * ps;
            const costPrice = Number(map.costPrice || 0);
            return {
              productId: map.productId,
              productName: map.productName,
              productSku: map.productSku,
              quantity: singlesQty,
              supplierQuantity: qty,
              packSize: ps,
              unitPrice: costPrice / ps,
            };
          })
          .filter(Boolean);
        if (!items.length) {
          if (qtyRowsFound > 0) {
            throw new Error('Final Quantity column me data required hai aur SKU/Product Name mapped products se match hona chahiye.');
          }
          const headers = Object.keys(csvRows[0] || {}).join(', ') || 'No headers detected';
          throw new Error(`Final Quantity column me data required hai. Parsed headers: ${headers}`);
        }
        if (matchedRows < qtyRowsFound) {
          message.warning(`${qtyRowsFound - matchedRows} row(s) match nahi hui (SKU/Name mismatch), baki valid rows se PO create kiya gaya.`);
        }
        const createRes = await apiRequest('/api/purchase-orders', {
          method: 'POST',
          body: JSON.stringify({
            supplierId: values.supplierId,
            clientId: values.clientId || undefined,
            poNumber: values.poNumber || undefined,
            expectedDelivery: values.expectedDelivery ? dayjs(values.expectedDelivery).format('YYYY-MM-DD') : undefined,
            notes: values.notes || undefined,
            items,
          }),
        }, token);
        po = createRes?.data;
        message.info('Backend me upload-csv endpoint unavailable tha, fallback flow se PO create kiya gaya.');
      } else {
        const json = await uploadRes.json();
        if (!uploadRes.ok) throw new Error(json.message || 'Failed to create PO from CSV');
        po = json?.data?.purchaseOrder;
      }

      if (po?.id) {
        try {
          const pdfUrl = `${API_BASE_URL.replace(/\/$/, '')}/api/purchase-orders/${po.id}/pdf`;
          const filename = `${po.poNumber || `PO-${po.id}`}.pdf`;
          await downloadFile(pdfUrl, filename, token);
        } catch (pdfErr) {
          console.error('PDF download error:', pdfErr);
          message.warning('PO created but PDF could not be downloaded.');
        }
      }

      message.success('PO created from CSV and PDF generated');
      localStorage.removeItem(DRAFT_KEY);
      setTimeout(() => {
        navigate('/purchase-orders');
      }, 2000);
    } catch (err) {
      message.error(err.message || 'CSV upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <MainLayout>
      <div className="space-y-6 pb-10 animate-in fade-in duration-300">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-medium text-blue-600">Create Purchase Order</h1>
            <p className="text-gray-500 text-sm mt-0.5">Supplier mapped products -&gt; Export CSV -&gt; Upload CSV -&gt; Create PO.</p>
          </div>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/purchase-orders')} className="rounded-lg">
            Back to PO List
          </Button>
        </div>

        <Card className="rounded-xl shadow-sm border-gray-100">
          <Form layout="vertical" form={form} className="pt-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Form.Item label="Client" name="clientId">
                <Select allowClear placeholder="Select Client" loading={loading} options={clients.map((c) => ({ value: c.id, label: c.name }))} />
              </Form.Item>
              <Form.Item label="Supplier" name="supplierId" rules={[{ required: true, message: 'Select supplier' }]}>
                <Select allowClear placeholder="Select Supplier" loading={loading} options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
              </Form.Item>
              <Form.Item label="PO Number (Optional)" name="poNumber">
                <Input placeholder="PO-20260417-001" />
              </Form.Item>
              <Form.Item label="Expected Delivery Date" name="expectedDelivery">
                <DatePicker className="w-full" format="MM/DD/YYYY" />
              </Form.Item>
              <Form.Item label="Notes" name="notes" className="md:col-span-2">
                <Input.TextArea rows={1} placeholder="Optional notes" />
              </Form.Item>
            </div>
          </Form>

          {selectedSupplierId && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6 animate-in slide-in-from-top-2 duration-500">
              <Card size="small" className="bg-blue-50 border-blue-100">
                <Text type="secondary" className="text-[10px] uppercase font-bold tracking-wider">Total Items</Text>
                <div className="text-xl font-bold text-blue-700">{poSummary.totalItems}</div>
              </Card>
              <Card size="small" className="bg-indigo-50 border-indigo-100">
                <Text type="secondary" className="text-[10px] uppercase font-bold tracking-wider">Total Units (Stock)</Text>
                <div className="text-xl font-bold text-indigo-700">{poSummary.totalUnits}</div>
              </Card>
              <Card size="small" className="bg-green-50 border-green-100">
                <Text type="secondary" className="text-[10px] uppercase font-bold tracking-wider">Grand Total (EST.)</Text>
                <div className="text-xl font-bold text-green-700">£{poSummary.totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </Card>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Button icon={<DownloadOutlined />} type="default" disabled={!selectedSupplierId || supplierLoading} onClick={exportCsv}>
              Export CSV
            </Button>
            <Upload
              accept=".csv"
              showUploadList={false}
              beforeUpload={(file) => {
                handleCsvUploadToTable(file);
                return false;
              }}
            >
              <Button icon={<UploadOutlined />} loading={uploading} disabled={!selectedSupplierId || supplierLoading}>
                Upload CSV
              </Button>
            </Upload>
            <Button
              type="primary"
              className="bg-blue-600 border-blue-600 font-bold"
              loading={uploading}
              onClick={handleManualSubmit}
              disabled={!selectedSupplierId}
            >
              Create PO from Table
            </Button>
            {csvFile && <Text type="secondary" className="text-xs">Selected: {csvFile.name}</Text>}
            <div className="ml-auto flex items-center gap-2 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-100">
              <Text className="text-xs text-gray-500">Show only selected</Text>
              <Switch size="small" checked={showOnlySelected} onChange={setShowOnlySelected} disabled={!selectedSupplierId} />
            </div>
          </div>

          <Table
            dataSource={filteredProducts}
            columns={mappedColumns}
            rowKey={(r) => String(r.rowKey)}
            size="small"
            loading={supplierLoading}
            pagination={{
              ...pagination,
              showSizeChanger: true,
              pageSizeOptions: ['10', '25', '50', '100'],
              showTotal: (t) => `${t} mapping row(s)`,
            }}
            onChange={(p) => setPagination({ current: p.current, pageSize: p.pageSize })}
            scroll={{ x: 1000 }}
            locale={{ emptyText: selectedSupplierId ? 'No mapped products for this supplier' : 'Select supplier to view mapped products' }}
            className="compact-product-table [&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:text-[12px] [&_.ant-table-thead_th]:py-2 [&_.ant-table-thead_th]:whitespace-nowrap [&_.ant-table-tbody_td]:text-[12px] [&_.ant-table-tbody_td]:py-2 [&_.ant-table-row:hover_td]:bg-blue-50 transition-colors"
          />

          <div className="mt-3 text-xs text-gray-500 flex items-center gap-2">
            <InboxOutlined />
            Export uses: Product, SKU, Suggested Qty, Editable Qty — fill Editable Qty and upload the same file without renaming columns.
          </div>
        </Card>
      </div>
    </MainLayout>
  );
}