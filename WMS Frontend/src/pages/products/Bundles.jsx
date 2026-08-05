import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Table, Button, Tag, Card, Space, Form, Input, Select, InputNumber, Modal, Divider, message, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, MinusCircleOutlined, ReloadOutlined, SearchOutlined, BoxPlotOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../utils';

const { Search } = Input;
const { Option } = Select;
const { TextArea } = Input;

const DRAFT_KEY = 'bundle-create:draft:v1';

export default function Bundles() {
    const { token, user } = useAuthStore();
    const location = useLocation();
    const [loading, setLoading] = useState(false);
    const [bundles, setBundles] = useState([]);
    const [products, setProducts] = useState([]);
    const [companies, setCompanies] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [selectedBundle, setSelectedBundle] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [viewMode, setViewMode] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const isSuperAdmin = user?.role === 'super_admin';
    const bundleItems = Form.useWatch('bundleItems', form) || [];

    const fetchBundles = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const data = await apiRequest('/api/bundles', { method: 'GET' }, token);
            setBundles(Array.isArray(data?.data) ? data.data : []);
        } catch (err) {
            message.error(err.message || 'Failed to load bundles');
            setBundles([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    const fetchProducts = useCallback(async () => {
        if (!token) return;
        try {
            const data = await apiRequest('/api/inventory/products', { method: 'GET' }, token);
            setProducts(Array.isArray(data?.data) ? data.data : []);
        } catch {
            setProducts([]);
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
        if (token) {
            fetchBundles();
            fetchProducts();
            if (isSuperAdmin) fetchCompanies();
        }
    }, [token, fetchBundles, fetchProducts, isSuperAdmin, fetchCompanies]);

    // Restore Draft on opening Create/Edit Bundle
    useEffect(() => {
        if (!isFormOpen) return;
        const key = selectedBundle ? `bundle-edit:draft:${selectedBundle.id}` : DRAFT_KEY;
        const saved = localStorage.getItem(key);
        if (!saved) return;
        try {
            const parsed = JSON.parse(saved);
            form.setFieldsValue({
                name: parsed.name || undefined,
                sku: parsed.sku || undefined,
                description: parsed.description || undefined,
                costPrice: parsed.costPrice || undefined,
                sellingPrice: parsed.sellingPrice || undefined,
                status: parsed.status || 'ACTIVE',
                bundleItems: Array.isArray(parsed.bundleItems) ? parsed.bundleItems : [{}],
            });
            message.info(selectedBundle ? 'Restored your unsaved draft edits' : 'Restored your draft bundle');
        } catch (_) {
            // ignore
        }
    }, [isFormOpen, selectedBundle, form]);

    // Periodically Sync Draft
    useEffect(() => {
        if (!isFormOpen) return;
        const key = selectedBundle ? `bundle-edit:draft:${selectedBundle.id}` : DRAFT_KEY;
        const syncDraft = () => {
            const values = form.getFieldsValue();
            const payload = {
                name: values.name || '',
                sku: values.sku || '',
                description: values.description || '',
                costPrice: values.costPrice || null,
                sellingPrice: values.sellingPrice || null,
                status: values.status || 'ACTIVE',
                bundleItems: values.bundleItems || [],
            };
            localStorage.setItem(key, JSON.stringify(payload));
        };
        const id = setInterval(syncDraft, 1500);
        return () => clearInterval(id);
    }, [isFormOpen, selectedBundle, form]);

    useEffect(() => {
        const searchParams = new URLSearchParams(location.search);
        if (searchParams.get('create') === 'true') {
            setSelectedBundle(null);
            setViewMode(false);
            form.resetFields();
            form.setFieldsValue({ bundleItems: [{}], status: 'ACTIVE' });
            setIsFormOpen(true);
            window.history.replaceState(null, '', window.location.pathname);
        }
    }, [location, form]);

    // Auto-calculate cost and selling price from bundle components
    useEffect(() => {
        if (!isFormOpen || viewMode) return;
        const items = bundleItems.filter(i => i?.productId && i?.quantity > 0);
        if (items.length === 0) return;
        let totalCost = 0;
        let totalSelling = 0;
        for (const it of items) {
            const p = products.find(pr => pr.id === it.productId);
            if (p) {
                if (p.costPrice != null) totalCost += Number(p.costPrice) * Number(it.quantity);
                if (p.price != null) totalSelling += Number(p.price) * Number(it.quantity);
            }
        }
        if (totalCost > 0) form.setFieldValue('costPrice', Math.round(totalCost * 100) / 100);
        if (totalSelling > 0) form.setFieldValue('sellingPrice', Math.round(totalSelling * 100) / 100);
    }, [bundleItems, products, isFormOpen, viewMode, form]);

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            const payload = {
                name: values.name,
                sku: values.sku,
                description: values.description || null,
                sellingPrice: values.sellingPrice,
                costPrice: values.costPrice ?? 0,
                status: values.status || 'ACTIVE',
                bundleItems: (values.bundleItems || []).filter(i => i?.productId && i?.quantity > 0).map(i => ({ productId: i.productId, quantity: i.quantity })),
            };
            if (isSuperAdmin && !selectedBundle) payload.companyId = values.companyId;
            if (selectedBundle) {
                await apiRequest(`/api/bundles/${selectedBundle.id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
                message.success('Bundle updated');
            } else {
                await apiRequest('/api/bundles', { method: 'POST', body: JSON.stringify(payload) }, token);
                message.success('Bundle created');
            }
            localStorage.removeItem(DRAFT_KEY);
            if (selectedBundle) {
                localStorage.removeItem(`bundle-edit:draft:${selectedBundle.id}`);
            }
            setIsFormOpen(false);
            form.resetFields();
            setSelectedBundle(null);
            fetchBundles();
        } catch (err) {
            message.error(err.message || 'Bundle save failed');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/bundles/${id}`, { method: 'DELETE' }, token);
            message.success('Bundle deleted');
            fetchBundles();
        } catch (err) {
            message.error(err?.message || 'Delete failed');
        }
    };

    const handleBack = () => {
        const isDirty = form.isFieldsTouched();
        if (isDirty) {
            Modal.confirm({
                title: 'Discard Draft?',
                content: 'You have unsaved changes in this bundle form. Do you want to keep your draft or discard it completely?',
                okText: 'Keep Draft & Go Back',
                cancelText: 'Discard & Go Back',
                okButtonProps: { className: 'bg-blue-600 border-blue-600' },
                cancelButtonProps: { className: 'bg-red-500 border-red-500 hover:bg-red-600', danger: true },
                onOk: () => {
                    // Keep draft, just go back
                    setIsFormOpen(false);
                    setSelectedBundle(null);
                    form.resetFields();
                },
                onCancel: () => {
                    // Discard draft completely
                    localStorage.removeItem(DRAFT_KEY);
                    if (selectedBundle) {
                        localStorage.removeItem(`bundle-edit:draft:${selectedBundle.id}`);
                    }
                    setIsFormOpen(false);
                    setSelectedBundle(null);
                    form.resetFields();
                }
            });
        } else {
            setIsFormOpen(false);
            setSelectedBundle(null);
            form.resetFields();
        }
    };

    const filteredBundles = bundles.filter(b => {
        if (!searchText) return true;
        const s = searchText.toLowerCase();
        return (b.sku || '').toLowerCase().includes(s) || (b.name || '').toLowerCase().includes(s);
    });

    const activeCount = bundles.filter(b => b.status === 'ACTIVE').length;
    const margins = bundles.filter(b => b.sellingPrice > 0 && b.costPrice != null).map(b => ((b.sellingPrice - b.costPrice) / b.sellingPrice) * 100);
    const avgMargin = margins.length ? (margins.reduce((a, b) => a + b, 0) / margins.length).toFixed(1) : null;

    const columns = [
        { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 120, render: (v) => <span className="font-medium text-blue-600">{v || '—'}</span> },
        { title: 'Bundle Name', dataIndex: 'name', key: 'name', render: (v) => <span className="flex items-center gap-2"><BoxPlotOutlined className="text-gray-400" />{v || '—'}</span> },
        { title: 'Items', key: 'items', width: 80, render: (_, r) => <Tag color="blue" className="font-normal">{(r.bundleItems?.length || 0)}</Tag> },
        { title: 'Cost Price', dataIndex: 'costPrice', key: 'cost', width: 120, render: (v) => <span className="text-gray-600">{v != null ? formatCurrency(v) : '—'}</span> },
        { title: 'Selling Price', dataIndex: 'sellingPrice', key: 'price', width: 120, render: (v) => <span className="font-medium text-gray-900">{v != null ? formatCurrency(v) : '—'}</span> },
        {
            title: 'Margin',
            key: 'margin',
            width: 100,
            render: (_, r) => {
                if (r.sellingPrice == null || r.sellingPrice <= 0 || r.costPrice == null) return '—';
                const margin = ((r.sellingPrice - r.costPrice) / r.sellingPrice) * 100;
                return <Tag color={margin >= 20 ? 'green' : margin >= 0 ? 'orange' : 'red'} className="font-normal">{margin.toFixed(1)}%</Tag>;
            }
        },
        { title: 'Status', dataIndex: 'status', key: 'status', width: 100, render: (v) => <Tag color={v === 'ACTIVE' ? 'green' : 'default'}>{v || '—'}</Tag> },
        {
            title: 'Actions',
            key: 'act',
            width: 140,
            fixed: 'right',
            render: (_, r) => (
                <Space>
                    <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedBundle(r); setViewMode(true); setModalOpen(true); }}>View</Button>
                    <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => {
                        setSelectedBundle(r);
                        setViewMode(false);
                        form.setFieldsValue({
                            name: r.name,
                            sku: r.sku,
                            description: r.description,
                            costPrice: r.costPrice,
                            sellingPrice: r.sellingPrice,
                            status: r.status || 'ACTIVE',
                            bundleItems: (r.bundleItems || []).map(i => ({ productId: i.productId ?? i.child?.id, quantity: i.quantity })).length ? (r.bundleItems || []).map(i => ({ productId: i.productId ?? i.child?.id, quantity: i.quantity })) : [{}],
                        });
                        setIsFormOpen(true);
                    }} />
                    <Popconfirm title="Delete this bundle?" onConfirm={() => handleDelete(r.id)} okText="Yes" cancelText="No">
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>
            )
        }
    ];

    if (isFormOpen) {
        return (
            <MainLayout>
                <div className="space-y-6 pb-12 animate-in fade-in duration-300">
                    <div className="flex justify-between items-center">
                        <div className="flex items-center gap-4">
                            <Button icon={<ArrowLeftOutlined />} onClick={handleBack} className="rounded-xl flex items-center font-semibold">
                                Back
                            </Button>
                            <div>
                                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                                    {selectedBundle ? `Edit Bundle: ${selectedBundle.sku}` : 'Create New Product Bundle'}
                                </h1>
                                <p className="text-gray-500 text-sm mt-0.5">Configure details and child components of this bundle. (Changes are auto-saved as draft)</p>
                            </div>
                        </div>
                    </div>

                    <Card className="rounded-2xl shadow-sm border-gray-100 p-2">
                        <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-2">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {isSuperAdmin && !selectedBundle && (
                                    <Form.Item label="Company" name="companyId" rules={[{ required: true, message: 'Select company' }]} className="md:col-span-3">
                                        <Select placeholder="Select company" className="rounded-lg h-10" options={companies.map(c => ({ value: c.id, label: c.name }))} />
                                    </Form.Item>
                                )}
                                <Form.Item label="Bundle Name" name="name" rules={[{ required: true, message: 'Required' }]}>
                                    <Input placeholder="e.g. 12-Pack Case" className="rounded-xl h-11 text-base" />
                                </Form.Item>
                                <Form.Item label="SKU" name="sku" rules={[{ required: true, message: 'Required' }]}>
                                    <Input placeholder="e.g. BNDL-001" className="rounded-xl h-11 text-base font-mono" disabled={!!selectedBundle} />
                                </Form.Item>
                                <Form.Item label="Status" name="status" initialValue="ACTIVE">
                                    <Select placeholder="Select status" className="rounded-xl h-11 [&_.ant-select-selector]:h-11">
                                        <Option value="ACTIVE">Active</Option>
                                        <Option value="INACTIVE">Inactive</Option>
                                    </Select>
                                </Form.Item>
                            </div>

                            <Form.Item label="Description (Optional)" name="description" className="mt-2">
                                <TextArea rows={2} placeholder="Optional details about this product bundle..." className="rounded-xl text-base" />
                            </Form.Item>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-2">
                                <Form.Item label="Cost Price (Auto-Calculated from components)" name="costPrice">
                                    <InputNumber prefix="£" className="w-full rounded-xl h-11 [&_.ant-input-number-input]:h-11 text-base" min={0} step={0.01} placeholder="Auto calculated" />
                                </Form.Item>
                                <Form.Item label="Selling Price" name="sellingPrice" rules={[{ required: true, message: 'Required' }]}>
                                    <InputNumber prefix="£" className="w-full rounded-xl h-11 [&_.ant-input-number-input]:h-11 text-base" min={0} step={0.01} placeholder="0.00" />
                                </Form.Item>
                            </div>

                            <Divider className="text-blue-600 font-bold border-blue-100 mb-6 mt-8">Bundle Component Recipes</Divider>

                            <Form.List name="bundleItems">
                                {(fields, { add, remove }) => (
                                    <div className="space-y-4">
                                        {fields.length > 0 ? (
                                            <Table
                                                dataSource={fields}
                                                pagination={false}
                                                size="small"
                                                rowKey="key"
                                                className="border border-slate-100 rounded-xl overflow-hidden shadow-sm [&_.ant-table-thead_th]:bg-slate-50 [&_.ant-table-thead_th]:font-semibold [&_.ant-table-thead_th]:py-3 [&_.ant-table-cell]:py-2"
                                                columns={[
                                                    {
                                                        title: 'Component Child Product',
                                                        key: 'productId',
                                                        render: (_, field) => (
                                                            <Form.Item
                                                                {...field}
                                                                name={[field.name, 'productId']}
                                                                rules={[{ required: true, message: 'Select product' }]}
                                                                className="mb-0 w-full"
                                                            >
                                                                <Select
                                                                    showSearch
                                                                    placeholder="Type to search and select SKU or name..."
                                                                    className="w-full rounded-lg"
                                                                    optionFilterProp="label"
                                                                    filterOption={(input, option) =>
                                                                        (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                                                                    }
                                                                    options={products.map(p => {
                                                                        const stock = (p.ProductStocks || []).reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
                                                                        return { value: p.id, label: `${p.name} (${p.sku || p.id}) - ${stock} on stock` };
                                                                    })}
                                                                />
                                                            </Form.Item>
                                                        )
                                                    },
                                                    {
                                                        title: 'Required Quantity (Qty per Bundle)',
                                                        key: 'quantity',
                                                        width: 260,
                                                        render: (_, field) => (
                                                            <Form.Item
                                                                {...field}
                                                                name={[field.name, 'quantity']}
                                                                rules={[{ required: true, message: 'Required' }]}
                                                                className="mb-0"
                                                            >
                                                                <InputNumber min={1} className="w-full rounded-lg h-9" placeholder="e.g. 1" />
                                                            </Form.Item>
                                                        )
                                                    },
                                                    {
                                                        title: 'Action',
                                                        key: 'action',
                                                        width: 80,
                                                        align: 'center',
                                                        render: (_, field) => (
                                                            <Button
                                                                type="text"
                                                                danger
                                                                icon={<DeleteOutlined className="text-base" />}
                                                                onClick={() => remove(field.name)}
                                                            />
                                                        )
                                                    }
                                                ]}
                                            />
                                        ) : (
                                            <div className="py-8 flex flex-col items-center justify-center text-center bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                                                <div className="text-gray-400 mb-2">No component products added yet.</div>
                                                <Button type="primary" size="small" onClick={() => add()} icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg">Add Component Item</Button>
                                            </div>
                                        )}
                                        {fields.length > 0 && (
                                            <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />} className="rounded-xl border-slate-300 h-11 text-base font-semibold">
                                                Add Component Item
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </Form.List>

                            <div className="flex justify-end gap-3 mt-8 pt-5 border-t border-slate-100">
                                <Button size="large" onClick={handleBack} disabled={saving} className="rounded-xl px-6 h-12 font-semibold">
                                    Cancel & Go Back
                                </Button>
                                <Button type="primary" size="large" htmlType="submit" loading={saving} className="bg-blue-600 border-blue-600 rounded-xl px-8 h-12 font-bold">
                                    {selectedBundle ? 'Save & Update Bundle' : 'Create Bundle'}
                                </Button>
                            </div>
                        </Form>
                    </Card>
                </div>
            </MainLayout>
        );
    }

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-medium text-blue-600">Product Bundles</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Multi-pack and bundle products (e.g., 12-packs, cases)</p>
                    </div>
                    <Space>
                        <Button icon={<ReloadOutlined />} onClick={fetchBundles}>Refresh</Button>
                        <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => { setSelectedBundle(null); setViewMode(false); form.resetFields(); form.setFieldsValue({ bundleItems: [{}], status: 'ACTIVE' }); setIsFormOpen(true); }}>
                            Create Bundle
                        </Button>
                    </Space>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Total Bundles</div>
                            <div className="text-2xl font-medium text-blue-600">{bundles.length}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Active Bundles</div>
                            <div className="text-2xl font-medium text-green-600">{activeCount}</div>
                        </div>
                    </Card>
                    <Card className="rounded-xl border-gray-100 shadow-sm">
                        <div className="flex flex-col gap-1">
                            <div className="text-xs text-gray-500 font-normal">Average Margin</div>
                            <div className={`text-2xl font-medium ${avgMargin != null && Number(avgMargin) < 0 ? 'text-red-600' : 'text-gray-800'}`}>{avgMargin != null ? `${avgMargin}%` : '—'}</div>
                        </div>
                    </Card>
                </div>

                <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <div className="">
                        <div className="mb-4 flex flex-wrap items-center gap-3">
                            <Search placeholder="Search by SKU or bundle name..." className="max-w-md" prefix={<SearchOutlined />} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            <Button icon={<SearchOutlined />} className="bg-blue-600 border-blue-600 text-white">Search</Button>
                        </div>
                        <Table
                            columns={columns}
                            dataSource={filteredBundles}
                            rowKey="id"
                            loading={loading}
                            pagination={{ showSizeChanger: true, showTotal: (t) => `Total ${t} bundles`, pageSize: 20 }}
                            scroll={{ x: 1000 }}
                            className="[&_.ant-table-thead_th]:font-normal"
                        />
                    </div>
                </Card>

                <Modal
                    title="View Bundle"
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); setSelectedBundle(null); setViewMode(false); }}
                    footer={[<Button key="close" onClick={() => { setModalOpen(false); setViewMode(false); setSelectedBundle(null); }}>Close</Button>]}
                    width={640}
                >
                    {selectedBundle && (
                        <div className="pt-2 space-y-4">
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Bundle Name</div><div className="text-gray-900 font-semibold">{selectedBundle.name ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">SKU</div><div className="text-gray-900 font-mono font-semibold text-blue-600">{selectedBundle.sku ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Description</div><div className="text-gray-900 whitespace-pre-wrap">{selectedBundle.description ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Cost Price (Auto-Calculated)</div><div className="text-gray-900">{selectedBundle.costPrice != null ? formatCurrency(selectedBundle.costPrice) : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Selling Price</div><div className="text-gray-900 font-bold">{selectedBundle.sellingPrice != null ? formatCurrency(selectedBundle.sellingPrice) : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Status</div><div className="text-gray-900"><Tag color={selectedBundle.status === 'ACTIVE' ? 'green' : 'default'}>{selectedBundle.status ?? '—'}</Tag></div></div>
                            <div>
                                <div className="text-gray-500 text-sm font-normal mb-2">Bundle Components</div>
                                <div className="space-y-2">
                                    {(selectedBundle.bundleItems || []).length ? selectedBundle.bundleItems.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-center bg-gray-50 px-3 py-2 rounded-lg border border-gray-100">
                                            <span className="text-gray-900 font-medium">{(item.child && item.child.name) || `Product #${item.productId}`} {(item.child && item.child.sku) && <span className="text-gray-400 font-mono text-xs">({item.child.sku})</span>}</span>
                                            <span className="font-bold text-blue-600 bg-blue-50/50 px-2 py-0.5 rounded">×{item.quantity}</span>
                                        </div>
                                    )) : <span className="text-gray-500">—</span>}
                                </div>
                            </div>
                        </div>
                    )}
                </Modal>
            </div>
        </MainLayout>
    );
}
