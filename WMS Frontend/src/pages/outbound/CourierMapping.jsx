import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Modal, Form, message, Space, Popconfirm, Card, Tooltip, Upload, Typography } from 'antd';
import { PlusOutlined, SearchOutlined, ReloadOutlined, DeleteOutlined, EditOutlined, ApiOutlined, UploadOutlined, DownloadOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { useAuthStore } from '../../store/authStore';

const { Option } = Select;

export default function CourierMapping() {
    const { token } = useAuthStore();
    const [form] = Form.useForm();
    
    // States
    const [mappings, setMappings] = useState([]);
    const [loading, setLoading] = useState(false);
    const [availableServices, setAvailableServices] = useState({});
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCourier, setSelectedCourier] = useState(null);

    // Manage Service Codes states
    const [manageCodesOpen, setManageCodesOpen] = useState(false);
    const [servicesList, setServicesList] = useState([]);
    const [servicesLoading, setServicesLoading] = useState(false);
    const [submittingService, setSubmittingService] = useState(false);
    const [serviceSearch, setServiceSearch] = useState('');
    const [serviceForm] = Form.useForm();
    const [editingServiceId, setEditingServiceId] = useState(null);
    const [csvLoading, setCsvLoading] = useState(false);

    const fetchServicesList = useCallback(async () => {
        if (!token) return;
        setServicesLoading(true);
        try {
            const res = await apiRequest('/api/orders/courier-services', { method: 'GET' }, token);
            setServicesList(res?.data || []);
        } catch (err) {
            message.error('Failed to load courier services list');
        } finally {
            setServicesLoading(false);
        }
    }, [token]);

    useEffect(() => {
        if (manageCodesOpen) {
            fetchServicesList();
        }
    }, [manageCodesOpen, fetchServicesList]);

    const handleSaveService = async () => {
        try {
            setSubmittingService(true);
            const values = await serviceForm.validateFields();
            if (editingServiceId) {
                await apiRequest(`/api/orders/courier-services/${editingServiceId}`, {
                    method: 'PUT',
                    body: JSON.stringify(values)
                }, token);
                message.success('Courier service updated successfully');
            } else {
                await apiRequest('/api/orders/courier-services', {
                    method: 'POST',
                    body: JSON.stringify(values)
                }, token);
                message.success('Courier service created successfully');
            }
            serviceForm.resetFields();
            setEditingServiceId(null);
            fetchServicesList();
            fetchData(); // Refresh mapped service options dropdown
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to save courier service');
        } finally {
            setSubmittingService(false);
        }
    };

    const handleDeleteService = async (serviceId) => {
        try {
            await apiRequest(`/api/orders/courier-services/${serviceId}`, {
                method: 'DELETE'
            }, token);
            message.success('Courier service deleted successfully');
            fetchServicesList();
            fetchData(); // Refresh mapped options dropdown
        } catch (err) {
            message.error(err?.message || 'Failed to delete courier service');
        }
    };

    const parseCourierServicesCSV = (text) => {
        const lines = text.split(/\r?\n/);
        if (lines.length === 0) return [];
        const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            const values = lines[i].split(',').map(v => v.trim().replace(/^"|"$/g, ''));
            if (values.length < headers.length) continue;
            const obj = {};
            headers.forEach((h, idx) => {
                obj[h] = values[idx];
            });
            rows.push(obj);
        }
        return rows;
    };

    const handleDownloadTemplate = () => {
        const headers = ['Courier', 'Service Code', 'Service Name'];
        const sampleRow = ['Royal Mail', 'CRL', 'Royal Mail 24 - CRL'];
        const csvContent = [headers.join(','), sampleRow.join(',')].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Courier_Services_Import_Template.csv';
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleImportServices = async (file) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target.result;
            try {
                setCsvLoading(true);
                const rows = parseCourierServicesCSV(text);
                if (rows.length === 0) {
                    message.error('No rows found in CSV');
                    setCsvLoading(false);
                    return;
                }
                const res = await apiRequest('/api/orders/courier-services/import-csv', {
                    method: 'POST',
                    body: JSON.stringify({ rows })
                }, token);
                message.success(`Successfully imported ${res?.count || rows.length} courier service codes!`);
                fetchServicesList();
                fetchData();
            } catch (err) {
                message.error(err?.data?.message || err?.message || 'Import failed');
            } finally {
                setCsvLoading(false);
            }
        };
        reader.readAsText(file);
        return false;
    };

    // Fetch mappings & available courier services
    const fetchData = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        try {
            const [mappingsRes, servicesRes] = await Promise.all([
                apiRequest('/api/orders/courier-mappings', { method: 'GET' }, token),
                apiRequest('/api/orders/courier-mappings/available-services', { method: 'GET' }, token)
            ]);
            setMappings(mappingsRes?.data || []);
            setAvailableServices(servicesRes?.data || {});
        } catch (err) {
            message.error(err?.message || 'Failed to load courier mappings data');
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Handle open Modal (Create/Edit)
    const handleOpenModal = (record = null) => {
        form.resetFields();
        if (record) {
            setEditingId(record.id);
            setSelectedCourier(record.courierName);
            form.setFieldsValue({
                requestedService: record.requestedService,
                courierName: record.courierName,
                courierService: record.courierService
            });
        } else {
            setEditingId(null);
            setSelectedCourier(null);
        }
        setModalOpen(true);
    };

    // Save mappings handler
    const handleSaveMapping = async () => {
        try {
            setSaving(true);
            const values = await form.validateFields();
            
            let res;
            if (editingId) {
                // Update
                res = await apiRequest(`/api/orders/courier-mappings/${editingId}`, {
                    method: 'PUT',
                    body: JSON.stringify(values)
                }, token);
            } else {
                // Create
                res = await apiRequest('/api/orders/courier-mappings', {
                    method: 'POST',
                    body: JSON.stringify(values)
                }, token);
            }

            if (res && (res.success || res.data?.success || res)) {
                message.success(editingId ? 'Mapping updated successfully' : 'Mapping created successfully');
                setModalOpen(false);
                fetchData();
            }
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to save courier mapping');
        } finally {
            setSaving(false);
        }
    };

    // Delete mapping handler
    const handleDeleteMapping = async (id) => {
        try {
            const res = await apiRequest(`/api/orders/courier-mappings/${id}`, {
                method: 'DELETE'
            }, token);
            if (res && (res.success || res.data?.success || res)) {
                message.success('Mapping deleted successfully');
                fetchData();
            }
        } catch (err) {
            message.error(err?.message || 'Failed to delete courier mapping');
        }
    };

    // Filters mappings list
    const filteredMappings = mappings.filter(m => {
        const query = searchQuery.toLowerCase();
        return (
            m.requestedService?.toLowerCase().includes(query) ||
            m.courierName?.toLowerCase().includes(query) ||
            m.courierService?.toLowerCase().includes(query)
        );
    });

    return (
        <MainLayout>
            <div className="space-y-6 pb-12 w-full max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 shadow-sm border border-blue-100">
                            <ApiOutlined className="text-lg" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-semibold text-slate-800">Courier Mappings</h1>
                            <p className="text-gray-400 text-xs mt-0.5">Map storefront requested shipping options to active courier services</p>
                        </div>
                    </div>
                    <Space size="middle">
                        <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading} className="rounded-lg h-9 text-xs">
                            Sync
                        </Button>
                        <Button
                            icon={<ApiOutlined />}
                            onClick={() => setManageCodesOpen(true)}
                            className="rounded-lg h-9 text-xs flex items-center gap-1 bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700"
                        >
                            Manage Service Codes
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={() => handleOpenModal()}
                            className="rounded-lg h-9 bg-blue-600 border-blue-600 hover:bg-blue-700 text-xs flex items-center gap-1"
                        >
                            Add Mapping
                        </Button>
                    </Space>
                </div>

                {/* Search / Filter Section */}
                <Card className="rounded-2xl border-0 shadow-sm">
                    <div className="max-w-md">
                        <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Search mappings</label>
                        <Input
                            prefix={<SearchOutlined className="text-gray-400 mr-1.5" />}
                            placeholder="Search by Marketplace method, Courier, or mapped service..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="rounded-xl h-10 text-xs"
                            allowClear
                        />
                    </div>
                </Card>

                {/* Mappings Table */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                    <Table
                        dataSource={filteredMappings}
                        loading={loading}
                        rowKey="id"
                        bordered
                        columns={[
                            {
                                title: 'Marketplace Service (Requested Service Name)',
                                dataIndex: 'requestedService',
                                key: 'requestedService',
                                render: (text) => <span className="font-semibold text-slate-800 text-xs font-mono">{text}</span>
                            },
                            {
                                title: 'Mapped Courier',
                                dataIndex: 'courierName',
                                key: 'courierName',
                                width: 220,
                                render: (courier) => {
                                    const c = (courier || '').toUpperCase();
                                    let color = 'bg-slate-100 text-slate-700 border border-slate-200';
                                    if (c.includes('DPD')) color = 'bg-red-50 text-red-600 border border-red-100 font-bold';
                                    else if (c.includes('ROYAL') || c.includes('MAIL')) color = 'bg-red-50 text-red-700 border border-red-200';
                                    else if (c.includes('PARCEL') || c.includes('FORCE')) color = 'bg-blue-50 text-blue-700 border border-blue-200';
                                    return <span className={`text-[10px] px-2.5 py-1 rounded-lg scale-90 ${color}`} style={{ display: 'inline-block' }}>{courier}</span>;
                                }
                            },
                            {
                                title: 'Mapped Courier Service Product',
                                dataIndex: 'courierService',
                                key: 'courierService',
                                render: (text) => <span className="text-slate-600 font-medium text-xs">{text || '—'}</span>
                            },
                            {
                                title: 'Actions',
                                key: 'actions',
                                width: 140,
                                align: 'center',
                                render: (_, record) => (
                                    <Space size="middle">
                                        <Tooltip title="Edit Mapping">
                                            <Button
                                                type="text"
                                                icon={<EditOutlined className="text-blue-500" />}
                                                onClick={() => handleOpenModal(record)}
                                                className="hover:bg-slate-50 rounded-lg flex items-center justify-center"
                                            />
                                        </Tooltip>
                                        <Tooltip title="Delete Mapping">
                                            <Popconfirm
                                                title="Delete this courier mapping rule?"
                                                onConfirm={() => handleDeleteMapping(record.id)}
                                                okText="Yes"
                                                cancelText="No"
                                            >
                                                <Button
                                                    type="text"
                                                    danger
                                                    icon={<DeleteOutlined />}
                                                    className="hover:bg-rose-50 rounded-lg flex items-center justify-center"
                                                />
                                            </Popconfirm>
                                        </Tooltip>
                                    </Space>
                                )
                            }
                        ]}
                        pagination={{
                            pageSize: 15,
                            showSizeChanger: false,
                            showTotal: (total) => `Total ${total} mapping rule(s)`
                        }}
                        className="bordered-spreadsheet-table"
                        size="small"
                    />
                </div>

                {/* Add/Edit Modal */}
                <Modal
                    title={
                        <div className="flex items-center gap-2 text-slate-800">
                            <ApiOutlined className="text-blue-600 text-lg" />
                            <span className="text-base font-bold">{editingId ? 'Edit Courier Mapping Rule' : 'Create Courier Mapping Rule'}</span>
                        </div>
                    }
                    open={modalOpen}
                    onCancel={() => setModalOpen(false)}
                    confirmLoading={saving}
                    onOk={handleSaveMapping}
                    width={480}
                    okText={editingId ? 'Save Changes' : 'Create Rule'}
                    cancelText="Cancel"
                    styles={{ body: { paddingBottom: 0 } }}
                >
                    <Form
                        form={form}
                        layout="vertical"
                        className="py-4 space-y-4"
                        initialValues={{ courierName: undefined, courierService: undefined }}
                    >
                        <Form.Item
                            name="requestedService"
                            label="Marketplace Shipping Method (Requested Service)"
                            rules={[{ required: true, message: 'Please enter the storefront service name' }]}
                            tooltip="Exactly as imported from Shopify/Amazon or typed in CSV. (e.g. Standard Shipping)"
                        >
                            <Input placeholder="e.g. Expedited, Standard Shipping" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            name="courierName"
                            label="Select Courier Carrier"
                            rules={[{ required: true, message: 'Please select a courier' }]}
                        >
                            <Select
                                placeholder="Select Courier"
                                onChange={(val) => {
                                    setSelectedCourier(val);
                                    form.setFieldValue('courierService', undefined); // Reset service choice
                                }}
                                className="w-full h-10 [&_.ant-select-selector]:h-10 [&_.ant-select-selector]:items-center [&_.ant-select-selector]:rounded-xl"
                            >
                                <Option value="Royal Mail">Royal Mail</Option>
                                <Option value="Parcel Force">Parcel Force</Option>
                                <Option value="DPD">DPD</Option>
                            </Select>
                        </Form.Item>

                        <Form.Item
                            name="courierService"
                            label="Select Courier Shipping Service"
                            rules={[{ required: true, message: 'Please select a shipping service' }]}
                        >
                            <Select
                                placeholder={selectedCourier ? "Select Service Product" : "Please select courier first"}
                                disabled={!selectedCourier}
                                className="w-full h-10 [&_.ant-select-selector]:h-10 [&_.ant-select-selector]:items-center [&_.ant-select-selector]:rounded-xl"
                            >
                                {(availableServices[selectedCourier] || []).map(srv => (
                                    <Option key={srv} value={srv}>{srv}</Option>
                                ))}
                            </Select>
                        </Form.Item>
                    </Form>
                </Modal>

                {/* Manage Service Codes Modal */}
                <Modal
                    title={
                        <div className="flex items-center justify-between w-full pr-6">
                            <div className="flex items-center gap-2 text-slate-800">
                                <ApiOutlined className="text-blue-600 text-lg" />
                                <span className="text-base font-bold">Manage Courier Service Codes</span>
                            </div>
                            <Space size="small">
                                <Button
                                    icon={<DownloadOutlined />}
                                    onClick={handleDownloadTemplate}
                                    className="rounded-lg text-xs flex items-center gap-1"
                                >
                                    Template
                                </Button>
                                <Upload
                                    accept=".csv"
                                    showUploadList={false}
                                    beforeUpload={handleImportServices}
                                    disabled={csvLoading}
                                >
                                    <Button
                                        icon={<UploadOutlined />}
                                        loading={csvLoading}
                                        className="rounded-lg text-xs flex items-center gap-1 bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
                                    >
                                        Import CSV
                                    </Button>
                                </Upload>
                            </Space>
                        </div>
                    }
                    open={manageCodesOpen}
                    onCancel={() => {
                        setManageCodesOpen(false);
                        serviceForm.resetFields();
                        setEditingServiceId(null);
                    }}
                    footer={null}
                    width={720}
                    styles={{ body: { paddingBottom: 12 } }}
                >
                    <div className="py-4 space-y-4">
                        {/* Inline Form */}
                        <Form
                            form={serviceForm}
                            layout="vertical"
                            onFinish={handleSaveService}
                            className="bg-slate-50 p-4 rounded-xl border border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
                        >
                            <Form.Item
                                name="courier"
                                label={<span className="text-[11px] font-semibold text-slate-500 uppercase">Courier</span>}
                                rules={[{ required: true, message: 'Required' }]}
                                className="mb-0"
                            >
                                <Select placeholder="Select" className="w-full h-9 rounded-lg">
                                    <Option value="Royal Mail">Royal Mail</Option>
                                    <Option value="Parcel Force">Parcel Force</Option>
                                    <Option value="DPD">DPD</Option>
                                </Select>
                            </Form.Item>
                            <Form.Item
                                name="serviceCode"
                                label={<span className="text-[11px] font-semibold text-slate-500 uppercase">Service Code</span>}
                                rules={[{ required: true, message: 'Required' }]}
                                className="mb-0"
                            >
                                <Input placeholder="e.g. CRL" className="h-9 rounded-lg" />
                            </Form.Item>
                            <Form.Item
                                name="serviceName"
                                label={<span className="text-[11px] font-semibold text-slate-500 uppercase">Service Name</span>}
                                rules={[{ required: true, message: 'Required' }]}
                                className="mb-0"
                            >
                                <Input placeholder="e.g. Royal Mail 24" className="h-9 rounded-lg" />
                            </Form.Item>
                            <Form.Item className="mb-0">
                                <Space className="w-full">
                                    <Button type="primary" htmlType="submit" loading={submittingService} className="bg-blue-600 hover:bg-blue-700 border-blue-600 rounded-lg h-9 text-xs w-full font-semibold">
                                        {editingServiceId ? 'Update' : 'Add Code'}
                                    </Button>
                                    {editingServiceId && (
                                        <Button onClick={() => {
                                            setEditingServiceId(null);
                                            serviceForm.resetFields();
                                        }} className="rounded-lg h-9 text-xs">
                                            Cancel
                                        </Button>
                                    )}
                                </Space>
                            </Form.Item>
                        </Form>

                        {/* Search and Table */}
                        <div className="space-y-2">
                            <Input
                                prefix={<SearchOutlined className="text-gray-400 mr-1.5" />}
                                placeholder="Search by Courier, Code, or Name..."
                                value={serviceSearch}
                                onChange={(e) => setServiceSearch(e.target.value)}
                                className="rounded-xl h-9 text-xs"
                                allowClear
                            />
                            <Table
                                dataSource={servicesList.filter(s => {
                                    const q = serviceSearch.toLowerCase();
                                    return s.courier?.toLowerCase().includes(q) ||
                                           s.serviceCode?.toLowerCase().includes(q) ||
                                           s.serviceName?.toLowerCase().includes(q);
                                })}
                                loading={servicesLoading}
                                rowKey="id"
                                bordered
                                size="small"
                                columns={[
                                    { title: 'Courier', dataIndex: 'courier', key: 'courier', width: 140 },
                                    { title: 'Service Code', dataIndex: 'serviceCode', key: 'serviceCode', width: 120, render: (t) => <code className="text-rose-600 font-bold bg-rose-50 px-1.5 py-0.5 rounded text-[10px]">{t}</code> },
                                    { title: 'Service Name', dataIndex: 'serviceName', key: 'serviceName' },
                                    {
                                        title: 'Actions',
                                        key: 'actions',
                                        width: 100,
                                        align: 'center',
                                        render: (_, s) => (
                                            <Space size="small">
                                                <Button
                                                    type="text"
                                                    icon={<EditOutlined className="text-blue-500" />}
                                                    onClick={() => {
                                                        setEditingServiceId(s.id);
                                                        serviceForm.setFieldsValue({
                                                            courier: s.courier,
                                                            serviceCode: s.serviceCode,
                                                            serviceName: s.serviceName
                                                        });
                                                    }}
                                                    size="small"
                                                />
                                                <Popconfirm
                                                    title="Delete this service code?"
                                                    onConfirm={() => handleDeleteService(s.id)}
                                                    okText="Yes"
                                                    cancelText="No"
                                                >
                                                    <Button
                                                        type="text"
                                                        danger
                                                        icon={<DeleteOutlined />}
                                                        size="small"
                                                    />
                                                </Popconfirm>
                                            </Space>
                                        )
                                    }
                                ]}
                                pagination={{ pageSize: 5, showSizeChanger: false }}
                            />
                        </div>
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
                    padding: 6px 10px !important;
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
                    padding: 6px 10px !important;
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
                  .bordered-spreadsheet-table .ant-table-tbody > tr:hover > td {
                    background-color: #eff6ff !important;
                  }
                `}} />
            </div>
        </MainLayout>
    );
}
