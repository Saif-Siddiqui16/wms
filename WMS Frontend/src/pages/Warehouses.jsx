import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Tag, Space, Card, Form, Drawer, Modal, InputNumber, message, Tabs, Badge, Empty, Popover, Checkbox, Divider } from 'antd';
import { PlusOutlined, SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined, HomeOutlined, EnvironmentOutlined, PhoneOutlined, InboxOutlined, ReloadOutlined, DatabaseOutlined, CheckCircleOutlined, HistoryOutlined, BoxPlotOutlined, WarningOutlined, SettingOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { MainLayout } from '../components/layout/MainLayout';
import { apiRequest } from '../api/client';

const { Search } = Input;
const { Option } = Select;

const WAREHOUSE_TYPE_LABELS = { MAIN: 'Main', PREP: 'Prep', STANDARD: 'Standard', COLD: 'Cold Storage', FROZEN: 'Frozen', HAZMAT: 'Hazmat', BONDED: 'Bonded' };

export default function Warehouses() {
    const navigate = useNavigate();
    const { token, user } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [warehouses, setWarehouses] = useState([]);
    const [companies, setCompanies] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [modalOpen, setModalOpen] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [viewMode, setViewMode] = useState(false);
    const [selectedWarehouse, setSelectedWarehouse] = useState(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const [activeTab, setActiveTab] = useState('1');
    const [warehouseInventory, setWarehouseInventory] = useState([]);
    const [inventoryLogs, setInventoryLogs] = useState([]);
    const [inventoryLoading, setInventoryLoading] = useState(false);
    const [invSearchText, setInvSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const isSuperAdmin = user?.role === 'super_admin';

    // --- Column Customization State ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('warehouses_visible_cols');
        return saved ? JSON.parse(saved) : ['code', 'name', 'warehouseType', 'status', 'address', 'phone', 'capacity'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('warehouses_col_widths');
        return saved ? JSON.parse(saved) : {
            code: 120, name: 220, warehouseType: 100, status: 100, address: 250, phone: 140, capacity: 100, act: 140
        };
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('warehouses_column_order');
        return saved ? JSON.parse(saved) : ['code', 'name', 'warehouseType', 'status', 'address', 'phone', 'capacity'];
    });

    useEffect(() => {
        localStorage.setItem('warehouses_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('warehouses_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('warehouses_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);

    const handleWarehousesReset = () => {
        localStorage.removeItem('warehouses_visible_cols');
        localStorage.removeItem('warehouses_col_widths');
        localStorage.removeItem('warehouses_column_order');
        window.location.reload();
    };

    const moveWarehousesColumn = (index, direction) => {
        const nextOrder = [...columnOrder];
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < nextOrder.length) {
            const temp = nextOrder[index];
            nextOrder[index] = nextOrder[targetIndex];
            nextOrder[targetIndex] = temp;
            setColumnOrder(nextOrder);
        }
    };

    const warehouseLabels = {
        code: 'Warehouse Code',
        name: 'Warehouse Name',
        warehouseType: 'Type',
        status: 'Status',
        address: 'Address',
        phone: 'Phone',
        capacity: 'Capacity'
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
                        <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleWarehousesReset}>Reset Defaults</Button>
                    </div>
                    <div className="space-y-2">
                        {columnOrder.map((key, idx) => {
                            const label = warehouseLabels[key] || key;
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
                                            onClick={() => moveWarehousesColumn(idx, -1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowDownOutlined className="text-[10px]" />}
                                            disabled={idx === columnOrder.length - 1}
                                            onClick={() => moveWarehousesColumn(idx, 1)}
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

    const fetchWarehouses = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const data = await apiRequest('/api/warehouses', { method: 'GET' }, token);
            setWarehouses(Array.isArray(data.data) ? data.data : data.data || []);
        } catch (err) {
            message.error(err.message || 'Failed to load warehouses');
            setWarehouses([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const fetchCompanies = useCallback(async () => {
        if (!token || !isSuperAdmin) return;
        try {
            const data = await apiRequest('/api/superadmin/companies', { method: 'GET' }, token);
            setCompanies(Array.isArray(data?.data) ? data.data : []);
        } catch { setCompanies([]); }
    }, [token, isSuperAdmin]);

    useEffect(() => {
        fetchWarehouses();
        if (isSuperAdmin) fetchCompanies();
    }, [fetchWarehouses, isSuperAdmin, fetchCompanies]);

    const fetchWarehouseInventory = async (warehouseId) => {
        if (!token || !warehouseId) return;
        try {
            setInventoryLoading(true);
            // Updated to use the new JSON-based API as requested
            const data = await apiRequest(`/api/warehouses/${warehouseId}/products`, { method: 'GET' }, token);
            setWarehouseInventory(Array.isArray(data.data) ? data.data : []);
            
            try {
                const logsData = await apiRequest(`/api/inventory/logs?warehouse_id=${warehouseId}`, { method: 'GET' }, token);
                setInventoryLogs(Array.isArray(logsData.data) ? logsData.data : []);
            } catch (e) {
                setInventoryLogs([]);
            }
        } catch (err) {
            message.error('Failed to load products');
        } finally {
            setInventoryLoading(false);
        }
    };

    useEffect(() => {
        if (viewMode && selectedWarehouse) {
            fetchWarehouseInventory(selectedWarehouse.id);
        }
    }, [viewMode, selectedWarehouse]);

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            const payload = { code: values.code, name: values.name, warehouseType: values.warehouseType, status: values.status, phone: values.phone, address: values.address, capacity: values.capacity };
            if (isSuperAdmin && !editMode) payload.companyId = values.companyId;
            if (editMode && selectedWarehouse) {
                await apiRequest(`/api/warehouses/${selectedWarehouse.id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
                message.success('Warehouse updated');
            } else {
                await apiRequest('/api/warehouses', { method: 'POST', body: JSON.stringify(payload) }, token);
                message.success('Warehouse created');
            }
            setModalOpen(false);
            form.resetFields();
            fetchWarehouses();
        } catch (err) {
            message.error(err.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/warehouses/${id}`, { method: 'DELETE' }, token);
            message.success('Warehouse deleted');
            fetchWarehouses();
        } catch (err) {
            message.error(err.message || 'Failed to delete');
        }
    };

    const mainCount = warehouses.filter(w => (w.warehouseType || '').toUpperCase() === 'MAIN').length;
    const prepCount = warehouses.filter(w => (w.warehouseType || '').toUpperCase() === 'PREP').length;

    const allColumnDefs = [
        { title: 'Warehouse Code', dataIndex: 'code', key: 'code', width: columnWidths.code, sorter: (a, b) => String(a.code || '').localeCompare(String(b.code || '')), render: (v) => <span className="font-medium text-blue-600">{v || '—'}</span> },
        { title: 'Warehouse Name', dataIndex: 'name', key: 'name', width: columnWidths.name, sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')), render: (v) => <span className="flex items-center gap-2"><HomeOutlined className="text-gray-400" />{v || '—'}</span> },
        { title: 'Type', dataIndex: 'warehouseType', key: 'warehouseType', width: columnWidths.warehouseType, sorter: (a, b) => String(a.warehouseType || '').localeCompare(String(b.warehouseType || '')), render: (v) => v ? <Tag color={(v || '').toUpperCase() === 'MAIN' ? 'blue' : (v || '').toUpperCase() === 'PREP' ? 'orange' : 'default'}>{v}</Tag> : '—' },
        { title: 'Status', dataIndex: 'status', key: 'status', width: columnWidths.status, sorter: (a, b) => String(a.status || '').localeCompare(String(b.status || '')), render: (s) => <Tag color={s === 'ACTIVE' ? 'green' : 'red'}>{s || '—'}</Tag> },
        { title: 'Address', dataIndex: 'address', key: 'address', width: columnWidths.address, ellipsis: true, sorter: (a, b) => String(a.address || '').localeCompare(String(b.address || '')), render: (v) => v ? <span className="flex items-center gap-1.5"><EnvironmentOutlined className="text-gray-400 shrink-0" />{v}</span> : '—' },
        { title: 'Phone', dataIndex: 'phone', key: 'phone', width: columnWidths.phone, sorter: (a, b) => String(a.phone || '').localeCompare(String(b.phone || '')), render: (v) => v ? <span className="flex items-center gap-1.5"><PhoneOutlined className="text-gray-400 shrink-0" />{v}</span> : '—' },
        { title: 'Capacity', dataIndex: 'capacity', key: 'capacity', width: columnWidths.capacity, sorter: (a, b) => (Number(a.capacity) || 0) - (Number(b.capacity) || 0), render: (v) => v != null ? <span className="flex items-center gap-1.5"><InboxOutlined className="text-gray-400 shrink-0" />{Number(v).toLocaleString()}</span> : '—' },
        {
            title: 'Actions', key: 'act', width: columnWidths.act, fixed: 'right',
            render: (_, r) => (
                <Space>
                    <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedWarehouse(r); form.setFieldsValue({ code: r.code, name: r.name, warehouseType: r.warehouseType, status: r.status, phone: r.phone, address: r.address, capacity: r.capacity }); setViewMode(true); setEditMode(false); setModalOpen(true); }}>View</Button>
                    <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => { setSelectedWarehouse(r); form.setFieldsValue({ code: r.code, name: r.name, warehouseType: r.warehouseType, status: r.status, phone: r.phone, address: r.address, capacity: r.capacity }); setEditMode(true); setViewMode(false); setModalOpen(true); }} />
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(r.id)} />
                </Space>
            )
        }
    ];

    const columns = [
        ...columnOrder
            .map(key => allColumnDefs.find(c => c.key === key))
            .filter(Boolean)
            .filter(c => visibleColumns.includes(c.key)),
        allColumnDefs.find(c => c.key === 'act')
    ].filter(Boolean);

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-medium text-blue-600">Warehouse Management</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Manage your warehouse locations and facilities</p>
                    </div>
                    <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => { setEditMode(false); setViewMode(false); form.resetFields(); setModalOpen(true); }}>
                        Add Warehouse
                    </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600"><DatabaseOutlined style={{ fontSize: 22 }} /></div>
                            <div><div className="text-xs text-gray-500 font-normal">Total Warehouses</div><div className="text-2xl font-medium text-blue-600">{warehouses.length}</div></div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-xl bg-green-50 flex items-center justify-center text-green-600"><CheckCircleOutlined style={{ fontSize: 22 }} /></div>
                            <div><div className="text-xs text-gray-500 font-normal">Active</div><div className="text-2xl font-medium text-green-600">{warehouses.filter(x => x.status === 'ACTIVE').length}</div></div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600"><HomeOutlined style={{ fontSize: 22 }} /></div>
                            <div><div className="text-xs text-gray-500 font-normal">Main Warehouses</div><div className="text-2xl font-medium text-purple-600">{mainCount}</div></div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600"><InboxOutlined style={{ fontSize: 22 }} /></div>
                            <div><div className="text-xs text-gray-500 font-normal">Prep Centers</div><div className="text-2xl font-medium text-orange-600">{prepCount}</div></div>
                        </div>
                    </Card>
                </div>

                <div className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <div className="p-6">
                        <div className="mb-4 flex flex-wrap items-center gap-3">
                            <Search placeholder="Search by name, code, or address..." className="max-w-md" prefix={<SearchOutlined />} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            <Button icon={<SearchOutlined />} className="bg-blue-600 border-blue-600 text-white">Search</Button>
                            <Button icon={<ReloadOutlined />} onClick={fetchWarehouses}>Refresh</Button>
                            <Popover content={settingsContent} trigger="click" placement="bottomRight">
                                <Button icon={<SettingOutlined />}>Columns</Button>
                            </Popover>
                        </div>
                        <Table
                            columns={columns}
                            dataSource={warehouses.filter(w => !searchText || (w.name || '').toLowerCase().includes(searchText.toLowerCase()) || (w.code || '').toLowerCase().includes(searchText.toLowerCase()) || (w.address || '').toLowerCase().includes(searchText.toLowerCase()))}
                            rowKey="id"
                            loading={loading}
                            pagination={{ showSizeChanger: true, showTotal: (t) => `Total ${t} warehouses`, defaultPageSize: 10 }}
                            scroll={{ x: 1000 }}
                            className="custom-warehouse-table [&_.ant-table-thead_th]:font-normal"
                        />
                    </div>
                </div>

                <Modal
                    title={viewMode ? (
                        <div className="flex items-center gap-2 text-blue-600">
                            <HomeOutlined />
                            <span>Warehouse Detail: {selectedWarehouse?.name}</span>
                        </div>
                    ) : editMode ? 'Edit Warehouse' : 'Add Warehouse'}
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); setViewMode(false); setActiveTab('1'); }}
                    onOk={viewMode ? undefined : () => form.submit()}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600' }}
                    cancelText={viewMode ? 'Close' : 'Cancel'}
                    footer={viewMode ? [<Button key="close" onClick={() => { setModalOpen(false); setViewMode(false); setActiveTab('1'); }}>Close</Button>] : undefined}
                    width={viewMode ? 900 : 560}
                >
                    {viewMode && selectedWarehouse ? (
                        <div className="pt-2">
                            <Tabs activeKey={activeTab} onChange={setActiveTab} className="custom-tabs">
                                <Tabs.TabPane tab={<span><HomeOutlined />Overview</span>} key="1">
                                    <div className="grid grid-cols-2 gap-x-8 gap-y-4 py-4">
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Warehouse Code</div><div className="text-gray-900 font-medium">{selectedWarehouse.code ?? '—'}</div></div>
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Warehouse Name</div><div className="text-gray-900 font-medium">{selectedWarehouse.name ?? '—'}</div></div>
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Warehouse Type</div><div className="text-gray-900 font-medium">{selectedWarehouse.warehouseType ? (WAREHOUSE_TYPE_LABELS[String(selectedWarehouse.warehouseType).toUpperCase()] || selectedWarehouse.warehouseType) : '—'}</div></div>
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Status</div><Tag color={selectedWarehouse.status === 'ACTIVE' ? 'green' : 'red'}>{selectedWarehouse.status || '—'}</Tag></div>
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Phone</div><div className="text-gray-900 font-medium">{selectedWarehouse.phone ?? '—'}</div></div>
                                        <div><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Capacity (units)</div><div className="text-gray-900 font-medium">{selectedWarehouse.capacity != null ? Number(selectedWarehouse.capacity).toLocaleString() : '—'}</div></div>
                                        <div className="col-span-2"><div className="text-gray-500 text-xs font-normal mb-0.5 uppercase tracking-wider">Address</div><div className="text-gray-900 font-medium whitespace-pre-wrap">{selectedWarehouse.address ?? '—'}</div></div>
                                    </div>
                                </Tabs.TabPane>
                                <Tabs.TabPane tab={<span><BoxPlotOutlined />Products</span>} key="2">
                                    <div className="py-4 space-y-4">
                                        <div className="flex gap-3">
                                            <Search placeholder="Search products..." className="max-w-xs" prefix={<SearchOutlined />} value={invSearchText} onChange={e => setInvSearchText(e.target.value)} allowClear />
                                            <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 160 }}>
                                                <Option value="ALL">All Status</Option>
                                                <Option value="In Stock">In Stock</Option>
                                                <Option value="Low Stock">Low Stock</Option>
                                                <Option value="Out of Stock">Out of Stock</Option>
                                            </Select>
                                        </div>
                                        <Table
                                            size="small"
                                            loading={inventoryLoading}
                                            dataSource={warehouseInventory.filter(item => {
                                                const matchesSearch = !invSearchText || 
                                                    (item.name || '').toLowerCase().includes(invSearchText.toLowerCase()) || 
                                                    (item.sku || '').toLowerCase().includes(invSearchText.toLowerCase());
                                                const matchesStatus = statusFilter === 'ALL' || item.status === statusFilter;
                                                return matchesSearch && matchesStatus;
                                            })}
                                            rowKey="id"
                                            locale={{ emptyText: <Empty description="No products in this warehouse" /> }}
                                            columns={[
                                                { title: 'Product Name', dataIndex: 'name', key: 'name', render: (v) => <span className="font-medium">{v}</span> },
                                                { title: 'SKU', dataIndex: 'sku', key: 'sku', render: (v) => <Tag className="font-mono text-[10px]">{v}</Tag> },
                                                { title: 'Quantity', dataIndex: 'quantity', key: 'qty', align: 'right', render: (v) => v?.toLocaleString() ?? 0 },
                                                { title: 'Available', dataIndex: 'availableQuantity', key: 'avail', align: 'right', render: (v) => v?.toLocaleString() ?? 0 },
                                                { 
                                                    title: 'Status', dataIndex: 'status', key: 'status', 
                                                    render: (s) => (
                                                        <Tag color={s === 'In Stock' ? 'green' : s === 'Low Stock' ? 'warning' : 'red'} className="rounded-full px-2 text-[10px] font-bold uppercase">
                                                            {s}
                                                        </Tag>
                                                    )
                                                }
                                            ]}
                                            pagination={{
                                                showSizeChanger: true,
                                                showTotal: (total) => `Total ${total} warehouses`,
                                                defaultPageSize: 10,
                                            }}
                                        />
                                    </div>
                                </Tabs.TabPane>
                                <Tabs.TabPane tab={<span><HistoryOutlined />Stock History</span>} key="3">
                                    <div className="py-4">
                                        <Table
                                            size="small"
                                            loading={inventoryLoading}
                                            dataSource={inventoryLogs}
                                            rowKey="id"
                                            columns={[
                                                { title: 'Product', dataIndex: ['Product', 'name'], key: 'pname' },
                                                { title: 'Type', dataIndex: 'type', key: 'type', render: (t) => <Tag color={t === 'IN' ? 'green' : t === 'OUT' ? 'red' : 'blue'}>{t}</Tag> },
                                                { title: 'Qty', dataIndex: 'quantity', key: 'qty', align: 'right', render: (v) => v?.toLocaleString() },
                                                { title: 'Reference', dataIndex: 'referenceId', key: 'ref', render: (v) => <span className="text-gray-500 text-xs italic">{v || '—'}</span> },
                                                { title: 'Date', dataIndex: 'createdAt', key: 'date', render: (d) => <span className="text-gray-400 text-xs">{new Date(d).toLocaleString()}</span> }
                                            ]}
                                            pagination={{ pageSize: 5 }}
                                        />
                                    </div>
                                </Tabs.TabPane>
                            </Tabs>
                        </div>
                    ) : (
                        <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-4">
                            {isSuperAdmin && !editMode && (
                                <Form.Item label="Company" name="companyId" rules={[{ required: true, message: 'Select company' }]}>
                                    <Select placeholder="Select company" className="rounded-lg">
                                        {(Array.isArray(companies) ? companies : []).map(c => <Option key={c.id} value={c.id}>{c.name}</Option>)}
                                    </Select>
                                </Form.Item>
                            )}
                            <Form.Item label="Warehouse Code" name="code" rules={[{ required: true, message: 'Required' }]}>
                                <Input placeholder="e.g. WH-001" className="rounded-lg" disabled={editMode} />
                            </Form.Item>
                            <Form.Item label="Warehouse Name" name="name" rules={[{ required: true, message: 'Required' }]}>
                                <Input placeholder="Warehouse name" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Warehouse Type" name="warehouseType">
                                <Select placeholder="Select warehouse type" className="rounded-lg" allowClear>
                                    <Option value="MAIN">Main</Option>
                                    <Option value="PREP">Prep</Option>
                                    <Option value="STANDARD">Standard</Option>
                                    <Option value="COLD">Cold Storage</Option>
                                    <Option value="FROZEN">Frozen</Option>
                                    <Option value="HAZMAT">Hazmat</Option>
                                    <Option value="BONDED">Bonded</Option>
                                </Select>
                            </Form.Item>
                            <Form.Item label="Status" name="status" initialValue="ACTIVE">
                                <Select placeholder="Select status" className="rounded-lg">
                                    <Option value="ACTIVE">Active</Option>
                                    <Option value="INACTIVE">Inactive</Option>
                                </Select>
                            </Form.Item>
                            <Form.Item label="Phone" name="phone">
                                <Input placeholder="Contact number" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Address" name="address">
                                <Input.TextArea rows={2} placeholder="Full address" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Capacity (units)" name="capacity">
                                <InputNumber placeholder="Max units" className="w-full rounded-lg" min={0} />
                            </Form.Item>
                        </Form>
                    )}
                </Modal>
            </div>
        </MainLayout>
    );
}
