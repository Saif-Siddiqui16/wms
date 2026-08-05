import React, { useState, useEffect, useCallback } from 'react';
import { SaveOutlined, SettingOutlined, ReloadOutlined, DollarOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Input, Card, Form, Tabs, Typography, Row, Col, message, Upload } from 'antd';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { MainLayout } from '../components/layout/MainLayout';
import { apiRequest } from '../api/client';
import VatCodes from './settings/VatCodes';

const { Title, Text } = Typography;

export default function Settings() {
    const { token, user } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('general');
    const [companyProfile, setCompanyProfile] = useState(null);
    const [generalForm] = Form.useForm();

    const isCompanyAdmin = user?.role === 'company_admin';
    const isSuperAdmin = user?.role === 'super_admin';
    const canEditProfile = isCompanyAdmin || (isSuperAdmin && user?.companyId);
    const [uploading, setUploading] = useState(false);

    const fetchCompanyProfile = useCallback(async () => {
        if (!token || !canEditProfile || !user?.companyId) return;
        try {
            setLoading(true);
            const res = await apiRequest('/api/company/profile', { method: 'GET' }, token);
            setCompanyProfile(res.data || null);
            if (res.data) {
                generalForm.setFieldsValue({
                    name: res.data.name,
                    code: res.data.code,
                    address: res.data.address,
                    phone: res.data.phone,
                    email: res.data.email,
                    header_image_url: res.data.header_image_url,
                });
            }
        } catch (_) {
            setCompanyProfile(null);
        } finally {
            setLoading(false);
        }
    }, [token, isCompanyAdmin, user?.companyId, generalForm]);

    useEffect(() => {
        if (activeTab === 'general') fetchCompanyProfile();
    }, [activeTab, fetchCompanyProfile]);

    const handleSaveGeneral = async (values) => {
        if (!token || !canEditProfile) return;
        try {
            setLoading(true);
            await apiRequest('/api/company/profile', {
                method: 'PUT',
                body: JSON.stringify({
                    name: values.name,
                    address: values.address,
                    phone: values.phone,
                    email: values.email,
                    header_image_url: values.header_image_url,
                }),
            }, token);
            setCompanyProfile((p) => (p ? { ...p, ...values } : null));
            message.success('Company settings saved');
        } catch (err) {
            message.error(err.message || 'Failed to save');
        }
    };

    const handleCustomUpload = async ({ file, onSuccess, onError }) => {
        try {
            setUploading(true);
            const formData = new FormData();
            formData.append('file', file);
            
            const res = await apiRequest('/api/upload', {
                method: 'POST',
                body: formData,
            }, token);
            
            generalForm.setFieldsValue({ header_image_url: res.data?.url });
            onSuccess(res);
            message.success('Image uploaded successfully');
        } catch (err) {
            console.error('Upload Error:', err);
            onError(err);
            message.error('Upload failed: ' + err.message);
        } finally {
            setUploading(false);
        }
    };

    const renderVatCodes = () => <VatCodes embedded />;

    const renderGeneral = () => (
        <div className="space-y-6">
            {!canEditProfile ? (
                <Card className="rounded-xl border border-gray-100 shadow-sm">
                    <Text type="secondary">Company settings are managed by Company Admin. Use Company Management for organization-level configuration.</Text>
                    <div className="mt-4">
                        <Link to="/companies">
                            <Button type="primary" className="rounded-lg bg-blue-600">Company Management</Button>
                        </Link>
                    </div>
                </Card>
            ) : (
                <>
                    <Card title="Company Profile" className="rounded-xl border border-gray-100 shadow-sm">
                        <Form form={generalForm} layout="vertical" onFinish={handleSaveGeneral}>
                            <Row gutter={24}>
                                <Col span={12}>
                                    <Form.Item name="name" label="Organization Name" rules={[{ required: true }]}>
                                        <Input placeholder="Company name" className="rounded-lg" />
                                    </Form.Item>
                                </Col>
                                <Col span={12}>
                                    <Form.Item name="code" label="Company Code">
                                        <Input disabled className="rounded-lg" />
                                    </Form.Item>
                                </Col>
                                <Col span={12}>
                                    <Form.Item name="email" label="Email">
                                        <Input placeholder="contact@company.com" className="rounded-lg" />
                                    </Form.Item>
                                </Col>
                                <Col span={12}>
                                    <Form.Item name="phone" label="Phone">
                                        <Input placeholder="Phone" className="rounded-lg" />
                                    </Form.Item>
                                </Col>
                                <Col span={24}>
                                    <Form.Item name="address" label="Address">
                                        <Input.TextArea rows={2} placeholder="Address" className="rounded-lg" />
                                    </Form.Item>
                                </Col>
                                <Col span={24}>
                                    <Form.Item label="Professional Header (PNG, 1475x350px)" extra="This image will appear at the top of your professional PDFs.">
                                        <div className="flex flex-col gap-3">
                                            <Upload
                                                accept="image/*"
                                                showUploadList={false}
                                                customRequest={handleCustomUpload}
                                            >
                                                <Button 
                                                    htmlType="button" 
                                                    icon={<UploadOutlined />} 
                                                    loading={uploading}
                                                >
                                                    Click to Upload Logo
                                                </Button>
                                            </Upload>
                                            <Form.Item noStyle dependencies={['header_image_url']}>
                                                {() => {
                                                    const url = generalForm.getFieldValue('header_image_url');
                                                    if (!url) return null;
                                                    return (
                                                        <div className="mt-2 p-2 border rounded bg-gray-50 max-w-md shadow-sm">
                                                            <div className="text-xs font-semibold text-gray-500 mb-2 px-1 uppercase tracking-wider">Preview</div>
                                                            <img src={url} alt="Uploaded Logo" className="w-full h-auto rounded border" />
                                                            <div className="mt-2 px-2 py-1 bg-white border rounded truncate text-[10px] text-gray-400 font-mono">
                                                                {url}
                                                            </div>
                                                        </div>
                                                    );
                                                }}
                                            </Form.Item>
                                            <Form.Item name="header_image_url" noStyle><Input type="hidden" /></Form.Item>
                                        </div>
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Button type="primary" htmlType="submit" loading={loading} icon={<SaveOutlined />} className="rounded-lg bg-blue-600">
                                Save
                            </Button>
                        </Form>
                    </Card>
                </>
            )}
        </div>
    );

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-300 pb-8">
                <div className="flex justify-between items-start flex-wrap gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
                        <p className="text-gray-500 text-sm mt-0.5">Company profile and VAT codes</p>
                    </div>
                    {canEditProfile && (
                        <Button icon={<ReloadOutlined />} onClick={fetchCompanyProfile} loading={loading} className="rounded-lg">
                            Refresh
                        </Button>
                    )}
                </div>

                <Tabs
                    activeKey={activeTab}
                    onChange={setActiveTab}
                    items={[
                        { key: 'general', label: <span><SettingOutlined /> General</span>, children: renderGeneral() },
                        { key: 'vat-codes', label: <span><DollarOutlined /> VAT Codes</span>, children: renderVatCodes() },
                    ]}
                />
            </div>
        </MainLayout>
    );
}
