import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Descriptions, Table, Tag, Spin, message, Alert, Select, Space, Tooltip, Badge, Collapse, Form, Input } from 'antd';
import { ArrowLeftOutlined, EditOutlined, CheckCircleOutlined, ExclamationCircleOutlined, RocketOutlined, PrinterOutlined } from '@ant-design/icons';
import { Link, useParams, useNavigate } from 'react-router-dom';
import PackingSlipPrint from '../../components/PackingSlipPrint';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest, API_BASE_URL, downloadFile } from '../../api/client';
import { formatCurrency, formatDate, getStatusColor, formatQuantity } from '../../utils';

const { Option } = Select;

export default function ViewSalesOrder() {
    const { id } = useParams();
    const formatBBD = (dateStr) => {
        if (!dateStr) return 'N/A';
        const parts = dateStr.split('-');
        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        return dateStr;
    };
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [printOrder, setPrintOrder] = useState(null);

    const [pdfLoading, setPdfLoading] = useState(false);

    const handleDownloadPdf = async (ord) => {
        if (!token || !ord) return;
        if (['NEW', 'DRAFT', 'BACKORDER'].includes((ord.status || '').toUpperCase())) {
            message.error('Despatch note cannot be generated until stock is allocated.');
            return;
        }
        try {
            setPdfLoading(true);
            message.loading({ content: 'Generating PDF Despatch Note...', key: 'pdf_gen' });
            const pdfUrl = `${API_BASE_URL.replace(/\/$/, '')}/api/orders/sales/${ord.id}/pdf`;
            const filename = `DespatchNote-${ord.orderNumber}.pdf`;
            await downloadFile(pdfUrl, filename, token);
            message.success({ content: 'PDF Despatch Note Downloaded', key: 'pdf_gen' });
            setTimeout(() => {
                fetchOrderAndProducts();
            }, 1000);
        } catch (err) {
            message.error({ content: `Download failed: ${err.message || err}`, key: 'pdf_gen' });
        } finally {
            setPdfLoading(false);
        }
    };

    const handlePrintPackingSlip = async (ord) => {
        if (!token || !ord) return;
        const status = (ord.status || '').toUpperCase();
        if (['NEW', 'DRAFT', 'BACKORDER'].includes(status)) {
            message.error('Packing slip cannot be printed until stock is allocated.');
            return;
        }
        setLoading(true);
        try {
            await apiRequest(`/api/orders/sales/${ord.id}/printed`, { method: 'POST' }, token).catch(() => {});
            const res = await apiRequest(`/api/orders/sales/${ord.id}`, { method: 'GET' }, token);
            const fullOrder = res?.data ?? res;
            setPrintOrder(fullOrder);
            fetchOrderAndProducts();
            setTimeout(() => {
                window.print();
                setLoading(false);
            }, 800);
        } catch (err) {
            message.error('Failed to load full order details for printing');
            setLoading(false);
        }
    };
    const [loading, setLoading] = useState(true);
    const [order, setOrder] = useState(null);
    const [products, setProducts] = useState([]);
    const [allocating, setAllocating] = useState(false);
    const [updatingItem, setUpdatingItem] = useState(null);
    const [notesForm] = Form.useForm();
    const [savingNotes, setSavingNotes] = useState(false);

    useEffect(() => {
        if (order) {
            notesForm.setFieldsValue({
                notes: order.notes || '',
                notesFromBuyer: order.notesFromBuyer || '',
                notesToBuyer: order.notesToBuyer || '',
                giftNote: order.giftNote || '',
                internalNotes: order.internalNotes || '',
                externalRef: order.externalRef || '',
                customField2: order.customField2 || '',
                customField3: order.customField3 || '',
            });
        }
    }, [order, notesForm]);

    const handleSaveNotes = async (values) => {
        setSavingNotes(true);
        try {
            await apiRequest(`/api/orders/sales/${order.id}/notes`, {
                method: 'PUT',
                body: JSON.stringify(values)
            }, token);
            message.success('Notes and Custom Fields updated successfully!');
            await fetchOrderAndProducts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to update notes');
        } finally {
            setSavingNotes(false);
        }
    };

    const getNotesCount = () => {
        if (!order) return 0;
        let count = 0;
        if (order.notes) count++;
        if (order.notesFromBuyer) count++;
        if (order.notesToBuyer) count++;
        if (order.giftNote) count++;
        if (order.internalNotes) count++;
        if (order.externalRef) count++;
        if (order.customField2) count++;
        if (order.customField3) count++;
        return count;
    };

    const fetchOrderAndProducts = useCallback(async () => {
        if (!token || !id) return;
        try {
            setLoading(true);
            const [orderRes, prodRes] = await Promise.all([
                apiRequest(`/api/orders/sales/${id}`, { method: 'GET' }, token),
                apiRequest('/api/inventory/products', { method: 'GET' }, token).catch(() => ({ data: [] }))
            ]);
            setOrder(orderRes?.data ?? orderRes);
            setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to load order details');
            navigate('/sales-orders');
        } finally {
            setLoading(false);
        }
    }, [token, id, navigate]);

    useEffect(() => {
        fetchOrderAndProducts();
    }, [fetchOrderAndProducts]);

    const handleAllocate = async () => {
        if (!token || !id) return;
        try {
            setAllocating(true);
            const res = await apiRequest(`/api/orders/sales/${id}/allocate`, { method: 'POST' }, token);
            if (res.success || res.data?.success) {
                message.success('Stock allocated successfully!');
            } else {
                message.warning('Order was placed on backorder due to insufficient stock.');
            }
            await fetchOrderAndProducts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to allocate stock');
        } finally {
            setAllocating(false);
        }
    };

    const handleOverrideLocation = async (orderItemId, productId, locationId, batchNumber, bestBeforeDate) => {
        if (!token || !order) return;
        try {
            setUpdatingItem(orderItemId);
            
            // Build the updated items array
            const updatedItems = order.OrderItems.map(item => {
                if (item.id === orderItemId) {
                    return {
                        productId: item.productId,
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                        warehouseId: item.warehouseId,
                        locationId: locationId || null,
                        batchNumber: batchNumber || null,
                        bestBeforeDate: bestBeforeDate || null
                    };
                }
                return {
                    productId: item.productId,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    warehouseId: item.warehouseId,
                    locationId: item.locationId,
                    batchNumber: item.batchNumber,
                    bestBeforeDate: item.bestBeforeDate
                };
            });

            // Put call to standard update route
            await apiRequest(`/api/orders/sales/${order.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                    customerId: order.customerId || null,
                    orderDate: order.orderDate,
                    requiredDate: order.requiredDate,
                    priority: order.priority,
                    salesChannel: order.salesChannel,
                    orderType: order.orderType,
                    referenceNumber: order.referenceNumber,
                    notes: order.notes,
                    recipientName: order.recipientName,
                    addressLine1: order.addressLine1,
                    addressLine2: order.addressLine2,
                    addressLine3: order.addressLine3,
                    town: order.town,
                    county: order.county,
                    postcode: order.postcode,
                    country: order.country,
                    phone: order.phone,
                    email: order.email,
                    items: updatedItems
                })
            }, token);

            message.success('Location allocation overridden successfully!');
            await fetchOrderAndProducts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to override location allocation');
        } finally {
            setUpdatingItem(null);
        }
    };

    if (loading) {
        return (
            <MainLayout>
                <div className="flex items-center justify-center min-h-[400px]">
                    <Spin size="large" />
                </div>
            </MainLayout>
        );
    }
    if (!order) return null;

    const items = order.OrderItems || order.orderItems || [];
    const isSoftAllocated = items.some(item => !item.locationId);

    const isB2B = order.orderType === 'WHOLESALE_B2B' || order.Client?.type === 'B2B';

    const calculatedNetTotal = items.reduce((acc, r) => {
        const net = r.netPrice ?? (Number(r.unitPrice) / (1 + Number(r.vatRate || 0) / 100));
        return acc + net * (r.quantity || 0);
    }, 0);

    const calculatedVatTotal = items.reduce((acc, r) => {
        const rate = Number(r.vatRate || 0);
        const vat = r.vatAmount ?? (Number(r.unitPrice) - (Number(r.unitPrice) / (1 + rate / 100)));
        return acc + vat * (r.quantity || 0);
    }, 0);

    const calculatedGrossTotal = items.reduce((acc, r) => {
        const gross = r.grossPrice ?? r.unitPrice;
        return acc + gross * (r.quantity || 0);
    }, 0);

    const itemColumns = [
        {
            title: 'Product',
            key: 'name',
            render: (_, r) => {
                const prod = products.find(p => p.id === r.productId);
                const name = r.Product?.name || r.product?.name || prod?.name || '—';
                const sku = r.Product?.sku || r.product?.sku || prod?.sku || '—';
                return (
                    <div>
                        <div className="font-semibold text-slate-800">{name}</div>
                        <div className="text-xs text-slate-500 font-mono">{sku}</div>
                    </div>
                );
            }
        },
        {
            title: 'Dispatch From',
            key: 'warehouse',
            width: 150,
            render: (_, r) => <Tag color={r.Warehouse ? "blue" : "default"}>{r.Warehouse?.name || 'Auto-Assigned'}</Tag>
        },
        {
            title: 'Location & Batch Allocation',
            key: 'allocation',
            render: (_, r) => {
                const whId = r.warehouseId;
                const prod = products.find(p => p.id === r.productId);
                
                // Get eligible manual stock lines
                const availableStocks = prod ? (prod.ProductStocks || prod.inventory || []).filter(
                    s => s.warehouseId === whId && 
                         s.locationId !== null && 
                         s.locationId !== undefined && 
                         (Number(s.quantity) - Number(s.reserved)) > 0
                ) : [];

                const canEdit = ['DRAFT', 'NEW', 'CONFIRMED', 'ALLOCATED', 'PRINTED', 'BACKORDER'].includes((order.status || '').toUpperCase());

                if (!r.locationId) {
                    if (canEdit && availableStocks.length > 0) {
                        return (
                            <Select
                                placeholder="Select physical lot..."
                                className="w-full text-xs"
                                dropdownMatchSelectWidth={false}
                                loading={updatingItem === r.id}
                                onChange={(val) => {
                                    const stock = availableStocks.find(
                                        s => `${s.locationId}-${s.batchNumber || ''}-${s.bestBeforeDate || ''}` === val
                                    );
                                    if (stock) {
                                        handleOverrideLocation(r.id, r.productId, stock.locationId, stock.batchNumber, stock.bestBeforeDate);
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
                                            {stock.Location?.name || 'Unassigned'} | BB: {formatBBD(stock.bestBeforeDate)} | Qty: {availQty}
                                        </Option>
                                    );
                                })}
                            </Select>
                        );
                    }
                    return <Tag color="warning" className="font-semibold">Soft-Reserved</Tag>;
                }

                // Allocated
                const displayLabel = `${r.Location?.name || 'Unassigned'} | BB: ${formatBBD(r.bestBeforeDate)} | Qty: ${r.quantity}`;
                
                if (canEdit && availableStocks.length > 0) {
                    return (
                        <Select
                            className="w-full text-xs"
                            value={`${r.locationId}-${r.batchNumber || ''}-${r.bestBeforeDate || ''}`}
                            dropdownMatchSelectWidth={false}
                            loading={updatingItem === r.id}
                            onChange={(val) => {
                                const stock = availableStocks.find(
                                    s => `${s.locationId}-${s.batchNumber || ''}-${s.bestBeforeDate || ''}` === val
                                );
                                if (stock) {
                                    handleOverrideLocation(r.id, r.productId, stock.locationId, stock.batchNumber, stock.bestBeforeDate);
                                }
                            }}
                        >
                            {/* Include currently selected lot option */}
                            <Option value={`${r.locationId}-${r.batchNumber || ''}-${r.bestBeforeDate || ''}`}>
                                {displayLabel} (Active)
                            </Option>
                            {availableStocks
                                .filter(s => !(s.locationId === r.locationId && s.batchNumber === r.batchNumber && s.bestBeforeDate === r.bestBeforeDate))
                                .map((stock, idx) => {
                                    const availQty = Number(stock.quantity) - Number(stock.reserved);
                                    return (
                                        <Option
                                            key={idx}
                                            value={`${stock.locationId}-${stock.batchNumber || ''}-${stock.bestBeforeDate || ''}`}
                                        >
                                            {stock.Location?.name || 'Unassigned'} | BB: {formatBBD(stock.bestBeforeDate)} | Qty: {availQty}
                                        </Option>
                                    );
                                })}
                        </Select>
                    );
                }

                return (
                    <span className="text-slate-700 text-sm font-medium bg-slate-50 px-2 py-1 rounded border border-slate-100 block">
                        {displayLabel}
                    </span>
                );
            }
        },
        { title: 'Quantity', dataIndex: 'quantity', key: 'quantity', width: 90, align: 'right', render: (v) => formatQuantity(v) },
        { 
            title: isB2B ? 'Unit Price (Net)' : 'Unit Price (Gross)', 
            dataIndex: 'unitPrice', 
            key: 'unitPrice', 
            width: 130, 
            align: 'right', 
            render: (_, r) => {
                const price = isB2B 
                    ? (r.netPrice ?? (Number(r.unitPrice) / (1 + Number(r.vatRate || 20) / 100))) 
                    : (r.grossPrice ?? r.unitPrice);
                return formatCurrency(price);
            } 
        },
        ...(isB2B ? [{
            title: 'VAT',
            key: 'vat',
            width: 120,
            align: 'right',
            render: (_, r) => {
                const rate = Number(r.vatRate ?? 20);
                const vatAmt = r.vatAmount ?? (Number(r.unitPrice) - (Number(r.unitPrice) / (1 + rate / 100)));
                return (
                    <div>
                        <div>{formatCurrency(Number(vatAmt) * (r.quantity || 0))}</div>
                        <div className="text-[10px] text-slate-400">({rate}%)</div>
                    </div>
                );
            }
        }] : []),
        { 
            title: isB2B ? 'Total (Net)' : 'Total (Gross)', 
            key: 'total', 
            width: 120, 
            align: 'right', 
            render: (_, r) => {
                const price = isB2B 
                    ? (r.netPrice ?? (Number(r.unitPrice) / (1 + Number(r.vatRate || 20) / 100))) 
                    : (r.grossPrice ?? r.unitPrice);
                return formatCurrency(Number(price) * (r.quantity || 0));
            } 
        },
    ];

    return (
        <MainLayout>
            <div className="w-full max-w-7xl mx-auto space-y-6 pb-12">
                {/* Header Action Bar */}
                <div className="flex items-center justify-between">
                    <Link to="/sales-orders" className="flex items-center gap-2 text-slate-600 hover:text-blue-600 font-medium transition-colors">
                        <ArrowLeftOutlined /> Back to Sales Orders
                    </Link>
                    <Space>
                        <Tooltip title={order && !['NEW', 'DRAFT', 'BACKORDER'].includes((order.status || '').toUpperCase()) ? "" : "Stock must be allocated before printing packing slip"}>
                            <Button 
                                icon={<PrinterOutlined />} 
                                disabled={order && ['NEW', 'DRAFT', 'BACKORDER'].includes((order.status || '').toUpperCase())}
                                onClick={() => handlePrintPackingSlip(order)} 
                                className="rounded-xl bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200 hover:text-slate-800"
                            >
                                Print Packing Slip (Browser)
                            </Button>
                        </Tooltip>
                        <Tooltip title={order && !['NEW', 'DRAFT', 'BACKORDER'].includes((order.status || '').toUpperCase()) ? "" : "Stock must be allocated before generating PDF"}>
                            <Button 
                                icon={<PrinterOutlined />} 
                                loading={pdfLoading}
                                disabled={order && ['NEW', 'DRAFT', 'BACKORDER'].includes((order.status || '').toUpperCase())}
                                onClick={() => handleDownloadPdf(order)} 
                                className="rounded-xl bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200 hover:text-slate-800"
                            >
                                Generate PDF
                            </Button>
                        </Tooltip>
                        {order && ['DRAFT', 'NEW', 'CONFIRMED', 'ALLOCATED', 'PRINTED', 'BACKORDER'].includes((order.status || '').toUpperCase()) && (
                            <Button type="primary" icon={<EditOutlined />} onClick={() => navigate(`/sales-orders/${id}/edit`)} className="rounded-xl">
                                Edit Order
                            </Button>
                        )}
                        {isSoftAllocated && order && ['DRAFT', 'NEW', 'CONFIRMED', 'ALLOCATED', 'PRINTED', 'BACKORDER'].includes((order.status || '').toUpperCase()) && (
                            <Button
                                type="primary"
                                className="bg-emerald-600 hover:bg-emerald-700 border-0 rounded-xl"
                                icon={<RocketOutlined />}
                                loading={allocating}
                                onClick={handleAllocate}
                            >
                                Allocate Stock
                            </Button>
                        )}
                    </Space>
                </div>

                {/* Title */}
                <div>
                    <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Sales Order details</h1>
                    <p className="text-slate-500 mt-1">Order # {order.orderNumber}</p>
                </div>

                {/* Soft-allocated warnings banner */}
                {isSoftAllocated && (
                    <Alert
                        message="Order is Soft-Allocated"
                        description="This order has quantities reserved at the warehouse level, but has not yet been allocated to specific picking locations, batches, or expiry dates. Click the 'Allocate Stock' button at the top to auto-assign physical picking locations."
                        type="warning"
                        showIcon
                        icon={<ExclamationCircleOutlined className="text-amber-500 text-lg" />}
                        className="rounded-2xl border-amber-100 bg-amber-50/50 backdrop-blur-sm"
                    />
                )}

                {/* Two Column Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* General Order Info Card */}
                    <div className="lg:col-span-2 space-y-6">
                        <Card title="Order Information" className="rounded-2xl shadow-sm border-0">
                            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="middle" className="overflow-hidden rounded-xl">
                                <Descriptions.Item label="Order Number" labelStyle={{ fontWeight: 'bold' }}>{order.orderNumber}</Descriptions.Item>
                                <Descriptions.Item label="Client" labelStyle={{ fontWeight: 'bold' }}>{order.Client?.name || order.client?.name || '—'}</Descriptions.Item>
                                <Descriptions.Item label="Master Status">
                                    <Tag color={getStatusColor(order.status)} className="uppercase font-bold px-2 py-0.5 rounded">
                                        {order.status}
                                    </Tag>
                                </Descriptions.Item>
                                <Descriptions.Item label="Picking Status">
                                    {order.PickLists?.[0] ? (
                                        <Tag color="blue" className="uppercase font-semibold">{order.PickLists[0].status}</Tag>
                                    ) : (
                                        <Tag className="uppercase font-semibold">NOT STARTED</Tag>
                                    )}
                                </Descriptions.Item>
                                <Descriptions.Item label="Packing Status">
                                    {order.PackingTasks?.[0] ? (
                                        <Tag color="orange" className="uppercase font-semibold">{order.PackingTasks[0].status}</Tag>
                                    ) : (
                                        <Tag className="uppercase font-semibold">NOT STARTED</Tag>
                                    )}
                                </Descriptions.Item>
                                <Descriptions.Item label="Shipment Status">
                                    {order.Shipment ? (
                                        <Tag color="green" className="uppercase font-semibold">{order.Shipment.deliveryStatus || 'PACKED'}</Tag>
                                    ) : (
                                        <Tag className="uppercase font-semibold">NOT STARTED</Tag>
                                    )}
                                </Descriptions.Item>
                                <Descriptions.Item label="Order Date">{formatDate(order.orderDate || order.createdAt)}</Descriptions.Item>
                                <Descriptions.Item label="Required Date">{order.requiredDate ? formatDate(order.requiredDate) : '—'}</Descriptions.Item>
                                <Descriptions.Item label="Priority">{order.priority || '—'}</Descriptions.Item>
                                <Descriptions.Item label="Sales Channel">{order.salesChannel || '—'}</Descriptions.Item>
                                <Descriptions.Item label="Order Type">{order.orderType || '—'}</Descriptions.Item>
                                <Descriptions.Item label="Country">{order.country || order.Client?.country || order.client?.country || '—'}</Descriptions.Item>
                                <Descriptions.Item label="Reference Number">{order.referenceNumber || '—'}</Descriptions.Item>
                                {isB2B ? (
                                    <>
                                        <Descriptions.Item label="Net Amount" labelStyle={{ fontWeight: 'bold' }}>
                                            {formatCurrency(order.netAmount || calculatedNetTotal)}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="VAT Amount" labelStyle={{ fontWeight: 'bold' }}>
                                            {formatCurrency(order.vatAmount || calculatedVatTotal)}
                                        </Descriptions.Item>
                                        <Descriptions.Item label="Total Amount (Gross)" className="text-blue-600 font-bold" labelStyle={{ fontWeight: 'bold' }}>
                                            {formatCurrency(order.totalAmount || calculatedGrossTotal)}
                                        </Descriptions.Item>
                                    </>
                                ) : (
                                    <Descriptions.Item label="Total Amount (Gross)" className="text-blue-600 font-bold" labelStyle={{ fontWeight: 'bold' }}>
                                        <div className="flex flex-col">
                                            <span className="text-blue-600 font-bold">{formatCurrency(order.totalAmount || calculatedGrossTotal)}</span>
                                            <span className="text-xs text-slate-400 font-normal mt-0.5">
                                                (Tax Included: {formatCurrency(order.vatAmount || calculatedVatTotal)})
                                            </span>
                                        </div>
                                    </Descriptions.Item>
                                )}
                                <Descriptions.Item label="Notes" span={2}>{order.notes || '—'}</Descriptions.Item>
                                {(order.notesFromBuyer || order.notes_from_buyer) && (
                                    <Descriptions.Item label="Note From Buyer" span={2}>{order.notesFromBuyer || order.notes_from_buyer}</Descriptions.Item>
                                )}
                                {(order.notesToBuyer || order.notes_to_buyer) && (
                                    <Descriptions.Item label="Note To Buyer" span={2}>{order.notesToBuyer || order.notes_to_buyer}</Descriptions.Item>
                                )}
                                {(order.giftNote || order.gift_note) && (
                                    <Descriptions.Item label="Gift Note" span={2}>{order.giftNote || order.gift_note}</Descriptions.Item>
                                )}
                                {(order.internalNotes || order.internal_notes) && (
                                    <Descriptions.Item label="Internal Note" span={2}>{order.internalNotes || order.internal_notes}</Descriptions.Item>
                                )}
                            </Descriptions>
                        </Card>
                    </div>

                    {/* Delivery Address Card */}
                    <div className="space-y-6">
                        <Card title="Delivery Information" className="rounded-2xl shadow-sm border-0">
                            <div className="space-y-4">
                                <div>
                                    <div className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1">Recipient Name</div>
                                    <div className="text-slate-800 font-semibold text-base">{order.recipientName || '—'}</div>
                                </div>

                                <div className="border-t border-slate-100 pt-3">
                                    <div className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1">Shipping Address</div>
                                    {order.addressLine1 || order.town || order.postcode || order.country || order.Client?.country || order.client?.country ? (
                                        <div className="text-slate-700 text-sm space-y-0.5">
                                            {order.addressLine1 && <div>{order.addressLine1}</div>}
                                            {order.addressLine2 && <div>{order.addressLine2}</div>}
                                            {order.addressLine3 && <div>{order.addressLine3}</div>}
                                            {(order.town || order.county) && (
                                                <div>{order.town}{order.county ? `, ${order.county}` : ''}</div>
                                            )}
                                            {order.postcode && <div className="font-semibold text-slate-900 mt-1">{order.postcode}</div>}
                                            <div className="text-xs font-bold text-slate-500">{(order.country || order.Client?.country || order.client?.country || 'UNITED KINGDOM').toUpperCase()}</div>
                                        </div>
                                    ) : (
                                        <div className="text-slate-400 text-sm italic">No shipping address specified.</div>
                                    )}
                                </div>

                                <div className="border-t border-slate-100 pt-3">
                                    <div className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1">Contact Details</div>
                                    <div className="text-slate-700 text-sm space-y-1">
                                        <div><span className="font-medium text-slate-400">Phone:</span> {order.phone || '—'}</div>
                                        <div><span className="font-medium text-slate-400">Email:</span> {order.email || '—'}</div>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    </div>
                </div>

                {/* Items Grid */}
                <Card title="Order Items & Inventory Allocations" className="rounded-2xl shadow-sm border-0">
                    {items.length === 0 ? (
                        <p className="text-gray-500 py-4 text-center">No items.</p>
                    ) : (
                        <Table
                            columns={itemColumns}
                            dataSource={items}
                            rowKey="id"
                            pagination={false}
                            size="middle"
                            className="overflow-hidden rounded-xl border border-slate-100"
                        />
                    )}
                </Card>

                {/* Notes & Custom Fields Section */}
                <Card className="rounded-2xl border-0 shadow-sm overflow-hidden mt-6" bodyStyle={{ padding: 0 }}>
                    <Collapse ghost defaultActiveKey={['notes']}>
                        <Collapse.Panel
                            header={
                                <div className="flex items-center gap-2 font-bold text-slate-800 px-2">
                                    <span>Notes</span>
                                    <Badge count={getNotesCount()} showZero={false} style={{ backgroundColor: '#2563eb' }} />
                                </div>
                            }
                            key="notes"
                        >
                            <Form
                                form={notesForm}
                                layout="vertical"
                                onFinish={handleSaveNotes}
                                className="space-y-4 px-6 pb-6 pt-2"
                            >
                                <Form.Item name="notes" label={<span className="font-semibold text-slate-600">General Notes</span>}>
                                    <Input.TextArea rows={2} placeholder="General order notes (visible in orders list)..." className="rounded-lg" />
                                </Form.Item>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <Form.Item name="notesFromBuyer" label={<span className="font-semibold text-slate-600">Note From Buyer</span>}>
                                        <Input.TextArea rows={2} placeholder="Marketplace buyer comments..." className="rounded-lg" />
                                    </Form.Item>
                                    <Form.Item name="notesToBuyer" label={<span className="font-semibold text-slate-600">Note To Buyer</span>}>
                                        <Input.TextArea rows={2} placeholder="Note to print on Delivery Note (e.g. flavour replacement)..." className="rounded-lg" />
                                    </Form.Item>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <Form.Item name="giftNote" label={<span className="font-semibold text-slate-600">Gift Note</span>}>
                                        <Input.TextArea rows={2} placeholder="Gift message..." className="rounded-lg" />
                                    </Form.Item>
                                    <Form.Item name="internalNotes" label={<span className="font-semibold text-slate-600">Internal Note</span>}>
                                        <Input.TextArea rows={2} placeholder="Internal-only instructions (never prints on Delivery Note)..." className="rounded-lg" />
                                    </Form.Item>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
                                    <Form.Item name="externalRef" label={<span className="font-semibold text-slate-600">Custom Field 1</span>}>
                                        <Input placeholder="Custom Field 1" className="rounded-lg h-10" />
                                    </Form.Item>
                                    <Form.Item name="customField2" label={<span className="font-semibold text-slate-600">Custom Field 2</span>}>
                                        <Input placeholder="Custom Field 2" className="rounded-lg h-10" />
                                    </Form.Item>
                                    <Form.Item name="customField3" label={<span className="font-semibold text-slate-600">Custom Field 3</span>}>
                                        <Input placeholder="Custom Field 3" className="rounded-lg h-10" />
                                    </Form.Item>
                                </div>

                                <div className="flex justify-end pt-2">
                                    <Button type="primary" htmlType="submit" loading={savingNotes} className="bg-blue-600 hover:bg-blue-700 border-blue-600 hover:border-blue-700 rounded-lg h-10 px-6 font-semibold flex items-center shadow-md">
                                        Save Notes
                                    </Button>
                                </div>
                            </Form>
                        </Collapse.Panel>
                    </Collapse>
                </Card>

                <PackingSlipPrint order={printOrder} />
            </div>
        </MainLayout>
    );
}
