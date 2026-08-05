import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Input, Form, InputNumber, Select, DatePicker, Table, message, Spin } from 'antd';
import { ArrowLeftOutlined, MinusCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../utils';
import dayjs from 'dayjs';

const { Option } = Select;
const { TextArea } = Input;

const PRIORITY_OPTIONS = [{ value: 'LOW', label: 'Low' }, { value: 'MEDIUM', label: 'Medium' }, { value: 'HIGH', label: 'High' }];
const CHANNEL_OPTIONS = [
  { value: 'DIRECT', label: 'Direct' },
  { value: 'MANUAL', label: 'Manual Input' },
  { value: 'AMAZON_MFN', label: 'Amazon MFN' },
  { value: 'SHOPIFY', label: 'Shopify' },
  { value: 'EBAY', label: 'eBay' }
];
const ORDER_TYPE_OPTIONS = [{ value: 'RETAIL_B2C', label: 'Retail (B2C)' }, { value: 'WHOLESALE_B2B', label: 'Wholesale (B2B)' }];

export default function EditSalesOrder() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [products, setProducts] = useState([]);
    const [bundles, setBundles] = useState([]);
    const [orderItems, setOrderItems] = useState([]);
    const [orderNumber, setOrderNumber] = useState('');
    const [customerId, setCustomerId] = useState(null);
    const [availableServices, setAvailableServices] = useState({});
    const [selectedCourierName, setSelectedCourierName] = useState(null);
    const [clients, setClients] = useState([]);

    const fetchOrder = useCallback(async () => {
        if (!token || !id) return;
        try {
            setLoading(true);
            const res = await apiRequest(`/api/orders/sales/${id}`, { method: 'GET' }, token);
            const o = res?.data ?? res;
            setOrderNumber(o.orderNumber || '');
            setCustomerId(o.customerId || null);
            const items = (o.OrderItems || o.orderItems || []).map((i) => ({
                productId: i.productId || i.Product?.id,
                productName: (i.Product?.name || i.product?.name) || 'Product',
                productSku: (i.Product?.sku || i.product?.sku) || '',
                quantity: i.quantity || 1,
                unitPrice: Number(i.unitPrice) || 0,
                available: 0,
                locationId: i.locationId || null,
                batchNumber: i.batchNumber || null,
                bestBeforeDate: i.bestBeforeDate || null,
                warehouseId: i.warehouseId || null
            }));
            setOrderItems(items);
            setSelectedCourierName(o.courierName || null);
            form.setFieldsValue({
                orderDate: o.orderDate ? dayjs(o.orderDate) : dayjs(),
                requiredDate: o.requiredDate ? dayjs(o.requiredDate) : undefined,
                priority: o.priority || 'MEDIUM',
                salesChannel: o.salesChannel || 'DIRECT',
                orderType: o.orderType ?? undefined,
                referenceNumber: o.referenceNumber ?? undefined,
                notes: o.notes ?? undefined,
                notesFromBuyer: o.notesFromBuyer ?? undefined,
                notesToBuyer: o.notesToBuyer ?? undefined,
                giftNote: o.giftNote ?? undefined,
                internalNotes: o.internalNotes ?? undefined,
                customField2: o.customField2 ?? undefined,
                customField3: o.customField3 ?? undefined,
                recipientName: o.recipientName ?? undefined,
                email: o.email ?? undefined,
                phone: o.phone ?? undefined,
                addressLine1: o.addressLine1 ?? undefined,
                addressLine2: o.addressLine2 ?? undefined,
                addressLine3: o.addressLine3 ?? undefined,
                town: o.town ?? undefined,
                county: o.county ?? undefined,
                postcode: o.postcode ?? undefined,
                country: o.country ?? undefined,
                courierName: o.courierName ?? undefined,
                courierService: o.courierService ?? undefined,
                requestedShippingService: o.requestedShippingService ?? undefined,
                noOfParcels: o.noOfParcels ?? 1,
                totalWeight: o.totalWeight ?? 0.0,
                tags: o.tags ?? undefined,
                externalRef: o.externalRef ?? undefined,
            });
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to load order');
            navigate('/sales-orders');
        } finally {
            setLoading(false);
        }
    }, [token, id, form, navigate]);

    const fetchProductsAndBundles = useCallback(async () => {
        if (!token) return;
        try {
            const [prodRes, bundleRes, servicesRes, clientRes] = await Promise.all([
                apiRequest('/api/inventory/products', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/bundles', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/orders/courier-mappings/available-services', { method: 'GET' }, token).catch(() => ({ data: {} })),
                apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] }))
            ]);
            setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);
            setBundles(Array.isArray(bundleRes?.data) ? bundleRes.data : Array.isArray(bundleRes) ? bundleRes : []);
            setAvailableServices(servicesRes?.data || {});
            setClients(Array.isArray(clientRes?.data) ? clientRes.data : []);
        } catch (_) {
            setProducts([]);
            setBundles([]);
            setClients([]);
        }
    }, [token]);

    useEffect(() => {
        fetchOrder();
        fetchProductsAndBundles();
    }, [fetchOrder, fetchProductsAndBundles]);

    // Automatically calculate and populate total weight of the order based on items in the cart
    useEffect(() => {
        const calculatedWeight = orderItems.reduce((acc, item) => {
            const product = products.find(p => p.id === item.productId);
            const w = product ? Number(product.weight || 0) : 0;
            return acc + (w * (item.quantity || 1));
        }, 0);
        form.setFieldValue('totalWeight', parseFloat(calculatedWeight.toFixed(3)));
    }, [orderItems, products, form]);

    const addOrderItem = (val) => {
        if (!val) return;

        if (val.startsWith('bundle-')) {
            const bundleId = Number(val.replace('bundle-', ''));
            const bundle = bundles.find((b) => b.id === bundleId);
            if (!bundle) return;

            if (!bundle.bundleItems || bundle.bundleItems.length === 0) {
                message.error('This bundle has no component products!');
                return;
            }

            let addedCount = 0;
            const updatedItems = [...orderItems];

            bundle.bundleItems.forEach((item) => {
                const product = products.find((p) => p.id === item.productId);
                if (!product) return;

                const qtyToAdd = Number(item.quantity) || 1;
                const existing = updatedItems.find((i) => i.productId === product.id);

                if (existing) {
                    existing.quantity += qtyToAdd;
                } else {
                    updatedItems.push({
                        productId: product.id,
                        productName: product.name,
                        productSku: product.sku,
                        quantity: qtyToAdd,
                        unitPrice: product.price ?? product.costPrice ?? 0,
                        available: 0,
                    });
                }
                addedCount++;
            });

            setOrderItems(updatedItems);
            message.success(`Expanded bundle "${bundle.name}" into its ${addedCount} component products!`);
        } else {
            const productId = Number(val.replace('prod-', ''));
            const product = products.find((p) => p.id === productId);
            if (!product) return;
            const existing = orderItems.find((i) => i.productId === product.id);
            if (existing) {
                setOrderItems(orderItems.map((i) => (i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i)));
            } else {
                setOrderItems([
                    ...orderItems,
                    {
                        productId: product.id,
                        productName: product.name,
                        productSku: product.sku,
                        quantity: 1,
                        unitPrice: product.price ?? product.costPrice ?? 0,
                        available: 0,
                    },
                ]);
            }
        }
    };

    const removeOrderItem = (productId) => setOrderItems(orderItems.filter((i) => i.productId !== productId));
    const updateOrderItemQty = (productId, quantity) =>
        setOrderItems(orderItems.map((i) => (i.productId === productId ? { ...i, quantity } : i)));
    const updateOrderItemPrice = (productId, unitPrice) =>
        setOrderItems(orderItems.map((i) => (i.productId === productId ? { ...i, unitPrice } : i)));

    const totalAmount = orderItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (i.quantity || 0), 0);

    const handleSubmit = async (values) => {
        if (!token || !id) return;
        if (!orderItems.length) {
            message.error('Add at least one product');
            return;
        }
        try {
            setSaving(true);
            const payload = {
                customerId: customerId,
                orderDate: values.orderDate ? values.orderDate.format('YYYY-MM-DD') : null,
                requiredDate: values.requiredDate ? values.requiredDate.format('YYYY-MM-DD') : null,
                requiredDespatchDate: values.requiredDate ? values.requiredDate.format('YYYY-MM-DD') : null,
                requiredDeliveryDate: values.requiredDate ? values.requiredDate.format('YYYY-MM-DD') : null,
                priority: values.priority || 'MEDIUM',
                salesChannel: values.salesChannel || 'DIRECT',
                orderType: values.orderType || null,
                referenceNumber: values.referenceNumber || null,
                notes: values.notes || null,
                notesFromBuyer: values.notesFromBuyer || null,
                notesToBuyer: values.notesToBuyer || null,
                giftNote: values.giftNote || null,
                internalNotes: values.internalNotes || null,
                customField2: values.customField2 || null,
                customField3: values.customField3 || null,
                recipientName: values.recipientName || null,
                email: values.email || null,
                phone: values.phone || null,
                addressLine1: values.addressLine1 || null,
                addressLine2: values.addressLine2 || null,
                addressLine3: values.addressLine3 || null,
                town: values.town || null,
                county: values.county || null,
                postcode: values.postcode || null,
                country: values.country || null,
                courierName: values.courierName || null,
                courierService: values.courierService || null,
                requestedShippingService: values.requestedShippingService || null,
                noOfParcels: values.noOfParcels ? Number(values.noOfParcels) : 1,
                totalWeight: values.totalWeight ? Number(values.totalWeight) : 0.0,
                tags: values.tags || null,
                externalRef: values.externalRef || null,
                items: orderItems.map((i) => ({
                    productId: i.productId,
                    quantity: i.quantity,
                    unitPrice: i.unitPrice,
                    locationId: i.locationId || null,
                    batchNumber: i.batchNumber || null,
                    bestBeforeDate: i.bestBeforeDate || null,
                    warehouseId: i.warehouseId || null
                })),
            };
            await apiRequest(`/api/orders/sales/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
            message.success('Order updated');
            navigate('/sales-orders');
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to update order');
        } finally {
            setSaving(false);
        }
    };

    const selectedClient = clients.find(c => c.id === customerId);
    const orderTypeWatch = Form.useWatch('orderType', form);
    const isB2B = orderTypeWatch === 'WHOLESALE_B2B' || selectedClient?.type === 'B2B';

    const itemColumns = [
        { title: 'Product', dataIndex: 'productName', key: 'productName', render: (v) => <span className="font-medium">{v}</span> },
        { title: 'SKU', dataIndex: 'productSku', key: 'productSku', render: (v) => <span className="text-gray-500 font-mono text-sm">{v}</span> },
        {
            title: 'Quantity',
            dataIndex: 'quantity',
            key: 'quantity',
            render: (_, record) => (
                <InputNumber min={1} value={record.quantity} onChange={(v) => updateOrderItemQty(record.productId, v || 1)} className="w-24" />
            ),
        },
        {
            title: isB2B ? 'Unit Price (Net)' : 'Unit Price (Gross)',
            dataIndex: 'unitPrice',
            key: 'unitPrice',
            render: (v, record) => {
                const prod = products.find(p => p.id === record.productId);
                const vatRate = Number(prod?.vatRate || 20);
                const gross = Number(v) || 0;
                const net = gross / (1 + vatRate / 100);
                const vat = gross - net;
                return (
                    <div>
                        <InputNumber min={0} step={0.01} value={v} onChange={(val) => updateOrderItemPrice(record.productId, val)} className="w-28 animate-in fade-in" prefix="£" />
                        <div className="text-[10px] text-slate-400 mt-1 whitespace-nowrap">
                            Net: {formatCurrency(net)} | VAT: {formatCurrency(vat)} ({vatRate}%)
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Total',
            key: 'total',
            render: (_, record) => formatCurrency((Number(record.unitPrice) || 0) * (record.quantity || 0)),
        },
        {
            title: 'Action',
            key: 'action',
            render: (_, record) => (
                <Button type="text" danger size="small" icon={<MinusCircleOutlined />} onClick={() => removeOrderItem(record.productId)} />
            ),
        },
    ];

    const cartNetTotal = orderItems.reduce((acc, item) => {
        const prod = products.find(p => p.id === item.productId);
        const vatRate = Number(prod?.vatRate || 20);
        const gross = Number(item.unitPrice) || 0;
        const net = gross / (1 + vatRate / 100);
        return acc + (net * (item.quantity || 1));
    }, 0);

    const cartVatTotal = orderItems.reduce((acc, item) => {
        const prod = products.find(p => p.id === item.productId);
        const vatRate = Number(prod?.vatRate || 20);
        const gross = Number(item.unitPrice) || 0;
        const net = gross / (1 + vatRate / 100);
        const vat = gross - net;
        return acc + (vat * (item.quantity || 1));
    }, 0);

    const cartGrossTotal = totalAmount;

    if (loading) {
        return (
            <MainLayout>
                <div className="flex items-center justify-center min-h-[400px]">
                    <span className="animate-spin text-4xl">⏳</span>
                </div>
            </MainLayout>
        );
    }

    return (
        <MainLayout>
            <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex items-center gap-4">
                    <Link to="/sales-orders" className="flex items-center gap-2 text-slate-600 hover:text-blue-600 font-medium">
                        <ArrowLeftOutlined /> Back
                    </Link>
                </div>
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight">Edit Sales Order</h1>
                    <p className="text-gray-500 mt-1">Order # {orderNumber}</p>
                </div>

                <Form form={form} layout="vertical" onFinish={handleSubmit}>
                    <Card title="Shipping Address Details" className="rounded-2xl shadow-sm border-gray-100 mb-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Form.Item label="Recipient Name" name="recipientName" rules={[{ required: true, message: 'Please enter recipient name' }]}>
                                <Input placeholder="John Doe" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Email Address" name="email">
                                <Input placeholder="john@example.com" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Phone Number" name="phone">
                                <Input placeholder="+44 7123 456789" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Address Line 1" name="addressLine1" rules={[{ required: true, message: 'Please enter street address' }]}>
                                <Input placeholder="123 Main Street" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Address Line 2" name="addressLine2">
                                <Input placeholder="Suite 4B" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Address Line 3" name="addressLine3">
                                <Input placeholder="Industrial Area" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Town / City" name="town" rules={[{ required: true, message: 'Please enter city' }]}>
                                <Input placeholder="London" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="County / State" name="county">
                                <Input placeholder="Greater London" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Postcode" name="postcode" rules={[{ required: true, message: 'Please enter postcode' }]}>
                                <Input placeholder="EC1A 1BB" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Country" name="country" rules={[{ required: true, message: 'Please enter country' }]}>
                                <Input placeholder="UNITED KINGDOM" size="large" className="rounded-lg" />
                            </Form.Item>
                        </div>
                    </Card>

                    <Card title="Order Information" className="rounded-2xl shadow-sm border-gray-100 mb-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Form.Item label="Order Number">
                                <Input value={orderNumber} disabled size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Order Date" name="orderDate" rules={[{ required: true }]}>
                                <DatePicker className="w-full" format="YYYY-MM-DD" size="large" />
                            </Form.Item>
                            <Form.Item label="Required Date" name="requiredDate">
                                <DatePicker className="w-full" format="YYYY-MM-DD" size="large" />
                            </Form.Item>
                            <Form.Item label="Priority" name="priority">
                                <Select options={PRIORITY_OPTIONS} className="w-full" size="large" />
                            </Form.Item>
                            <Form.Item label="Sales Channel" name="salesChannel">
                                <Select options={CHANNEL_OPTIONS} className="w-full" size="large" />
                            </Form.Item>
                            <Form.Item label="Order Type" name="orderType">
                                <Select allowClear placeholder="Select" options={ORDER_TYPE_OPTIONS} className="w-full" size="large" />
                            </Form.Item>
                            <Form.Item label="Reference Number" name="referenceNumber">
                                <Input placeholder="Customer PO or reference" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Courier Name" name="courierName">
                                <Select 
                                    allowClear 
                                    placeholder="Select Courier" 
                                    showSearch 
                                    onChange={(val) => {
                                        setSelectedCourierName(val);
                                        form.setFieldValue("courierService", undefined);
                                    }}
                                    className="w-full" 
                                    size="large"
                                >
                                    <Option value="DPD">DPD</Option>
                                    <Option value="Royal Mail">Royal Mail</Option>
                                    <Option value="Other">Other</Option>
                                </Select>
                            </Form.Item>
                            <Form.Item label="Courier Service" name="courierService">
                                {(!selectedCourierName || (availableServices[selectedCourierName] || []).length > 0) ? (
                                    <Select
                                        allowClear
                                        showSearch
                                        placeholder={selectedCourierName ? "Select Courier Service" : "Please select courier first"}
                                        disabled={!selectedCourierName}
                                        className="w-full"
                                        size="large"
                                    >
                                        {(availableServices[selectedCourierName] || []).map((srv) => (
                                            <Option key={srv} value={srv}>{srv}</Option>
                                        ))}
                                    </Select>
                                ) : (
                                    <Input placeholder="Type courier service..." size="large" className="rounded-lg" />
                                )}
                            </Form.Item>
                            <Form.Item label="Requested Shipping Service" name="requestedShippingService">
                                <Input placeholder="e.g. Next Day, Economy" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="No. of Parcels" name="noOfParcels">
                                <InputNumber min={1} className="w-full" size="large" />
                            </Form.Item>
                            <Form.Item label="Total Weight (kg)" name="totalWeight">
                                <InputNumber min={0} step={0.01} className="w-full" size="large" />
                            </Form.Item>
                            <Form.Item label="Custom Field 1 (External Ref)" name="externalRef">
                                <Input placeholder="External Reference" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Custom Field 2" name="customField2">
                                <Input placeholder="Custom Field 2" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Custom Field 3" name="customField3">
                                <Input placeholder="Custom Field 3" size="large" className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Order Tag" name="tags">
                                <Input placeholder="e.g. VIP, Urgent" size="large" className="rounded-lg" />
                            </Form.Item>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4 mt-2">
                            <Form.Item label="General Notes" name="notes" className="md:col-span-2">
                                <TextArea rows={2} placeholder="General order notes (visible in orders list)..." className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Note From Buyer" name="notesFromBuyer">
                                <TextArea rows={2} placeholder="Marketplace buyer comments..." className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Note To Buyer" name="notesToBuyer">
                                <TextArea rows={2} placeholder="Note to print on Delivery Note (e.g. flavour replacement)..." className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Gift Note" name="giftNote">
                                <TextArea rows={2} placeholder="Gift message..." className="rounded-lg" />
                            </Form.Item>
                            <Form.Item label="Internal Note" name="internalNotes">
                                <TextArea rows={2} placeholder="Internal-only instructions..." className="rounded-lg" />
                            </Form.Item>
                        </div>
                    </Card>

                    <Card title="Order Items" className="rounded-2xl shadow-sm border-gray-100 mb-6">
                        <div className="mb-4">
                            <Select
                                showSearch
                                placeholder="Search product to add..."
                                className="w-full max-w-md"
                                size="large"
                                onChange={addOrderItem}
                                value={null}
                                optionFilterProp="label"
                                options={[
                                    ...products.map((p) => ({ value: `prod-${p.id}`, label: `${p.name} (${p.sku})` })),
                                    ...bundles.map((b) => ({ value: `bundle-${b.id}`, label: `🎁 [Bundle] ${b.name} (${b.sku})` }))
                                ]}
                            />
                        </div>
                        {orderItems.length === 0 ? (
                            <p className="text-gray-500 py-6 text-center">No items. Add products above.</p>
                        ) : (
                            <>
                                <Table columns={itemColumns} dataSource={orderItems} rowKey="productId" pagination={false} size="small" className="mb-4" />
                                <div className="border-t pt-4 mt-2 text-right">
                                    {isB2B ? (
                                        <div className="inline-block min-w-[200px] text-slate-700 text-sm font-medium space-y-1">
                                            <div className="flex justify-between">
                                                <span>Net Amount:</span>
                                                <span>{formatCurrency(cartNetTotal)}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span>VAT Amount:</span>
                                                <span>{formatCurrency(cartVatTotal)}</span>
                                            </div>
                                            <div className="flex justify-between border-t pt-1 font-bold text-lg text-slate-900 text-right">
                                                <span>Total (Gross):</span>
                                                <span>{formatCurrency(cartGrossTotal)}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <div>
                                            <div className="text-lg font-bold text-slate-900">Total (Gross): {formatCurrency(cartGrossTotal)}</div>
                                            <div className="text-xs text-slate-400 italic mt-0.5">(Includes {formatCurrency(cartVatTotal)} VAT)</div>
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </Card>

                    <div className="flex gap-4">
                        <Button type="primary" size="large" htmlType="submit" icon={<SaveOutlined />} loading={saving} className="rounded-xl px-8 h-12 font-bold">
                            Save Changes
                        </Button>
                        <Button size="large" className="rounded-xl h-12" onClick={() => navigate('/sales-orders')}>Cancel</Button>
                    </div>
                </Form>
            </div>
        </MainLayout>
    );
}
