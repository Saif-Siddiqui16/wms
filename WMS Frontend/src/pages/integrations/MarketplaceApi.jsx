import React, { useState, useEffect } from 'react';
import { Card, Button, Tag, Modal, Form, Input, message } from 'antd';
import {
    CheckCircleOutlined, LinkOutlined, DisconnectOutlined,
    SyncOutlined, InfoCircleOutlined
} from '@ant-design/icons';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';

const INTEGRATIONS = [
    {
        id: 'shopify_ffd',
        name: 'Shopify Retail (FFD)',
        description: 'Real-time inventory sync and order pull with free-from-direct.myshopify.com',
        icon: '🟢',
        color: '#96BF48',
        bgColor: '#F0FBF0',
        borderColor: '#B4DFB4',
        fields: [
            { name: 'shopDomain', label: 'Shop Domain', placeholder: 'free-from-direct.myshopify.com', required: true },
            { name: 'accessToken', label: 'Access Token', placeholder: 'shpat_xxxxxxxxxxxxxxxx', required: true }
        ],
    },
    {
        id: 'shopify_wholesale',
        name: 'Shopify Wholesale',
        description: 'Real-time inventory sync and order pull with free-from-direct-wholesale.myshopify.com',
        icon: '💼',
        color: '#2c3e50',
        bgColor: '#F5F7F8',
        borderColor: '#D0D5DD',
        fields: [
            { name: 'shopDomain', label: 'Shop Domain', placeholder: 'free-from-direct-wholesale.myshopify.com', required: true },
            { name: 'accessToken', label: 'Access Token', placeholder: 'shpat_xxxxxxxxxxxxxxxx', required: true }
        ],
    },
    {
        id: 'amazon',
        name: 'Amazon SP-API',
        description: 'Sync orders and update tracking for European Amazon marketplaces',
        icon: '🟠',
        color: '#FF9900',
        bgColor: '#FFF8EC',
        borderColor: '#FFD580',
        fields: [
            { name: 'sellerId', label: 'Merchant Token / Seller ID', placeholder: 'A9OL3A5DX0D9M', required: true },
            { name: 'clientId', label: 'Client ID', placeholder: 'amzn1.application-oa2-client.xxxx', required: true },
            { name: 'clientSecret', label: 'Client Secret', placeholder: 'amzn1.oa2-cs.v1.xxxx', required: true },
            { name: 'refreshToken', label: 'OAuth Refresh Token', placeholder: 'Atzr|xxxx', required: true }
        ],
    },
    {
        id: 'ebay',
        name: 'eBay API',
        description: 'OAuth REST integration to synchronize orders and push shipment updates',
        icon: '🔴',
        color: '#E53238',
        bgColor: '#FFF0F0',
        borderColor: '#FFB3B3',
        fields: [
            { name: 'appId', label: 'App ID', placeholder: 'FreeFrom-WMS-xxxx-xxxx', required: true },
            { name: 'devId', label: 'Dev ID', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { name: 'certId', label: 'Cert ID', placeholder: 'PRD-xxxxxxxxxxxx', required: true },
            { name: 'refreshToken', label: 'OAuth Refresh Token', placeholder: 'v^1.1#....', required: true },
            { name: 'env', label: 'Environment (SANDBOX or PRODUCTION)', placeholder: 'PRODUCTION', required: true }
        ],
    },
    {
        id: 'royal_mail',
        name: 'Royal Mail & Parcel Force',
        description: 'Direct label printing, manifest submission, and tracking update integration',
        icon: '📮',
        color: '#D81B60',
        bgColor: '#FDF2F4',
        borderColor: '#F8BBD0',
        fields: [
            { name: 'accountNumber', label: 'Account Number', placeholder: '0452224000', required: true },
            { name: 'authKey', label: 'Authorisation Key / Auth Token', placeholder: 'e5b8471f-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true }
        ],
    },
    {
        id: 'dpd',
        name: 'DPD UK & Local',
        description: 'DPD shipping label generation, manifest synchronization, and tracking updates',
        icon: '📦',
        color: '#E53238',
        bgColor: '#FFF0F0',
        borderColor: '#FFB3B3',
        fields: [
            { name: 'key1', label: 'API Key (key1)', placeholder: 'nEzGzJh5uxtyd4...', required: true },
            { name: 'secret', label: 'API Secret (secret)', placeholder: '21KWz6ofyPG...', required: true },
            { name: 'env', label: 'Environment (SANDBOX or LIVE)', placeholder: 'SANDBOX', required: true }
        ],
    }
];

export default function MarketplaceApi() {
    const { token } = useAuthStore();
    const [connections, setConnections] = useState({});
    const [modalOpen, setModalOpen] = useState(false);
    const [activeIntegration, setActiveIntegration] = useState(null);
    const [connecting, setConnecting] = useState(false);
    const [loading, setLoading] = useState(true);
    const [form] = Form.useForm();

    const fetchConnections = async () => {
        if (!token) return;
        setLoading(true);
        try {
            const res = await apiRequest('/api/integrations', { method: 'GET' }, token);
            if (res?.success && res.data) {
                const connObj = {};
                res.data.forEach(c => {
                    if (c.status === 'ACTIVE') {
                        connObj[c.platform.toLowerCase()] = c;
                    }
                });
                setConnections(connObj);
            }
        } catch (err) {
            message.error('Failed to load integration states');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchConnections();
    }, [token]);

    const isConnected = (id) => !!connections[id];
    const getStatus = (id) => connections[id];

    const openConnect = (integration) => {
        setActiveIntegration(integration);
        form.resetFields();
        setModalOpen(true);
    };

    const handleConnect = async (values) => {
        setConnecting(true);
        try {
            const platform = activeIntegration.id.toUpperCase();
            const res = await apiRequest('/api/integrations/connect', {
                method: 'POST',
                body: JSON.stringify({ platform, credentials: values })
            }, token);
            
            if (res?.success) {
                message.success(`✅ ${activeIntegration.name} successfully connected!`);
                setModalOpen(false);
                await fetchConnections();
            } else {
                throw new Error(res?.message || 'Connection failed');
            }
        } catch (err) {
            message.error(err.message || 'Connection failed. Please check your credentials.');
        } finally {
            setConnecting(false);
        }
    };

    const handleDisconnect = (id, name) => {
        Modal.confirm({
            title: `Do you want to disconnect ${name}?`,
            content: 'Sync will stop. Existing orders and inventory will remain untouched.',
            okText: 'Yes, Disconnect',
            okType: 'danger',
            cancelText: 'Cancel',
            onOk: async () => {
                try {
                    const res = await apiRequest('/api/integrations/disconnect', {
                        method: 'POST',
                        body: JSON.stringify({ platform: id.toUpperCase() })
                    }, token);
                    if (res?.success) {
                        message.info(`${name} disconnected.`);
                        await fetchConnections();
                    } else {
                        throw new Error(res?.message || 'Failed to disconnect');
                    }
                } catch (err) {
                    message.error(err.message);
                }
            }
        });
    };

    const handleSync = async (id, name) => {
        setConnections(prev => ({ 
            ...prev, 
            [id]: { ...prev[id], syncing: true } 
        }));
        try {
            const res = await apiRequest('/api/integrations/sync', {
                method: 'POST',
                body: JSON.stringify({ platform: id.toUpperCase() })
            }, token);
            if (res?.success) {
                message.success(`${name} sync complete: ${res.message}`);
            } else {
                throw new Error(res?.message || 'Sync failed');
            }
        } catch (err) {
            message.error(err.message);
        } finally {
            await fetchConnections();
        }
    };

    const connectedCount = Object.keys(connections).length;

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-400 pb-12">
                {/* Header */}
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Integrations</h1>
                    <p className="text-gray-500 text-sm mt-1">
                      Directly connect with Amazon, Shopify, eBay, and Royal Mail — Orders and stock will automatically sync
                    </p>
                </div>

                {/* Stats bar */}
                <div className="flex items-center gap-4 p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded-full ${connectedCount > 0 ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
                        <span className="text-sm text-gray-600">
                            <span className="font-bold text-gray-900">{connectedCount}</span> of {INTEGRATIONS.length} Connected
                        </span>
                    </div>
                    <div className="h-5 w-px bg-gray-200" />
                    <span className="text-sm text-gray-500">Real-time inventory sync • Auto order import</span>
                </div>

                {/* Integration Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                    {INTEGRATIONS.map((integration) => {
                        const connected = isConnected(integration.id);
                        const status = getStatus(integration.id);

                        return (
                            <Card
                                key={integration.id}
                                className="rounded-2xl shadow-sm overflow-hidden transition-all hover:shadow-md"
                                style={{
                                    border: connected
                                        ? `2px solid ${integration.color}40`
                                        : '2px solid #f0f0f0',
                                    background: connected ? integration.bgColor : 'white',
                                }}
                                styles={{ body: { padding: '24px' } }}
                            >
                                <div className="flex items-start justify-between mb-4">
                                    <div className="flex items-center gap-3">
                                        <div
                                            className="w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-sm"
                                            style={{ background: integration.bgColor, border: `1px solid ${integration.borderColor}` }}
                                        >
                                            {integration.icon}
                                        </div>
                                        <div>
                                            <h3 className="text-lg font-bold text-gray-900">{integration.name}</h3>
                                            {connected ? (
                                                <Tag color="green" icon={<CheckCircleOutlined />} className="mt-0.5">
                                                    Connected
                                                </Tag>
                                            ) : (
                                                <Tag color="default" className="mt-0.5">Not Connected</Tag>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <p className="text-sm text-gray-500 mb-5 leading-relaxed">
                                    {integration.description}
                                </p>

                                {/* Last sync info */}
                                {connected && status?.lastSyncTime && (
                                    <div className="text-xs text-gray-400 mb-4">
                                        Last Sync: {new Date(status.lastSyncTime).toLocaleString()}
                                    </div>
                                )}
                                {connected && status?.updatedAt && !status?.lastSyncTime && (
                                    <div className="text-xs text-gray-400 mb-4">
                                        Connected: {new Date(status.updatedAt).toLocaleString()}
                                    </div>
                                )}

                                {/* Actions */}
                                <div className="flex items-center gap-2 flex-wrap">
                                    {!connected ? (
                                        <Button
                                            type="primary"
                                            icon={<LinkOutlined />}
                                            onClick={() => openConnect(integration)}
                                            className="rounded-lg font-semibold"
                                            style={{ background: integration.color, borderColor: integration.color }}
                                        >
                                            Connect {integration.name}
                                        </Button>
                                    ) : (
                                        <>
                                            <Button
                                                icon={<SyncOutlined spin={status?.syncing} />}
                                                onClick={() => handleSync(integration.id, integration.name)}
                                                loading={status?.syncing}
                                                className="rounded-lg"
                                                style={{ borderColor: integration.color, color: integration.color }}
                                            >
                                                Sync Now
                                            </Button>
                                            <Button
                                                icon={<DisconnectOutlined />}
                                                danger
                                                onClick={() => handleDisconnect(integration.id, integration.name)}
                                                className="rounded-lg"
                                            >
                                                Disconnect
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </Card>
                        );
                    })}
                </div>

                {/* Info box */}
                <div className="p-4 bg-blue-50 rounded-xl border border-blue-100 flex gap-3">
                    <InfoCircleOutlined className="text-blue-500 mt-0.5 shrink-0" />
                    <div className="text-sm text-blue-700">
                        <p className="font-semibold mb-1">How does the integration work?</p>
                        <ul className="space-y-1 list-disc list-inside text-blue-600 text-xs">
                            <li>Click Connect → enter your platform's API credentials</li>
                            <li>Orders will be automatically imported into WMS</li>
                            <li>Inventory will sync in real-time — no more overselling</li>
                            <li>Manually fetch the latest data using "Sync Now"</li>
                        </ul>
                    </div>
                </div>
            </div>

            {/* Connect Modal */}
            {activeIntegration && (
                <Modal
                    title={
                        <div className="flex items-center gap-2">
                            <span className="text-xl">{activeIntegration.icon}</span>
                            <span>Connect {activeIntegration.name}</span>
                        </div>
                    }
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); form.resetFields(); }}
                    footer={null}
                    width={500}
                    destroyOnClose
                >
                    <p className="text-sm text-gray-500 mb-4">{activeIntegration.description}</p>
                    <Form form={form} layout="vertical" onFinish={handleConnect}>
                        {activeIntegration.fields.map(field => (
                            <Form.Item
                                key={field.name}
                                label={field.label}
                                name={field.name}
                                rules={field.required ? [{ required: true, message: `${field.label} is required` }] : []}
                            >
                                <Input
                                    placeholder={field.placeholder}
                                    className="rounded-lg"
                                    size="large"
                                    type={field.name.toLowerCase().includes('token') || field.name.toLowerCase().includes('secret') || field.name.toLowerCase().includes('key') || field.name.toLowerCase().includes('cert') ? 'password' : 'text'}
                                />
                            </Form.Item>
                        ))}
                        <div className="flex justify-end gap-2 pt-2">
                            <Button onClick={() => { setModalOpen(false); form.resetFields(); }}>Cancel</Button>
                            <Button
                                type="primary"
                                htmlType="submit"
                                loading={connecting}
                                style={{ background: activeIntegration.color, borderColor: activeIntegration.color }}
                                className="rounded-lg font-semibold"
                            >
                                {connecting ? 'Connecting...' : `Connect ${activeIntegration.name}`}
                            </Button>
                        </div>
                    </Form>
                </Modal>
            )}
        </MainLayout>
    );
}
