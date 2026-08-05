import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Select, InputNumber, Button, Tag, Spin, Card, Empty, Tooltip, DatePicker, Divider, Input, App, Space } from 'antd';

import {
    SwapOutlined, CheckCircleOutlined, WarningOutlined,
    ReloadOutlined, ScanOutlined,
    EnvironmentOutlined, TeamOutlined, TagOutlined,
    ArrowRightOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { MainLayout } from '../components/layout/MainLayout';
import { useAuthStore } from '../store/authStore';
import { canCreate, canUpdate, isAdmin } from '../permissions';
import { apiRequest } from '../api/client';
import { scanBarcode } from '@/services/inventoryService';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { formatQuantity } from '../utils';

/** Above sticky header, drawers, and most browser/extension UI layers */
const TRANSFER_DROPDOWN_Z = 12000;

const transferSelectPopupProps = {
    getPopupContainer: () => document.body,
    dropdownStyle: { zIndex: TRANSFER_DROPDOWN_Z },
    popupClassName: 'transfer-inv-select-popup',
};

const transferDatePopupProps = {
    getPopupContainer: () => document.body,
    popupStyle: { zIndex: TRANSFER_DROPDOWN_Z },
    popupClassName: 'transfer-inv-picker-popup',
};

/** Shared class for Selects that use allowClear + arrow — avoids text colliding with icons when width is tight */
const SELECT_COMFORT = 'transfer-inv-select-comfort';

function StockBadge({ qty }) {
    if (qty === null || qty === undefined) return null;
    if (qty <= 0) return <Tag color="red" icon={<WarningOutlined />} className="rounded-full font-black text-[10px]">OUT OF STOCK</Tag>;
    if (qty <= 50) return <Tag color="orange" icon={<WarningOutlined />} className="rounded-full font-black text-[10px]">LOW STOCK</Tag>;
    return <Tag color="green" icon={<CheckCircleOutlined />} className="rounded-full font-black text-[10px]">IN STOCK</Tag>;
}


export default function TransferInventory() {
    const { token, user } = useAuthStore();
    const { message } = App.useApp();
    const barcodeRef = useRef(null);
    const qtyRef = useRef(null);

    // Dependencies
    const [products, setProducts] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [locations, setLocations] = useState([]);
    const [clients, setClients] = useState([]);
    const [loadingDeps, setLoadingDeps] = useState(true);

    // Form State
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [fromWarehouse, setFromWarehouse] = useState(null);
    const [toWarehouse, setToWarehouse] = useState(null);
    const [fromLocation, setFromLocation] = useState(null);
    const [toLocation, setToLocation] = useState(null);
    const [selectedClient, setSelectedClient] = useState(null);
    const [qty, setQty] = useState(1);
    const [batchNumber, setBatchNumber] = useState('');
    const [bestBeforeDate, setBestBeforeDate] = useState(null);
    const [reason, setReason] = useState('');
    const [clientProducts, setClientProducts] = useState([]);
    const [loadingClientProducts, setLoadingClientProducts] = useState(false);
    const [clientStockRows, setClientStockRows] = useState([]);

    const fetchClientStockRows = useCallback(async () => {
        if (!selectedClient || !token) {
            setClientStockRows([]);
            return;
        }
        setLoadingClientProducts(true);
        try {
            const res = await apiRequest(`/api/inventory/stock?clientId=${selectedClient}`, { method: 'GET' }, token);
            setClientStockRows(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            console.error("Failed to fetch client stock", err);
        } finally {
            setLoadingClientProducts(false);
        }
    }, [selectedClient, token]);

    useEffect(() => {
        fetchClientStockRows();
    }, [fetchClientStockRows]);

    useEffect(() => {
        if (!selectedClient) {
            setClientProducts([]);
            return;
        }
        const stockProductIds = new Set();
        clientStockRows.forEach(row => {
            const qty = Number(row.quantity || 0);
            const rsv = Number(row.reserved || 0);
            const status = row.status || 'ACTIVE';
            const available = status === 'PENDING' ? 0 : (qty - rsv);
            if (available > 0) {
                stockProductIds.add(Number(row.productId));
            }
        });

        const filtered = products.filter(p => 
            Number(p.clientId) === Number(selectedClient) && 
            stockProductIds.has(Number(p.id))
        );
        filtered.sort((a, b) => String(a.sku || '').localeCompare(String(b.sku || '')));
        setClientProducts(filtered);
    }, [selectedClient, products, clientStockRows]);

    useEffect(() => {
        if (clients.length > 0 && !selectedClient) {
            setSelectedClient(clients[0].id);
        }
    }, [clients, selectedClient]);

    // UI State
    const [barcodeInput, setBarcodeInput] = useState('');
    const [processing, setProcessing] = useState(false);
    const [currentStock, setCurrentStock] = useState(null);
    const [loadingStock, setLoadingStock] = useState(false);
    const [history, setHistory] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [stockBreakdown, setStockBreakdown] = useState([]);
    const [loadingBreakdown, setLoadingBreakdown] = useState(false);
    const [historyCollapsed, setHistoryCollapsed] = useState(false);
    const [orderAllocations, setOrderAllocations] = useState([]);
    const [loadingAllocations, setLoadingAllocations] = useState(false);

    const isSameClient = (rowClientId, selectedId) => {
        if (!selectedId) return true;
        return String(rowClientId ?? '') === String(selectedId);
    };

    const isTruthyYes = (value) => ['yes', 'true', '1', 'y', 'on'].includes(String(value || '').trim().toLowerCase());
    const productNeedsBatch = (p) => isTruthyYes(p?.requireBatchTracking);
    const productNeedsExpiry = (p) => isTruthyYes(p?.isPerishable) || isTruthyYes(p?.perishable);



    const fetchDeps = useCallback(async () => {
        if (!token) return;
        setLoadingDeps(true);
        try {
            const [prodRes, whRes, locRes, clRes] = await Promise.all([
                apiRequest('/api/inventory/products', { method: 'GET' }, token),
                apiRequest('/api/warehouses', { method: 'GET' }, token),
                apiRequest('/api/locations', { method: 'GET' }, token),
                apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] })),
            ]);
            setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
            setWarehouses(Array.isArray(whRes.data) ? whRes.data : []);
            setLocations(Array.isArray(locRes.data) ? locRes.data : []);
            setClients(Array.isArray(clRes.data) ? clRes.data : []);
        } catch (err) {
            console.error("Failed to fetch dependencies", err);
        } finally {
            setLoadingDeps(false);
        }
    }, [token]);

    const fetchHistory = useCallback(async () => {
        if (!token) return;
        setLoadingHistory(true);
        try {
            // Fetch adjustments/logs that are transfers
            const res = await apiRequest('/api/inventory/logs?type=TRANSFER&limit=20', { method: 'GET' }, token);
            setHistory(Array.isArray(res.data) ? res.data : []);
        } catch {
            setHistory([]);
        } finally {
            setLoadingHistory(false);
        }
    }, [token]);

    const fetchCurrentStock = useCallback(async () => {
        if (!token || !selectedProduct || !fromWarehouse || !fromLocation) { setCurrentStock(null); return; }
        setLoadingStock(true);
        try {
            const query = `/api/inventory/stock?productId=${selectedProduct}&warehouseId=${fromWarehouse}&locationId=${fromLocation}`;
            const res = await apiRequest(query, { method: 'GET' }, token);
            const stocks = Array.isArray(res.data) ? res.data : [];
            const total = stocks
                .filter((row) => row.status !== 'PENDING' && isSameClient(row.clientId || row.Client?.id, selectedClient))
                .reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
            setCurrentStock(total);
        } catch { setCurrentStock(null); }
        finally { setLoadingStock(false); }
    }, [token, selectedProduct, fromWarehouse, fromLocation, selectedClient]);

    const fetchStockBreakdown = useCallback(async () => {
        if (!token || !selectedProduct) { setStockBreakdown([]); return; }
        setLoadingBreakdown(true);
        try {
            const query = fromWarehouse
                ? `/api/inventory/stock?productId=${selectedProduct}&warehouseId=${fromWarehouse}`
                : `/api/inventory/stock?productId=${selectedProduct}`;
            const res = await apiRequest(query, { method: 'GET' }, token);
            const rows = Array.isArray(res.data) ? res.data : [];
            setStockBreakdown(rows.filter((row) => row.status !== 'PENDING' && isSameClient(row.clientId || row.Client?.id, selectedClient)));
        } catch { setStockBreakdown([]); }
        finally { setLoadingBreakdown(false); }
    }, [token, selectedProduct, fromWarehouse, selectedClient]);

    const fetchOrderAllocations = useCallback(async () => {
        if (!token || !selectedProduct) { setOrderAllocations([]); return; }
        setLoadingAllocations(true);
        let allocations = [];
        try {
            // 1. Fetch Sales Orders
            const res = await apiRequest('/api/orders/sales', { method: 'GET' }, token);
            const allOrders = Array.isArray(res.data) ? res.data : [];
            allOrders.forEach((order) => {
                const status = (order.status || '').toUpperCase();
                if (['DELIVERED', 'SHIPPED', 'CANCELLED', 'RETURNED'].includes(status)) return;
                const items = order.OrderItems || order.order_items || order.orderItems || [];
                const item = items.find((oi) => {
                    const pid = oi.productId || oi.product_id || oi.Product?.id;
                    return Number(pid) === Number(selectedProduct);
                });
                const orderClientId = order.customerId || order.customer_id || order.clientId || order.client_id || order.Customer?.id || order.Client?.id;
                if (item && isSameClient(orderClientId, selectedClient)) {
                    let locationCode = 'Pending';
                    const pickLists = order.PickLists || order.pick_lists || [];
                    for (const pl of pickLists) {
                        const pli = (pl.PickListItems || pl.pick_list_items || []).find(pi =>
                            Number(pi.productId || pi.product_id) === Number(selectedProduct)
                        );
                        if (pli && (pli.Location || pli.location)) {
                            locationCode = pli.Location?.name || pli.Location?.code || pli.location?.name || pli.location?.code;
                            break;
                        }
                    }

                    allocations.push({
                        orderNumber: order.orderNumber,
                        salesChannel: order.salesChannel || 'Direct',
                        status: order.status,
                        locationCode: locationCode,
                        quantity: Number(item.quantity) || 0,
                        bbd: '—',
                        batch: '—',
                        isStock: false
                    });
                }
            });

            // 2. Fetch Current Stock (Supply) - This shows location data
            const stockUrl = fromWarehouse
                ? `/api/inventory/stock?productId=${selectedProduct}&warehouseId=${fromWarehouse}`
                : `/api/inventory/stock?productId=${selectedProduct}`;
            const stockRes = await apiRequest(stockUrl, { method: 'GET' }, token);
            const currentStockRows = Array.isArray(stockRes.data) ? stockRes.data : [];

            currentStockRows.forEach(s => {
                if (s.status !== 'PENDING' && isSameClient(s.clientId || s.Client?.id, selectedClient)) {
                    allocations.push({
                        orderNumber: 'STOCK',
                        salesChannel: 'Inventory',
                        status: 'Available',
                        locationCode: s.Location?.name || s.Location?.code || 'Unassigned',
                        quantity: Number(s.quantity) || 0,
                        bbd: s.bestBeforeDate ? dayjs(s.bestBeforeDate).format('DD/MM/YYYY') : '—',
                        batch: s.batchNumber || '—',
                        isStock: true
                    });
                }
            });

            setOrderAllocations(allocations);
        } catch (err) {
            console.error("Allocations fetch failed", err);
            setOrderAllocations([]);
        } finally {
            setLoadingAllocations(false);
        }
    }, [token, selectedProduct, selectedClient, fromWarehouse]);

    useEffect(() => { fetchDeps(); fetchHistory(); }, [fetchDeps, fetchHistory]);

    useEffect(() => {
        fetchStockBreakdown();
        fetchOrderAllocations();
    }, [fetchStockBreakdown, fetchOrderAllocations]);

    useEffect(() => {
        fetchCurrentStock();
    }, [fetchCurrentStock]);
    const handleBarcodeKeyDown = (e) => {
        if (e.key === 'Enter' && barcodeInput.trim()) {
            handleBarcodeScan();
        }
    };
    const { handleScan, loading: scanning } = useBarcodeScanner({
        onSuccess: async (data) => {
            const scannedProductId = Number(data.id || data.productId || data.product?.id);
            if (!scannedProductId) {
                message.warning('Product not found');
                return;
            }
            await handleProductSelect(scannedProductId);
            const detectedQty = Math.max(1, Number(data.quantity) || 1);
            setQty((prev) => {
                const currentQty = Number(prev) || 1;
                if (Number(selectedProduct) === scannedProductId) return currentQty + detectedQty;
                return detectedQty;
            });
            message.success(
                data.type === 'carton'
                    ? `Carton scanned: +${detectedQty} qty`
                    : 'Product scanned'
            );
            setBarcodeInput('');
        }
    });

    const handleBarcodeScan = () => handleScan(barcodeInput);

    const handleProductSelect = async (prodId) => {
        setSelectedProduct(prodId);

        const prod = products.find(p => p.id === prodId);
        if (prod && prod.clientId) {
            setSelectedClient(prod.clientId);
        }

        try {
            const res = await apiRequest(`/api/inventory/stock?productId=${prodId}`, { method: 'GET' }, token);
            const stocks = Array.isArray(res.data) ? res.data : [];

            if (stocks.length > 0) {
                const bestMatch = [...stocks].sort((a, b) => b.quantity - a.quantity)[0];
                if (bestMatch.warehouseId) setFromWarehouse(bestMatch.warehouseId);
                if (bestMatch.locationId) setFromLocation(bestMatch.locationId);
                if (bestMatch.batchNumber) setBatchNumber(bestMatch.batchNumber);
                if (bestMatch.bestBeforeDate) setBestBeforeDate(dayjs(bestMatch.bestBeforeDate));
            } else {
                if (!fromWarehouse && warehouses.length > 0) setFromWarehouse(warehouses[0].id);
            }
        } catch (e) {
            console.error("Auto-fill failed", e);
        }
        setTimeout(() => qtyRef.current?.focus(), 200);
    };


    const handleTransfer = async () => {
        if (!selectedProduct) return message.error("Please select a product");
        const prod = products.find((p) => Number(p.id) === Number(selectedProduct));
        if (productNeedsBatch(prod) && !String(batchNumber || '').trim()) {
            return message.error(`${prod?.name || 'Product'} has batch tracking — enter a batch number for this transfer.`);
        }
        if (productNeedsExpiry(prod) && !bestBeforeDate) {
            return message.error(`${prod?.name || 'Product'} is perishable — select best-before / expiry for this transfer.`);
        }
        if (!fromWarehouse) return message.error("Please select a source warehouse");
        if (!toWarehouse) return message.error("Please select a target warehouse");
        if (!fromLocation) return message.error("Please select source location");
        if (!toLocation) return message.error("Please select target location");
        if (fromWarehouse === toWarehouse && fromLocation === toLocation) return message.error("Source and target cannot be same");
        if (!selectedClient) return message.error("Please select a client");
        if (!qty || qty <= 0) return message.error("Please enter a valid quantity");
        const availableTotal = Math.round(Number(currentStock) || 0);
        if (availableTotal < qty) return message.error(`Insufficient stock in source location. Available: ${availableTotal}`);

        setProcessing(true);
        try {
            await apiRequest('/api/inventory/transfer-stock', {
                method: 'POST',
                body: JSON.stringify({
                    productId: selectedProduct,
                    fromWarehouseId: fromWarehouse,
                    toWarehouseId: toWarehouse,
                    fromLocationId: fromLocation,
                    toLocationId: toLocation,
                    clientId: selectedClient,
                    quantity: qty,
                    batchNumber: productNeedsBatch(prod) ? (batchNumber?.trim() || null) : null,
                    bestBeforeDate: productNeedsExpiry(prod) && bestBeforeDate ? bestBeforeDate.format('YYYY-MM-DD') : null,
                    reason: reason || 'Internal Transfer',
                    userId: user?.id
                })
            }, token);

            message.success(`Quantity successfully moved`);
            setQty(1);
            setReason('');
            fetchCurrentStock();
            fetchStockBreakdown();
            fetchHistory();
            fetchClientStockRows();
            setTimeout(() => barcodeRef.current?.focus(), 100);
        } catch (err) {
            message.error(err.message || "Transfer failed");
        } finally {
            setProcessing(false);
        }
    };

    const fromLocations = fromWarehouse
        ? locations.filter((l) => {
            const whId = l.warehouseId || l.Warehouse?.id || l.Zone?.warehouseId || l.Zone?.Warehouse?.id;
            return String(whId || '') === String(fromWarehouse || '');
        }).sort((a, b) => {
            const hasA = stockBreakdown.some((s) => String(s.locationId) === String(a.id) && (Number(s.quantity) || 0) > 0);
            const hasB = stockBreakdown.some((s) => String(s.locationId) === String(b.id) && (Number(s.quantity) || 0) > 0);
            if (hasA && !hasB) return -1;
            if (!hasA && hasB) return 1;
            return 0;
        })
        : [];
    const productWarehouseIds = Array.from(
        new Set(
            stockBreakdown
                .map((s) => Number(s.warehouseId || s.Warehouse?.id))
                .filter((id) => Number.isFinite(id) && id > 0)
        )
    );
    const warehouseOptions = selectedProduct
        ? warehouses
            .filter((w) => productWarehouseIds.includes(Number(w.id)))
            .map((w) => ({ value: w.id, label: w.name }))
        : warehouses.map((w) => ({ value: w.id, label: w.name }));

    useEffect(() => {
        if (!selectedProduct) return;
        const allowed = new Set(warehouseOptions.map((w) => Number(w.value)));
        // If selected product isn't available in the current source warehouse, clear source selections
        if (fromWarehouse && !allowed.has(Number(fromWarehouse))) {
            setFromWarehouse(null);
            setFromLocation(null);
        }
        // Do NOT clear the destination warehouse automatically — destination should allow all warehouses
    }, [selectedProduct, warehouseOptions, fromWarehouse]);

    // Auto-fill To WH (Destination Warehouse) to match From WH (Source Warehouse) if it is empty.
    // This instantly enables the "To bin" dropdown for quick same-warehouse transfers.
    useEffect(() => {
        if (fromWarehouse && !toWarehouse) {
            setToWarehouse(fromWarehouse);
        }
    }, [fromWarehouse, toWarehouse]);


    const toLocations = toWarehouse
        ? locations.filter(l => {
            const whId = l.warehouseId || l.Warehouse?.id || l.Zone?.warehouseId || l.Zone?.Warehouse?.id;
            return String(whId) === String(toWarehouse);
        })
        : [];


    const prodOptions = clientProducts.map((p) => ({
        value: p.id,
        label: `${p.sku || 'N/A'} | ${p.name || 'Unnamed Product'}`,
    }));

    const parseTransferRef = (referenceId) => {
        const m = String(referenceId || '').match(/TRANSFER:\s*(\d+):(\d+)\s*->\s*(\d+):(\d+)/i);
        if (!m) return null;
        return {
            fromWarehouseId: Number(m[1]),
            fromLocationId: Number(m[2]),
            toWarehouseId: Number(m[3]),
            toLocationId: Number(m[4]),
        };
    };


    return (
        <MainLayout>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-[1800px] mx-auto mt-2 pb-10 px-4 min-w-0">

                {/* LEFT COLUMN — Action Form */}
                <div className={`${historyCollapsed ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-6 min-w-0 overflow-visible`}>

                    {/* Header Card */}
                    <div className="bg-slate-900 rounded-3xl p-6 text-white shadow-2xl border border-slate-800 relative overflow-hidden group">
                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-all rotate-12">
                            <SwapOutlined className="text-8xl" />
                        </div>
                        <div className="relative z-10 flex items-center justify-between">
                            <div className="flex items-center gap-4">
                                <div className="w-14 h-14 bg-indigo-500 rounded-2xl flex items-center justify-center border border-indigo-400 shadow-inner">
                                    <SwapOutlined className="text-3xl text-white" />
                                </div>
                                <div>
                                    <h1 className="text-2xl font-black tracking-tight italic uppercase leading-none">Transfer Inventory</h1>
                                    <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.3em] mt-1.5 flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                        Bin To Bin Stock Movement
                                    </p>
                                </div>
                            </div>
                            {historyCollapsed && (
                                <Button ghost className="border-slate-700 hover:border-slate-500 text-slate-300" icon={<ArrowRightOutlined className="rotate-180" />} onClick={() => setHistoryCollapsed(false)}>SHOW HISTORY</Button>
                            )}
                        </div>
                    </div>

                    <Card
                        className="rounded-3xl shadow-sm border-gray-100 min-w-0 [&_.ant-select]:min-w-0 [&_.ant-select]:max-w-full"
                        styles={{ body: { padding: 24, overflow: 'visible' } }}
                    >
                        <div className="space-y-5 min-w-0 overflow-visible">

                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] block mb-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></div>
                                        Quick Scan / Barcode
                                    </div>
                                </label>
                                <Input
                                    ref={barcodeRef}
                                    value={barcodeInput}
                                    onChange={e => setBarcodeInput(e.target.value)}
                                    onKeyDown={handleBarcodeKeyDown}
                                    placeholder="Scan or type barcode/SKU..."
                                    size="large"
                                    allowClear
                                    prefix={<ScanOutlined className="text-indigo-500 animate-pulse" />}
                                    className="rounded-xl border-dashed hover:border-indigo-500 focus:border-indigo-500 transition-all font-mono"
                                />
                                <p className="text-[10px] text-slate-400 mt-1.5 italic font-medium">Auto-identifies as you type • Enter to force search</p>
                            </div>

                            <div className="space-y-6">
                                <p className="text-[11px] text-slate-500 leading-relaxed border border-slate-100 bg-slate-50/80 rounded-xl px-3 py-2">
                                    <b className="text-slate-700">Flow:</b> <b>Client</b> (Required) → <b>From warehouse</b> → <b>Product</b> → <b>To warehouse</b>, then choose bins. Warehouses can be chosen before the product; options narrow once a product is selected.
                                </p>

                                <div className="grid grid-cols-1 gap-4 overflow-visible min-w-0 xl:grid-cols-12">
                                    <div className="flex items-center gap-4 min-w-0 overflow-visible xl:col-span-6">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">
                                            Client <span className="text-red-500">*</span>
                                        </label>
                                        <div className="min-w-0 flex-1">
                                            <Select
                                                {...transferSelectPopupProps}
                                                placeholder="Select Client (Required)"
                                                className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                size="large"
                                                value={selectedClient}
                                                onChange={(v) => {
                                                    setSelectedClient(v);
                                                    setSelectedProduct(null);
                                                }}
                                                options={clients.map((c) => ({ value: c.id, label: c.name }))}
                                                status={!selectedClient ? 'error' : ''}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4 min-w-0 overflow-visible xl:col-span-6">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">From WH</label>
                                        <div className="min-w-0 flex-1">
                                            <Select
                                                {...transferSelectPopupProps}
                                                placeholder="Source warehouse"
                                                className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                size="large"
                                                allowClear
                                                value={fromWarehouse}
                                                onChange={(v) => { setFromWarehouse(v); setFromLocation(null); }}
                                                options={warehouseOptions}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4 min-w-0 overflow-visible xl:col-span-6">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Product</label>
                                        <div className="min-w-0 flex-1">
                                            <Select
                                                {...transferSelectPopupProps}
                                                showSearch
                                                optionFilterProp="label"
                                                placeholder={selectedClient ? "Select Product" : "Select Client First"}
                                                className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                size="large"
                                                disabled={!selectedClient}
                                                allowClear
                                                popupMatchSelectWidth={false}
                                                listHeight={400}
                                                value={selectedProduct}
                                                onChange={handleProductSelect}
                                                options={prodOptions}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4 min-w-0 overflow-visible xl:col-span-6">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">To WH</label>
                                        <div className="min-w-0 flex-1">
                                            <Select
                                                {...transferSelectPopupProps}
                                                placeholder="Destination warehouse"
                                                className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                size="large"
                                                allowClear
                                                value={toWarehouse}
                                                onChange={(v) => { setToWarehouse(v); setToLocation(null); }}
                                                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {selectedProduct && (
                                    <>
                                        <div className="mt-2">
                                            <h3 className="text-xl font-bold mb-3">Inventory</h3>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="transfer-compact-table w-full text-[11px] text-center">
                                                    <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                                                        <tr>
                                                            <th className="px-4 py-2 text-left border-r">SKU</th>
                                                            <th className="px-4 py-2 text-left border-r">Product</th>
                                                            <th className="px-4 py-2 border-r">Total Stock</th>
                                                            <th className="px-4 py-2 border-r text-rose-600">Reserved</th>
                                                            <th className="px-4 py-2 border-r font-black text-indigo-600">Available</th>
                                                            <th className="px-4 py-2 text-left">Warehouse</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {(() => {
                                                            const prod = products.find((p) => p.id === selectedProduct);
                                                            const stockLevel = stockBreakdown.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
                                                            const allocated = orderAllocations.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);
                                                            const onHand = stockLevel - allocated;
                                                            return (
                                                                <tr className="border-b border-slate-100 italic font-medium">
                                                                    <td className="px-4 py-2.5 text-left border-r bg-slate-50/30">{prod?.sku || 'N/A'}</td>
                                                                    <td className="px-4 py-2.5 text-left border-r">{prod?.name || 'N/A'}</td>
                                                                    <td className="px-4 py-2.5 border-r font-bold">{formatQuantity(stockLevel)}</td>
                                                                    <td className="px-4 py-2.5 border-r text-rose-600">{formatQuantity(stockBreakdown.reduce((sum, s) => sum + (Number(s.reserved) || 0), 0))}</td>
                                                                    <td className="px-4 py-2.5 border-r font-black text-indigo-600">{formatQuantity(stockLevel - stockBreakdown.reduce((sum, s) => sum + (Number(s.reserved) || 0), 0))}</td>
                                                                    <td className="px-4 py-2.5 text-left font-bold">{warehouses.find((w) => w.id === fromWarehouse)?.name || '—'}</td>
                                                                </tr>
                                                            );
                                                        })()}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        <div className="mt-8">
                                            <h3 className="text-xl font-bold mb-3">Order allocations</h3>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="transfer-compact-table w-full text-[11px] text-center">
                                                    <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                                                        <tr>
                                                            <th className="px-4 py-2 text-left border-r">Order Id</th>
                                                            <th className="px-4 py-2 text-left border-r">Sales Channel</th>
                                                            <th className="px-4 py-2 border-r">Order Status</th>
                                                            <th className="px-4 py-2 border-r">Location</th>
                                                            <th className="px-4 py-2 border-r">Quantity</th>
                                                            <th className="px-4 py-2 border-r">Best Before</th>
                                                            <th className="px-4 py-2">Batch No</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {loadingAllocations ? (
                                                            <tr><td colSpan={7} className="py-4"><Spin size="small" /></td></tr>
                                                        ) : orderAllocations.length === 0 ? (
                                                            <tr><td colSpan={7} className="py-4 text-slate-300 italic">No allocations found</td></tr>
                                                        ) : (
                                                            orderAllocations.map((a, i) => (
                                                                <tr key={i} className={`border-b border-slate-100 ${a.isStock ? 'bg-indigo-50/30' : ''}`}>
                                                                    <td className="px-4 py-2.5 text-left border-r text-blue-600 font-bold">
                                                                        {a.isStock ? <span className="text-[9px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded-full mr-1">STOCK</span> : null}
                                                                        {a.orderNumber}
                                                                    </td>
                                                                    <td className="px-4 py-2.5 text-left border-r">{a.salesChannel}</td>
                                                                    <td className={`px-4 py-2.5 border-r uppercase font-bold ${a.isStock ? 'text-indigo-600' : ''}`}>{a.status}</td>
                                                                    <td className={`px-4 py-2.5 border-r font-black ${a.isStock ? 'text-indigo-600 bg-indigo-50' : ''}`}>{a.locationCode}</td>
                                                                    <td className="px-4 py-2.5 border-r font-bold">{formatQuantity(a.quantity)}</td>
                                                                    <td className="px-4 py-2.5 border-r">{a.bbd}</td>
                                                                    <td className="px-4 py-2.5 font-mono">{a.batch}</td>
                                                                </tr>
                                                            ))
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        <div className="mt-8">
                                            <div className="flex items-center justify-between mb-3">
                                                <h3 className="text-xl font-bold">Breakdown</h3>
                                                {loadingBreakdown && <Spin size="small" />}
                                            </div>
                                            <p className="text-[10px] text-slate-400 mb-2">Click a row to set source bin, client and batch. Filtered by client when selected above.</p>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="transfer-compact-table w-full text-[11px] text-center">
                                                    <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                                                        <tr>
                                                            <th className="px-2 py-2 border-r w-12">Sel</th>
                                                            <th className="px-4 py-2 text-left border-r">Client</th>
                                                            <th className="px-4 py-2 text-left border-r">Location</th>
                                                            <th className="px-4 py-2 border-r">Total</th>
                                                            <th className="px-4 py-2 border-r text-rose-500">Reserved</th>
                                                            <th className="px-4 py-2 border-r text-indigo-600">Available</th>
                                                            <th className="px-4 py-2 border-r">BBD</th>
                                                            <th className="px-4 py-2">Batch</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {stockBreakdown.length === 0 ? (
                                                            <tr><td colSpan={6} className="py-4 text-slate-300 italic">No stock in source warehouse for this filter</td></tr>
                                                        ) : (
                                                            stockBreakdown.map((s, i) => (
                                                                <tr
                                                                    key={i}
                                                                    className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer"
                                                                    onClick={() => {
                                                                        setFromWarehouse(s.warehouseId || s.Warehouse?.id || fromWarehouse);
                                                                        setFromLocation(s.locationId);
                                                                        setSelectedClient(s.clientId || s.Client?.id || selectedClient);
                                                                        setBatchNumber(s.batchNumber || '');
                                                                        setBestBeforeDate(s.bestBeforeDate ? dayjs(s.bestBeforeDate) : null);
                                                                    }}
                                                                >
                                                                    <td className="px-2 py-2.5 border-r">
                                                                        <input type="checkbox" readOnly checked={fromLocation === s.locationId && String(selectedClient || '') === String(s.clientId || s.Client?.id || '')} className="cursor-pointer" />
                                                                    </td>
                                                                    <td className="px-4 py-2.5 text-left border-r">{s.Client?.name || (s.clientId ? `ID ${s.clientId}` : '—')}</td>
                                                                    <td className="px-4 py-2.5 text-left border-r font-semibold">{s.Location?.name || s.Location?.code || '—'}</td>
                                                                    <td className="px-4 py-2.5 border-r font-bold">{formatQuantity(s.quantity)}</td>
                                                                    <td className="px-4 py-2.5 border-r text-rose-500">{formatQuantity(s.reserved)}</td>
                                                                    <td className="px-4 py-2.5 border-r font-black text-indigo-600 bg-indigo-50/20">{formatQuantity(Number(s.quantity) - Number(s.reserved))}</td>
                                                                    <td className="px-4 py-2.5 border-r">{s.bestBeforeDate ? dayjs(s.bestBeforeDate).format('DD/MM/YYYY') : '—'}</td>
                                                                    <td className="px-4 py-2.5 font-mono">{s.batchNumber || '—'}</td>
                                                                </tr>
                                                            ))
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        <div className="mt-10 space-y-4 w-full min-w-0 overflow-visible">
                                            <h3 className="text-sm font-black text-slate-600 uppercase tracking-widest">Move details</h3>
                                            <div className="grid grid-cols-1 gap-4 w-full min-w-0">
                                                <div className="flex items-center gap-4 min-w-0 overflow-visible">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">From bin</label>
                                                    <div className="min-w-0 flex-1">
                                                        <Select
                                                            {...transferSelectPopupProps}
                                                            showSearch
                                                            optionFilterProp="label"
                                                            placeholder="Source location"
                                                            className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                            size="large"
                                                            allowClear
                                                            disabled={!fromWarehouse}
                                                            value={fromLocation}
                                                            onChange={setFromLocation}
                                                            options={fromLocations.map((l) => ({ value: l.id, label: l.name || l.code }))}
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-4 min-w-0 overflow-visible">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">To bin</label>
                                                    <div className="min-w-0 flex-1">
                                                        <Select
                                                            {...transferSelectPopupProps}
                                                            showSearch
                                                            optionFilterProp="label"
                                                            placeholder="Destination location"
                                                            className={`w-full min-w-0 max-w-full ${SELECT_COMFORT}`}
                                                            size="large"
                                                            allowClear
                                                            disabled={!toWarehouse}
                                                            value={toLocation}
                                                            onChange={setToLocation}
                                                            options={toLocations.map((l) => ({ value: l.id, label: l.name || l.code }))}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-4 min-w-0">
                                                <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">Quantity</label>
                                                <div className="min-w-0 flex-1">
                                                    <InputNumber ref={qtyRef} min={1} value={qty} onChange={setQty} className="w-full max-w-full rounded-xl" style={{ width: '100%' }} size="large" />
                                                </div>
                                            </div>
                                            {productNeedsBatch(products.find((p) => Number(p.id) === Number(selectedProduct))) && (
                                                <div className="flex items-center gap-4 min-w-0">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">Batch <span className="text-rose-500">*</span></label>
                                                    <div className="min-w-0 flex-1">
                                                        <Input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} className="w-full max-w-full rounded-xl h-10" placeholder="Batch ID" />
                                                    </div>
                                                </div>
                                            )}
                                            {productNeedsExpiry(products.find((p) => Number(p.id) === Number(selectedProduct))) && (
                                                <div className="flex items-center gap-4 min-w-0 overflow-visible">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">Best before <span className="text-rose-500">*</span></label>
                                                    <div className="min-w-0 flex-1">
                                                        <DatePicker
                                                            {...transferDatePopupProps}
                                                            className="w-full max-w-full rounded-xl h-10 bg-slate-100"
                                                            format="DD/MM/YYYY"
                                                            value={bestBeforeDate}
                                                            disabled={true}
                                                            inputReadOnly={true}
                                                            onChange={setBestBeforeDate}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                            <div className="flex items-center gap-4 min-w-0">
                                                <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-28 shrink-0">Reason</label>
                                                <div className="min-w-0 flex-1">
                                                    <Input value={reason} onChange={(e) => setReason(e.target.value)} className="w-full max-w-full rounded-xl h-10" placeholder="Internal transfer" />
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            <Divider className="my-1 border-slate-50" />

                            <Tooltip title={
                                !selectedProduct ? "Please select a product first" :
                                    !fromLocation ? "Select source bin (From Bin)" :
                                        !toLocation ? "Select destination bin (To Bin)" :
                                            !selectedClient ? "Select a client" :
                                                currentStock < qty ? "Insufficient stock at source" :
                                                    ""
                            }>
                                <div className="w-full">
                                    <Button
                                        type="primary"
                                        size="large"
                                        icon={<SwapOutlined />}
                                        loading={processing}
                                        onClick={handleTransfer}
                                        disabled={!selectedProduct || !fromLocation || !toLocation || !selectedClient || !canCreate(user?.role) || (Math.round(Number(currentStock)) < qty)}
                                        className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 border-none font-black uppercase italic shadow-lg shadow-indigo-200 mt-2 flex items-center justify-center gap-2"
                                    >
                                        Move Stock Now
                                        {currentStock !== null && (
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${currentStock < qty ? 'bg-rose-100 text-rose-600' : 'bg-white/20'}`}>
                                                {currentStock < qty ? `ONLY ${formatQuantity(currentStock)} LEFT` : `BAL: ${formatQuantity(currentStock)}`}
                                            </span>
                                        )}
                                    </Button>
                                </div>
                            </Tooltip>



                            {/* Optional Details Hidden per user request */}
                        </div>
                    </Card>
                </div>

                {/* RIGHT COLUMN — Transfer History (Collapsible) */}
                {!historyCollapsed && (
                    <div className="lg:col-span-5 min-w-0 animate-in slide-in-from-right duration-300">
                        <Card
                            className="rounded-2xl shadow-sm h-full border-gray-100 overflow-hidden flex flex-col"
                            title={
                                <div className="flex items-center justify-between py-1">
                                    <div className="flex items-center gap-2">
                                        <div className="h-4 w-1 bg-indigo-600 rounded-full"></div>
                                        <span className="font-black text-slate-800 uppercase tracking-tighter italic">History</span>
                                    </div>
                                    <Space>
                                        <Button size="small" shape="circle" icon={<ReloadOutlined />} onClick={fetchHistory} loading={loadingHistory} />
                                        <Button size="small" shape="circle" icon={<ArrowRightOutlined />} onClick={() => setHistoryCollapsed(true)} />
                                    </Space>
                                </div>
                            }
                            styles={{ body: { padding: 0, flex: 1 } }}
                        >
                            {loadingHistory ? (
                                <div className="flex flex-col items-center justify-center py-24 gap-4 opacity-40">
                                    <Spin size="large" />
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Syncing...</span>
                                </div>
                            ) : history.length === 0 ? (
                                <div className="py-24 text-center">
                                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span className="text-slate-400 font-bold italic">No transfers recorded</span>} />
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100 max-h-[calc(100vh-200px)] overflow-y-auto custom-scrollbar">
                                    {history.map((entry, idx) => {
                                        const prod = entry.Product || entry.product || products.find((p) => Number(p.id) === Number(entry.productId)) || {};
                                        const dateStr = dayjs(entry.createdAt).format('DD MMM, HH:mm');
                                        const parsedRef = parseTransferRef(entry.referenceId);
                                        const ref = {
                                            ...(parsedRef || {}),
                                            fromWarehouseId: entry.fromWarehouseId || parsedRef?.fromWarehouseId,
                                            fromLocationId: entry.fromLocationId || parsedRef?.fromLocationId,
                                            toWarehouseId: entry.toWarehouseId || parsedRef?.toWarehouseId,
                                            toLocationId: entry.toLocationId || parsedRef?.toLocationId,
                                        };
                                        const hasFullRoute =
                                            Number.isFinite(Number(ref?.fromWarehouseId)) &&
                                            Number.isFinite(Number(ref?.fromLocationId)) &&
                                            Number.isFinite(Number(ref?.toWarehouseId)) &&
                                            Number.isFinite(Number(ref?.toLocationId));
                                        const fromWh = warehouses.find((w) => Number(w.id) === Number(ref?.fromWarehouseId));
                                        const toWh = warehouses.find((w) => Number(w.id) === Number(ref?.toWarehouseId));
                                        const fromLoc = locations.find((l) => Number(l.id) === Number(ref?.fromLocationId));
                                        const toLoc = locations.find((l) => Number(l.id) === Number(ref?.toLocationId));
                                        return (
                                            <div key={entry.id || idx} className="flex items-center gap-4 px-6 py-5 hover:bg-slate-50 transition-all group border-l-4 border-l-transparent hover:border-l-indigo-500">
                                                <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center shrink-0 border border-slate-100 text-slate-400 group-hover:text-indigo-600 group-hover:bg-indigo-50 transition-colors">
                                                    <SwapOutlined className="text-lg" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between mb-1 gap-2">
                                                        <p className="font-black text-slate-900 text-[14px] leading-tight truncate tracking-tight">
                                                            <span className="text-indigo-600 mr-1.5">[{prod.sku || 'N/A'}]</span>
                                                            {prod.name || `Internal Move #${entry.productId || 'N/A'}`}
                                                        </p>
                                                        <span className="text-[9px] text-slate-400 font-bold uppercase shrink-0 bg-slate-50 px-2 py-0.5 rounded-full">{dateStr}</span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                                        <span className="text-[10px] font-black text-indigo-600">Qty: {formatQuantity(Math.abs(entry.quantity))}</span>
                                                        {hasFullRoute ? (
                                                            <span className="text-[9px] text-slate-500 flex items-center gap-1">
                                                                <EnvironmentOutlined className="opacity-50" />
                                                                {(fromWh?.name || `WH-${ref.fromWarehouseId}`)} / {(fromLoc?.name || fromLoc?.code || `BIN-${ref.fromLocationId}`)}
                                                                {' -> '}
                                                                {(toWh?.name || `WH-${ref.toWarehouseId}`)} / {(toLoc?.name || toLoc?.code || `BIN-${ref.toLocationId}`)}
                                                            </span>
                                                        ) : (
                                                            <span className="text-[9px] text-slate-500 flex items-center gap-1">
                                                                <EnvironmentOutlined className="opacity-50" />
                                                                {entry.Warehouse?.name || 'WH'} / {entry.Location?.name || entry.locationName || 'Unassigned'}
                                                            </span>
                                                        )}
                                                        <span className="text-[9px] text-slate-500 flex items-center gap-1">
                                                            <TeamOutlined className="opacity-50" />
                                                            {entry.Client?.name || entry.clientId || 'KIAAN'}
                                                        </span>
                                                        {/* Added Batch/Exp Information to original UI style */}
                                                        <span className="text-[9px] text-slate-500 flex items-center gap-1">
                                                            <TagOutlined className="opacity-50" />
                                                            {entry.batchNumber || 'N/A'} | {entry.bestBeforeDate ? dayjs(entry.bestBeforeDate).format('DD/MM/YY') : 'N/A'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[9px] text-slate-400 mt-2 font-medium italic opacity-70">
                                                        Reason: {entry.reason || 'Standard internal bin movement'}
                                                    </p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>
                    </div>
                )}
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
                .transfer-inv-select-popup.ant-select-dropdown,
                .transfer-inv-picker-popup.ant-picker-dropdown {
                    z-index: ${TRANSFER_DROPDOWN_Z} !important;
                }
                /*
                  Warehouse / Client selects (no showSearch): flex-center placeholder + value so text isn’t low/clipped.
                  showSearch selects: only extra end padding — AntD + rc-search handle vertical alignment.
                */
                .transfer-inv-select-comfort.ant-select-single:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selector {
                    align-items: center !important;
                }
                .transfer-inv-select-comfort.ant-select-single:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selection-wrap {
                    align-items: center !important;
                    min-height: 100%;
                }
                .transfer-inv-select-comfort.ant-select-single:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selection-item,
                .transfer-inv-select-comfort.ant-select-single:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selection-placeholder {
                    align-self: stretch !important;
                    display: flex !important;
                    align-items: center !important;
                    line-height: 1.25 !important;
                    min-width: 0 !important;
                    padding-inline-end: 44px !important;
                    overflow: hidden !important;
                    text-overflow: ellipsis !important;
                    white-space: nowrap !important;
                }
                .transfer-inv-select-comfort.ant-select-single.ant-select-allow-clear:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selection-item,
                .transfer-inv-select-comfort.ant-select-single.ant-select-allow-clear:not(.ant-select-customize-input):not(.ant-select-show-search) .ant-select-selection-placeholder {
                    padding-inline-end: 54px !important;
                }
                /* showSearch: extra end space so long placeholders (e.g. “Destination location”) don’t overlap arrow/clear */
                .transfer-inv-select-comfort.ant-select-single.ant-select-show-search:not(.ant-select-customize-input) .ant-select-selection-item,
                .transfer-inv-select-comfort.ant-select-single.ant-select-show-search:not(.ant-select-customize-input) .ant-select-selection-placeholder {
                    padding-inline-end: 52px !important;
                }
                .transfer-inv-select-comfort.ant-select-single.ant-select-show-search.ant-select-allow-clear:not(.ant-select-customize-input) .ant-select-selection-item,
                .transfer-inv-select-comfort.ant-select-single.ant-select-show-search.ant-select-allow-clear:not(.ant-select-customize-input) .ant-select-selection-placeholder {
                    padding-inline-end: 64px !important;
                }
                .custom-scrollbar::-webkit-scrollbar { width: 5px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #cbd5e1; }
                .transfer-compact-table thead th {
                    padding: 6px 8px !important;
                    font-size: 11px !important;
                    line-height: 1.2 !important;
                }
                .transfer-compact-table tbody td {
                    padding: 6px 8px !important;
                    font-size: 12px !important;
                    line-height: 1.2 !important;
                }
            `}} />
        </MainLayout>
    );
}
