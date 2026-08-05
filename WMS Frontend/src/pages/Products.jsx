import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Tag, Space, Card, message, Popconfirm, InputNumber } from 'antd';
import {
    PlusOutlined,
    SearchOutlined,
    EditOutlined,
    DeleteOutlined,
    EyeOutlined,
    ReloadOutlined,
    UploadOutlined,
    ShoppingOutlined,
    FireOutlined,
    DeploymentUnitOutlined,
    SettingOutlined,
    PictureOutlined,
    ArrowUpOutlined,
    ArrowDownOutlined
} from '@ant-design/icons';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { MainLayout } from '../components/layout/MainLayout';
import { apiRequest, API_BASE_URL, apiUrl } from '../api/client';
import { formatCurrency, formatQuantity, getStatusColor } from '../utils';
import { Popover, Checkbox, Divider, Image, Dropdown, Modal } from 'antd';
import { DownOutlined } from '@ant-design/icons';
function isTruthyYes(v) {
    if (v === true) return true;
    if (!v) return false;
    const s = String(v).toUpperCase().trim();
    return s === 'YES' || s === 'TRUE' || s === '1' || s === 'Y' || s === 'ON';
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

export default function Products() {
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [exportLoading, setExportLoading] = useState(false);
    const [categoryFilter, setCategoryFilter] = useState(undefined);
    const [statusFilter, setStatusFilter] = useState(undefined);
    const [showDiscontinued, setShowDiscontinued] = useState(false);
    const [clients, setClients] = useState([]);
    const [clientFilter, setClientFilter] = useState(undefined);
    const [selectedRowKeys, setSelectedRowKeys] = useState([]);
    const [pagination, setPagination] = useState(() => {
        const saved = Number(localStorage.getItem('products_page_size') || 50);
        const pageSize = [10, 20, 50, 100].includes(saved) ? saved : 50;
        return { current: 1, pageSize };
    });

    // --- Column Customization State ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('products_visible_cols');
        return saved ? JSON.parse(saved) : ['image', 'sku', 'name', 'category', 'client', 'barcode', 'price', 'costPrice', 'stock', 'status'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('products_col_widths');
        return saved ? JSON.parse(saved) : {
            image: 80, sku: 130, name: 450, category: 120, client: 120, barcode: 130,
            price: 100, costPrice: 120, stock: 100, status: 100, actions: 140
        };
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('products_column_order');
        return saved ? JSON.parse(saved) : ['image', 'sku', 'name', 'category', 'client', 'barcode', 'price', 'costPrice', 'stock', 'status'];
    });

    useEffect(() => {
        localStorage.setItem('products_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('products_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('products_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);
    // ----------------------------------

    const fetchProducts = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const res = await apiRequest('/api/inventory/products', { method: 'GET' }, token);
            const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
            list.sort((a, b) => String(a.sku || '').localeCompare(String(b.sku || '')));
            setProducts(list);
        } catch (err) {
            message.error(err?.message || err?.data?.message || 'Failed to load products');
            setProducts([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const handleDelete = async (id) => {
        if (!token) return;
        try {
            await apiRequest(`/api/inventory/products/${id}`, { method: 'DELETE' }, token);
            message.success('Product deleted');
            fetchProducts();
        } catch (err) {
            const msg = err?.data?.message || err?.message || 'Failed to delete product';
            if (msg === 'Product is in service.') {
                message.warning(msg);
            } else {
                message.error(msg);
            }
        }
    };

    const handleBulkAction = async (action) => {
        if (!token || selectedRowKeys.length === 0) return;
        try {
            await apiRequest('/api/inventory/products/bulk-action', {
                method: 'POST',
                body: JSON.stringify({ action, productIds: selectedRowKeys })
            }, token);
            message.success(`Bulk action "${action}" completed successfully`);
            setSelectedRowKeys([]);
            fetchProducts();
        } catch (err) {
            const msg = err?.data?.message || err?.message || `Failed to perform bulk action "${action}"`;
            if (msg === 'Product is in service.') {
                message.warning(msg);
            } else {
                message.error(msg);
            }
        }
    };

    const fetchCategories = useCallback(async () => {
        if (!token) return;
        try {
            const data = await apiRequest('/api/inventory/categories', { method: 'GET' }, token);
            setCategories(Array.isArray(data.data) ? data.data : data.data || []);
        } catch (_) {
            setCategories([]);
        }
    }, [token]);

    const fetchClients = useCallback(async () => {
        if (!token) return;
        try {
            const res = await apiRequest('/api/orders/customers', { method: 'GET' }, token);
            setClients(Array.isArray(res?.data) ? res.data : []);
        } catch (_) {
            setClients([]);
        }
    }, [token]);

    useEffect(() => {
        fetchProducts();
        fetchCategories();
        fetchClients();
    }, [fetchProducts, fetchCategories, fetchClients]);

    const handleExport = async () => {
        if (!token) return;
        setExportLoading(true);
        try {
            const url = apiUrl('/api/inventory/products/export');
            const res = await fetch(url, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Export failed');
            const blob = await res.blob();
            const dlUrl = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = dlUrl;
            a.download = `products-export-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            window.URL.revokeObjectURL(dlUrl);
            message.success('Products exported successfully');
        } catch (err) {
            message.error(err.message || 'Failed to export products');
        } finally {
            setExportLoading(false);
        }
    };

    const filteredProducts = products.filter((p) => {
        const matchSearch = !searchText || (p.name && p.name.toLowerCase().includes(searchText.toLowerCase())) || (p.sku && String(p.sku).toLowerCase().includes(searchText.toLowerCase())) || (p.barcode && String(p.barcode).toLowerCase().includes(searchText.toLowerCase()));
        const matchCategory = categoryFilter == null || p.categoryId === categoryFilter;
        const matchClient = clientFilter == null || p.clientId === clientFilter;
        const matchStatus = statusFilter == null || (p.status || 'ACTIVE') === statusFilter;
        const matchDiscontinued = showDiscontinued || !p.isDiscontinued;
        return matchSearch && matchCategory && matchClient && matchStatus && matchDiscontinued;
    });
    useEffect(() => {
        setPagination((prev) => ({ ...prev, current: 1 }));
    }, [searchText, categoryFilter, clientFilter, statusFilter]);

    const getCategoryName = (categoryId) => {
        if (categoryId == null) return '—';
        const c = categories.find((x) => x.id === categoryId);
        return c ? c.name : '—';
    };

    const rowSelection = {
        selectedRowKeys,
        onChange: setSelectedRowKeys,
    };

    const allColumnDefs = [
        {
            title: 'Image',
            dataIndex: 'images',
            key: 'image',
            width: columnWidths.image,
            align: 'center',
            render: (v) => {
                let firstImg = null;
                if (Array.isArray(v) && v.length > 0) {
                    const raw = v[0];
                    firstImg = (raw && typeof raw === 'object') ? raw.url : raw;
                } else if (typeof v === 'string' && v.trim()) {
                    if (v.startsWith('[') || v.startsWith('{')) {
                        try {
                            const parsed = JSON.parse(v);
                            const raw = Array.isArray(parsed) ? parsed[0] : parsed;
                            firstImg = (raw && typeof raw === 'object') ? raw.url : raw;
                        } catch (_) {
                            firstImg = v;
                        }
                    } else {
                        firstImg = v;
                    }
                }
                return (
                    <div className="flex justify-center items-center h-8 w-8 bg-gray-50 rounded border border-gray-100 overflow-hidden">
                        {firstImg ? <Image src={firstImg} width={32} height={32} className="object-cover" fallback="https://placehold.co/100x100?text=No+Img" /> : <PictureOutlined className="text-gray-300" />}
                    </div>
                );
            }
        },
        { title: 'SKU', dataIndex: 'sku', key: 'sku', width: columnWidths.sku, fixed: 'left', sorter: (a, b) => String(a.sku || '').localeCompare(String(b.sku || '')), defaultSortOrder: 'ascend', render: (v, r) => <Link to={`/products/${r.id}`} className="text-blue-600 hover:underline font-medium">{v || '—'}</Link> },
        {
            title: 'Product Name',
            dataIndex: 'name',
            key: 'name',
            width: columnWidths.name,
            ellipsis: true,
            sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
            render: (v, r) => (
                <div className="flex flex-col">
                    <Link to={`/products/${r.id}`} className="text-blue-600 hover:underline font-medium">{v || '—'}</Link>
                    <Space size={4} className="mt-0.5">
                        {isTruthyYes(r.heatSensitive) && <Tag color="error" icon={<FireOutlined />} className="text-[10px] px-1 line-height-1">Heat</Tag>}
                        {isTruthyYes(r.requireBatchTracking) && <Tag color="warning" icon={<DeploymentUnitOutlined />} className="text-[10px] px-1">Batch</Tag>}
                    </Space>
                </div>
            )
        },
        { title: 'Category', key: 'category', width: columnWidths.category, sorter: (a, b) => getCategoryName(a.categoryId).localeCompare(getCategoryName(b.categoryId)), render: (_, r) => getCategoryName(r.categoryId) },
        { title: 'Client', key: 'client', width: columnWidths.client, sorter: (a, b) => String(a.Client?.name || '').localeCompare(String(b.Client?.name || '')), render: (_, r) => r.Client?.name ? <Tag color="blue" className="font-semibold text-[10px] px-2 py-0.5 rounded-md border border-blue-100">{r.Client.name}</Tag> : '—' },
        { title: 'Barcode', dataIndex: 'barcode', key: 'barcode', width: columnWidths.barcode, sorter: (a, b) => String(a.barcode || '').localeCompare(String(b.barcode || '')), render: (v) => <span className="font-mono text-xs text-gray-600">{v || '—'}</span> },
        { title: 'Price (£)', dataIndex: 'price', key: 'price', width: columnWidths.price, align: 'right', sorter: (a, b) => (Number(a.price) || 0) - (Number(b.price) || 0), render: (v) => <span className="font-medium text-slate-700">{formatCurrency(v)}</span> },
        { title: 'Unit Cost (£)', dataIndex: 'costPrice', key: 'costPrice', width: columnWidths.costPrice, align: 'right', sorter: (a, b) => (Number(a.costPrice) || 0) - (Number(b.costPrice) || 0), render: (v) => <span className="text-gray-500 font-medium">{formatCurrency(v)}</span> },
        {
            title: 'Stock', key: 'stock', width: columnWidths.stock, align: 'right', sorter: (a, b) => {
                const getStock = (r) => (r.ProductStocks || r.inventory || [])?.reduce((s, i) => s + (Number(i.quantity) || 0), 0) || 0;
                return getStock(a) - getStock(b);
            }, render: (_, r) => <span className="inline-flex items-center gap-1 font-bold"><ShoppingOutlined className="text-slate-400 text-xs" />{formatQuantity((r.ProductStocks || r.inventory || [])?.reduce((s, i) => s + (Number(i.quantity) || 0), 0) || 0)}</span>
        },
        { title: 'Status', dataIndex: 'status', key: 'status', width: columnWidths.status, sorter: (a, b) => String(a.status || 'ACTIVE').localeCompare(String(b.status || 'ACTIVE')), render: (s) => <Tag color={getStatusColor(s)}>{s || 'ACTIVE'}</Tag> },
        {
            title: 'Actions',
            key: 'actions',
            width: columnWidths.actions,
            fixed: 'right',
            render: (_, r) => (
                <Space size="small">
                    <Button type="link" size="small" icon={<EyeOutlined />} onClick={(e) => { e.stopPropagation(); navigate(`/products/${r.id}`); }} className="p-0 h-auto">View</Button>
                    <Button type="link" size="small" icon={<EditOutlined />} onClick={(e) => { e.stopPropagation(); navigate(`/products/${r.id}/edit`); }} className="p-0 h-auto">Edit</Button>
                    <Popconfirm title="Delete this product?" description="This cannot be undone." onConfirm={() => handleDelete(r.id)} okText="Delete" okButtonProps={{ danger: true }} cancelText="Cancel">
                        <Button type="link" size="small" danger icon={<DeleteOutlined />} className="p-0 h-auto">Delete</Button>
                    </Popconfirm>
                </Space>
            )
        }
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
                    })
                };
            })
            .filter(Boolean)
            .filter(c => visibleColumns.includes(c.key)),
        allColumnDefs.find(c => c.key === 'actions')
    ].filter(Boolean);

    const columnLabels = {
        image: 'Image',
        sku: 'SKU',
        name: 'Product Name',
        category: 'Category',
        client: 'Client',
        barcode: 'Barcode',
        price: 'Price',
        costPrice: 'Unit Cost',
        stock: 'Stock',
        status: 'Status'
    };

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

    const handleResize = (key) => (width) => {
        setColumnWidths((prev) => {
            const next = { ...prev, [key]: width };
            localStorage.setItem('products_col_widths', JSON.stringify(next));
            return next;
        });
    };

    const handleReorderColumns = (dragKey, dropKey) => {
        const nextOrder = [...columnOrder];
        const dragIdx = nextOrder.indexOf(dragKey);
        const dropIdx = nextOrder.indexOf(dropKey);

        if (dragIdx > -1 && dropIdx > -1) {
            nextOrder.splice(dragIdx, 1);
            nextOrder.splice(dropIdx, 0, dragKey);
            setColumnOrder(nextOrder);
            localStorage.setItem('products_column_order', JSON.stringify(nextOrder));
            message.success('Columns reordered successfully');
        }
    };

    const handleReset = () => {
        localStorage.removeItem('products_visible_cols');
        localStorage.removeItem('products_col_widths');
        localStorage.removeItem('products_column_order');
        window.location.reload();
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
                            const label = columnLabels[key] || key;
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

    const activeCount = products.filter((x) => (x.status || 'ACTIVE') === 'ACTIVE').length;
    const inactiveCount = products.length - activeCount;

    const components = {
        header: {
            cell: ResizableHeaderCell,
        },
    };

    return (
        <MainLayout>
            <div className="max-w-full px-4 mx-auto space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                    <div>
                        <h1 className="text-2xl font-medium text-blue-600">Products</h1>
                        <p className="text-gray-500 text-sm mt-0.5">
                            Total Products: {products.length} | Active: {activeCount} | Inactive: {inactiveCount} | Manage your product catalog
                        </p>
                    </div>
                    <Space size="middle" className="flex-shrink-0 flex-wrap">
                        <Popover content={settingsContent} trigger="click" placement="bottomRight">
                            <Button icon={<SettingOutlined />} className="h-10 rounded-lg">Columns</Button>
                        </Popover>
                        <Button icon={<ReloadOutlined />} onClick={fetchProducts} className="h-10 rounded-lg">Refresh</Button>
                        <Button
                            icon={<UploadOutlined />}
                            loading={exportLoading}
                            onClick={handleExport}
                            className="h-10 rounded-lg"
                        >
                            Export
                        </Button>
                        <Button icon={<UploadOutlined />} onClick={() => navigate('/products/import-export')} className="h-10 rounded-lg">Import</Button>
                        <Link to="/products/add">
                            <Button type="primary" icon={<PlusOutlined />} size="large" className="h-10 px-5 rounded-lg font-semibold bg-blue-600 border-blue-600 hover:bg-blue-700">
                                Add Product
                            </Button>
                        </Link>
                    </Space>
                </div>

                <Card className="rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="">
                        <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                            <div className="flex gap-2 flex-1 max-w-md">
                                <Input
                                    placeholder="Search by name, SKU, or barcode"
                                    value={searchText}
                                    onChange={(e) => setSearchText(e.target.value)}
                                    onPressEnter={() => { }}
                                    allowClear
                                    className="rounded-lg h-10 flex-1"
                                />
                                <Button type="primary" icon={<SearchOutlined />} className="h-10 rounded-lg bg-blue-600 border-blue-600">Search</Button>
                            </div>
                            <Select
                                placeholder="Filter by client"
                                allowClear
                                value={clientFilter}
                                onChange={setClientFilter}
                                className="min-w-[180px] rounded-lg h-10"
                                options={clients.map((c) => ({ value: c.id, label: c.name }))}
                            />
                            <Select
                                placeholder="Filter by category"
                                allowClear
                                value={categoryFilter}
                                onChange={setCategoryFilter}
                                className="min-w-[180px] rounded-lg h-10"
                                options={categories.map((c) => ({ value: c.id, label: c.name }))}
                            />
                            <Select
                                placeholder="Filter by status"
                                allowClear
                                value={statusFilter}
                                onChange={setStatusFilter}
                                className="min-w-[160px] rounded-lg h-10"
                                options={[
                                    { value: 'ACTIVE', label: 'Active' },
                                    { value: 'INACTIVE', label: 'Inactive' },
                                ]}
                            />
                            <Checkbox 
                                checked={showDiscontinued} 
                                onChange={(e) => setShowDiscontinued(e.target.checked)}
                                className="flex items-center text-xs font-semibold text-gray-500 h-10"
                            >
                                Show Discontinued
                            </Checkbox>
                            {selectedRowKeys.length > 0 && (
                                <Dropdown
                                    menu={{
                                        items: [
                                            { key: 'Mark Discontinued', label: 'Mark Discontinued' },
                                            { type: 'divider' },
                                            { key: 'DELETE', label: 'Delete', danger: true },
                                        ],
                                        onClick: ({ key }) => {
                                            if (key === 'DELETE') {
                                                Modal.confirm({
                                                    title: 'Are you sure you want to delete the selected products?',
                                                    content: 'This action cannot be undone.',
                                                    okText: 'Yes, Delete',
                                                    okType: 'danger',
                                                    cancelText: 'Cancel',
                                                    onOk: () => handleBulkAction(key)
                                                });
                                            } else {
                                                handleBulkAction(key);
                                            }
                                        }
                                    }}
                                    trigger={['click']}
                                >
                                    <Button type="primary" className="h-10 rounded-lg ml-auto bg-slate-700 border-slate-700 hover:bg-slate-600">
                                        Bulk Actions ({selectedRowKeys.length}) <DownOutlined />
                                    </Button>
                                </Dropdown>
                            )}
                        </div>

                        <Table
                            size="small"
                            rowSelection={rowSelection}
                            components={components}
                            columns={columns}
                            dataSource={filteredProducts}
                            rowKey="id"
                            loading={loading}
                            pagination={{ ...pagination, showSizeChanger: true, showTotal: (t) => `Total ${t} products`, pageSizeOptions: ['10', '20', '50', '100'] }}
                            onChange={(nextPagination) => {
                                const nextPageSize = nextPagination?.pageSize || pagination.pageSize;
                                setPagination({
                                    current: nextPageSize !== pagination.pageSize ? 1 : (nextPagination?.current || 1),
                                    pageSize: nextPageSize,
                                });
                                localStorage.setItem('products_page_size', String(nextPageSize));
                            }}
                            className="compact-product-table [&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:text-[12px] [&_.ant-table-thead_th]:py-2 [&_.ant-table-thead_th]:whitespace-nowrap [&_.ant-table-tbody_td]:text-[12px] [&_.ant-table-tbody_td]:py-2"
                            scroll={{ x: 1200 }}
                        />
                    </div>
                </Card>
            </div>
        </MainLayout>
    );
}
