import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Input, Form, InputNumber, Select, DatePicker, Table, message, Space, Popover, Switch, Steps, Badge, Tooltip } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, MinusCircleOutlined, SaveOutlined, ShoppingCartOutlined, HomeOutlined, RightOutlined, LeftOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { formatCurrency, formatQuantity } from '../../utils';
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

export default function CreateSalesOrder() {
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [form] = Form.useForm();
    const [currentStep, setCurrentStep] = useState(0);
    const [saving, setSaving] = useState(false);
    
    // Core data
    const [products, setProducts] = useState([]);
    const [bundles, setBundles] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [savedAddresses, setSavedAddresses] = useState([]);
    const [clients, setClients] = useState([]);
    const [selectedClientId, setSelectedClientId] = useState(null);
    const [selectedSavedAddressId, setSelectedSavedAddressId] = useState(null);
    const [autoGenerateOrder, setAutoGenerateOrder] = useState(true);
    const [availableServices, setAvailableServices] = useState({});
    const [selectedCourierName, setSelectedCourierName] = useState(null);
    
    // Step 2 Catalog Filters & Selections
    const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [showBundles, setShowBundles] = useState(true);
    const [inStockOnly, setInStockOnly] = useState(false);
    const [showDiscontinued, setShowDiscontinued] = useState(false);
    
    // Shopping Cart / Selected Items
    const [orderItems, setOrderItems] = useState([]);

    // Fetch initial master data
    const fetchData = useCallback(async () => {
        if (!token) return;
        try {
            const [prodRes, bundleRes, whRes, addrRes, clientRes, servicesRes] = await Promise.all([
                apiRequest('/api/inventory/products', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/bundles', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/warehouses', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/orders/saved-addresses', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/orders/courier-mappings/available-services', { method: 'GET' }, token).catch(() => ({ data: {} }))
            ]);
            setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);
            setBundles(Array.isArray(bundleRes?.data) ? bundleRes.data : Array.isArray(bundleRes) ? bundleRes : []);
            setSavedAddresses(Array.isArray(addrRes?.data) ? addrRes.data : addrRes || []);
            setClients(Array.isArray(clientRes?.data) ? clientRes.data : clientRes || []);
            setAvailableServices(servicesRes?.data || {});
            
            const whs = Array.isArray(whRes?.data) ? whRes.data : Array.isArray(whRes) ? whRes : [];
            setWarehouses(whs);
            if (whs.length > 0) {
                setSelectedWarehouseId(whs[0].id);
            }
        } catch (err) {
            message.error('Failed to load initial data');
        }
    }, [token]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Automatically calculate and populate total weight of the order based on items added
    useEffect(() => {
        const calculatedWeight = orderItems.reduce((acc, item) => {
            const product = products.find(p => p.id === item.productId);
            const w = product ? Number(product.weight || 0) : 0;
            return acc + (w * (item.quantity || 1));
        }, 0);
        form.setFieldValue('totalWeight', parseFloat(calculatedWeight.toFixed(3)));
    }, [orderItems, products, form]);

    // Stock utility helpers
    const getAvailableStock = useCallback((product, whId) => {
        if (!whId) return 0;
        const stocks = product.ProductStocks || product.inventory || [];
        return stocks
            .filter(s => s.warehouseId === whId)
            .reduce((sum, s) => sum + (Number(s.quantity) || 0) - (Number(s.reserved) || 0), 0);
    }, []);

    const getBundleAvailableStock = useCallback((bundle, whId) => {
        if (!whId || !bundle.bundleItems || bundle.bundleItems.length === 0) return 0;
        let minBundleQty = Infinity;
        for (const item of bundle.bundleItems) {
            const prod = products.find(p => p.id === item.productId);
            if (!prod) return 0;
            const available = getAvailableStock(prod, whId);
            const required = Number(item.quantity) || 1;
            const potentialBundles = Math.floor(available / required);
            if (potentialBundles < minBundleQty) {
                minBundleQty = potentialBundles;
            }
        }
        return minBundleQty === Infinity ? 0 : minBundleQty;
    }, [products, getAvailableStock]);

    // Cart modification handlers
    const addProductToCart = (product) => {
        const existing = orderItems.find(i => i.productId === product.id);
        const avail = getAvailableStock(product, selectedWarehouseId);
        if (existing) {
            setOrderItems(orderItems.map(i => i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i));
        } else {
            setOrderItems([
                ...orderItems,
                {
                    productId: product.id,
                    productName: product.name,
                    productSku: product.sku,
                    quantity: 1,
                    unitPrice: product.price ?? product.costPrice ?? 0,
                    available: avail,
                    stocks: product.ProductStocks || product.inventory || [],
                    warehouseId: selectedWarehouseId,
                    locationId: null, // Default Option 1 (auto-allocate)
                    batchNumber: null,
                    bestBeforeDate: null
                }
            ]);
        }
        message.success(`Added ${product.name} to cart`);
    };

    const addBundleToCart = (bundle) => {
        if (!bundle.bundleItems || bundle.bundleItems.length === 0) {
            message.error('This bundle has no components');
            return;
        }

        const updatedItems = [...orderItems];
        let addedCount = 0;

        bundle.bundleItems.forEach(item => {
            const product = products.find(p => p.id === item.productId);
            if (!product) return;

            const qtyToAdd = Number(item.quantity) || 1;
            const existing = updatedItems.find(i => i.productId === product.id);
            const avail = getAvailableStock(product, selectedWarehouseId);

            if (existing) {
                existing.quantity += qtyToAdd;
            } else {
                updatedItems.push({
                    productId: product.id,
                    productName: product.name,
                    productSku: product.sku,
                    quantity: qtyToAdd,
                    unitPrice: product.price ?? product.costPrice ?? 0,
                    available: avail,
                    stocks: product.ProductStocks || product.inventory || [],
                    warehouseId: selectedWarehouseId,
                    locationId: null,
                    batchNumber: null,
                    bestBeforeDate: null
                });
            }
            addedCount++;
        });

        setOrderItems(updatedItems);
        message.success(`Added bundle "${bundle.name}" components to cart!`);
    };

    const removeCartItem = (productId) => {
        setOrderItems(orderItems.filter(i => i.productId !== productId));
    };

    const updateCartItemField = (productId, field, value) => {
        setOrderItems(prevItems => prevItems.map(i => i.productId === productId ? { ...i, [field]: value } : i));
    };

    const updateCartItemFields = (productId, fieldsObj) => {
        setOrderItems(prevItems => prevItems.map(i => i.productId === productId ? { ...i, ...fieldsObj } : i));
    };

    // Calculate overall total amount
    const totalAmount = orderItems.reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (item.quantity || 0), 0);

    // Filter catalog items
    const getFilteredCatalog = () => {
        const query = searchQuery.toLowerCase();
        let list = [];

        // 1. Add Products matching filters
        products.forEach(p => {
            if (!showDiscontinued && p.isDiscontinued) return;
            if (selectedClientId && p.clientId !== selectedClientId) return;
            
            const matchesSearch = p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query);
            if (!matchesSearch) return;

            const avail = getAvailableStock(p, selectedWarehouseId);
            if (inStockOnly && avail <= 0) return;

            list.push({
                type: 'product',
                id: p.id,
                name: p.name,
                sku: p.sku,
                isDiscontinued: p.isDiscontinued,
                availableStock: avail,
                price: p.price ?? 0,
                raw: p
            });
        });

        // 2. Add Bundles matching filters
        if (showBundles) {
            bundles.forEach(b => {
                // Ensure all products in the bundle belong to the selected client
                if (selectedClientId) {
                    const isBundleForClient = !b.bundleItems || b.bundleItems.length === 0 || b.bundleItems.every(item => {
                        const prod = products.find(p => p.id === item.productId);
                        return prod && prod.clientId === selectedClientId;
                    });
                    if (!isBundleForClient) return;
                }

                const matchesSearch = b.name.toLowerCase().includes(query) || b.sku.toLowerCase().includes(query);
                if (!matchesSearch) return;

                const avail = getBundleAvailableStock(b, selectedWarehouseId);
                if (inStockOnly && avail <= 0) return;

                list.push({
                    type: 'bundle',
                    id: b.id,
                    name: b.name,
                    sku: b.sku,
                    isDiscontinued: false,
                    availableStock: avail,
                    price: b.price ?? 0,
                    raw: b
                });
            });
        }

        return list;
    };

    const catalogItems = getFilteredCatalog();

    const handleLoadAddress = () => {
        if (!selectedSavedAddressId) {
            message.warning('Please select an address first');
            return;
        }
        const addr = savedAddresses.find(a => a.id === selectedSavedAddressId);
        if (addr) {
            form.setFieldsValue({
                recipientName: addr.recipientName,
                addressLine1: addr.addressLine1,
                addressLine2: addr.addressLine2 || '',
                addressLine3: addr.addressLine3 || '',
                town: addr.town,
                county: addr.county || '',
                postcode: addr.postcode,
                country: addr.country || 'UNITED KINGDOM',
                phone: addr.phone || '',
                email: addr.email || ''
            });
            message.success('Address Successfully Loaded!');
        }
    };

    const handleSaveCurrentAddress = async () => {
        if (!selectedClientId) {
            message.error('Please select a client first');
            return;
        }
        try {
            const values = await form.validateFields([
                'recipientName', 'addressLine1', 'addressLine2', 'addressLine3',
                'town', 'county', 'postcode', 'country', 'phone', 'email'
            ]);

            const res = await apiRequest('/api/orders/saved-addresses', {
                method: 'POST',
                body: JSON.stringify({ ...values, customerId: selectedClientId })
            }, token);
            
            if (res) {
                message.success('Address Saved Successfully!');
                const addrRes = await apiRequest('/api/orders/saved-addresses', { method: 'GET' }, token);
                setSavedAddresses(Array.isArray(addrRes?.data) ? addrRes.data : addrRes || []);
                setSelectedSavedAddressId(res.data?.id || res.id);
            }
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Please fill in all required address fields first');
        }
    };

    // Step navigation
    const handleNext = async () => {
        try {
            await form.validateFields();
            setCurrentStep(1);
        } catch (err) {
            message.error('Please fill in all required address fields');
        }
    };

    const handleBack = () => {
        setCurrentStep(0);
    };

    // Final order creation submit
    const handleCreateOrder = async () => {
        if (!token) return;
        if (orderItems.length === 0) {
            message.error('Please add at least one product to the order');
            return;
        }

        try {
            setSaving(true);
            const formValues = form.getFieldsValue(true);

            const payload = {
                customerId: selectedClientId,
                saveAddress: false,
                orderNumber: formValues.autoGenerateOrder ? null : formValues.orderNumber,
                orderDate: formValues.orderDate ? formValues.orderDate.format('YYYY-MM-DD') : null,
                requiredDate: formValues.requiredDate ? formValues.requiredDate.format('YYYY-MM-DD') : null,
                requiredDespatchDate: formValues.requiredDate ? formValues.requiredDate.format('YYYY-MM-DD') : null,
                requiredDeliveryDate: formValues.requiredDate ? formValues.requiredDate.format('YYYY-MM-DD') : null,
                priority: formValues.priority || 'MEDIUM',
                salesChannel: formValues.salesChannel || 'DIRECT',
                orderType: formValues.orderType || null,
                referenceNumber: formValues.referenceNumber || null,
                notes: formValues.notes || null,
                notesFromBuyer: formValues.notesFromBuyer || null,
                notesToBuyer: formValues.notesToBuyer || null,
                giftNote: formValues.giftNote || null,
                internalNotes: formValues.internalNotes || null,
                customField2: formValues.customField2 || null,
                customField3: formValues.customField3 || null,
                
                recipientName: formValues.recipientName || null,
                addressLine1: formValues.addressLine1 || null,
                addressLine2: formValues.addressLine2 || null,
                addressLine3: formValues.addressLine3 || null,
                town: formValues.town || null,
                county: formValues.county || null,
                postcode: formValues.postcode || null,
                country: formValues.country || 'UNITED KINGDOM',
                phone: formValues.phone || null,
                email: formValues.email || null,
                courierName: formValues.courierName || null,
                courierService: formValues.courierService || null,
                requestedShippingService: formValues.requestedShippingService || null,
                noOfParcels: formValues.noOfParcels ? Number(formValues.noOfParcels) : 1,
                totalWeight: formValues.totalWeight ? Number(formValues.totalWeight) : 0.0,
                tags: formValues.tags || null,
                externalRef: formValues.externalRef || null,
                
                items: orderItems.map(i => ({
                    productId: i.productId,
                    quantity: i.quantity,
                    unitPrice: i.unitPrice,
                    warehouseId: i.warehouseId || selectedWarehouseId,
                    locationId: i.locationId || null,
                    batchNumber: i.batchNumber || null,
                    bestBeforeDate: i.bestBeforeDate || null
                }))
            };

            await apiRequest('/api/orders/sales', {
                method: 'POST',
                body: JSON.stringify(payload)
            }, token);

            message.success('Sales order created successfully!');
            navigate('/sales-orders');
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to create sales order');
        } finally {
            setSaving(false);
        }
    };

    const selectedClient = clients.find(c => c.id === selectedClientId);
    const orderTypeWatch = Form.useWatch('orderType', form);
    const isB2B = orderTypeWatch === 'WHOLESALE_B2B' || selectedClient?.type === 'B2B';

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

    return (
        <MainLayout>
            <div className="w-full max-w-7xl mx-auto space-y-6 pb-12">
                {/* Top header navigation */}
                <div className="flex justify-between items-center">
                    <div>
                        <Link to="/sales-orders" className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-600 text-sm font-medium transition-colors mb-2">
                            <ArrowLeftOutlined /> Back to Sales Orders
                        </Link>
                        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Create Sales Order</h1>
                        <p className="text-slate-500 text-sm mt-0.5">Define marketplace or manual customer orders and allocate stock</p>
                    </div>
                </div>

                {/* Progress bar */}
                <Card className="rounded-2xl border-0 shadow-sm bg-white/70 backdrop-blur-md">
                    <Steps
                        current={currentStep}
                        items={[
                            { title: 'Customer & Address Details', icon: <HomeOutlined /> },
                            { title: 'Warehouse, Products & Allocation', icon: <ShoppingCartOutlined /> }
                        ]}
                    />
                </Card>

                {/* Form container */}
                <Form
                    form={form}
                    layout="vertical"
                    preserve={true}
                    initialValues={{ orderDate: dayjs(), priority: 'MEDIUM', salesChannel: 'DIRECT', country: 'UNITED KINGDOM', saveAddress: false, autoGenerateOrder: true }}
                >
                    {/* STEP 1: ADDRESS DETAILS */}
                    <div className={currentStep === 0 ? "grid grid-cols-1 lg:grid-cols-3 gap-6" : "hidden"}>
                            {/* Left Side: Address form */}
                            <div className="lg:col-span-2 space-y-6">
                                <Card
                                    title={<span className="text-blue-700 font-bold">Select Client</span>}
                                    headStyle={{ backgroundColor: '#eff6ff', borderBottom: '1px solid #bfdbfe' }}
                                    className="rounded-2xl border border-blue-100 shadow-sm"
                                >
                                    <Form.Item
                                        label={<span className="font-semibold text-slate-700">Client / Customer</span>}
                                        name="customerId"
                                        rules={[{ required: true, message: 'Please select a client' }]}
                                    >
                                        <Select
                                            showSearch
                                            placeholder="Choose a client..."
                                            optionFilterProp="children"
                                            value={selectedClientId}
                                            onChange={(val) => {
                                                setSelectedClientId(val);
                                                setSelectedSavedAddressId(null);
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
                                                } else {
                                                    form.setFieldsValue({
                                                        recipientName: '',
                                                        addressLine1: '',
                                                        addressLine2: '',
                                                        addressLine3: '',
                                                        town: '',
                                                        county: '',
                                                        postcode: '',
                                                        country: 'UNITED KINGDOM',
                                                        phone: '',
                                                        email: '',
                                                    });
                                                }
                                                setOrderItems([]);
                                            }}
                                            className="w-full rounded-xl"
                                            style={{ height: '40px' }}
                                        >
                                            {clients.map(c => (
                                                <Option key={c.id} value={c.id}>
                                                    {c.name} {c.code ? `(${c.code})` : ''}
                                                </Option>
                                            ))}
                                        </Select>
                                    </Form.Item>
                                </Card>

                                {!selectedClientId ? (
                                    <Card className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/20 p-6 text-center text-slate-500 shadow-sm animate-pulse">
                                        <div className="py-8 space-y-3">
                                            <div className="text-4xl text-blue-500">👉</div>
                                            <h3 className="text-base font-bold text-slate-800">Please Select a Client</h3>
                                            <p className="text-sm text-slate-500 max-w-md mx-auto">
                                                To load saved addresses and ensure correct product stock scoping, choose a client from the dropdown above.
                                            </p>
                                        </div>
                                    </Card>
                                ) : (
                                    <>
                                        <Card 
                                            title={<span className="text-teal-700 font-bold">Load Saved Address</span>}
                                            headStyle={{ backgroundColor: '#f0fdfa', borderBottom: '1px solid #99f6e4' }}
                                            className="rounded-2xl border border-teal-100 shadow-sm"
                                        >
                                            <div className="space-y-4">
                                                <Form.Item label="Address">
                                                    <Select
                                                        showSearch
                                                        placeholder="Select Address"
                                                        optionFilterProp="children"
                                                        value={selectedSavedAddressId}
                                                        onChange={(val) => {
                                                             setSelectedSavedAddressId(val);
                                                             const addr = savedAddresses.find(a => a.id === val);
                                                             if (addr) {
                                                                 form.setFieldsValue({
                                                                     recipientName: addr.recipientName,
                                                                     addressLine1: addr.addressLine1,
                                                                     addressLine2: addr.addressLine2 || '',
                                                                     addressLine3: addr.addressLine3 || '',
                                                                     town: addr.town,
                                                                     county: addr.county || '',
                                                                     postcode: addr.postcode,
                                                                     country: addr.country || 'UNITED KINGDOM',
                                                                     phone: addr.phone || '',
                                                                     email: addr.email || ''
                                                                 });
                                                                 message.success('Address Successfully Loaded!');
                                                             }
                                                         }}
                                                        className="w-full rounded-xl"
                                                        style={{ height: '40px' }}
                                                    >
                                                        {savedAddresses
                                                            .filter(addr => addr.customerId === selectedClientId)
                                                            .map(addr => (
                                                                <Option key={addr.id} value={addr.id}>
                                                                    {addr.recipientName} - {addr.addressLine1}, {addr.town}, {addr.postcode}
                                                                </Option>
                                                            ))
                                                        }
                                                    </Select>
                                                </Form.Item>
                                                <div className="flex justify-end">
                                                    <Button 
                                                        onClick={handleLoadAddress}
                                                        type="primary"
                                                        className="bg-teal-600 border-teal-600 hover:bg-teal-700 hover:border-teal-700 rounded-xl"
                                                    >
                                                        Load Address
                                                    </Button>
                                                </div>
                                            </div>
                                        </Card>
                                        <Card title="Shipping Address Details" className="rounded-2xl border-0 shadow-sm">
                                            {/* Direct Address input fields */}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <Form.Item label="Recipient Name" name="recipientName" rules={[{ required: true, message: 'Please enter recipient name' }]}>
                                                    <Input placeholder="John Doe" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Email Address" name="email">
                                                    <Input placeholder="john@example.com" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Phone Number" name="phone">
                                                    <Input placeholder="+44 7123 456789" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Address Line 1" name="addressLine1" rules={[{ required: true, message: 'Please enter street address' }]}>
                                                    <Input placeholder="123 Main Street" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Address Line 2" name="addressLine2">
                                                    <Input placeholder="Suite 4B" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Address Line 3" name="addressLine3">
                                                    <Input placeholder="Industrial Area" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Town / City" name="town" rules={[{ required: true, message: 'Please enter city' }]}>
                                                    <Input placeholder="London" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="County / State" name="county">
                                                    <Input placeholder="Greater London" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Postcode" name="postcode" rules={[{ required: true, message: 'Please enter postcode' }]}>
                                                    <Input placeholder="EC1A 1BB" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <Form.Item label="Country" name="country" rules={[{ required: true, message: 'Please enter country' }]}>
                                                    <Input placeholder="UNITED KINGDOM" className="rounded-xl h-10" />
                                                </Form.Item>
                                                <div className="md:col-span-2 flex items-center justify-between p-3 bg-slate-50 rounded-xl mt-2 border border-slate-100">
                                                    <div className="flex items-center gap-4">
                                                        <Form.Item name="saveAddress" valuePropName="checked" className="mb-0">
                                                            <Switch checkedChildren="ON" unCheckedChildren="OFF" className="bg-rose-500 [&.ant-switch-checked]:bg-emerald-500" />
                                                        </Form.Item>
                                                        <span className="text-sm font-semibold text-slate-600">Save Address</span>
                                                    </div>
                                                    <Button 
                                                        onClick={handleSaveCurrentAddress}
                                                        type="default"
                                                        icon={<SaveOutlined />}
                                                        className="rounded-xl font-medium border-slate-200"
                                                    >
                                                        Save this address
                                                    </Button>
                                                </div>
                                            </div>
                                        </Card>
                                    </>
                                )}
                            </div>

                            {/* Right Side: Order settings */}
                            <div className="space-y-6">
                                <Card title="Order Settings" className="rounded-2xl border-0 shadow-sm bg-gradient-to-br from-white to-slate-50/50">
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl mb-3 border border-slate-100">
                                            <span className="text-xs font-semibold text-slate-600">Auto Generate OrderNumber</span>
                                            <Form.Item name="autoGenerateOrder" valuePropName="checked" className="mb-0">
                                                <Switch 
                                                    checked={autoGenerateOrder} 
                                                    onChange={setAutoGenerateOrder} 
                                                    checkedChildren="ON" 
                                                    unCheckedChildren="OFF" 
                                                    className="bg-rose-500 [&.ant-switch-checked]:bg-emerald-500" 
                                                />
                                            </Form.Item>
                                        </div>
                                        {!autoGenerateOrder && (
                                            <Form.Item 
                                                label="Order Number" 
                                                name="orderNumber" 
                                                rules={[{ required: true, message: 'Please enter custom order number' }]}
                                            >
                                                <Input placeholder="Custom Order Number" className="rounded-xl h-10" />
                                            </Form.Item>
                                        )}
                                        <Form.Item label="Order Date" name="orderDate" rules={[{ required: true, message: 'Required' }]}>
                                            <DatePicker className="w-full h-10 rounded-xl" format="YYYY-MM-DD" />
                                        </Form.Item>
                                        <Form.Item label="Required Delivery Date" name="requiredDate">
                                            <DatePicker className="w-full h-10 rounded-xl" format="YYYY-MM-DD" />
                                        </Form.Item>
                                        <Form.Item label="Order Priority" name="priority" rules={[{ required: true }]}>
                                            <Select options={PRIORITY_OPTIONS} className="w-full h-10 rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Sales Channel" name="salesChannel" rules={[{ required: true }]}>
                                            <Select options={CHANNEL_OPTIONS} className="w-full h-10 rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Order Type" name="orderType">
                                            <Select allowClear placeholder="Select B2B/B2C" options={ORDER_TYPE_OPTIONS} className="w-full h-10 rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Reference Number" name="referenceNumber">
                                            <Input placeholder="External PO / ID" className="rounded-xl h-10" />
                                        </Form.Item>
                                        <Form.Item label="General Notes" name="notes">
                                            <TextArea rows={2} placeholder="General order notes (visible in orders list)..." className="rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Note From Buyer" name="notesFromBuyer">
                                            <TextArea rows={2} placeholder="Marketplace buyer comments..." className="rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Note To Buyer" name="notesToBuyer">
                                            <TextArea rows={2} placeholder="Note to print on Delivery Note (e.g. flavour replacement)..." className="rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Gift Note" name="giftNote">
                                            <TextArea rows={2} placeholder="Gift message..." className="rounded-xl" />
                                        </Form.Item>
                                        <Form.Item label="Internal Note" name="internalNotes">
                                            <TextArea rows={2} placeholder="Internal-only instructions..." className="rounded-xl" />
                                        </Form.Item>
                                    </div>
                                </Card>

                                <Card title="Courier & Shipping Details" className="rounded-2xl border-0 shadow-sm bg-gradient-to-br from-white to-slate-50/50">
                                    <div className="space-y-4">
                                        <Form.Item label="Courier Name" name="courierName">
                                            <Select 
                                                allowClear 
                                                placeholder="Select Courier" 
                                                showSearch 
                                                onChange={(val) => {
                                                    setSelectedCourierName(val);
                                                    form.setFieldValue("courierService", undefined);
                                                }}
                                                className="w-full h-10 rounded-xl"
                                            >
                                                <Option value="DPD">DPD</Option>
                                                <Option value="Royal Mail">Royal Mail</Option>
                                                <Option value="Other">Other</Option>
                                            </Select>
                                        </Form.Item>
                                        <Form.Item label="Courier Service" name="courierService">
                                            {(!selectedCourierName || (availableServices[selectedCourierName] || []).length === 0) ? (
                                                <Input placeholder="Type courier service..." className="rounded-xl h-10" />
                                            ) : (
                                                <Select
                                                    allowClear
                                                    showSearch
                                                    placeholder="Select Courier Service"
                                                    className="w-full h-10 rounded-xl"
                                                >
                                                    {(availableServices[selectedCourierName] || []).map((srv) => (
                                                        <Option key={srv} value={srv}>{srv}</Option>
                                                    ))}
                                                </Select>
                                            )}
                                        </Form.Item>
                                        <Form.Item label="Requested Shipping Service" name="requestedShippingService">
                                            <Input placeholder="e.g. Next Day, Economy" className="rounded-xl h-10" />
                                        </Form.Item>
                                        <Form.Item label="No. of Parcels" name="noOfParcels">
                                            <InputNumber min={1} className="w-full h-10 rounded-xl" style={{ display: 'flex', alignItems: 'center' }} />
                                        </Form.Item>
                                        <Form.Item label="Custom Field 1 (External Ref)" name="externalRef">
                                            <Input placeholder="External Reference" className="rounded-xl h-10" />
                                        </Form.Item>
                                        <Form.Item label="Custom Field 2" name="customField2">
                                            <Input placeholder="Custom Field 2" className="rounded-xl h-10" />
                                        </Form.Item>
                                        <Form.Item label="Custom Field 3" name="customField3">
                                            <Input placeholder="Custom Field 3" className="rounded-xl h-10" />
                                        </Form.Item>
                                        <Form.Item label="Order Tag" name="tags">
                                            <Input placeholder="e.g. VIP, Urgent" className="rounded-xl h-10" />
                                        </Form.Item>
                                    </div>
                                </Card>

                                <div className="flex justify-end">
                                    <Button type="primary" size="large" onClick={handleNext} className="rounded-xl px-8 h-12 shadow-md hover:shadow-lg transition-all flex items-center gap-2">
                                        Next: Add Products <RightOutlined />
                                    </Button>
                                </div>
                            </div>
                    </div>

                    {/* STEP 2: PRODUCTS, WAREHOUSES & ALLOCATIONS */}
                    <div className={currentStep === 1 ? "grid grid-cols-1 lg:grid-cols-12 gap-6" : "hidden"}>
                            {/* Left Side: Product catalog list (grid-col-7) */}
                            <div className="lg:col-span-7 space-y-6">
                                <Card className="rounded-2xl border-0 shadow-sm">
                                    {/* Warehouse & Filters Toolbar */}
                                    <div className="space-y-4 mb-4">
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                            <div className="w-full md:w-64">
                                                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Pick Warehouse</div>
                                                <Select
                                                    className="w-full h-10 rounded-xl"
                                                    value={selectedWarehouseId}
                                                    onChange={(val) => {
                                                        setSelectedWarehouseId(val);
                                                        // Reset cart warehouses if changed
                                                        setOrderItems(orderItems.map(item => ({
                                                            ...item,
                                                            warehouseId: val,
                                                            locationId: null,
                                                            batchNumber: null,
                                                            bestBeforeDate: null
                                                        })));
                                                    }}
                                                >
                                                    {warehouses.map((w) => (
                                                        <Option key={w.id} value={w.id}>{w.name}</Option>
                                                    ))}
                                                </Select>
                                            </div>
                                            <div className="flex-1">
                                                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Search catalog</div>
                                                <Input
                                                    placeholder="Search product name or SKU..."
                                                    value={searchQuery}
                                                    onChange={(e) => setSearchQuery(e.target.value)}
                                                    className="rounded-xl h-10"
                                                    allowClear
                                                />
                                            </div>
                                        </div>

                                        {/* Toggle switches for Show Bundles, In Stock, Show Discontinued */}
                                        <div className="flex flex-wrap items-center gap-6 py-2 px-3 bg-slate-50 rounded-xl">
                                            <div className="flex items-center gap-2">
                                                <Switch checked={showBundles} onChange={setShowBundles} size="small" />
                                                <span className="text-sm font-medium text-slate-600">Show Bundles</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Switch checked={inStockOnly} onChange={setInStockOnly} size="small" />
                                                <span className="text-sm font-medium text-slate-600">In Stock Only</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Switch checked={showDiscontinued} onChange={setShowDiscontinued} size="small" />
                                                <span className="text-sm font-medium text-slate-600">Show Discontinued</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Catalog Grid Table */}
                                    <Table
                                        dataSource={catalogItems}
                                        rowKey={(r) => `${r.type}-${r.id}`}
                                        pagination={{ pageSize: 8, showSizeChanger: false }}
                                        size="middle"
                                        columns={[
                                            {
                                                title: 'Item Details',
                                                key: 'details',
                                                render: (_, record) => (
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-semibold text-slate-800">{record.name}</span>
                                                            {record.type === 'bundle' && (
                                                                <Badge count="Bundle" style={{ backgroundColor: '#e0f2fe', color: '#0369a1', boxShadow: 'none', fontWeight: 'bold' }} />
                                                            )}
                                                            {record.isDiscontinued && (
                                                                <Badge count="Discontinued" style={{ backgroundColor: '#fee2e2', color: '#b91c1c', boxShadow: 'none' }} />
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-slate-500 font-mono mt-0.5">{record.sku}</div>
                                                    </div>
                                                )
                                            },
                                            {
                                                title: 'Available Stock',
                                                dataIndex: 'availableStock',
                                                key: 'availableStock',
                                                width: 140,
                                                render: (stock, record) => {
                                                    const isOut = stock <= 0;
                                                    return (
                                                        <span className={`font-bold ${isOut ? 'text-rose-500 bg-rose-50' : 'text-emerald-600 bg-emerald-50'} px-2.5 py-1 rounded-lg text-sm`}>
                                                            {formatQuantity(stock)}
                                                        </span>
                                                    );
                                                }
                                            },
                                            {
                                                title: 'Price',
                                                dataIndex: 'price',
                                                key: 'price',
                                                width: 100,
                                                render: (p) => formatCurrency(p)
                                            },
                                            {
                                                title: 'Action',
                                                key: 'action',
                                                width: 100,
                                                align: 'right',
                                                render: (_, record) => {
                                                    const alreadyInCart = orderItems.some(i => i.productId === record.id && record.type === 'product');
                                                    return (
                                                        <Button
                                                            type={alreadyInCart ? 'default' : 'primary'}
                                                            size="small"
                                                            className="rounded-lg font-medium"
                                                            icon={<PlusOutlined />}
                                                            onClick={() => {
                                                                if (record.type === 'bundle') {
                                                                    addBundleToCart(record.raw);
                                                                } else {
                                                                    addProductToCart(record.raw);
                                                                }
                                                            }}
                                                        >
                                                            Add
                                                        </Button>
                                                    );
                                                }
                                            }
                                        ]}
                                    />
                                </Card>
                            </div>

                            {/* Right Side: Selected items & Allocation settings (grid-col-5) */}
                            <div className="lg:col-span-5 space-y-6">
                                <Card
                                    title={
                                        <div className="flex items-center justify-between">
                                            <span className="font-bold flex items-center gap-2"><ShoppingCartOutlined className="text-blue-500" /> Order Cart</span>
                                            <Badge count={orderItems.length} showZero className="site-badge-count-4" style={{ backgroundColor: '#3b82f6' }} />
                                        </div>
                                    }
                                    className="rounded-2xl border-0 shadow-sm shadow-blue-50/50"
                                >
                                    {orderItems.length === 0 ? (
                                        <div className="py-12 text-center text-slate-400">
                                            <ShoppingCartOutlined className="text-4xl mb-2 opacity-30" />
                                            <p className="text-sm">Your order is empty.</p>
                                            <p className="text-xs mt-1">Select items from the catalog on the left to begin.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            {/* Item rows */}
                                            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto pr-1">
                                                {orderItems.map((item) => {
                                                    // Options for manual location selection (Option 2)
                                                    const availableStocks = (item.stocks || []).filter(
                                                        s => Number(s.warehouseId) === Number(selectedWarehouseId) && 
                                                             s.locationId !== null && 
                                                             s.locationId !== undefined && 
                                                             (Number(s.quantity) - Number(s.reserved)) > 0
                                                    );

                                                    const isManual = item.locationId !== null;

                                                    return (
                                                        <div key={item.productId} className="py-4 space-y-3">
                                                            {/* Item meta details */}
                                                            <div className="flex justify-between items-start">
                                                                <div>
                                                                    <div className="font-semibold text-slate-800 text-sm">{item.productName}</div>
                                                                    <div className="text-xs text-slate-400 font-mono">{item.productSku}</div>
                                                                </div>
                                                                <Button
                                                                    type="text"
                                                                    danger
                                                                    size="small"
                                                                    icon={<MinusCircleOutlined />}
                                                                    onClick={() => removeCartItem(item.productId)}
                                                                />
                                                            </div>

                                                            {/* Qty & Price editors */}
                                                            <div className="grid grid-cols-2 gap-3">
                                                                <div>
                                                                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Quantity</div>
                                                                    <InputNumber
                                                                        min={1}
                                                                        value={item.quantity}
                                                                        onChange={(val) => updateCartItemField(item.productId, 'quantity', val || 1)}
                                                                        className="w-full rounded-lg"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Unit Price</div>
                                                                    <InputNumber
                                                                        min={0}
                                                                        step={0.01}
                                                                        value={item.unitPrice}
                                                                        onChange={(val) => updateCartItemField(item.productId, 'unitPrice', val || 0)}
                                                                        className="w-full rounded-lg"
                                                                        prefix="£"
                                                                    />
                                                                    {(() => {
                                                                        const prod = products.find(p => p.id === item.productId);
                                                                        const vatRate = Number(prod?.vatRate || 20);
                                                                        const gross = Number(item.unitPrice) || 0;
                                                                        const net = gross / (1 + vatRate / 100);
                                                                        const vat = gross - net;
                                                                        return (
                                                                            <div className="text-[10px] text-slate-400 mt-1">
                                                                                Net: {formatCurrency(net)} | VAT: {formatCurrency(vat)} ({vatRate}%)
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            </div>

                                                            {/* Option 1 / Option 2 allocation toggler */}
                                                            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-2">
                                                                <div className="flex justify-between items-center">
                                                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Allocation Rule</span>
                                                                    <Select
                                                                        size="small"
                                                                        className="w-44 text-xs"
                                                                        value={isManual ? 'manual' : 'auto'}
                                                                        onChange={(v) => {
                                                                            if (v === 'auto') {
                                                                                updateCartItemFields(item.productId, {
                                                                                    locationId: null,
                                                                                    batchNumber: null,
                                                                                    bestBeforeDate: null
                                                                                });
                                                                            } else {
                                                                                // Select first available lot if manual selected
                                                                                if (availableStocks.length > 0) {
                                                                                    const s = availableStocks[0];
                                                                                    updateCartItemFields(item.productId, {
                                                                                        locationId: s.locationId,
                                                                                        batchNumber: s.batchNumber,
                                                                                        bestBeforeDate: s.bestBeforeDate
                                                                                    });
                                                                                } else {
                                                                                    // set location ID to a placeholder -1 so validation fails or alerts user
                                                                                    updateCartItemFields(item.productId, {
                                                                                        locationId: -1
                                                                                    });
                                                                                }
                                                                            }
                                                                        }}
                                                                    >
                                                                        <Option value="auto">Option 1: Auto (Soft)</Option>
                                                                        <Option value="manual">Option 2: Manual Lot</Option>
                                                                    </Select>
                                                                </div>

                                                                {/* Manual select dropdown */}
                                                                {isManual && (
                                                                    <div>
                                                                        {availableStocks.length === 0 ? (
                                                                            <div className="text-xs text-rose-500 bg-rose-50 p-1.5 rounded font-medium">
                                                                                No physical lots available in this warehouse.
                                                                            </div>
                                                                        ) : (
                                                                            <Select
                                                                                className="w-full text-xs"
                                                                                placeholder="Select batch/location lot"
                                                                                value={item.locationId === -1 ? undefined : `${item.locationId}-${item.batchNumber || ''}-${item.bestBeforeDate || ''}`}
                                                                                onChange={(val) => {
                                                                                    const stock = availableStocks.find(
                                                                                        s => `${s.locationId}-${s.batchNumber || ''}-${s.bestBeforeDate || ''}` === val
                                                                                    );
                                                                                    if (stock) {
                                                                                        updateCartItemFields(item.productId, {
                                                                                            locationId: stock.locationId,
                                                                                            batchNumber: stock.batchNumber,
                                                                                            bestBeforeDate: stock.bestBeforeDate
                                                                                        });
                                                                                    }
                                                                                }}
                                                                            >
                                                                                {availableStocks.map((stock, idx) => {
                                                                                    const availQty = Number(stock.quantity) - Number(stock.reserved);
                                                                                    return (
                                                                                        <Option
                                                                                            key={idx}
                                                                                            value={`${stock.locationId}-${stock.batchNumber || ''}-${stock.bestBeforeDate || ''}`}
                                                                                        >
                                                                                            Loc: {stock.Location?.name || 'Unassigned'} | B: {stock.batchNumber || 'N/A'} (Qty: {availQty})
                                                                                        </Option>
                                                                                    );
                                                                                })}
                                                                            </Select>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Summary & Create button */}
                                             <div className="border-t border-slate-100 pt-4 space-y-3">
                                                 {isB2B ? (
                                                     <>
                                                         <div className="flex justify-between items-center text-sm text-slate-500">
                                                             <span>Net Amount</span>
                                                             <span>{formatCurrency(cartNetTotal)}</span>
                                                         </div>
                                                         <div className="flex justify-between items-center text-sm text-slate-500">
                                                             <span>VAT Amount</span>
                                                             <span>{formatCurrency(cartVatTotal)}</span>
                                                         </div>
                                                         <div className="flex justify-between items-center pt-1 border-t border-slate-50">
                                                             <span className="text-slate-700 font-bold">Total Amount (Gross)</span>
                                                             <span className="text-2xl font-extrabold text-blue-600">{formatCurrency(cartGrossTotal)}</span>
                                                         </div>
                                                     </>
                                                 ) : (
                                                     <>
                                                         <div className="flex justify-between items-center">
                                                             <span className="text-slate-500 font-medium">Total Amount (Gross)</span>
                                                             <span className="text-2xl font-extrabold text-blue-600">{formatCurrency(cartGrossTotal)}</span>
                                                         </div>
                                                         <div className="text-right text-xs text-slate-400 italic">
                                                             (Includes {formatCurrency(cartVatTotal)} Tax)
                                                         </div>
                                                     </>
                                                 )}

                                                 <div className="flex gap-3 pt-2">
                                                     <Button size="large" icon={<LeftOutlined />} onClick={handleBack} className="flex-1 rounded-xl h-12">
                                                         Back
                                                     </Button>
                                                     <Button
                                                         type="primary"
                                                         size="large"
                                                         icon={<SaveOutlined />}
                                                         loading={saving}
                                                         onClick={handleCreateOrder}
                                                         className="flex-1 rounded-xl h-12 shadow-md hover:shadow-lg transition-all"
                                                     >
                                                         Create Order
                                                     </Button>
                                                 </div>
                                             </div>
                                        </div>
                                    )}
                                </Card>
                            </div>
                        </div>
                </Form>

            </div>
        </MainLayout>
    );
}
