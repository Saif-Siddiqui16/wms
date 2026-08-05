import React, { useState, useEffect, useCallback } from 'react';
import {
    Table,
    Button,
    Input,
    Select,
    Switch,
    Card,
    Space,
    Modal,
    Form,
    Popconfirm,
    Drawer,
    Upload,
    Typography,
    message,
    Tag,
} from 'antd';
import {
    PlusOutlined,
    EditOutlined,
    DeleteOutlined,
    EyeOutlined,
    UploadOutlined,
    ReloadOutlined,
    FileTextOutlined,
} from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { useAuthStore } from '../../store/authStore';

const { Text, Title } = Typography;

const CHANNEL_OPTIONS = [
    { value: 'ALL', label: 'ALL' },
    { value: 'DIRECT', label: 'Direct' },
    { value: 'MANUAL', label: 'Manual Input' },
    { value: 'AMAZON_MFN', label: 'Amazon MFN' },
    { value: 'SHOPIFY', label: 'Shopify' },
    { value: 'EBAY', label: 'eBay' }
];

const STYLE_OPTIONS = [
    { value: 'Classic', label: 'Classic' },
    { value: 'Minimalist', label: 'Minimalist' },
    { value: 'Modern', label: 'Modern' }
];

const SORT_OPTIONS = [
    { value: 'DEFAULT', label: 'Default' },
    { value: 'LOCATION_ZONE_PICK_SEQUENCE', label: 'LOCATION_ZONE_PICK_SEQUENCE' },
    { value: 'SKU_A_Z', label: 'SKU_A_Z' }
];

