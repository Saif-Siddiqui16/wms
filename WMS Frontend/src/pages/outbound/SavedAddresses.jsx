import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Modal, Form, message, Space, Popconfirm, Card, Badge, Tooltip } from 'antd';
import { PlusOutlined, SearchOutlined, ReloadOutlined, DeleteOutlined, EditOutlined, ContactsOutlined, HomeOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { useAuthStore } from '../../store/authStore';

const { Option } = Select;

export default function SavedAddresses() {
    const { token } = useAuthStore();
    const [form] = Form.useForm();

    // States
    const [addresses, setAddresses] = useState([]);
    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    
    // Filters
    const [selectedClientId, setSelectedClientId] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');

    // Fetch saved addresses & clients
    const fetchData = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        try {
            const [addrRes, clientsRes] = await Promise.all([
                apiRequest('/api/orders/saved-addresses', { method: 'GET' }, token),
                apiRequest('/api/orders/customers', { method: 'GET' }, token)
            ]);
            setAddresses(addrRes?.data || []);
            setClients(clientsRes?.data || []);
        } catch (err) {
            message.error(err?.message || 'Failed to load saved addresses');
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
            form.setFieldsValue({
                customerId: record.customerId,
                recipientName: record.recipientName,
                email: record.email || '',
                phone: record.phone || '',
                addressLine1: record.addressLine1,
                addressLine2: record.addressLine2 || '',
                addressLine3: record.addressLine3 || '',
                town: record.town,
                county: record.county || '',
                postcode: record.postcode,
                country: record.country || 'UNITED KINGDOM'
            });
        } else {
            setEditingId(null);
            // Pre-select currently active client filter in the modal, if applicable
            form.setFieldsValue({
                customerId: selectedClientId || undefined,
                country: 'UNITED KINGDOM'
            });
        }
        setModalOpen(true);
    };

    // Save Address handler
    const handleSaveAddress = async () => {
        try {
            setSaving(true);
            const values = await form.validateFields();
            
            let res;
            if (editingId) {
                // Update
                res = await apiRequest(`/api/orders/saved-addresses/${editingId}`, {
                    method: 'PUT',
                    body: JSON.stringify(values)
                }, token);
            } else {
                // Create
                res = await apiRequest('/api/orders/saved-addresses', {
                    method: 'POST',
                    body: JSON.stringify(values)
                }, token);
            }

            if (res && (res.success || res.data?.success || res)) {
                message.success(editingId ? 'Address updated successfully' : 'Address created successfully');
                setModalOpen(false);
                fetchData();
            }
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to save address');
        } finally {
            setSaving(false);
        }
    };

    // Delete Address handler
    const handleDeleteAddress = async (id) => {
        try {
            const res = await apiRequest(`/api/orders/saved-addresses/${id}`, {
                method: 'DELETE'
            }, token);
            if (res && (res.success || res.data?.success || res)) {
                message.success('Address deleted successfully');
                fetchData();
            }
        } catch (err) {
            message.error(err?.message || 'Failed to delete address');
        }
    };

    // Filter address list based on selected client and search input
    const filteredAddresses = addresses.filter(addr => {
        const matchesClient = !selectedClientId || addr.customerId === selectedClientId;
        
        const query = searchQuery.toLowerCase().trim();
        const matchesSearch = !query || 
            addr.recipientName?.toLowerCase().includes(query) ||
            addr.addressLine1?.toLowerCase().includes(query) ||
            addr.town?.toLowerCase().includes(query) ||
            addr.postcode?.toLowerCase().includes(query) ||
            addr.email?.toLowerCase().includes(query) ||
            addr.Client?.name?.toLowerCase().includes(query);

        return matchesClient && matchesSearch;
    });

    return (
        <MainLayout>
            <div className="space-y-6 pb-12 w-full max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 shadow-sm border border-blue-100">
                            <ContactsOutlined className="text-lg" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-semibold text-slate-800 font-sans tracking-tight">Saved Addresses</h1>
                            <p className="text-gray-400 text-xs mt-0.5">Manage and maintain client-specific customer shipping addresses</p>
                        </div>
                    </div>
                    <Space size="middle">
                        <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading} className="rounded-lg h-9 text-xs">
                            Reload
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={() => handleOpenModal()}
                            className="rounded-lg h-9 bg-blue-600 border-blue-600 hover:bg-blue-700 text-xs flex items-center gap-1"
                        >
                            Add Address
                        </Button>
                    </Space>
                </div>

                {/* Filter and search toolbar */}
                <Card className="rounded-2xl border-0 shadow-sm bg-gradient-to-r from-slate-50 to-white">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="w-full md:w-80">
                            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Filter by Client</div>
                            <Select
                                allowClear
                                showSearch
                                placeholder="All Clients / Scopes"
                                optionFilterProp="children"
                                value={selectedClientId}
                                onChange={setSelectedClientId}
                                className="w-full rounded-xl"
                                style={{ height: '40px' }}
                            >
                                {clients.map(c => (
                                    <Option key={c.id} value={c.id}>
                                        {c.name} {c.code ? `(${c.code})` : ''}
                                    </Option>
                                ))}
                            </Select>
                        </div>
                        
                        <div className="flex-1">
                            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Search Addresses</div>
                            <Input
                                placeholder="Search by recipient name, address, city or postcode..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="rounded-xl h-10"
                                prefix={<SearchOutlined className="text-slate-400 mr-1.5" />}
                                allowClear
                            />
                        </div>
                    </div>
                </Card>

                {/* Main Table */}
                <Card className="rounded-2xl border-0 shadow-sm p-0 overflow-hidden">
                    <Table
                        dataSource={filteredAddresses}
                        rowKey="id"
                        loading={loading}
                        pagination={{ pageSize: 10 }}
                        className="w-full"
                        columns={[
                            {
                                title: 'Client Scope',
                                key: 'client',
                                width: 180,
                                render: (_, record) => {
                                    const clientName = record.Client?.name || 'Default / Shared';
                                    const clientCode = record.Client?.code || 'DFT';
                                    return (
                                        <div className="flex flex-col">
                                            <span className="font-semibold text-slate-700 text-sm">{clientName}</span>
                                            {record.Client?.code && (
                                                <span className="text-[10px] text-slate-400 font-mono mt-0.5">{clientCode}</span>
                                            )}
                                        </div>
                                    );
                                }
                            },
                            {
                                title: 'Recipient Details',
                                key: 'recipient',
                                width: 220,
                                render: (_, record) => (
                                    <div className="flex flex-col">
                                        <span className="font-bold text-slate-800 text-sm">{record.recipientName}</span>
                                        {record.email && (
                                            <span className="text-xs text-slate-500 mt-0.5">{record.email}</span>
                                        )}
                                        {record.phone && (
                                            <span className="text-[11px] text-slate-400 mt-0.5">{record.phone}</span>
                                        )}
                                    </div>
                                )
                            },
                            {
                                title: 'Address Line',
                                key: 'address',
                                render: (_, record) => {
                                    const lines = [record.addressLine1, record.addressLine2, record.addressLine3].filter(Boolean);
                                    return (
                                        <div className="flex flex-col text-slate-600 text-xs">
                                            <span>{lines.join(', ')}</span>
                                        </div>
                                    );
                                }
                            },
                            {
                                title: 'Town / City',
                                dataIndex: 'town',
                                key: 'town',
                                width: 140
                            },
                            {
                                title: 'Postcode',
                                dataIndex: 'postcode',
                                key: 'postcode',
                                width: 120,
                                render: (p) => <span className="font-mono bg-slate-50 border border-slate-100 text-slate-700 px-2 py-0.5 rounded text-xs">{p}</span>
                            },
                            {
                                title: 'Country',
                                dataIndex: 'country',
                                key: 'country',
                                width: 150
                            },
                            {
                                title: 'Actions',
                                key: 'actions',
                                width: 120,
                                align: 'right',
                                render: (_, record) => (
                                    <Space size="middle">
                                        <Tooltip title="Edit address details">
                                            <Button
                                                type="text"
                                                icon={<EditOutlined className="text-blue-500" />}
                                                onClick={() => handleOpenModal(record)}
                                                className="hover:bg-blue-50/50 rounded-lg"
                                            />
                                        </Tooltip>
                                        <Tooltip title="Delete address">
                                            <Popconfirm
                                                title="Delete Address"
                                                description="Are you sure you want to delete this saved address?"
                                                okText="Delete"
                                                cancelText="Cancel"
                                                okButtonProps={{ danger: true }}
                                                onConfirm={() => handleDeleteAddress(record.id)}
                                            >
                                                <Button
                                                    type="text"
                                                    danger
                                                    icon={<DeleteOutlined />}
                                                    className="hover:bg-rose-50/50 rounded-lg"
                                                />
                                            </Popconfirm>
                                        </Tooltip>
                                    </Space>
                                )
                            }
                        ]}
                    />
                </Card>

                {/* Add/Edit Modal */}
                <Modal
                    open={modalOpen}
                    title={<h3 className="text-lg font-bold text-slate-800 flex items-center gap-2"><HomeOutlined className="text-blue-600" /> {editingId ? 'Edit Saved Address' : 'Add New Address'}</h3>}
                    okText={editingId ? 'Save Changes' : 'Add Address'}
                    cancelText="Cancel"
                    onCancel={() => setModalOpen(false)}
                    onOk={handleSaveAddress}
                    confirmLoading={saving}
                    width={640}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600 hover:bg-blue-700 rounded-xl px-5 h-10 text-xs font-semibold' }}
                    cancelButtonProps={{ className: 'rounded-xl px-5 h-10 text-xs font-medium' }}
                >
                    <Form
                        form={form}
                        layout="vertical"
                        className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5"
                    >
                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Client / Customer</span>}
                            name="customerId"
                            rules={[{ required: true, message: 'Please assign this address to a client' }]}
                            className="md:col-span-2"
                        >
                            <Select
                                showSearch
                                placeholder="Assign to client"
                                optionFilterProp="children"
                                className="rounded-xl h-10"
                                onChange={(val) => {
                                    const client = clients.find(c => c.id === val);
                                    if (client) {
                                        form.setFieldsValue({
                                            recipientName: client.contactPerson || client.name || '',
                                            email: client.email || '',
                                            phone: client.phone || '',
                                            addressLine1: client.address || '',
                                            addressLine2: '',
                                            addressLine3: '',
                                            town: client.city || '',
                                            county: client.state || '',
                                            postcode: client.postcode || '',
                                            country: client.country || 'UNITED KINGDOM'
                                        });
                                    }
                                }}
                            >
                                {clients.map(c => (
                                    <Option key={c.id} value={c.id}>{c.name}</Option>
                                ))}
                            </Select>
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Recipient Name</span>}
                            name="recipientName"
                            rules={[{ required: true, message: 'Recipient name is required' }]}
                        >
                            <Input placeholder="John Doe" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Email Address</span>}
                            name="email"
                        >
                            <Input placeholder="john@example.com" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Phone Number</span>}
                            name="phone"
                        >
                            <Input placeholder="+44 7123 456789" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Address Line 1</span>}
                            name="addressLine1"
                            rules={[{ required: true, message: 'Address Line 1 is required' }]}
                            className="md:col-span-2"
                        >
                            <Input placeholder="123 High Street" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Address Line 2 (Optional)</span>}
                            name="addressLine2"
                            className="md:col-span-2"
                        >
                            <Input placeholder="Apartment, suite, unit, etc." className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Address Line 3 (Optional)</span>}
                            name="addressLine3"
                            className="md:col-span-2"
                        >
                            <Input placeholder="Industrial estate, building, etc." className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Town / City</span>}
                            name="town"
                            rules={[{ required: true, message: 'Town/City is required' }]}
                        >
                            <Input placeholder="London" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">County / State</span>}
                            name="county"
                        >
                            <Input placeholder="Greater London" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Postcode</span>}
                            name="postcode"
                            rules={[{ required: true, message: 'Postcode is required' }]}
                        >
                            <Input placeholder="EC1A 1BB" className="rounded-xl h-10" />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Country</span>}
                            name="country"
                            rules={[{ required: true, message: 'Country is required' }]}
                        >
                            <Input placeholder="UNITED KINGDOM" className="rounded-xl h-10" />
                        </Form.Item>
                    </Form>
                </Modal>
            </div>
        </MainLayout>
    );
}
