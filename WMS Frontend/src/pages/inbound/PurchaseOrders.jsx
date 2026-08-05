import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Tag, Space, Card, message, Tabs, Popconfirm, Drawer, List, Divider, Modal, Upload, Popover, InputNumber, Checkbox } from 'antd';
import {
    PlusOutlined,
    SearchOutlined,
    FilterOutlined,
    EyeOutlined,
    EditOutlined,
    DeleteOutlined,
    ReloadOutlined,
    PrinterOutlined,
    PictureOutlined,
    UploadOutlined,
    SettingOutlined,
    ArrowUpOutlined,
    ArrowDownOutlined
} from '@ant-design/icons';
import { formatCurrency, formatDate } from '../../utils';
import { useAuthStore } from '../../store/authStore';
import { canCreate, canUpdate, isAdmin } from '../../permissions';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest, API_BASE_URL, downloadFile } from '../../api/client';
import { useNavigate } from 'react-router-dom';

const { Search } = Input;

export default function PurchaseOrders() {
    const navigate = useNavigate();
    const { token, user } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [purchaseOrders, setPurchaseOrders] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
    const [selectedPO, setSelectedPO] = useState(null);
    const [activeTab, setActiveTab] = useState('all');
    const [searchText, setSearchText] = useState('');
    const [supplierFilter, setSupplierFilter] = useState(undefined);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [printPO, setPrintPO] = useState(null);
    const [brandingModalOpen, setBrandingModalOpen] = useState(false);
    const [headerImageUrl, setHeaderImageUrl] = useState('');
    const [uploading, setUploading] = useState(false);
    const [pdfLoadingId, setPdfLoadingId] = useState(null);

    // --- Column Customization State ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('po_visible_cols');
        return saved ? JSON.parse(saved) : ['poNumber', 'client', 'supplier', 'products', 'status', 'items', 'totalAmount', 'orderDate', 'expectedDelivery'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('po_col_widths');
        return saved ? JSON.parse(saved) : {
            poNumber: 120, client: 140, supplier: 160, products: 220,
            status: 110, items: 80, totalAmount: 120, orderDate: 120, expectedDelivery: 130
        };
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('po_column_order');
        return saved ? JSON.parse(saved) : ['poNumber', 'client', 'supplier', 'products', 'status', 'items', 'totalAmount', 'orderDate', 'expectedDelivery'];
    });

    useEffect(() => {
        localStorage.setItem('po_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('po_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('po_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);
    // ----------------------------------

    useEffect(() => {
        if (!printPO) return;
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            message.warning('Allow popups to print.');
            setPrintPO(null);
            return;
        }
        const items = (printPO.items || [])
            .map(
                (item) =>
                    `<tr>
                        <td style="border:1px solid #999;padding:8px 12px">${(item.productName ?? '—').replace(/</g, '&lt;')}</td>
                        <td style="border:1px solid #999;padding:8px 12px">${(item.productSku ?? '—').replace(/</g, '&lt;')}</td>
                        <td style="border:1px solid #999;padding:8px 12px;text-align:right">${item.quantity ?? 0}</td>
                        <td style="border:1px solid #999;padding:8px 12px;text-align:right">${formatCurrency(item.unitPrice ?? 0)}</td>
                        <td style="border:1px solid #999;padding:8px 12px;text-align:right">${formatCurrency(item.totalPrice ?? 0)}</td>
                    </tr>`
            )
            .join('');
        const notesHtml = printPO.notes
            ? `<div style="margin-top:16px;padding-top:12px;border-top:1px solid #ccc"><div style="font-size:12px;color:#666">Notes</div><div style="font-size:14px">${String(printPO.notes).replace(/</g, '&lt;')}</div></div>`
            : '';
        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head><meta charset="utf-8"><title>PO ${(printPO.poNumber || '').replace(/</g, '&lt;')}</title>
            <style>body{font-family:sans-serif;padding:20px;max-width:210mm;margin:0 auto;font-size:14px;}</style>
            </head>
            <body>
                <h1 style="font-size:20px;font-weight:bold;margin-bottom:8px;color:#111">Purchase Order</h1>
                <div style="border-bottom:1px solid #ccc;padding-bottom:12px;margin-bottom:12px;display:flex;justify-content:space-between">
                    <div>
                        <div style="font-size:12px;color:#666">PO Number</div>
                        <div style="font-weight:600;font-size:18px">${(printPO.poNumber || '').replace(/</g, '&lt;')}</div>
                    </div>
                    <div style="text-align:right">
                        <div style="font-size:12px;color:#666">Order Date</div>
                        <div>${formatDate(printPO.orderDate)}</div>
                    </div>
                </div>
                <div style="margin-bottom:16px">
                    <div style="font-size:12px;color:#666">Supplier</div>
                    <div style="font-weight:500">${(printPO.supplier || '').replace(/</g, '&lt;')}</div>
                </div>
                <div style="margin-bottom:16px;font-size:14px;color:#666">Expected Delivery: ${formatDate(printPO.expectedDelivery) ?? '—'}</div>
                <table style="width:100%;border-collapse:collapse;border:1px solid #999;margin-top:16px">
                    <thead>
                        <tr style="background:#f0f0f0">
                            <th style="border:1px solid #999;padding:8px 12px;text-align:left">Product</th>
                            <th style="border:1px solid #999;padding:8px 12px;text-align:left">SKU</th>
                            <th style="border:1px solid #999;padding:8px 12px;text-align:right">Qty</th>
                            <th style="border:1px solid #999;padding:8px 12px;text-align:right">Unit Price</th>
                            <th style="border:1px solid #999;padding:8px 12px;text-align:right">Total</th>
                        </tr>
                    </thead>
                    <tbody>${items}</tbody>
                </table>
                <div style="margin-top:16px;display:flex;justify-content:flex-end"><span style="font-weight:bold">Total: ${formatCurrency(printPO.totalAmount ?? 0)}</span></div>
                ${notesHtml}
                <div style="margin-top:24px;font-size:12px;color:#888">WMS — Printed on ${formatDate(new Date())}</div>
            </body>
            </html>
        `);
        printWindow.document.close();
        printWindow.focus();
        const timer = setTimeout(() => {
            printWindow.print();
            printWindow.onafterprint = () => printWindow.close();
            setPrintPO(null);
        }, 350);
        return () => clearTimeout(timer);
    }, [printPO]);

    const poStatusColor = (s) => {
        const t = (s || '').toUpperCase();
        if (t === 'PENDING' || t === 'DRAFT') return 'orange';
        if (t === 'APPROVED') return 'green';
        if (t === 'RECEIVED' || t === 'COMPLETED') return 'green';
        return 'default';
    };

    const fetchPurchaseOrders = useCallback(async () => {
        if (!token) { setLoading(false); return; }
        setLoading(true);
        try {
            const [poRes, supRes] = await Promise.all([
                apiRequest('/api/purchase-orders', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/suppliers', { method: 'GET' }, token).catch(() => ({ data: [] })),
            ]);
            const list = Array.isArray(poRes.data) ? poRes.data : [];
            setPurchaseOrders(list.map((po) => ({
                id: po.id,
                poNumber: po.poNumber,
                supplier: po.Supplier?.name || po.supplierName || '-',
                supplierId: po.supplierId,
                client: po.Client?.name || '-',
                clientId: po.clientId,
                warehouse: po.Warehouse?.name || '-',
                warehouseId: po.warehouseId,
                status: (po.status || 'pending').toUpperCase(),
                totalAmount: (po.PurchaseOrderItems || []).reduce((acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0),
                orderDate: po.createdAt || po.expectedDelivery,
                expectedDelivery: po.expectedDelivery,
                notes: po.notes,
                items: (po.PurchaseOrderItems || []).map((i) => {
                    const q = Number(i.quantity) || 0;
                    const up = Number(i.unitPrice) || 0;
                    return {
                        id: i.id,
                        productId: i.productId,
                        productName: i.productName || i.Product?.name,
                        productSku: i.productSku || i.Product?.sku,
                        quantity: q,
                        supplierQuantity: i.supplierQuantity || 0,
                        packSize: i.packSize || 1,
                        unitPrice: up,
                        totalPrice: q * up,
                    };
                }),
            })));
            setSuppliers(Array.isArray(supRes.data) ? supRes.data : []);
        } catch (_) {
            setPurchaseOrders([]);
            setSuppliers([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchPurchaseOrders();
        // Also fetch current company profile to get current logo
        if (token) {
            apiRequest('/api/company/profile', { method: 'GET' }, token)
                .then(res => setHeaderImageUrl(res.data?.header_image_url || ''))
                .catch(() => { });
        }
    }, [fetchPurchaseOrders, token]);

    const handleAction = async (id, action) => {
        if (!token) return;
        try {
            if (action === 'approve') {
                await apiRequest(`/api/purchase-orders/${id}/approve`, { method: 'POST' }, token);
            } else if (action === 'asn') {
                await apiRequest(`/api/purchase-orders/${id}/generate-asn`, { method: 'POST' }, token);
            }
            message.success(`PO ${action} successful!`);
            fetchPurchaseOrders();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Action failed');
        }
    };

    const handleLogoUpload = async ({ file, onSuccess, onError }) => {
        try {
            setUploading(true);
            const formData = new FormData();
            formData.append('file', file);
            const res = await apiRequest('/api/upload', { method: 'POST', body: formData }, token);
            const newUrl = res.data?.url;

            // Save to company profile immediately
            await apiRequest('/api/company/profile', {
                method: 'PUT',
                body: JSON.stringify({ header_image_url: newUrl })
            }, token);

            setHeaderImageUrl(newUrl);
            onSuccess(res);
            message.success('PO Branding Header updated!');
        } catch (err) {
            onError(err);
            message.error('Upload failed: ' + err.message);
        } finally {
            setUploading(false);
        }
    };
    const handleDelete = async (id) => {
        if (!token) {
            message.error('Login required');
            return;
        }
        if (id == null || id === undefined) {
            message.error('Invalid purchase order');
            return;
        }
        try {
            await apiRequest(`/api/purchase-orders/${id}`, { method: 'DELETE' }, token);
            message.success('Purchase order deleted');
            setDetailDrawerOpen(false);
            setSelectedPO(null);
            fetchPurchaseOrders();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Delete failed');
        }
    };

    const filteredPOs = purchaseOrders.filter((po) => {
        if (activeTab !== 'all') {
            const t = (po.status || '').toUpperCase();
            if (activeTab === 'Pending' && t !== 'PENDING' && t !== 'DRAFT') return false;
            if (activeTab === 'Approved' && t !== 'APPROVED') return false;
            if (activeTab === 'Received' && t !== 'RECEIVED' && t !== 'COMPLETED') return false;
        }
        if (searchText) {
            const q = searchText.toLowerCase();
            if (!(po.poNumber || '').toLowerCase().includes(q) && !(po.supplier || '').toLowerCase().includes(q)) return false;
        }
        if (supplierFilter != null && po.supplierId !== supplierFilter) return false;
        return true;
    });
    useEffect(() => {
        setCurrentPage(1);
    }, [activeTab, searchText, supplierFilter]);

    const allPODefs = [
        { title: 'PO Number', dataIndex: 'poNumber', key: 'poNumber', width: columnWidths.poNumber, sorter: (a, b) => String(a.poNumber || '').localeCompare(String(b.poNumber || '')), defaultSortOrder: 'ascend', render: (v) => <span className="font-medium text-blue-600">{v}</span> },
        { title: 'Client', dataIndex: 'client', key: 'client', width: columnWidths.client, sorter: (a, b) => String(a.client || '').localeCompare(String(b.client || '')) },
        { title: 'Supplier', dataIndex: 'supplier', key: 'supplier', width: columnWidths.supplier, sorter: (a, b) => String(a.supplier || '').localeCompare(String(b.supplier || '')) },
        {
            title: 'Products',
            key: 'products',
            width: columnWidths.products,
            ellipsis: true,
            sorter: (a, b) => {
                const getProds = (r) => (r.items || []).map(i => i.productSku || i.productName || '').join(', ');
                return getProds(a).localeCompare(getProds(b));
            },
            render: (_, r) => {
                const names = (r.items || []).map((i) => i.productName || i.productSku || `Product #${i.productId}`).filter(Boolean);
                if (names.length === 0) return '—';
                if (names.length <= 2) return names.join(', ');
                return `${names.slice(0, 2).join(', ')} +${names.length - 2} more`;
            },
        },
        { title: 'Status', dataIndex: 'status', key: 'status', width: columnWidths.status, sorter: (a, b) => String(a.status || '').localeCompare(String(b.status || '')), render: (s) => <Tag color={poStatusColor(s)}>{s}</Tag> },
        { title: 'Items', key: 'items', width: columnWidths.items, align: 'center', sorter: (a, b) => (a.items || []).length - (b.items || []).length, render: (_, r) => (r.items || []).length },
        { title: 'Total Amount', dataIndex: 'totalAmount', key: 'totalAmount', width: columnWidths.totalAmount, sorter: (a, b) => (Number(a.totalAmount) || 0) - (Number(b.totalAmount) || 0), render: (v) => formatCurrency(v) },
        { title: 'Order Date', dataIndex: 'orderDate', key: 'orderDate', width: columnWidths.orderDate, sorter: (a, b) => new Date(a.orderDate || 0) - new Date(b.orderDate || 0), render: (v) => formatDate(v) },
        { title: 'Expected Delivery', dataIndex: 'expectedDelivery', key: 'expectedDelivery', width: columnWidths.expectedDelivery, sorter: (a, b) => new Date(a.expectedDelivery || 0) - new Date(b.expectedDelivery || 0), render: (v) => formatDate(v) ?? '—' }
    ];

    const columns = [
        ...columnOrder
            .map(key => allPODefs.find(c => c.key === key))
            .filter(Boolean)
            .filter(c => visibleColumns.includes(c.key)),
        {
            title: 'Actions',
            key: 'actions',
            width: 220,
            render: (_, record) => {
                const isPending = ['PENDING', 'DRAFT'].includes((record.status || '').toUpperCase());
                return (
                    <Space size="small" wrap>
                        <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0" onClick={() => { setSelectedPO(record); setDetailDrawerOpen(true); }}>View</Button>
                        <Button 
                            type="link" 
                            size="small" 
                            icon={<PictureOutlined />} 
                            className="text-blue-600 p-0" 
                            loading={pdfLoadingId === record.id}
                            disabled={pdfLoadingId != null}
                            onClick={async () => {
                                try {
                                    setPdfLoadingId(record.id);
                                    message.loading({ content: 'Preparing PDF...', key: 'pdf_gen' });
                                    const pdfUrl = `${API_BASE_URL.replace(/\/$/, '')}/api/purchase-orders/${record.id}/pdf`;
                                    const filename = `${record.poNumber || `PO-${record.id}`}.pdf`;
                                    await downloadFile(pdfUrl, filename, token);
                                    message.success({ content: 'PDF Downloaded', key: 'pdf_gen' });
                                } catch (err) {
                                    message.error({ content: `Download failed: ${err.message}`, key: 'pdf_gen' });
                                } finally {
                                    setPdfLoadingId(null);
                                }
                            }}
                        >PDF</Button>
                        <Button type="link" size="small" icon={<PrinterOutlined />} className="text-blue-600 p-0" onClick={() => setPrintPO(record)}>Print</Button>
                        {isPending && canUpdate(user?.role) && (
                            <Button type="link" size="small" icon={<EditOutlined />} className="text-blue-600 p-0" onClick={() => navigate(`/purchase-order/edit/${record.id}`)}>Edit</Button>
                        )}
                        {isPending && isAdmin(user?.role) && (
                            <Button type="link" size="small" className="text-green-600 p-0" onClick={() => navigate(`/purchase-order/approve/${record.id}`)}>Approve</Button>
                        )}
                        {record.status === 'APPROVED' && canUpdate(user?.role) && <Button type="link" size="small" className="text-indigo-600 p-0" onClick={() => handleAction(record.id, 'asn')}>ASN</Button>}
                        {isAdmin(user?.role) && (
                            <Popconfirm title="Delete this purchase order?" okText="Yes" cancelText="No" onConfirm={() => handleDelete(record.id)}>
                                <Button type="link" size="small" danger icon={<DeleteOutlined />} className="p-0">Delete</Button>
                            </Popconfirm>
                        )}
                    </Space>
                );
            },
        }
    ];

    const moveColumn = (index, direction) => {
        const nextOrder = [...columnOrder];
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < nextOrder.length) {
            const temp = nextOrder[index];
            nextOrder[index] = nextOrder[targetIndex];
            nextOrder[targetIndex] = temp;
            setColumnOrder(nextOrder);
        }
    };

    const handleReset = () => {
        localStorage.removeItem('po_visible_cols');
        localStorage.removeItem('po_col_widths');
        localStorage.removeItem('po_column_order');
        window.location.reload();
    };

    const poLabels = {
        poNumber: 'PO Number',
        client: 'Client',
        supplier: 'Supplier',
        products: 'Products',
        status: 'Status',
        items: 'Items',
        totalAmount: 'Total Amount',
        orderDate: 'Order Date',
        expectedDelivery: 'Expected Delivery'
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
                        <span>Visible Columns & Widths (px)</span>
                        <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleReset}>Reset Defaults</Button>
                    </div>
                    <div className="space-y-2">
                        {columnOrder.map((key, idx) => {
                            const label = poLabels[key] || key;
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
                                            onClick={() => moveColumn(idx, -1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowDownOutlined className="text-[10px]" />}
                                            disabled={idx === columnOrder.length - 1}
                                            onClick={() => moveColumn(idx, 1)}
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
                            Object.keys(columnWidths).forEach(k => next[k] = Math.max(50, columnWidths[k] * 0.8));
                            setColumnWidths(next);
                        }}>Compact All</Button>
                        <Button size="small" onClick={() => {
                            const next = {};
                            Object.keys(columnWidths).forEach(k => next[k] = Math.min(600, columnWidths[k] * 1.2));
                            setColumnWidths(next);
                        }}>Wide All</Button>
                    </Space>
                </div>
            </div>
        </div>
    );

    const pendingCount = purchaseOrders.filter((x) => ['PENDING', 'DRAFT'].includes((x.status || '').toUpperCase())).length;
    const approvedCount = purchaseOrders.filter((x) => (x.status || '').toUpperCase() === 'APPROVED').length;
    const receivedCount = purchaseOrders.filter((x) => ['RECEIVED', 'COMPLETED'].includes((x.status || '').toUpperCase())).length;

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-medium text-blue-600">Purchase Orders</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Manage supplier purchase orders and procurement.</p>
                    </div>
                    <Space>
                        <Popover content={settingsContent} trigger="click" placement="bottomRight">
                            <Button icon={<SettingOutlined />} className="h-10 rounded-lg">Columns</Button>
                        </Popover>
                        {/* <Button 
                            icon={<PictureOutlined />} 
                            className="rounded-lg border-blue-200 text-blue-600"
                            onClick={() => setBrandingModalOpen(true)}
                        >
                            PDF Branding
                        </Button> */}
                        {canCreate(user?.role) && (
                            <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => navigate('/purchase-order/create')}>
                                Create PO
                            </Button>
                        )}
                    </Space>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card className="rounded-xl shadow-sm border-gray-100">
                        <div className="text-gray-500 text-sm font-normal">Total POs</div>
                        <div className="text-xl font-medium text-blue-600">{purchaseOrders.length}</div>
                    </Card>
                    <Card className="rounded-xl shadow-sm border-gray-100">
                        <div className="text-gray-500 text-sm font-normal">Pending</div>
                        <div className="text-xl font-medium text-red-600">{pendingCount}</div>
                    </Card>
                    <Card className="rounded-xl shadow-sm border-gray-100">
                        <div className="text-gray-500 text-sm font-normal">Approved</div>
                        <div className="text-xl font-medium text-green-600">{approvedCount}</div>
                    </Card>
                    <Card className="rounded-xl shadow-sm border-gray-100">
                        <div className="text-gray-500 text-sm font-normal">Received</div>
                        <div className="text-xl font-medium text-red-600">{receivedCount}</div>
                    </Card>
                </div>

                <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <Tabs
                        activeKey={activeTab}
                        onChange={setActiveTab}
                        className="[&_.ant-tabs-nav]:mb-4"
                        items={[
                            { key: 'all', label: `All Orders (${purchaseOrders.length})` },
                            { key: 'Pending', label: `Pending (${pendingCount})` },
                            { key: 'Approved', label: `Approved (${approvedCount})` },
                            { key: 'Received', label: `Received (${receivedCount})` },
                        ]}
                    />
                    <div className="flex flex-wrap items-center gap-3 mb-4 px-1">
                        <Search placeholder="Search POs..." value={searchText} onChange={(e) => setSearchText(e.target.value)} className="max-w-xs rounded-lg" prefix={<SearchOutlined />} allowClear />
                        <Select placeholder="Supplier" allowClear value={supplierFilter} onChange={setSupplierFilter} className="w-48 rounded-lg" options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
                        <Button icon={<FilterOutlined />} className="rounded-lg">More Filters</Button>
                        <Button icon={<ReloadOutlined />} onClick={fetchPurchaseOrders} loading={loading} className="rounded-lg">Refresh</Button>
                    </div>
                    <Table
                        columns={columns}
                        dataSource={filteredPOs}
                        rowKey="id"
                        loading={loading}
                        pagination={{
                            current: currentPage,
                            defaultPageSize: pageSize,
                            total: filteredPOs.length,
                            showSizeChanger: true,
                            pageSizeOptions: ['10', '20', '50', '100'],
                            showTotal: (t) => `Total ${t} orders`,
                            onChange: (page, size) => {
                                if (size != null && Number(size) !== pageSize) {
                                    setPageSize(Number(size));
                                    setCurrentPage(1);
                                    return;
                                }
                                setCurrentPage(Number(page) || 1);
                            },
                            onShowSizeChange: (_p, size) => {
                                setPageSize(size);
                                setCurrentPage(1);
                            },
                        }}
                        className="compact-product-table [&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:text-[12px] [&_.ant-table-thead_th]:py-2 [&_.ant-table-tbody_td]:text-[12px] [&_.ant-table-tbody_td]:py-2"
                        scroll={{ x: 900 }}
                    />
                </Card>

                {/* Detail Drawer */}
                <Drawer
                    title={null}
                    width={620}
                    open={detailDrawerOpen}
                    onClose={() => setDetailDrawerOpen(false)}
                    className="rounded-l-2xl"
                    styles={{ body: { padding: 0, background: '#f8fafc' }, header: { display: 'none' } }}
                >
                    {selectedPO && (() => {
                        const totalValue = (selectedPO.items || []).reduce((acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
                        const totalCases = (selectedPO.items || []).reduce((acc, i) => acc + (Number(i.supplierQuantity) || Math.round((Number(i.quantity) || 0) / (Number(i.packSize) || 1))), 0);
                        const totalUnits = (selectedPO.items || []).reduce((acc, i) => acc + (Number(i.quantity) || 0), 0);
                        const statusColorMap = { PENDING: '#f59e0b', DRAFT: '#f59e0b', APPROVED: '#10b981', RECEIVED: '#10b981', COMPLETED: '#10b981' };
                        const statusBg = { PENDING: '#fffbeb', DRAFT: '#fffbeb', APPROVED: '#ecfdf5', RECEIVED: '#ecfdf5', COMPLETED: '#ecfdf5' };
                        const sc = statusColorMap[(selectedPO.status || '').toUpperCase()] || '#6b7280';
                        const sb = statusBg[(selectedPO.status || '').toUpperCase()] || '#f3f4f6';
                        return (
                            <div className="flex flex-col h-full">
                                {/* ── Header Banner ── */}
                                <div style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)' }} className="px-6 pt-6 pb-8 text-white relative">
                                    <button
                                        onClick={() => setDetailDrawerOpen(false)}
                                        className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white transition-colors border-0 cursor-pointer"
                                    >✕</button>
                                    <div className="text-xs font-bold uppercase tracking-widest text-blue-200 mb-1">Purchase Order</div>
                                    <div className="text-3xl font-black tracking-tight mb-2">{selectedPO.poNumber}</div>
                                    <div className="flex items-center gap-3 flex-wrap">
                                        <span
                                            style={{ background: sb, color: sc, border: `1px solid ${sc}33` }}
                                            className="text-[11px] font-bold uppercase px-3 py-0.5 rounded-full"
                                        >{selectedPO.status}</span>
                                        <span className="text-blue-200 text-xs">Ordered {formatDate(selectedPO.orderDate)}</span>
                                        {selectedPO.expectedDelivery && (
                                            <span className="text-blue-200 text-xs">· Expected {formatDate(selectedPO.expectedDelivery)}</span>
                                        )}
                                    </div>
                                    {/* Summary chips */}
                                    <div className="flex gap-3 mt-4 flex-wrap">
                                        <div className="bg-white/15 rounded-xl px-4 py-2 text-center min-w-[80px]">
                                            <div className="text-xl font-black">{(selectedPO.items || []).length}</div>
                                            <div className="text-[10px] text-blue-200 uppercase font-bold">SKUs</div>
                                        </div>
                                        <div className="bg-white/15 rounded-xl px-4 py-2 text-center min-w-[80px]">
                                            <div className="text-xl font-black">{totalCases}</div>
                                            <div className="text-[10px] text-blue-200 uppercase font-bold">Cases</div>
                                        </div>
                                        <div className="bg-white/15 rounded-xl px-4 py-2 text-center min-w-[80px]">
                                            <div className="text-xl font-black">{totalUnits}</div>
                                            <div className="text-[10px] text-blue-200 uppercase font-bold">Units</div>
                                        </div>
                                        <div className="bg-white/15 rounded-xl px-4 py-2 text-center min-w-[100px]">
                                            <div className="text-xl font-black">{formatCurrency(totalValue)}</div>
                                            <div className="text-[10px] text-blue-200 uppercase font-bold">Total</div>
                                        </div>
                                    </div>
                                </div>

                                {/* ── Info Grid ── */}
                                <div className="px-5 -mt-3 mb-1 relative z-10">
                                    <div className="bg-white rounded-2xl shadow-md border border-gray-100 grid grid-cols-2 divide-x divide-y divide-gray-50">
                                        <div className="p-4">
                                            <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Supplier</div>
                                            <div className="font-bold text-gray-900 text-sm truncate">{selectedPO.supplier}</div>
                                        </div>
                                        <div className="p-4">
                                            <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Client</div>
                                            <div className="font-bold text-gray-900 text-sm truncate">{selectedPO.client || '—'}</div>
                                        </div>
                                        {selectedPO.notes && (
                                            <div className="p-4 col-span-2">
                                                <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Notes</div>
                                                <div className="text-xs text-gray-600 italic">{selectedPO.notes}</div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* ── Line Items ── */}
                                <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
                                    <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2 px-1">Line Items</div>
                                    {[...(selectedPO.items || [])].sort((a, b) => String(a.productSku || '').localeCompare(String(b.productSku || ''))).map((item, idx) => {
                                        const cases = item.supplierQuantity || Math.round((Number(item.quantity) || 0) / (Number(item.packSize) || 1));
                                        const units = Number(item.quantity) || 0;
                                        const ps = Number(item.packSize) || 1;
                                        const unitP = Number(item.unitPrice) || 0;
                                        const caseP = unitP * ps;
                                        const lineTotal = units * unitP;
                                        return (
                                            <div key={item.id || idx} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                                                {/* item header */}
                                                <div className="flex justify-between items-start px-4 pt-4 pb-2">
                                                    <div className="flex-1 min-w-0 mr-3">
                                                        <div className="font-bold text-gray-900 text-sm leading-tight truncate">
                                                            {item.productName || item.productSku || `Product #${item.productId}`}
                                                        </div>
                                                        <div className="text-[11px] text-gray-400 font-mono mt-0.5">SKU: {item.productSku || '—'}</div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <div className="text-base font-black text-blue-600">{formatCurrency(lineTotal)}</div>
                                                        <div className="text-[10px] text-gray-400">line total</div>
                                                    </div>
                                                </div>
                                                {/* quantity breakdown */}
                                                <div className="grid grid-cols-3 divide-x divide-gray-50 border-t border-gray-50 mx-0">
                                                    <div className="px-4 py-3 bg-indigo-50/50">
                                                        <div className="text-[10px] font-bold uppercase text-indigo-400 mb-1">Ordered Cases</div>
                                                        <div className="text-lg font-black text-indigo-700">{cases}</div>
                                                        <div className="text-[10px] text-indigo-400">× {ps} per case</div>
                                                    </div>
                                                    <div className="px-4 py-3 bg-emerald-50/50">
                                                        <div className="text-[10px] font-bold uppercase text-emerald-500 mb-1">Total Units</div>
                                                        <div className="text-lg font-black text-emerald-700">{units}</div>
                                                        <div className="text-[10px] text-emerald-400">singles (internal)</div>
                                                    </div>
                                                    <div className="px-4 py-3 bg-gray-50/50">
                                                        <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Case Price</div>
                                                        <div className="text-lg font-black text-gray-700">{formatCurrency(caseP)}</div>
                                                        <div className="text-[10px] text-gray-400">{formatCurrency(unitP)} / unit</div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* ── Sticky Footer ── */}
                                <div className="px-5 py-4 border-t border-gray-100 bg-white">
                                    <div className="flex justify-between items-center">
                                        <div>
                                            <div className="text-xs text-gray-400 font-medium">Grand Total</div>
                                            <div className="text-[10px] text-gray-300">{totalCases} cases · {totalUnits} units</div>
                                        </div>
                                        <div className="text-2xl font-black text-slate-900">{formatCurrency(totalValue)}</div>
                                    </div>
                                    <div className="flex gap-2 mt-3">
                                        <Button
                                            block
                                            icon={<PrinterOutlined />}
                                            onClick={() => { setPrintPO(selectedPO); }}
                                            className="rounded-xl h-10"
                                        >Print</Button>
                                        <Button
                                            block
                                            icon={<PictureOutlined />}
                                            className="rounded-xl h-10 border-blue-200 text-blue-600"
                                            loading={pdfLoadingId === selectedPO.id}
                                            disabled={pdfLoadingId != null}
                                            onClick={async () => {
                                                try {
                                                    setPdfLoadingId(selectedPO.id);
                                                    message.loading({ content: 'Preparing PDF...', key: 'pdf_gen_drawer' });
                                                    const pdfUrl = `${API_BASE_URL.replace(/\/$/, '')}/api/purchase-orders/${selectedPO.id}/pdf`;
                                                    const filename = `${selectedPO.poNumber || `PO-${selectedPO.id}`}.pdf`;
                                                    await downloadFile(pdfUrl, filename, token);
                                                    message.success({ content: 'PDF Downloaded', key: 'pdf_gen_drawer' });
                                                } catch (err) {
                                                    message.error({ content: `PDF failed: ${err.message}`, key: 'pdf_gen_drawer' });
                                                } finally {
                                                    setPdfLoadingId(null);
                                                }
                                            }}
                                        >PDF</Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </Drawer>

                {/* Branding Modal */}
                <Modal
                    title="Purchase Order PDF Branding"
                    open={brandingModalOpen}
                    onCancel={() => setBrandingModalOpen(false)}
                    footer={[
                        <Button key="close" onClick={() => setBrandingModalOpen(false)}>Close</Button>
                    ]}
                    className="rounded-xl"
                >
                    <div className="space-y-4 pt-2">
                        <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
                            <p className="text-sm text-blue-800 mb-0">
                                Upload a professional header image (1475x350px) to appear on all generated Purchase Order PDFs.
                            </p>
                        </div>

                        <div className="flex flex-col items-center gap-4 py-4">
                            <Upload
                                accept="image/*"
                                showUploadList={false}
                                customRequest={handleLogoUpload}
                            >
                                <Button
                                    type="primary"
                                    icon={<UploadOutlined />}
                                    loading={uploading}
                                    size="large"
                                    className="h-12 px-8 rounded-xl bg-blue-600"
                                >
                                    Upload New Header
                                </Button>
                            </Upload>

                            {headerImageUrl ? (
                                <div className="w-full space-y-2">
                                    <div className="text-xs font-bold text-gray-400 uppercase text-center">Current Header Preview</div>
                                    <div className="border rounded-lg overflow-hidden bg-white shadow-sm">
                                        <img src={headerImageUrl} alt="Header Preview" className="w-full h-auto" />
                                    </div>
                                    <Button type="link" danger block onClick={() => {
                                        apiRequest('/api/company/profile', {
                                            method: 'PUT',
                                            body: JSON.stringify({ header_image_url: null })
                                        }, token).then(() => {
                                            setHeaderImageUrl('');
                                            message.success('Header removed');
                                        });
                                    }}>Remove Header</Button>
                                </div>
                            ) : (
                                <div className="py-8 text-center text-gray-400 italic">
                                    No header uploaded yet.
                                </div>
                            )}
                        </div>
                    </div>
                </Modal>
            </div>
        </MainLayout>
    );
}
