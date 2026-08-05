import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, InputNumber, Select, Tag, Space, Card, Form, Modal, message, Popconfirm, Upload, Dropdown, Popover, Checkbox, Divider } from 'antd';
import { PlusOutlined, SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ReloadOutlined, EnvironmentOutlined, HomeOutlined, DownloadOutlined, UploadOutlined, FileTextOutlined, DownOutlined, SettingOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest, API_BASE_URL } from '../../api/client';
import * as XLSX from 'xlsx';

const { Search } = Input;
const { Option } = Select;

const LOCATION_TYPE_LABELS = { PICK: 'Pick', BULK: 'Bulk', QUARANTINE: 'Quarantine', STAGING: 'Staging' };

export default function WarehouseLocations() {
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [locations, setLocations] = useState([]);
    const [zones, setZones] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [importModalOpen, setImportModalOpen] = useState(false);
    const [fileList, setFileList] = useState([]);
    const [uploading, setUploading] = useState(false);
    const [viewMode, setViewMode] = useState(false);
    const [selectedRowKeys, setSelectedRowKeys] = useState([]);
    const [saving, setSaving] = useState(false);
    const [importResults, setImportResults] = useState(null);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [form] = Form.useForm();
    const selectedWarehouseId = Form.useWatch('warehouseId', form);

    // --- Column Customization State ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('locations_visible_cols');
        return saved ? JSON.parse(saved) : ['name', 'status', 'updatedAt', 'wh', 'aisle', 'rack', 'shelf', 'bin', 'type', 'seq', 'maxWeight', 'heat'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('locations_col_widths');
        return saved ? JSON.parse(saved) : {
            name: 160, status: 120, updatedAt: 170, wh: 180, aisle: 80, rack: 80, shelf: 80, bin: 80,
            type: 110, seq: 100, maxWeight: 110, heat: 100, act: 140
        };
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('locations_column_order');
        return saved ? JSON.parse(saved) : ['name', 'status', 'updatedAt', 'wh', 'aisle', 'rack', 'shelf', 'bin', 'type', 'seq', 'maxWeight', 'heat'];
    });

    useEffect(() => {
        localStorage.setItem('locations_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('locations_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('locations_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);

    const handleLocationsReset = () => {
        localStorage.removeItem('locations_visible_cols');
        localStorage.removeItem('locations_col_widths');
        localStorage.removeItem('locations_column_order');
        window.location.reload();
    };

    const moveLocationsColumn = (index, direction) => {
        const nextOrder = [...columnOrder];
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < nextOrder.length) {
            const temp = nextOrder[index];
            nextOrder[index] = nextOrder[targetIndex];
            nextOrder[targetIndex] = temp;
            setColumnOrder(nextOrder);
        }
    };

    const locationLabels = {
        name: 'Location Name',
        status: 'Location Status',
        updatedAt: 'Last Updated',
        wh: 'Warehouse',
        aisle: 'Aisle',
        rack: 'Rack',
        shelf: 'Shelf',
        bin: 'Bin',
        type: 'Location Type',
        seq: 'Pick Sequence',
        maxWeight: 'Max Weight',
        heat: 'Heat Sensitive'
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
                        <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleLocationsReset}>Reset Defaults</Button>
                    </div>
                    <div className="space-y-2">
                        {columnOrder.map((key, idx) => {
                            const label = locationLabels[key] || key;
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
                                            onClick={() => moveLocationsColumn(idx, -1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowDownOutlined className="text-[10px]" />}
                                            disabled={idx === columnOrder.length - 1}
                                            onClick={() => moveLocationsColumn(idx, 1)}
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

    const fetchLocations = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const timestamp = new Date().getTime();
            const data = await apiRequest(`/api/locations?_t=${timestamp}`, { method: 'GET', cache: 'no-store' }, token);
            const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
            setLocations(list);
        } catch (err) {
            message.error(err.message || 'Failed to load locations');
            setLocations([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const fetchZones = useCallback(async () => {
        if (!token) return;
        try {
            const data = await apiRequest('/api/zones', { method: 'GET' }, token);
            setZones(Array.isArray(data?.data) ? data.data : []);
        } catch {
            setZones([]);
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
            fetchLocations();
            fetchZones();
            fetchWarehouses();
        }
    }, [token, fetchLocations, fetchZones, fetchWarehouses]);

    const zonesByWarehouse = selectedWarehouseId ? zones.filter(z => z.warehouseId === selectedWarehouseId) : zones;

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            const payload = {
                name: values.name,
                zoneId: values.zoneId,
                code: values.code,
                aisle: values.aisle,
                rack: values.rack,
                shelf: values.shelf,
                bin: values.bin,
                locationType: values.locationType,
                pickSequence: values.pickSequence,
                maxWeight: values.maxWeight,
                heatSensitive: values.heatSensitive,
            };
            if (selectedLocation) {
                await apiRequest(`/api/locations/${selectedLocation.id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
                message.success('Location updated');
            } else {
                await apiRequest('/api/locations', { method: 'POST', body: JSON.stringify(payload) }, token);
                message.success('Location created');
            }
            setModalOpen(false);
            form.resetFields();
            setSelectedLocation(null);
            fetchLocations();
        } catch (err) {
            message.error(err.message || 'Failed to save location');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/locations/${id}`, { method: 'DELETE' }, token);
            message.success('Location deleted');
            fetchLocations();
        } catch (err) {
            message.error(err?.message || 'Failed to delete');
        }
    };

    const handleBulkAction = async (action) => {
        if (!token || selectedRowKeys.length === 0) return;
        try {
            const res = await apiRequest('/api/locations/bulk-action', {
                method: 'POST',
                body: JSON.stringify({ action, locationIds: selectedRowKeys })
            }, token);
            message.success(res?.message || `Bulk action "${action}" completed successfully`);
            setSelectedRowKeys([]);
            fetchLocations();
        } catch (err) {
            message.error(err?.data?.message || err?.message || `Failed to perform bulk action "${action}"`);
        }
    };

    const handleDownloadSample = () => {
        const headers = ['zoneId', 'zoneName', 'warehouseId', 'warehouseCode', 'warehouseName', 'locationName', 'name', 'code', 'aisle', 'rack', 'shelf', 'bin', 'locationType', 'pickSequence', 'maxWeight', 'heatSensitive'];
        const wh = zones[0]?.Warehouse;
        const sampleRow = [
            zones[0]?.id || '',
            zones[0]?.name || 'Main Zone',
            wh?.id ?? '',
            wh?.code ?? '',
            wh?.name || 'Main Warehouse',
            '1AE1',
            '1AE1',
            'LOC-001',
            'A',
            '01',
            '1',
            '1',
            'PICK',
            '1',
            '100',
            'no',
        ];
        const csvContent = [headers.join(','), sampleRow.join(',')].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'sample_locations_import.csv';
        link.click();
    };

    /** Full test grid (zone in "name" column) — same as bundled public/locations_import_ready.csv */
    const handleDownloadReadyTestFile = () => {
        const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
        const a = document.createElement('a');
        a.href = `${base}locations_import_ready.csv`;
        a.download = 'locations_import_ready.csv';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const excelFileToCsvFile = async (file) => {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const csv = XLSX.utils.sheet_to_csv(sheet);
        const baseName = file.name.replace(/\.xlsx?$/i, '') || 'import';
        return new File([csv], `${baseName}.csv`, { type: 'text/csv;charset=utf-8;' });
    };

    const handleExport = () => {
        try {
            if (locations.length === 0) {
                message.warning('No locations to export');
                return;
            }

            const headers = [
                'zoneId',
                'zoneName',
                'warehouseId',
                'warehouseCode',
                'warehouseName',
                'locationName',
                'name',
                'code',
                'aisle',
                'rack',
                'shelf',
                'bin',
                'locationType',
                'pickSequence',
                'maxWeight',
                'heatSensitive',
            ];
            const rows = locations.map((l) => [
                l.zoneId ?? '',
                l.Zone?.name || '',
                l.Zone?.warehouseId ?? l.Zone?.Warehouse?.id ?? '',
                l.Zone?.Warehouse?.code || '',
                l.Zone?.Warehouse?.name || '',
                l.name || '',
                l.name || '',
                l.code || '',
                l.aisle || '',
                l.rack || '',
                l.shelf || '',
                l.bin || '',
                l.locationType || '',
                l.pickSequence ?? '',
                l.maxWeight ?? '',
                l.heatSensitive || '',
            ]);

            const csvContent = [
                headers.join(','),
                ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
            ].join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `warehouse_locations_${new Date().toISOString().split('T')[0]}.csv`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            message.success('Export completed');
        } catch (err) {
            message.error('Export failed');
        }
    };

    const readFileText = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Unable to read CSV file'));
        reader.readAsText(file);
    });

    const validateImportCsv = async (file) => {
        const text = await readFileText(file);
        const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (lines.length < 2) throw new Error('CSV must contain header and at least one data row');

        const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());
        const zoneIndex = headers.findIndex((h) => ['zoneid', 'zone_id', 'zone id'].includes(h));
        const zoneNameIndex = headers.findIndex((h) => ['zonename', 'zone_name', 'zone name', 'zone'].includes(h));
        if (zoneIndex < 0 && zoneNameIndex < 0) throw new Error('Missing required header: zoneId or zoneName');

        const firstDataRows = lines.slice(1, 6);
        for (let i = 0; i < firstDataRows.length; i += 1) {
            const cols = firstDataRows[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
            const zoneIdValue = zoneIndex >= 0 ? cols[zoneIndex] : '';
            const zoneNameValue = zoneNameIndex >= 0 ? cols[zoneNameIndex] : '';
            if (!zoneIdValue && !zoneNameValue) {
                throw new Error(`Row ${i + 2}: zoneId or zoneName is required.`);
            }
        }
    };

    const handleImportModalOk = async () => {
        if (importResults) {
            setImportResults(null);
            setFileList([]);
            return;
        }
        await handleImport();
    };

    const handleImport = async () => {
        if (fileList.length === 0) {
            message.error('Please select a file to upload');
            return;
        }

        const file = fileList[0];
        const formData = new FormData();
        formData.append('file', file);

        try {
            setUploading(true);
            setImportResults(null);

            const response = await fetch(`${API_BASE_URL}/api/locations/bulk-upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }, // Do not set Content-Type manually
                body: formData
            });

            let data;
            try {
                data = await response.json();
            } catch {
                throw new Error('Server returned a non-JSON response. Check that the API is running and the URL is correct.');
            }
            if (data.success) {
                setImportResults({
                    ...data,
                    errors: Array.isArray(data.errors) ? data.errors : [],
                });
                const fails = Number(data.failureCount || 0);
                const succs = Number(data.successCount || 0);
                const created = Number(data.createdCount || 0);
                const updated = Number(data.updatedCount || 0);

                if (fails === 0) {
                    message.success(`${succs} rows processed (${created} created, ${updated} updated)`);
                    if (created === 0 && updated > 0) {
                        message.info('No new locations were added. Existing locations were updated.');
                    }
                    setImportModalOpen(false);
                    setFileList([]);
                } else {
                    message.warning(`Processed with ${fails} errors (${created} created, ${updated} updated). Check details below.`);
                }

                // Refresh locations and zones (import may create zones)
                await fetchLocations();
                await fetchZones();

                // Reset pagination to the first page if pagination is implemented
                setPage(1);
                setSearchText('');
            } else {
                throw new Error(data.message || 'Import failed');
            }
        } catch (err) {
            message.error(err.message || 'Failed to fetch. Please check your network or server configuration.');
        } finally {
            setUploading(false);
        }
    };

    const setFormValues = (r) => {
        const whId = r.Zone?.warehouseId ?? (r.zoneId && zones.find(z => z.id === r.zoneId)?.warehouseId);
        form.setFieldsValue({
            name: r.name,
            code: r.code,
            warehouseId: whId,
            zoneId: r.zoneId,
            aisle: r.aisle,
            rack: r.rack,
            shelf: r.shelf,
            bin: r.bin,
            locationType: r.locationType,
            pickSequence: r.pickSequence,
            maxWeight: r.maxWeight,
            heatSensitive: r.heatSensitive,
        });
    };

    const filteredLocations = locations.filter(l => {
        if (!searchText) return true;
        const s = searchText.toLowerCase();
        const name = (l.name || '').toLowerCase();
        const code = (l.code || '').toLowerCase();
        const whName = (l.Zone?.Warehouse?.name || '').toLowerCase();
        const whCode = (l.Zone?.Warehouse?.code || '').toLowerCase();
        return name.includes(s) || code.includes(s) || whName.includes(s) || whCode.includes(s);
    });
    useEffect(() => {
        setPage(1);
    }, [searchText]);

    const allColumnDefs = [
        { title: 'Location Name', dataIndex: 'name', key: 'name', width: columnWidths.name, sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')), render: (v) => <span className="flex items-center gap-2 font-medium text-blue-600"><EnvironmentOutlined className="text-gray-400" />{v || '—'}</span> },
        {
            title: 'Location Status',
            dataIndex: 'status',
            key: 'status',
            width: columnWidths.status,
            sorter: (a, b) => String(a.status || '').localeCompare(String(b.status || '')),
            render: (s) => {
                const color = s === 'In Use' ? 'volcano' : 'green';
                return <Tag color={color}>{s || 'Empty'}</Tag>;
            }
        },
        {
            title: 'Last Updated',
            dataIndex: 'updatedAt',
            key: 'updatedAt',
            width: columnWidths.updatedAt,
            sorter: (a, b) => new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0),
            render: (v) => v ? new Date(v).toLocaleString() : '—'
        },
        { title: 'Warehouse', key: 'wh', width: columnWidths.wh, sorter: (a, b) => String(a.Zone?.Warehouse?.name || '').localeCompare(String(b.Zone?.Warehouse?.name || '')), render: (_, r) => r.Zone?.Warehouse ? <span className="flex items-center gap-2"><HomeOutlined className="text-gray-400" />{r.Zone.Warehouse.name} ({r.Zone.Warehouse.code})</span> : '—' },
        { title: 'Aisle', dataIndex: 'aisle', key: 'aisle', width: columnWidths.aisle, sorter: (a, b) => String(a.aisle || '').localeCompare(String(b.aisle || '')), render: (v) => v ?? '—' },
        { title: 'Rack', dataIndex: 'rack', key: 'rack', width: columnWidths.rack, sorter: (a, b) => String(a.rack || '').localeCompare(String(b.rack || '')), render: (v) => v ?? '—' },
        { title: 'Shelf', dataIndex: 'shelf', key: 'shelf', width: columnWidths.shelf, sorter: (a, b) => String(a.shelf || '').localeCompare(String(b.shelf || '')), render: (v) => v ?? '—' },
        { title: 'Bin', dataIndex: 'bin', key: 'bin', width: columnWidths.bin, sorter: (a, b) => String(a.bin || '').localeCompare(String(b.bin || '')), render: (v) => v ?? '—' },
        { title: 'Location Type', dataIndex: 'locationType', key: 'type', width: columnWidths.type, sorter: (a, b) => String(a.locationType || '').localeCompare(String(b.locationType || '')), render: (t) => t ? <Tag color={t === 'PICK' ? 'green' : t === 'BULK' ? 'blue' : 'orange'}>{t}</Tag> : '—' },
        { title: 'Pick Sequence', dataIndex: 'pickSequence', key: 'seq', width: columnWidths.seq, sorter: (a, b) => (a.pickSequence ?? 0) - (b.pickSequence ?? 0), render: (v) => v != null ? v : '—' },
        { title: 'Max Weight (kg)', dataIndex: 'maxWeight', key: 'maxWeight', width: columnWidths.maxWeight, sorter: (a, b) => (a.maxWeight ?? 0) - (b.maxWeight ?? 0), render: (v) => v != null ? v : '—' },
        { title: 'Heat Sensitive', dataIndex: 'heatSensitive', key: 'heat', width: columnWidths.heat, sorter: (a, b) => String(a.heatSensitive || '').localeCompare(String(b.heatSensitive || '')), render: (v) => v ? <Tag color="orange">{String(v)}</Tag> : '—' },
        {
            title: 'Actions',
            key: 'act',
            width: columnWidths.act,
            fixed: 'right',
            render: (_, r) => (
                <Space>
                    <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedLocation(r); setViewMode(true); setModalOpen(true); setFormValues(r); }}>View</Button>
                    <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => { setSelectedLocation(r); setViewMode(false); setFormValues(r); setModalOpen(true); }} />
                    <Popconfirm title="Delete this location?" onConfirm={() => handleDelete(r.id)} okText="Yes" cancelText="No">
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
                        <h1 className="text-2xl font-medium text-blue-600">Warehouse Locations</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Manage storage locations across warehouses</p>
                    </div>
                    <Space>
                        <Button icon={<DownloadOutlined />} onClick={handleExport}>
                            Export CSV
                        </Button>
                        <Button icon={<UploadOutlined />} onClick={() => setImportModalOpen(true)}>
                            Import CSV
                        </Button>
                        <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => { setSelectedLocation(null); setViewMode(false); form.resetFields(); setModalOpen(true); }}>
                            Add Location
                        </Button>
                    </Space>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Total Locations</div>
                            <div className="text-2xl font-medium text-blue-600">{locations.length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Pick</div>
                            <div className="text-2xl font-medium text-green-600">{locations.filter(l => l.locationType === 'PICK').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Bulk</div>
                            <div className="text-2xl font-medium text-blue-600">{locations.filter(l => l.locationType === 'BULK').length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Warehouses</div>
                            <div className="text-2xl font-medium text-purple-600">{new Set(locations.map(l => l.Zone?.Warehouse?.id).filter(Boolean)).size}</div>
                        </div>
                    </Card>
                </div>

                <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <div className="">
                        <div className="mb-4 flex flex-wrap items-center gap-3">
                            <Search placeholder="Search by location name, code, or warehouse..." className="max-w-md" prefix={<SearchOutlined />} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            <Button icon={<SearchOutlined />} className="bg-blue-600 border-blue-600 text-white">Search</Button>
                            <Button icon={<ReloadOutlined />} onClick={fetchLocations}>Refresh</Button>
                            <Popover content={settingsContent} trigger="click" placement="bottomRight">
                                <Button icon={<SettingOutlined />}>Columns</Button>
                            </Popover>
                            
                            {selectedRowKeys.length > 0 && (
                                <Dropdown
                                    menu={{
                                        items: [
                                            { key: 'DELETE', label: 'Delete', danger: true },
                                        ],
                                        onClick: ({ key }) => {
                                            if (key === 'DELETE') {
                                                Modal.confirm({
                                                    title: 'Are you sure you want to delete the selected locations?',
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
                            columns={columns}
                            dataSource={filteredLocations}
                            rowKey="id"
                            rowSelection={{
                                selectedRowKeys,
                                onChange: setSelectedRowKeys,
                            }}
                            loading={loading}
                            pagination={{
                                current: page,
                                pageSize,
                                total: filteredLocations.length,
                                onChange: (nextPage, nextPageSize) => {
                                    if (nextPageSize != null && Number(nextPageSize) !== pageSize) {
                                        setPageSize(Number(nextPageSize));
                                        setPage(1);
                                        return;
                                    }
                                    setPage(Number(nextPage) || 1);
                                },
                                onShowSizeChange: (_current, size) => {
                                    setPageSize(size);
                                    setPage(1);
                                },
                                showSizeChanger: true,
                                pageSizeOptions: ['10', '20', '50', '100'],
                                showTotal: (t) => `Total ${t} locations`,
                            }}
                            scroll={{ x: 1200 }}
                            className="[&_.ant-table-thead_th]:font-normal"
                        />
                    </div>
                </Card>

                <Modal
                    title="Bulk Import Locations"
                    open={importModalOpen}
                    onCancel={() => { if (!uploading) { setImportModalOpen(false); setImportResults(null); setFileList([]); } }}
                    onOk={handleImportModalOk}
                    confirmLoading={uploading}
                    okText={importResults ? "Upload Another" : "Upload & Import"}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600' }}
                    width={720}
                >
                    <div className="space-y-4 pt-2">
                        {!importResults && (
                            <div className="p-4 bg-blue-50 border border-blue-100 rounded-lg">
                                <div className="flex justify-between items-start mb-2">
                                    <div className="text-blue-700 text-sm font-medium flex items-center gap-2">
                                        <FileTextOutlined /> CSV Format Requirement
                                    </div>
                                    <div className="flex flex-wrap gap-x-3 gap-y-1 justify-end">
                                        <Button type="link" size="small" icon={<DownloadOutlined />} className="p-0 h-auto" onClick={handleDownloadSample}>Minimal sample</Button>
                                        <Button type="link" size="small" icon={<DownloadOutlined />} className="p-0 h-auto" onClick={handleDownloadReadyTestFile}>Full test file (10 rows)</Button>
                                    </div>
                                </div>
                                <ul className="text-blue-600 text-[11px] list-disc pl-4 space-y-1">
                                    <li><b>zoneId — what to type?</b> Easiest: leave <b>zoneId empty</b> and use <b>zoneName</b> (e.g. <code>Zone A</code>). Or paste an ID only from the <b>Zone ID Reference</b> table in this dialog (your account). Numbers from an old file / another system often give “not allowed”.</li>
                                    <li><b>Blank zoneId</b> works when <b>zoneName</b> is filled, or when <b>name</b> is a zone label like <code>Zone A</code>. It fails if every zone field is empty and no warehouse can be chosen.</li>
                                    <li>Columns: optional <b>zoneId</b>, <b>zoneName</b>, <b>locationName</b>/<b>name</b>, <b>code</b>, rack fields, optional <b>warehouseName</b>.</li>
                                    <li>See <b>Server import: bulk-locations-v3</b> after upload; if missing, restart the Node backend.</li>
                                    <li><b>.xlsx</b> auto-converts. Types: pick, bulk, quarantine, staging.</li>
                                </ul>
                            </div>
                        )}

                        {importResults && (
                            <div className="p-4 rounded-lg border border-gray-100 space-y-3">
                                <div className="flex gap-4">
                                    <div className="flex-1 p-3 bg-green-50 rounded-lg text-center">
                                        <div className="text-green-600 text-lg font-bold">{importResults.successCount || 0}</div>
                                        <div className="text-green-700 text-[10px] uppercase font-bold">Successful</div>
                                    </div>
                                    <div className="flex-1 p-3 bg-red-50 rounded-lg text-center">
                                        <div className="text-red-600 text-lg font-bold">{importResults.failureCount || 0}</div>
                                        <div className="text-red-700 text-[10px] uppercase font-bold">Failed</div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-blue-50 rounded-lg text-center">
                                        <div className="text-blue-600 text-lg font-bold">{importResults.createdCount || 0}</div>
                                        <div className="text-blue-700 text-[10px] uppercase font-bold">Created</div>
                                    </div>
                                    <div className="p-3 bg-amber-50 rounded-lg text-center">
                                        <div className="text-amber-600 text-lg font-bold">{importResults.updatedCount || 0}</div>
                                        <div className="text-amber-700 text-[10px] uppercase font-bold">Updated</div>
                                    </div>
                                </div>
                                {importResults.importEngine ? (
                                    <div className="text-[10px] text-gray-400 text-center">Server import: {importResults.importEngine}</div>
                                ) : (
                                    <div className="text-[10px] text-amber-700 text-center">Backend restart karein — response mein import engine version nahi aa raha (purana server chal raha ho sakta hai).</div>
                                )}

                                {importResults.errors && importResults.errors.length > 0 && (
                                    <div className="border border-red-100 rounded overflow-hidden">
                                        <div className="bg-red-50 px-3 py-1.5 text-[10px] font-bold text-red-600 uppercase tracking-widest">Error Details</div>
                                        <div className="max-h-[280px] overflow-y-auto">
                                            <table className="w-full text-left text-[11px]">
                                                <thead className="bg-white sticky top-0 border-b">
                                                    <tr>
                                                        <th className="px-3 py-1.5">Row</th>
                                                        <th className="px-3 py-1.5">Issue</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {importResults.errors.map((e, idx) => (
                                                        <tr key={idx} className="border-b last:border-0">
                                                            <td className="px-3 py-1 font-bold text-gray-500">{e.row}</td>
                                                            <td className="px-3 py-1 text-red-500">{e.message}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                                <Button block onClick={() => { setImportResults(null); setFileList([]); }}>Upload New File</Button>
                            </div>
                        )}

                        {/* Zone reference stays visible after import so rows can be corrected against real IDs */}
                        <div className="border border-gray-100 rounded-lg overflow-hidden">
                            <div className="bg-gray-50 px-3 py-2 border-b text-[10px] font-black uppercase text-gray-500 tracking-widest flex justify-between items-center">
                                Zone ID Reference
                                <span className="font-normal text-[9px] lowercase italic">(Use these IDs in your csv)</span>
                            </div>
                            <div className="max-h-[120px] overflow-y-auto custom-scrollbar">
                                <table className="w-full text-left text-[11px]">
                                    <thead className="bg-white sticky top-0 border-b">
                                        <tr>
                                            <th className="px-3 py-1.5 font-bold">Zone ID</th>
                                            <th className="px-3 py-1.5 font-bold">Zone Name</th>
                                            <th className="px-3 py-1.5 font-bold">Warehouse</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50">
                                        {zones.length === 0 ? (
                                            <tr>
                                                <td colSpan={3} className="px-3 py-2 text-gray-400 italic">No zones loaded — refresh the page or check /api/zones access.</td>
                                            </tr>
                                        ) : (
                                            zones.map(z => (
                                                <tr key={z.id} className="hover:bg-gray-50">
                                                    <td className="px-3 py-1 font-black text-blue-600">{z.id}</td>
                                                    <td className="px-3 py-1">{z.name} ({z.code})</td>
                                                    <td className="px-3 py-1 text-gray-400">{z.Warehouse?.name || '—'}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {!importResults && (
                            <Upload
                                beforeUpload={async (file) => {
                                    try {
                                        if (/\.xlsx?$/i.test(file.name)) {
                                            const csvFile = await excelFileToCsvFile(file);
                                            setFileList([csvFile]);
                                            message.success('Excel converted to CSV for upload');
                                        } else {
                                            setFileList([file]);
                                        }
                                    } catch (e) {
                                        message.error(e?.message || 'Could not read this file');
                                    }
                                    return false;
                                }}
                                onRemove={() => setFileList([])}
                                fileList={fileList}
                                accept=".csv,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                maxCount={1}
                            >
                                <Button icon={<UploadOutlined />} className="w-full h-24 flex flex-col items-center justify-center gap-2 border-dashed">
                                    <span>Click or drag CSV / Excel (.xlsx) here</span>
                                    <span className="text-gray-400 text-xs font-normal">.csv or .xlsx (first sheet is used)</span>
                                </Button>
                            </Upload>
                        )}
                    </div>
                </Modal>

                <Modal
                    title={viewMode ? 'View Location' : selectedLocation ? 'Edit Location' : 'Add Location'}
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); setSelectedLocation(null); setViewMode(false); }}
                    onOk={viewMode ? undefined : () => form.submit()}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600', loading: saving }}
                    footer={viewMode ? [<Button key="close" onClick={() => { setModalOpen(false); setViewMode(false); setSelectedLocation(null); }}>Close</Button>] : undefined}
                    width={620}
                >
                    {viewMode && selectedLocation ? (
                        <div className="pt-2 space-y-4">
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Location Name</div><div className="text-gray-900">{selectedLocation.name ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Warehouse</div><div className="text-gray-900">{selectedLocation.Zone?.Warehouse ? `${selectedLocation.Zone.Warehouse.name} (${selectedLocation.Zone.Warehouse.code})` : '—'}</div></div>
                            <div className="grid grid-cols-4 gap-3">
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Aisle</div><div className="text-gray-900">{selectedLocation.aisle ?? '—'}</div></div>
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Rack</div><div className="text-gray-900">{selectedLocation.rack ?? '—'}</div></div>
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Shelf</div><div className="text-gray-900">{selectedLocation.shelf ?? '—'}</div></div>
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Bin</div><div className="text-gray-900">{selectedLocation.bin ?? '—'}</div></div>
                            </div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Location Type</div><div className="text-gray-900">{selectedLocation.locationType ? (LOCATION_TYPE_LABELS[selectedLocation.locationType] || selectedLocation.locationType) : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Pick Sequence</div><div className="text-gray-900">{selectedLocation.pickSequence != null ? selectedLocation.pickSequence : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Max Weight (kg)</div><div className="text-gray-900">{selectedLocation.maxWeight != null ? selectedLocation.maxWeight : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Heat Sensitive Location</div><div className="text-gray-900">{selectedLocation.heatSensitive ?? '—'}</div></div>
                        </div>
                    ) : (
                        <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-4">
                            <div className="grid grid-cols-2 gap-4">
                                <Form.Item label="Warehouse" name="warehouseId" rules={[{ required: true, message: 'Select warehouse' }]}>
                                    <Select placeholder="Select warehouse" className="rounded-lg" allowClear onChange={() => form.setFieldValue('zoneId', undefined)}>
                                        {(Array.isArray(warehouses) ? warehouses : []).map(wh => <Option key={wh.id} value={wh.id}>{wh.name} ({wh.code})</Option>)}
                                    </Select>
                                </Form.Item>
                                <Form.Item label="Zone" name="zoneId" rules={[{ required: true, message: 'Select zone' }]}>
                                    <Select placeholder="Select zone (choose warehouse first)" className="rounded-lg" disabled={!selectedWarehouseId} allowClear>
                                        {zonesByWarehouse.map(z => <Option key={z.id} value={z.id}>{z.name} ({z.code})</Option>)}
                                    </Select>
                                </Form.Item>
                            </div>
                            <div className="grid grid-cols-4 gap-3">
                                <Form.Item label="Aisle" name="aisle"><Input placeholder="Aisle" className="rounded-lg" /></Form.Item>
                                <Form.Item label="Rack" name="rack"><Input placeholder="Rack" className="rounded-lg" /></Form.Item>
                                <Form.Item label="Shelf" name="shelf"><Input placeholder="Shelf" className="rounded-lg" /></Form.Item>
                                <Form.Item label="Bin" name="bin"><Input placeholder="Bin" className="rounded-lg" /></Form.Item>
                            </div>
                            <Form.Item label="Manual Name (Overwrites Aisle+Rack parts)" name="name">
                                <Input placeholder="Leave blank to use Aisle+Rack+Shelf+Bin" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Location Type" name="locationType">
                                <Select placeholder="Select location type" className="rounded-lg" allowClear>
                                    <Option value="PICK">Pick</Option>
                                    <Option value="BULK">Bulk</Option>
                                    <Option value="QUARANTINE">Quarantine</Option>
                                    <Option value="STAGING">Staging</Option>
                                </Select>
                            </Form.Item>
                            <div className="grid grid-cols-2 gap-4">
                                <Form.Item label="Pick Sequence" name="pickSequence">
                                    <InputNumber placeholder="Sequence" className="w-full rounded-lg" min={0} />
                                </Form.Item>
                                <Form.Item label="Max Weight (kg)" name="maxWeight">
                                    <InputNumber placeholder="Max weight" className="w-full rounded-lg" min={0} step={0.01} />
                                </Form.Item>
                            </div>
                            <Form.Item label="Heat Sensitive Location" name="heatSensitive">
                                <Select placeholder="Select" className="rounded-lg" allowClear>
                                    <Option value="yes">Yes</Option>
                                    <Option value="no">No</Option>
                                </Select>
                            </Form.Item>
                        </Form>
                    )}
                </Modal>
            </div>
        </MainLayout>
    );
}

