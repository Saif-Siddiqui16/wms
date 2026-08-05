import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Tag, Card, Space, Modal, Form, Input, Select, InputNumber, message, Popconfirm, Popover, Checkbox, Divider } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, SearchOutlined, ReloadOutlined, EnvironmentOutlined, HomeOutlined, SettingOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';

const { Option } = Select;
const { Search } = Input;

const ZONE_TYPE_LABELS = { STANDARD: 'Standard', COLD: 'Cold', FROZEN: 'Frozen', HAZMAT: 'Hazmat', QUARANTINE: 'Quarantine' };

export default function Zones() {
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [zones, setZones] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [selectedZone, setSelectedZone] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [viewMode, setViewMode] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    // --- Column Customization State ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('zones_visible_cols');
        return saved ? JSON.parse(saved) : ['code', 'name', 'wh', 'zoneType', 'locs', 'created'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('zones_col_widths');
        return saved ? JSON.parse(saved) : {
            code: 120, name: 200, wh: 220, zoneType: 130, locs: 110, created: 120, act: 140
        };
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('zones_column_order');
        return saved ? JSON.parse(saved) : ['code', 'name', 'wh', 'zoneType', 'locs', 'created'];
    });

    useEffect(() => {
        localStorage.setItem('zones_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('zones_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('zones_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);

    const handleZonesReset = () => {
        localStorage.removeItem('zones_visible_cols');
        localStorage.removeItem('zones_col_widths');
        localStorage.removeItem('zones_column_order');
        window.location.reload();
    };

    const moveZonesColumn = (index, direction) => {
        const nextOrder = [...columnOrder];
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < nextOrder.length) {
            const temp = nextOrder[index];
            nextOrder[index] = nextOrder[targetIndex];
            nextOrder[targetIndex] = temp;
            setColumnOrder(nextOrder);
        }
    };

    const zoneLabels = {
        code: 'Zone Code',
        name: 'Zone Name',
        wh: 'Warehouse',
        zoneType: 'Zone Type',
        locs: 'Locations',
        created: 'Created'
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
                        <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleZonesReset}>Reset Defaults</Button>
                    </div>
                    <div className="space-y-2">
                        {columnOrder.map((key, idx) => {
                            const label = zoneLabels[key] || key;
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
                                            onClick={() => moveZonesColumn(idx, -1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowDownOutlined className="text-[10px]" />}
                                            disabled={idx === columnOrder.length - 1}
                                            onClick={() => moveZonesColumn(idx, 1)}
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

    const fetchZones = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const data = await apiRequest('/api/zones', { method: 'GET' }, token);
            setZones(Array.isArray(data?.data) ? data.data : []);
        } catch (err) {
            message.error(err.message || 'Failed to load zones');
            setZones([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const fetchWarehouses = useCallback(async () => {
        if (!token) return;
        try {
            const data = await apiRequest('/api/warehouses', { method: 'GET' }, token);
            setWarehouses(Array.isArray(data?.data) ? data.data : []);
        } catch {
            setWarehouses([]);
        }
    }, [token]);

    useEffect(() => {
        if (token) {
            fetchZones();
            fetchWarehouses();
        }
    }, [token, fetchZones, fetchWarehouses]);

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            if (selectedZone) {
                await apiRequest(`/api/zones/${selectedZone.id}`, { method: 'PUT', body: JSON.stringify(values) }, token);
                message.success('Zone updated');
            } else {
                await apiRequest('/api/zones', { method: 'POST', body: JSON.stringify(values) }, token);
                message.success('Zone created');
            }
            setModalOpen(false);
            form.resetFields();
            setSelectedZone(null);
            fetchZones();
        } catch (err) {
            message.error(err.message || 'Failed to save zone');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/zones/${id}`, { method: 'DELETE' }, token);
            message.success('Zone deleted');
            fetchZones();
        } catch (err) {
            message.error(err?.message || 'Failed to delete');
        }
    };

    const filteredZones = zones.filter(z => {
        if (!searchText) return true;
        const s = searchText.toLowerCase();
        const name = (z.name || '').toLowerCase();
        const code = (z.code || '').toLowerCase();
        const whName = (z.Warehouse?.name || '').toLowerCase();
        const whCode = (z.Warehouse?.code || '').toLowerCase();
        return name.includes(s) || code.includes(s) || whName.includes(s) || whCode.includes(s);
    });

    useEffect(() => {
        setCurrentPage(1);
    }, [searchText]);

    const allColumnDefs = [
        {
            title: 'Zone Code', dataIndex: 'code', key: 'code', width: columnWidths.code,
            sorter: (a, b) => String(a.code || '').localeCompare(String(b.code || '')),
            render: (v) => <span className="font-medium text-blue-600">{v || '—'}</span>
        },
        {
            title: 'Zone Name', dataIndex: 'name', key: 'name', width: columnWidths.name,
            sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
            render: (v) => <span className="flex items-center gap-2"><EnvironmentOutlined className="text-gray-400" />{v || '—'}</span>
        },
        {
            title: 'Warehouse', key: 'wh', width: columnWidths.wh,
            sorter: (a, b) => String(a.Warehouse?.name || '').localeCompare(String(b.Warehouse?.name || '')),
            render: (_, r) => r.Warehouse
                ? <span className="flex items-center gap-2"><HomeOutlined className="text-gray-400" />{r.Warehouse.name} ({r.Warehouse.code})</span>
                : '—'
        },
        {
            title: 'Zone Type', dataIndex: 'zoneType', key: 'zoneType', width: columnWidths.zoneType,
            sorter: (a, b) => String(a.zoneType || '').localeCompare(String(b.zoneType || '')),
            render: (t) => t
                ? <Tag color={t === 'COLD' ? 'cyan' : t === 'FROZEN' ? 'blue' : t === 'HAZMAT' || t === 'QUARANTINE' ? 'red' : 'default'}>{t}</Tag>
                : '—'
        },
        {
            title: 'Locations', key: 'locs', width: columnWidths.locs,
            sorter: (a, b) => (a.locations?.length ?? 0) - (b.locations?.length ?? 0),
            render: (_, r) => <span className="text-purple-600 font-medium">{(r.locations?.length ?? 0)}</span>
        },
        {
            title: 'Created', dataIndex: 'createdAt', key: 'created', width: columnWidths.created,
            sorter: (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
            render: (v) => v ? new Date(v).toLocaleDateString() : '—'
        },
        {
            title: 'Actions',
            key: 'act',
            width: columnWidths.act,
            fixed: 'right',
            render: (_, r) => (
                <Space>
                    <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedZone(r); setViewMode(true); setModalOpen(true); form.setFieldsValue({ code: r.code, name: r.name, warehouseId: r.warehouseId, zoneType: r.zoneType }); }}>View</Button>
                    <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => { setSelectedZone(r); setViewMode(false); form.setFieldsValue({ code: r.code, name: r.name, warehouseId: r.warehouseId, zoneType: r.zoneType }); setModalOpen(true); }} />
                    <Popconfirm title="Delete this zone?" onConfirm={() => handleDelete(r.id)} okText="Yes" cancelText="No">
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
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
                        <h1 className="text-2xl font-medium text-blue-600">Warehouse Zones</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Manage warehouse zones and specialized storage areas</p>
                    </div>
                    <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => { setSelectedZone(null); setViewMode(false); form.resetFields(); setModalOpen(true); }}>
                        Add Zone
                    </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Total Zones</div>
                            <div className="text-2xl font-medium text-blue-600">{zones.length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Standard</div>
                            <div className="text-2xl font-medium text-blue-600">{zones.filter(z => z.zoneType === 'STANDARD').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Cold</div>
                            <div className="text-2xl font-medium text-blue-600">{zones.filter(z => z.zoneType === 'COLD').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Frozen</div>
                            <div className="text-2xl font-medium text-purple-600">{zones.filter(z => z.zoneType === 'FROZEN').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Hazmat</div>
                            <div className="text-2xl font-medium text-red-600">{zones.filter(z => z.zoneType === 'HAZMAT').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Quarantine</div>
                            <div className="text-2xl font-medium text-red-600">{zones.filter(z => z.zoneType === 'QUARANTINE').length}</div>
                        </div>
                    </Card>
                </div>

                <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <div className="">
                        <div className="mb-4 flex flex-wrap items-center gap-3">
                            <Search placeholder="Search by zone name, code, or warehouse..." className="max-w-md" prefix={<SearchOutlined />} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            <Button icon={<SearchOutlined />} className="bg-blue-600 border-blue-600 text-white">Search</Button>
                            <Button icon={<ReloadOutlined />} onClick={fetchZones}>Refresh</Button>
                            <Popover content={settingsContent} trigger="click" placement="bottomRight">
                                <Button icon={<SettingOutlined />}>Columns</Button>
                            </Popover>
                        </div>
                        <Table
                            columns={columns}
                            dataSource={filteredZones}
                            rowKey="id"
                            loading={loading}
                            pagination={{
                                current: currentPage,
                                pageSize,
                                total: filteredZones.length,
                                showSizeChanger: true,
                                pageSizeOptions: ['10', '20', '50', '100'],
                                showTotal: (t) => `Total ${t} zones`,
                                onChange: (page, size) => {
                                    const numericSize = Number(size) || 10;
                                    if (numericSize !== pageSize) {
                                        setPageSize(numericSize);
                                        setCurrentPage(1);
                                        return;
                                    }
                                    setCurrentPage(Number(page) || 1);
                                },
                            }}
                            scroll={{ x: 900 }}
                            className="[&_.ant-table-thead_th]:font-normal"
                        />
                    </div>
                </Card>

                <Modal
                    title={viewMode ? 'View Zone' : selectedZone ? 'Edit Zone' : 'Add Zone'}
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); setSelectedZone(null); setViewMode(false); }}
                    onOk={viewMode ? undefined : () => form.submit()}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600', loading: saving }}
                    footer={viewMode ? [<Button key="close" onClick={() => { setModalOpen(false); setViewMode(false); setSelectedZone(null); }}>Close</Button>] : undefined}
                    width={560}
                >
                    {viewMode && selectedZone ? (
                        <div className="pt-2 space-y-4">
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Zone Code</div><div className="text-gray-900">{selectedZone.code ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Zone Name</div><div className="text-gray-900">{selectedZone.name ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Warehouse</div><div className="text-gray-900">{selectedZone.Warehouse ? `${selectedZone.Warehouse.name} (${selectedZone.Warehouse.code})` : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Zone Type</div><div className="text-gray-900">{selectedZone.zoneType ? (ZONE_TYPE_LABELS[selectedZone.zoneType] || selectedZone.zoneType) : '—'}</div></div>
                        </div>
                    ) : (
                        <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-4">
                            <Form.Item label="Zone Code" name="code" rules={[{ required: true, message: 'Required' }]}>
                                <Input placeholder="e.g. ZN-A" className="rounded-lg" disabled={!!selectedZone} />
                            </Form.Item>
                            <Form.Item label="Zone Name" name="name" rules={[{ required: true, message: 'Required' }]}>
                                <Input placeholder="Zone name" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Warehouse" name="warehouseId" rules={[{ required: true, message: 'Select warehouse' }]}>
                                <Select placeholder="Select warehouse" className="rounded-lg" disabled={!!selectedZone}>
                                    {(Array.isArray(warehouses) ? warehouses : []).map(wh => <Option key={wh.id} value={wh.id}>{wh.name} ({wh.code})</Option>)}
                                </Select>
                            </Form.Item>
                            <Form.Item label="Zone Type" name="zoneType">
                                <Select placeholder="Select zone type" className="rounded-lg" allowClear>
                                    <Option value="STANDARD">Standard</Option>
                                    <Option value="COLD">Cold</Option>
                                    <Option value="FROZEN">Frozen</Option>
                                    <Option value="HAZMAT">Hazmat</Option>
                                    <Option value="QUARANTINE">Quarantine</Option>
                                </Select>
                            </Form.Item>
                        </Form>
                    )}
                </Modal>
            </div>
        </MainLayout>
    );
}