const StyleSelector = ({ value, onChange }) => {
    const styles = [
        {
            key: 'Classic',
            title: 'Classic',
            desc: 'Traditional grid style with full borders and a formal structured outline.',
            color: 'border-slate-400 bg-slate-50 text-slate-800',
            badgeColor: 'bg-slate-200 text-slate-700'
        },
        {
            key: 'Minimalist',
            title: 'Minimalist',
            desc: 'Elegant design with no outer borders and clean horizontal divider lines.',
            color: 'border-emerald-400 bg-emerald-50/20 text-emerald-800',
            badgeColor: 'bg-emerald-100 text-emerald-700'
        },
        {
            key: 'Modern',
            title: 'Modern',
            desc: 'Sleek rounded cards layout with custom headers and modern primary accents.',
            color: 'border-blue-500 bg-blue-50/30 text-blue-900',
            badgeColor: 'bg-blue-600 text-white shadow-sm'
        }
    ];

    return (
        <div className="grid grid-cols-3 gap-3 w-full mt-1">
            {styles.map((s) => {
                const isSelected = value === s.key;
                return (
                    <div
                        key={s.key}
                        onClick={() => onChange && onChange(s.key)}
                        className={`cursor-pointer rounded-2xl p-4 border-2 transition-all duration-200 flex flex-col gap-2 ${
                            isSelected
                                ? `${s.color} shadow-md`
                                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/30 text-slate-600'
                        }`}
                    >
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-xs uppercase tracking-wider">{s.title}</span>
                            {isSelected && (
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase ${s.badgeColor}`}>
                                    Selected
                                </span>
                            )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-normal leading-relaxed">{s.desc}</span>
                    </div>
                );
            })}
        </div>
    );
};

export default function DispatchNoteTemplates() {
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [templates, setTemplates] = useState([]);
    const [clients, setClients] = useState([]);
    const [modalOpen, setModalOpen] = useState(false);
    const [previewDrawerOpen, setPreviewDrawerOpen] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [saving, setSaving] = useState(false);
    const [uploadingTop, setUploadingTop] = useState(false);
    const [uploadingPromo, setUploadingPromo] = useState(false);

    const [form] = Form.useForm();

    const fetchClients = useCallback(async () => {
        if (!token) return;
        try {
            const res = await apiRequest('/api/orders/customers', { method: 'GET' }, token);
            setClients(Array.isArray(res?.data) ? res.data : res || []);
        } catch (err) {
            message.error('Failed to load clients list');
        }
    }, [token]);

    const fetchTemplates = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const res = await apiRequest('/api/orders/despatch-templates', { method: 'GET' }, token);
            setTemplates(Array.isArray(res?.data) ? res.data : res || []);
        } catch (err) {
            message.error(err?.message || 'Failed to load templates');
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchClients();
        fetchTemplates();
    }, [fetchClients, fetchTemplates]);

    const handleCustomUpload = async (file, type) => {
        const setUploading = type === 'top' ? setUploadingTop : setUploadingPromo;
        const fieldName = type === 'top' ? 'topImageUrl' : 'promoImageUrl';

        try {
            setUploading(true);
            const formData = new FormData();
            formData.append('file', file);

            const res = await apiRequest('/api/upload', {
                method: 'POST',
                body: formData,
                headers: {} // Let browser set boundary automatically for FormData
            }, token);

            if (res?.data?.url || res?.url) {
                const url = res.data?.url || res.url;
                form.setFieldsValue({ [fieldName]: url });
                message.success('Image uploaded successfully');
            } else {
                throw new Error('Upload response missing url');
            }
        } catch (err) {
            message.error(err?.message || 'Upload failed');
        } finally {
            setUploading(false);
        }
    };

    const openEdit = (record) => {
        setSelectedTemplate(record);
        form.setFieldsValue({
            customerId: record.customerId,
            channel: record.channel,
            templateStyle: record.templateStyle,
            showPricing: record.showPricing,
            groupByBundle: record.groupByBundle,
            groupByBundleShowTopLevelOnly: record.groupByBundleShowTopLevelOnly,
            topImageUrl: record.topImageUrl,
            promoImageUrl: record.promoImageUrl,
            returnAddress: record.returnAddress,
            infoTitle: record.infoTitle,
            info: record.info,
            pickingTableSortOrder: record.pickingTableSortOrder,
            highlightQuantities: record.highlightQuantities,
            showFooterImage: record.showFooterImage !== undefined ? record.showFooterImage : true,
            showFooterMessage: record.showFooterMessage !== undefined ? record.showFooterMessage : true
        });
        setModalOpen(true);
    };

    const openAdd = () => {
        setSelectedTemplate(null);
        form.resetFields();
        form.setFieldsValue({
            channel: 'ALL',
            templateStyle: 'Classic',
            pickingTableSortOrder: 'DEFAULT',
            showPricing: false,
            groupByBundle: false,
            groupByBundleShowTopLevelOnly: false,
            highlightQuantities: false,
            showFooterImage: true,
            showFooterMessage: true
        });
        setModalOpen(true);
    };

    const handleDelete = async (id) => {
        try {
            const res = await apiRequest(`/api/orders/despatch-templates/${id}`, { method: 'DELETE' }, token);
            // Since delete API response might be wrapped
            const success = res && (res.success || res.data?.success || res);
            if (success) {
                message.success('Template deleted');
                fetchTemplates();
            } else {
                throw new Error(res?.message || 'Failed to delete');
            }
        } catch (err) {
            message.error(err?.message || 'Failed to delete');
        }
    };

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            const payload = {
                customerId: values.customerId,
                channel: values.channel,
                templateStyle: values.templateStyle,
                showPricing: !!values.showPricing,
                groupByBundle: !!values.groupByBundle,
                groupByBundleShowTopLevelOnly: !!values.groupByBundleShowTopLevelOnly,
                topImageUrl: values.topImageUrl || null,
                promoImageUrl: values.promoImageUrl || null,
                returnAddress: values.returnAddress || null,
                infoTitle: values.infoTitle || null,
                info: values.info || null,
                pickingTableSortOrder: values.pickingTableSortOrder,
                highlightQuantities: !!values.highlightQuantities,
                showFooterImage: values.showFooterImage !== undefined ? !!values.showFooterImage : true,
                showFooterMessage: values.showFooterMessage !== undefined ? !!values.showFooterMessage : true
            };

            if (selectedTemplate) {
                await apiRequest(
                    `/api/orders/despatch-templates/${selectedTemplate.id}`,
                    { method: 'PUT', body: JSON.stringify(payload) },
                    token
                );
                message.success('Template updated');
            } else {
                await apiRequest(
                    '/api/orders/despatch-templates',
                    { method: 'POST', body: JSON.stringify(payload) },
                    token
                );
                message.success('Template created');
            }
            setModalOpen(false);
            form.resetFields();
            setSelectedTemplate(null);
            fetchTemplates();
        } catch (err) {
            message.error(err?.message || 'Failed to save template');
        } finally {
            setSaving(false);
        }
    };

    const openPreview = (record) => {
        setSelectedTemplate(record);
        setPreviewDrawerOpen(true);
    };

    const columns = [
        {
            title: 'Channel',
            dataIndex: 'channel',
            key: 'channel',
            render: (text) => <Tag color="cyan">{text}</Tag>,
        },
        {
            title: 'Client',
            dataIndex: ['Client', 'name'],
            key: 'client',
            render: (text) => <span className="font-semibold text-slate-800">{text || '—'}</span>,
        },
        {
            title: 'Template Style',
            dataIndex: 'templateStyle',
            key: 'templateStyle',
            render: (text) => <Tag color="blue">{text}</Tag>,
        },
        {
            title: 'Show Pricing',
            dataIndex: 'showPricing',
            key: 'showPricing',
            render: (val) => (val ? <Tag color="green">Yes</Tag> : <Tag color="default">No</Tag>),
        },
        {
            title: 'Group By Bundle',
            dataIndex: 'groupByBundle',
            key: 'groupByBundle',
            render: (val) => (val ? <Tag color="purple">Yes</Tag> : <Tag color="default">No</Tag>),
        },
        {
            title: 'Promo Image',
            dataIndex: 'showFooterImage',
            key: 'showFooterImage',
            render: (val) => (val !== false ? <Tag color="geekblue">Show</Tag> : <Tag color="default">Hide</Tag>),
        },
        {
            title: 'Footer Msg',
            dataIndex: 'showFooterMessage',
            key: 'showFooterMessage',
            render: (val) => (val !== false ? <Tag color="geekblue">Show</Tag> : <Tag color="default">Hide</Tag>),
        },
        {
            title: 'Pick Sort Order',
            dataIndex: 'pickingTableSortOrder',
            key: 'pickingTableSortOrder',
            render: (text) => <span className="text-xs font-mono">{text}</span>,
        },
        {
            title: 'Actions',
            key: 'actions',
            align: 'center',
            width: 250,
            render: (_, record) => (
                <Space size="middle">
                    <Button
                        type="primary"
                        ghost
                        icon={<EyeOutlined />}
                        onClick={() => openPreview(record)}
                        className="rounded-md"
                    >
                        Preview
                    </Button>
                    <Button
                        type="default"
                        icon={<EditOutlined />}
                        onClick={() => openEdit(record)}
                        className="rounded-md border-amber-500 text-amber-600 hover:text-amber-700 hover:border-amber-600"
                    >
                        Edit
                    </Button>
                    <Popconfirm
                        title="Delete this template configuration?"
                        okText="Yes"
                        cancelText="No"
                        onConfirm={() => handleDelete(record.id)}
                    >
                        <Button
                            danger
                            type="primary"
                            ghost
                            icon={<DeleteOutlined />}
                            className="rounded-md"
                        >
                            Delete
                        </Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <MainLayout>
            <div className="p-6 space-y-6">
                <div className="flex justify-between items-center bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                    <div>
                        <Title level={2} className="m-0 text-slate-800 flex items-center gap-2">
                            <FileTextOutlined className="text-blue-600" />
                            Dispatch Note Templates
                        </Title>
                        <Text type="secondary">
                            Configure per-client letterhead layouts, sorting rules, and pricing preferences exactly like Mintsoft.
                        </Text>
                    </div>
                    <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={openAdd}
                        className="bg-blue-600 border-blue-600 rounded-lg hover:bg-blue-700 shadow-md font-semibold"
                    >
                        Add New Dispatch Note
                    </Button>
                </div>

                <Card className="rounded-2xl border border-slate-100 shadow-sm">
                    <Table
                        columns={columns}
                        dataSource={templates}
                        rowKey="id"
                        loading={loading}
                        pagination={{ pageSize: 10 }}
                        className="w-full"
                    />
                </Card>

                {/* Create/Edit Modal */}
                <Modal
                    title={<Title level={3} className="m-0 text-slate-800">{selectedTemplate ? 'Edit Dispatch Note Template' : 'Add Despatch Note Template'}</Title>}
                    open={modalOpen}
                    onCancel={() => {
                        setModalOpen(false);
                        setSelectedTemplate(null);
                    }}
                    footer={null}
                    width={720}
                    destroyOnClose
                    className="rounded-2xl"
                >
                    <Form
                        form={form}
                        layout="vertical"
                        onFinish={handleSubmit}
                        className="pt-4 space-y-4"
                    >
                        <div className="grid grid-cols-2 gap-4">
                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Client / Customer</span>}
                                name="customerId"
                                rules={[{ required: true, message: 'Please select a client' }]}
                            >
                                <Select
                                    placeholder="Select Client"
                                    options={clients.map(c => ({ value: c.id, label: c.name }))}
                                    className="rounded-lg"
                                />
                            </Form.Item>

                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Channel</span>}
                                name="channel"
                                rules={[{ required: true, message: 'Please select a channel' }]}
                            >
                                <Select
                                    placeholder="Select Channel"
                                    options={CHANNEL_OPTIONS}
                                    className="rounded-lg"
                                />
                            </Form.Item>
                        </div>

                        <Form.Item
                            label={<span className="font-semibold text-slate-800">Template Design Style</span>}
                            name="templateStyle"
                            rules={[{ required: true, message: 'Please select a template style' }]}
                        >
                            <StyleSelector />
                        </Form.Item>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Picking Sort Order</span>}
                            name="pickingTableSortOrder"
                            rules={[{ required: true, message: 'Please select picking sort order' }]}
                        >
                            <Select
                                placeholder="Select Sort Order"
                                options={SORT_OPTIONS}
                                className="rounded-lg"
                            />
                        </Form.Item>

                        <div className="grid grid-cols-3 gap-4 p-4 border border-slate-100 rounded-xl bg-slate-50/50">
                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Show Pricing</span>}
                                name="showPricing"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Highlight QTY &gt; 1</span>}
                                name="highlightQuantities"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Group By Bundle</span>}
                                name="groupByBundle"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Group By Bundle - Top Level Only</span>}
                                name="groupByBundleShowTopLevelOnly"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Show Promo Image</span>}
                                name="showFooterImage"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="text-xs text-slate-600 font-medium">Show Footer Message</span>}
                                name="showFooterMessage"
                                valuePropName="checked"
                            >
                                <Switch size="small" />
                            </Form.Item>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Top Image (1475px * 350px)</span>}
                                extra="Dynamic custom header image/logo banner"
                            >
                                <div className="flex gap-2 items-center">
                                    <Upload
                                        accept="image/*"
                                        showUploadList={false}
                                        customRequest={({ file }) => handleCustomUpload(file, 'top')}
                                    >
                                        <Button icon={<UploadOutlined />} loading={uploadingTop}>Upload Banner</Button>
                                    </Upload>
                                    <Form.Item name="topImageUrl" noStyle><Input placeholder="Or enter Image URL" className="rounded-lg flex-1" /></Form.Item>
                                </div>
                            </Form.Item>

                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Promo Image (1475px * 200px)</span>}
                                extra="Promo or marketing advertisement banner"
                            >
                                <div className="flex gap-2 items-center">
                                    <Upload
                                        accept="image/*"
                                        showUploadList={false}
                                        customRequest={({ file }) => handleCustomUpload(file, 'promo')}
                                    >
                                        <Button icon={<UploadOutlined />} loading={uploadingPromo}>Upload Promo</Button>
                                    </Upload>
                                    <Form.Item name="promoImageUrl" noStyle><Input placeholder="Or enter Image URL" className="rounded-lg flex-1" /></Form.Item>
                                </div>
                            </Form.Item>
                        </div>

                        <Form.Item
                            label={<span className="font-semibold text-slate-700">Return Address</span>}
                            name="returnAddress"
                        >
                            <Input.TextArea placeholder="Enter Custom Return Address details..." rows={2} className="rounded-lg" />
                        </Form.Item>

                        <div className="grid grid-cols-3 gap-4">
                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Info Card Title</span>}
                                name="infoTitle"
                                className="col-span-1"
                            >
                                <Input placeholder="e.g. Important Notice" className="rounded-lg" />
                            </Form.Item>

                            <Form.Item
                                label={<span className="font-semibold text-slate-700">Info Card Details</span>}
                                name="info"
                                className="col-span-2"
                            >
                                <Input.TextArea placeholder="Enter custom message details shown on dispatch note..." rows={1} className="rounded-lg" />
                            </Form.Item>
                        </div>

                        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                            <Button
                                onClick={() => {
                                    setModalOpen(false);
                                    setSelectedTemplate(null);
                                }}
                                className="rounded-lg font-medium"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="primary"
                                htmlType="submit"
                                loading={saving}
                                className="bg-blue-600 border-blue-600 rounded-lg hover:bg-blue-700 shadow-md font-semibold"
                            >
                                {selectedTemplate ? 'Update' : 'Create'}
                            </Button>
                        </div>
                    </Form>
                </Modal>

                {/* Preview Drawer */}
                <Drawer
                    title={<Title level={4} className="m-0 text-slate-800">Dispatch Note Template Preview ({selectedTemplate?.channel} - {selectedTemplate?.templateStyle})</Title>}
                    width={680}
                    open={previewDrawerOpen}
                    onClose={() => {
                        setPreviewDrawerOpen(false);
                        setSelectedTemplate(null);
                    }}
                    className="rounded-l-3xl bg-slate-50"
                    destroyOnClose
                >
                    {selectedTemplate && (() => {
                        const styleType = selectedTemplate.templateStyle || 'Classic';
                        
                        let metadataClass = "grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs";
                        let tableHeaderRowClass = "bg-slate-100 border border-slate-200";
                        let tableHeaderCellClass = "p-2 text-left border-b border-slate-200";
                        let tableHeaderQtyCellClass = "p-2 text-center border-b border-slate-200 w-16";
                        let tableHeaderPriceCellClass = "p-2 text-right border-b border-slate-200 w-20";
                        let tableRowClass = "border-b border-slate-100";
                        let tableCellClass = "p-2";
                        let titleClass = "font-bold text-slate-800 mb-2 uppercase text-[10px] tracking-wider";
                        let borderLineStyle = "border-b border-slate-100 pb-4";
                        let infoBoxClass = "p-3 border border-blue-100 rounded-lg bg-blue-50/50 mt-2 text-xs";
                        let infoBoxTitleClass = "font-bold text-blue-800 mb-1";
                        let textMutedClass = "text-slate-400 font-medium";
                        let textBoldClass = "font-bold text-slate-800";
                        let borderContainerStyle = {};

                        if (styleType === 'Minimalist') {
                            metadataClass = "grid grid-cols-3 gap-2 border-b border-t border-slate-200 py-3 text-xs";
                            tableHeaderRowClass = "border-b-2 border-slate-900";
                            tableHeaderCellClass = "p-2 text-left font-semibold text-slate-900";
                            tableHeaderQtyCellClass = "p-2 text-center font-semibold text-slate-900 w-16";
                            tableHeaderPriceCellClass = "p-2 text-right font-semibold text-slate-900 w-20";
                            tableRowClass = "border-b border-slate-100";
                            tableCellClass = "p-2 text-slate-600";
                            titleClass = "font-bold text-slate-600 mb-2 uppercase text-[10px] tracking-wider border-b border-slate-200 pb-1";
                            borderLineStyle = "border-b border-slate-200 pb-4";
                            infoBoxClass = "p-3 border-l-4 border-slate-400 bg-slate-50 mt-2 text-xs";
                            infoBoxTitleClass = "font-bold text-slate-700 mb-1";
                            textMutedClass = "text-slate-400 font-medium";
                            textBoldClass = "font-semibold text-slate-800";
                        } else if (styleType === 'Modern') {
                            metadataClass = "grid grid-cols-3 gap-2 bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-xl border border-blue-100/50 text-xs";
                            tableHeaderRowClass = "bg-blue-600 text-white rounded-t-lg overflow-hidden";
                            tableHeaderCellClass = "p-2.5 text-left font-semibold text-white first:rounded-tl-lg";
                            tableHeaderQtyCellClass = "p-2.5 text-center font-semibold text-white w-16";
                            tableHeaderPriceCellClass = "p-2.5 text-right font-semibold text-white w-20 last:rounded-tr-lg";
                            tableRowClass = "border-b border-blue-50/50 hover:bg-slate-50/50 transition-colors";
                            tableCellClass = "p-2.5 text-slate-700";
                            titleClass = "font-extrabold text-blue-600 mb-2 uppercase text-[10px] tracking-widest";
                            borderLineStyle = "border-b-2 border-blue-600/80 pb-4";
                            infoBoxClass = "p-4 border border-blue-100 rounded-xl bg-blue-50/30 mt-2 text-xs shadow-sm shadow-blue-100/10";
                            infoBoxTitleClass = "font-bold text-blue-600 mb-1";
                            textMutedClass = "text-slate-400 font-medium";
                            textBoldClass = "font-bold text-slate-800";
                            borderContainerStyle = { borderCollapse: 'separate', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e2e8f0' };
                        }

                        return (
                            <div className="flex flex-col gap-6 p-4">
                                <Text type="secondary" className="text-center italic text-xs">
                                    Following is a mockup rendering of an A4 Dispatch Note using this template configuration:
                                </Text>

                                {/* A4 page sheet mockup container */}
                                <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-md flex flex-col gap-5 text-slate-800 font-sans" style={{ minHeight: '600px', fontSize: '11px', lineHeight: '1.4' }}>
                                    
                                    {/* 1. Top Image Banner */}
                                    {selectedTemplate.topImageUrl && (
                                        <div className="w-full border border-slate-100 rounded-lg overflow-hidden mb-2">
                                            <img src={selectedTemplate.topImageUrl} alt="Top Banner" className="w-full h-auto max-h-[220px] object-contain" />
                                        </div>
                                    )}

                                    {/* 2. Logo & Return Address Area */}
                                    <div className={`flex justify-between items-start ${borderLineStyle}`}>
                                        <div style={{ width: '45%' }}>
                                            {selectedTemplate.topImageUrl ? (
                                                <div className="text-xs text-slate-400 italic">Top Image banner acts as logo</div>
                                            ) : (
                                                <div className="flex items-center gap-1 font-bold text-slate-800" style={{ fontSize: '16px' }}>
                                                    <span className="text-blue-600">CLIENT</span> LOGO PLACEHOLDER
                                                </div>
                                            )}
                                        </div>
                                        <div className="text-right" style={{ width: '50%', color: '#555', fontSize: '10px' }}>
                                            <div style={{ fontWeight: 'bold', fontSize: '12px', color: '#000', marginBottom: '2px' }}>
                                                {selectedTemplate.Client?.name || 'Client Merchant Name'}
                                            </div>
                                            {selectedTemplate.returnAddress ? (
                                                <div style={{ whiteSpace: 'pre-line' }}>{selectedTemplate.returnAddress}</div>
                                            ) : (
                                                <>
                                                    <div>36 Gorsey Place, Skelmersdale</div>
                                                    <div>WN8 9UP</div>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {/* 3. Order Metadata Details Block */}
                                    <div className={metadataClass}>
                                        <div>
                                            <div className={textMutedClass}>Order Number</div>
                                            <div className={textBoldClass}>ORD-0231</div>
                                        </div>
                                        <div>
                                            <div className={textMutedClass}>Order Date</div>
                                            <div className={textBoldClass}>26 Jun 2026</div>
                                        </div>
                                        <div>
                                            <div className={textMutedClass}>Channel Source</div>
                                            <div className={textBoldClass}><Tag color="cyan" size="small" className="m-0 text-[10px]">{selectedTemplate.channel}</Tag></div>
                                        </div>
                                    </div>

                                    {/* 4. Picking Items Table mockup */}
                                    <div>
                                        <div className={titleClass}>Picking List</div>
                                        <table className="w-full" style={{ fontSize: '10px', ...borderContainerStyle }}>
                                            <thead>
                                                <tr className={tableHeaderRowClass}>
                                                    <th className={tableHeaderCellClass}>StockCode</th>
                                                    <th className={tableHeaderCellClass}>Product Description</th>
                                                    <th className={tableHeaderCellClass}>Location</th>
                                                    <th className={tableHeaderQtyCellClass}>QTY</th>
                                                    {selectedTemplate.showPricing && (
                                                        <th className={tableHeaderPriceCellClass}>Price</th>
                                                    )}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                <tr className={tableRowClass}>
                                                    <td className={`${tableCellClass} font-mono`}>SKU-0012</td>
                                                    <td className={tableCellClass}>Premium Organic Almond Milk (1L)</td>
                                                    <td className={`${tableCellClass} font-mono`}>LOC-A2</td>
                                                    <td className={`${tableCellClass} text-center font-bold`}>1</td>
                                                    {selectedTemplate.showPricing && (
                                                        <td className={`${tableCellClass} text-right`}>£2.99</td>
                                                    )}
                                                </tr>
                                                <tr className={tableRowClass}>
                                                    <td className={`${tableCellClass} font-mono`}>SKU-0089</td>
                                                    <td className={tableCellClass}>Gluten-Free Oats Double Pack</td>
                                                    <td className={`${tableCellClass} font-mono`}>LOC-B5</td>
                                                    <td className={`${tableCellClass} text-center font-bold`} style={{ backgroundColor: selectedTemplate.highlightQuantities ? '#fffbe6' : 'transparent' }}>
                                                        {selectedTemplate.highlightQuantities ? (
                                                            <span className="text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-extrabold">2</span>
                                                        ) : (
                                                            '2'
                                                        )}
                                                    </td>
                                                    {selectedTemplate.showPricing && (
                                                        <td className={`${tableCellClass} text-right`}>£5.49</td>
                                                    )}
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>

                                    {/* 5. Custom Info Box Card */}
                                    {selectedTemplate.infoTitle && selectedTemplate.info && (
                                        <div className={infoBoxClass}>
                                            <div className={infoBoxTitleClass}>{selectedTemplate.infoTitle}</div>
                                            <div className="text-slate-600" style={{ whiteSpace: 'pre-line' }}>{selectedTemplate.info}</div>
                                        </div>
                                    )}

                                    {/* 6. Shopping Thank You Message */}
                                    {selectedTemplate.showFooterMessage !== false && (
                                        <div className="mt-4 pt-2 border-t border-dashed border-slate-100 text-slate-500 italic text-[10px]">
                                            {selectedTemplate.Client?.packing_slip_footer || 'Thank you for shopping with us! (This footer message can be custom configured per client)'}
                                        </div>
                                    )}

                                    {/* 7. Promo Graphic Banner */}
                                    {selectedTemplate.showFooterImage !== false && selectedTemplate.promoImageUrl && (
                                        <div className="w-full border border-slate-100 rounded-lg overflow-hidden mt-auto pt-4">
                                            <img src={selectedTemplate.promoImageUrl} alt="Promo Banner" className="w-full h-auto max-h-[150px] object-contain" />
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                </Drawer>
            </div>
        </MainLayout>
    );
}
