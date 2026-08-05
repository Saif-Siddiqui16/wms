import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Select, InputNumber, Button, Tag, Spin, Card, Empty, Tooltip, DatePicker, Divider, Input, App, Space, Modal } from 'antd';
import {
    ArrowUpOutlined, ArrowDownOutlined, CheckCircleOutlined, WarningOutlined,
    ReloadOutlined, BarcodeOutlined, ScanOutlined, SolutionOutlined,
    EnvironmentOutlined, TeamOutlined, TagOutlined,
    FileTextOutlined, ArrowRightOutlined, ArrowLeftOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { MainLayout } from '../components/layout/MainLayout';
import { useAuthStore } from '../store/authStore';
import { canCreate, canUpdate, isAdmin } from '../permissions';
import { apiRequest } from '../api/client';
import { scanBarcode } from '@/services/inventoryService';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { formatQuantity, formatCurrency } from '../utils';

function StockBadge({ qty }) {
    if (qty === null || qty === undefined) return null;
    if (qty <= 0) return <Tag color="red" icon={<WarningOutlined />}>Out of Stock</Tag>;
    if (qty <= 50) return <Tag color="orange" icon={<WarningOutlined />}>Low Stock</Tag>;
    return <Tag color="green" icon={<CheckCircleOutlined />}>In Stock</Tag>;
}

function toCartonArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }
    return [];
}

const BookInventory = () => {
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
    const [selectedWarehouse, setSelectedWarehouse] = useState(null);
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [selectedClient, setSelectedClient] = useState(null);
    const [qty, setQty] = useState(1);
    const [batchNumber, setBatchNumber] = useState('');
    const [bestBeforeDate, setBestBeforeDate] = useState(null);
    const [reason, setReason] = useState('');
    const [clientProducts, setClientProducts] = useState([]);
    const [loadingClientProducts, setLoadingClientProducts] = useState(false);

    useEffect(() => {
        if (!selectedClient) {
            setClientProducts([]);
            return;
        }
        const filtered = products.filter(p => Number(p.clientId) === Number(selectedClient));
        filtered.sort((a, b) => String(a.sku || '').localeCompare(String(b.sku || '')));
        setClientProducts(filtered);
    }, [selectedClient, products]);

    useEffect(() => {
        if (clients.length > 0 && !selectedClient) {
            setSelectedClient(clients[0].id);
        }
    }, [clients, selectedClient]);

    // UI State
    const [barcodeInput, setBarcodeInput] = useState('');
    const [processing, setProcessing] = useState(false);
    const [unknownModalOpen, setUnknownModalOpen] = useState(false);
    const [unknownModalStep, setUnknownModalStep] = useState('menu');
    const [lastUnknownBarcode, setLastUnknownBarcode] = useState('');
    const [creatingProduct, setCreatingProduct] = useState(false);
    const [mappingCarton, setMappingCarton] = useState(false);
    const [failedScans, setFailedScans] = useState([]);
    const [newProductName, setNewProductName] = useState('');
    const [newProductSku, setNewProductSku] = useState('');
    const [newProductPrice, setNewProductPrice] = useState(0);
    const [newProductCostPrice, setNewProductCostPrice] = useState(0);
    const [newProductPackSize, setNewProductPackSize] = useState(1);
    const [cartonProductId, setCartonProductId] = useState(null);
    const [cartonQty, setCartonQty] = useState(1);
    const [currentStock, setCurrentStock] = useState(null);
    const [loadingStock, setLoadingStock] = useState(false);
    const [history, setHistory] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [stockBreakdown, setStockBreakdown] = useState([]);
    const [loadingBreakdown, setLoadingBreakdown] = useState(false);
    const [historyCollapsed, setHistoryCollapsed] = useState(false);
    const [activeTab, setActiveTab] = useState('inventory');
    const [orderAllocations, setOrderAllocations] = useState([]);
    const [loadingAllocations, setLoadingAllocations] = useState(false);
    const isTruthyYes = (value) => ['yes', 'true', '1', 'y', 'on'].includes(String(value || '').trim().toLowerCase());
    const productNeedsBatch = (p) => isTruthyYes(p?.requireBatchTracking);
    const productNeedsExpiry = (p) => isTruthyYes(p?.isPerishable) || isTruthyYes(p?.perishable);
    const isSameClient = (rowClientId, selectedId) => {
        if (!selectedId) return true;
        return String(rowClientId ?? '') === String(selectedId);
    };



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
            const normalizedProducts = (Array.isArray(prodRes.data) ? prodRes.data : []).map((p) => ({
                ...p,
                cartons: toCartonArray(p.cartons),
            }));
            setProducts(normalizedProducts);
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
            const res = await apiRequest('/api/inventory/logs?limit=50', { method: 'GET' }, token);
            setHistory(Array.isArray(res.data) ? res.data : []);
        } catch {
            setHistory([]);
        } finally {
            setLoadingHistory(false);
        }
    }, [token]);


    const fetchCurrentStock = useCallback(async () => {
        if (!token || !selectedProduct || !selectedWarehouse) { setCurrentStock(null); return; }
        setLoadingStock(true);
        try {
            const res = await apiRequest('/api/inventory/stock', { method: 'GET' }, token);
            const all = Array.isArray(res.data) ? res.data : [];
            const matches = all.filter(i =>
                i.status !== 'PENDING' &&
                (i.productId === selectedProduct || i.Product?.id === selectedProduct) &&
                (i.warehouseId === selectedWarehouse || i.Warehouse?.id === selectedWarehouse) &&
                (!selectedLocation || i.locationId === selectedLocation) &&
                isSameClient(i.clientId || i.Client?.id, selectedClient)
            );
            const total = matches.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
            setCurrentStock(total);
        } catch { setCurrentStock(null); }
        finally { setLoadingStock(false); }
    }, [token, selectedProduct, selectedWarehouse, selectedLocation, selectedClient]);

    const fetchStockBreakdown = useCallback(async () => {
        if (!token || !selectedProduct) { setStockBreakdown([]); return; }
        setLoadingBreakdown(true);
        try {
            // Fetch all stock for this product to show overview and breakdown
            const url = selectedWarehouse
                ? `/api/inventory/stock?productId=${selectedProduct}&warehouseId=${selectedWarehouse}`
                : `/api/inventory/stock?productId=${selectedProduct}`;
            const res = await apiRequest(url, { method: 'GET' }, token);
            const rows = Array.isArray(res.data) ? res.data : [];
            setStockBreakdown(rows.filter((row) => row.status !== 'PENDING' && isSameClient(row.clientId || row.Client?.id, selectedClient)));
        } catch { setStockBreakdown([]); }
        finally { setLoadingBreakdown(false); }
    }, [token, selectedProduct, selectedWarehouse, selectedClient]);

    const fetchOrderAllocations = useCallback(async () => {
        if (!token || !selectedProduct) {
            setOrderAllocations([]);
            return;
        }
        setLoadingAllocations(true);
        let allocations = [];

        try {
            // 1. Try fetching Sales Orders
            try {
                const orderRes = await apiRequest('/api/orders/sales', { method: 'GET' }, token);
                const allOrders = Array.isArray(orderRes.data) ? orderRes.data : [];
                allOrders.forEach(order => {
                    const status = (order.status || '').toUpperCase();
                    if (['DELIVERED', 'SHIPPED', 'CANCELLED', 'RETURNED'].includes(status)) return;

                    const items = order.OrderItems || order.order_items || order.orderItems || [];
                    const item = items.find(oi => {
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
            } catch (err) {
                console.error("Orders fetch failed, continuing with stock only", err);
            }

            // 2. Try fetching Current Stock (Supply) - This shows the location data like '1AE1'
            try {
                const stockUrl = selectedWarehouse
                    ? `/api/inventory/stock?productId=${selectedProduct}&warehouseId=${selectedWarehouse}`
                    : `/api/inventory/stock?productId=${selectedProduct}`;
                const stockRes = await apiRequest(stockUrl, { method: 'GET' }, token);
                const currentStock = Array.isArray(stockRes.data) ? stockRes.data : [];

                currentStock.forEach(s => {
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
            } catch (err) {
                console.error("Stock fetch failed for allocations", err);
            }

            setOrderAllocations(allocations);
        } catch (err) {
            console.error("Critical error in fetchOrderAllocations", err);
            setOrderAllocations([]);
        } finally {
            setLoadingAllocations(false);
        }
    }, [token, selectedProduct, selectedWarehouse, selectedClient]);

    useEffect(() => { fetchDeps(); fetchHistory(); }, [fetchDeps, fetchHistory]);
    useEffect(() => { fetchCurrentStock(); }, [fetchCurrentStock]);
    useEffect(() => { fetchStockBreakdown(); fetchOrderAllocations(); }, [fetchStockBreakdown, fetchOrderAllocations]);
    const findCartonMatchLocal = (scanned) => {
        const norm = String(scanned || '').trim().toLowerCase();
        if (!norm) return null;
        for (const p of products) {
            const cartons = toCartonArray(p.cartons);
            for (const c of cartons) {
                if (String(c?.barcode || '').trim().toLowerCase() !== norm) continue;
                const pid = Number(c.productId || p.id);
                const q = Math.max(1, Number(c.quantity) || 1);
                if (!pid) continue;
                return { productId: pid, quantity: q, product: p, type: 'carton' };
            }
        }
        return null;
    };

    const { handleScan, loading: scanning } = useBarcodeScanner({
        onSuccess: async (scanResult) => {
            const scannedProductId = Number(scanResult.id || scanResult.productId);
            const scannedQty = Math.max(1, Number(scanResult.quantity) || 1);

            if (Number(selectedProduct) === scannedProductId) {
                // If same product is scanned repeatedly, increment quantity.
                setQty((prev) => Math.max(1, Number(prev || 0)) + scannedQty);
            } else {
                await handleProductSelect(scannedProductId);
                setQty(scannedQty);
            }

            setBarcodeInput('');
            const scannedType = scanResult.type === 'carton' ? 'Carton' : 'Product';
            const productName = scanResult?.product?.name || products.find((p) => Number(p.id) === scannedProductId)?.name || `#${scannedProductId}`;
            message.success(`${scannedType} scanned: ${productName} (+${scannedQty})`);
            setTimeout(() => barcodeRef.current?.focus(), 100);
        },
        onError: async (err) => {
            const scanned = err.barcode;
            if (Number(err?.status) === 404 || err?.message === 'Product not found') {
                const local = findCartonMatchLocal(scanned);
                if (local) {
                    const scannedProductId = local.productId;
                    const scannedQty = local.quantity;
                    if (Number(selectedProduct) === scannedProductId) {
                        setQty((prev) => Math.max(1, Number(prev || 0)) + scannedQty);
                    } else {
                        await handleProductSelect(scannedProductId);
                        setQty(scannedQty);
                    }
                    setBarcodeInput('');
                    message.success(`Carton scanned (local): ${local.product?.name || `#${scannedProductId}`} (+${scannedQty})`);
                    setTimeout(() => barcodeRef.current?.focus(), 100);
                    return;
                }
                message.warning('New barcode detected');
                setLastUnknownBarcode(scanned);
                setUnknownModalStep('menu');
                setUnknownModalOpen(true);
                setFailedScans((prev) => {
                    const next = [{ barcode: scanned, at: new Date().toISOString() }, ...prev];
                    return next.slice(0, 10);
                });
            } else {
                message.error(err?.message || 'Failed to scan barcode');
            }
        }
    });

    const handleBarcodeScan = () => handleScan(barcodeInput);

    const closeUnknownModal = () => {
        setUnknownModalOpen(false);
        setUnknownModalStep('menu');
        setCreatingProduct(false);
        setMappingCarton(false);
        setNewProductName('');
        setNewProductSku('');
        setNewProductPrice(0);
        setCartonProductId(null);
        setCartonQty(1);
        setTimeout(() => barcodeRef.current?.focus(), 100);
    };

    const handleCreateProductFromUnknown = async () => {
        if (!newProductName.trim()) return message.error('Please enter product name');
        if (!newProductSku.trim()) return message.error('Please enter SKU');
        setCreatingProduct(true);
        try {
            const res = await apiRequest('/api/inventory/products', {
                method: 'POST',
                body: JSON.stringify({
                    name: newProductName.trim(),
                    sku: newProductSku.trim(),
                    barcode: lastUnknownBarcode,
                    price: Number(newProductPrice) || 0,
                    costPrice: (Number(newProductCostPrice) || 0) / (Number(newProductPackSize) || 1),
                    packSize: Number(newProductPackSize) || 1,
                    status: 'ACTIVE',
                })
            }, token);

            const created = res?.data;
            await fetchDeps();
            if (created?.id) {
                await handleProductSelect(created.id);
                setQty(1);
            }
            message.success('Product created and added to booking');
            closeUnknownModal();
        } catch (err) {
            message.error(err?.message || 'Failed to create product');
        } finally {
            setCreatingProduct(false);
        }
    };

    const handleMapUnknownAsCarton = async () => {
        if (!cartonProductId) return message.error('Please select product');
        const qtyPerCarton = Math.max(1, Number(cartonQty) || 1);
        setMappingCarton(true);
        try {
            const selected = products.find((p) => Number(p.id) === Number(cartonProductId));
            const existingCartons = toCartonArray(selected?.cartons);
            const alreadyExists = existingCartons.some((c) =>
                String(c?.barcode || '').trim().toLowerCase() === String(lastUnknownBarcode || '').trim().toLowerCase()
            );
            const updatedCartons = alreadyExists
                ? existingCartons.map((c) =>
                    String(c?.barcode || '').trim().toLowerCase() === String(lastUnknownBarcode || '').trim().toLowerCase()
                        ? { ...c, quantity: qtyPerCarton, productId: Number(cartonProductId) }
                        : c
                )
                : [
                    ...existingCartons,
                    { barcode: lastUnknownBarcode, quantity: qtyPerCarton, productId: Number(cartonProductId) },
                ];

            await apiRequest(`/api/inventory/products/${cartonProductId}`, {
                method: 'PUT',
                body: JSON.stringify({ cartons: updatedCartons })
            }, token);

            await fetchDeps();
            await handleProductSelect(Number(cartonProductId));
            setQty((prev) => Math.max(1, Number(prev || 0)) + qtyPerCarton);
            message.success('Carton barcode mapped and quantity added');
            closeUnknownModal();
        } catch (err) {
            message.error(err?.message || 'Failed to map carton barcode');
        } finally {
            setMappingCarton(false);
        }
    };

    const handleBarcodeKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleBarcodeScan();
        }
    };


    const handleProductSelect = async (prodId) => {
        setSelectedProduct(prodId);

        const prod = products.find(p => p.id === prodId);
        if (prod && prod.clientId) {
            setSelectedClient(prod.clientId);
        }

        // AUTO-FILL LOGIC: Fetch where we have stock
        try {
            const res = await apiRequest(`/api/inventory/stock?productId=${prodId}`, { method: 'GET' }, token);
            const stocks = Array.isArray(res.data) ? res.data : [];

            if (stocks.length > 0) {
                // Pick the record with highest quantity as the default
                const bestMatch = [...stocks].sort((a, b) => b.quantity - a.quantity)[0];
                if (bestMatch.warehouseId) setSelectedWarehouse(bestMatch.warehouseId);
                if (bestMatch.locationId) setSelectedLocation(bestMatch.locationId);
            } else {
                // If no stock, pick defaults to help the user get started
                if (!selectedWarehouse && warehouses.length > 0) setSelectedWarehouse(warehouses[0].id);
            }

            // If we have a warehouse but no location selected yet, pick the first bin
            setTimeout(() => {
                const currentWH = selectedWarehouse || (warehouses.length > 0 ? warehouses[0].id : null);
                if (currentWH && !selectedLocation) {
                    const firstLoc = locations.find(l => {
                        const whId = l.warehouseId || l.Warehouse?.id || l.Zone?.warehouseId || l.Zone?.Warehouse?.id;
                        return Number(whId) === Number(currentWH);
                    });
                    if (firstLoc) setSelectedLocation(firstLoc.id);
                }
            }, 100);

        } catch (e) {
            console.error("Auto-fill failed", e);
        }

        setTimeout(() => qtyRef.current?.focus(), 200);
    };



    const handleAction = async (type) => {
        if (!selectedProduct) return message.error("Please select a product");
        const prod = products.find(p => p.id === selectedProduct);
        if (productNeedsBatch(prod) && !String(batchNumber || '').trim()) {
            return message.error(`${prod?.name || 'Product'} has batch tracking enabled — enter a batch number.`);
        }
        if (productNeedsExpiry(prod) && !bestBeforeDate) {
            return message.error(`${prod?.name || 'Product'} is perishable — select a best-before / expiry date.`);
        }

        if (!selectedWarehouse) return message.error("Please select a warehouse");
        if (!selectedLocation) return message.error("Please select a location");
        if (!selectedClient) return message.error("Please select a client");
        if (!qty || qty <= 0) return message.error("Please enter a valid quantity");


        setProcessing(true);
        try {
            await apiRequest('/api/inventory/adjustments', {
                method: 'POST',
                body: JSON.stringify({
                    productId: selectedProduct,
                    warehouseId: selectedWarehouse,
                    locationId: selectedLocation,
                    clientId: selectedClient,
                    quantity: Math.round(Math.abs(Number(qty) || 0)),
                    type: type, // INCREASE or DECREASE
                    batchNumber: productNeedsBatch(prod) ? (batchNumber?.trim() || null) : null,
                    bestBeforeDate: productNeedsExpiry(prod) && bestBeforeDate ? bestBeforeDate.format('YYYY-MM-DD') : null,
                    reason: reason || (type === 'INCREASE' ? 'Manual Stock In' : 'Manual Stock Out'),
                    userId: user?.id
                })
            }, token);

            message.success(`Inventory successfully updated (${type === 'INCREASE' ? 'IN' : 'OUT'})`);
            setQty(1);
            setBatchNumber('');
            setBestBeforeDate(null);
            setReason('');
            fetchCurrentStock();
            fetchStockBreakdown();
            fetchHistory();
            setTimeout(() => barcodeRef.current?.focus(), 100);
        } catch (err) {
            message.error(err.message || "Failed to update inventory");
        } finally {
            setProcessing(false);
        }
    };

    const filteredLocations = selectedWarehouse
        ? locations.filter((l) => {
            const whId = l.warehouseId || l.Warehouse?.id || l.Zone?.warehouseId || l.Zone?.Warehouse?.id;
            return String(whId || '') === String(selectedWarehouse || '');
        }).sort((a, b) => {
            // SMART SORTING: Put locations with current stock at the top
            const hasA = stockBreakdown.some(s => String(s.locationId) === String(a.id) && s.quantity > 0);
            const hasB = stockBreakdown.some(s => String(s.locationId) === String(b.id) && s.quantity > 0);
            if (hasA && !hasB) return -1;
            if (!hasA && hasB) return 1;
            return 0;
        })
        : [];


    const prodOptions = clientProducts
        .map((p) => ({
            value: p.id,
            label: `${p.sku || 'N/A'} | ${p.name || 'Unnamed Product'}`
        }));




    if (loadingDeps) return <MainLayout><div className="flex items-center justify-center min-h-[60vh]"><Spin size="large" /></div></MainLayout>;

    return (
        <MainLayout>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-[1800px] mx-auto mt-2 pb-10 px-4">

                {/* LEFT COLUMN — Main Workspace (Responsive Span) */}
                <div className={`${historyCollapsed ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-6`}>


                    {/* Header Card */}
                    <div className="bg-slate-900 rounded-3xl p-6 text-white shadow-2xl border border-slate-800 relative overflow-hidden group">
                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-all rotate-12">
                            <SolutionOutlined className="text-8xl" />
                        </div>
                        <div className="relative z-10 flex items-center gap-4">
                            <div className="w-14 h-14 bg-indigo-500 rounded-2xl flex items-center justify-center border border-indigo-400 shadow-inner">
                                <SolutionOutlined className="text-3xl text-white" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-black tracking-tight italic uppercase leading-none">Book Inventory</h1>
                                <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.3em] mt-1.5 flex items-center gap-2">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                    Live Terminal System
                                </p>
                            </div>
                        </div>
                    </div>

                    <Card className="rounded-3xl shadow-sm border-gray-100" styles={{ body: { padding: 24 } }}>
                        <div className="space-y-5">

                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] block mb-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></div>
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
                                    suffix={
                                        <Button
                                            type="text"
                                            size="small"
                                            icon={<BarcodeOutlined />}
                                            loading={scanning}
                                            onClick={handleBarcodeScan}
                                        />
                                    }
                                    prefix={<ScanOutlined className="text-blue-500 animate-pulse" />}
                                    className="rounded-xl border-dashed hover:border-blue-500 focus:border-blue-500 transition-all font-mono"
                                />
                                <p className="text-[10px] text-slate-400 mt-1.5 italic font-medium">Scan and press Enter - system auto-detects carton or product barcode</p>
                                {failedScans.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        <span className="text-[10px] text-slate-400 font-semibold">Recent failed scans:</span>
                                        {failedScans.slice(0, 5).map((f, idx) => (
                                            <Tag key={`${f.barcode}-${idx}`} color="orange" className="text-[10px]">{f.barcode}</Tag>
                                        ))}
                                    </div>
                                )}
                            </div>


                            <div className="space-y-6">
                                <p className="text-[11px] text-slate-500 leading-relaxed border border-slate-100 bg-slate-50/80 rounded-xl px-3 py-2">
                                    <b className="text-slate-700">Company vs client:</b> Products belong to your <b>company</b> (one catalogue). Physical <b>stock</b> is stored per <b>client</b> (customer owner) in each bin. Use the client dropdown to filter; leave it empty to see <b>all clients</b> in the breakdown table. Client portal logins are not in this build yet — that needs a dedicated &quot;customer&quot; role and routes.
                                </p>
                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                    <div className="flex items-center gap-4 min-w-0">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">
                                            Client <span className="text-red-500">*</span>
                                        </label>
                                        <Select
                                            placeholder="Select Client (Required)"
                                            className="flex-1 min-w-0" size="large"
                                            value={selectedClient}
                                            onChange={(v) => {
                                                setSelectedClient(v);
                                                setSelectedProduct(null);
                                            }}
                                            options={clients.map(c => ({ value: c.id, label: c.name }))}
                                            status={!selectedClient ? 'error' : ''}
                                        />
                                    </div>
                                    <div className="flex items-center gap-4 min-w-0">
                                        <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Warehouse</label>
                                        <Select
                                            placeholder="Pick Warehouse"
                                            className="flex-1 min-w-0"
                                            size="large"
                                            allowClear
                                            value={selectedWarehouse}
                                            onChange={(v) => { setSelectedWarehouse(v); setSelectedLocation(null); }}
                                            options={warehouses.map(w => ({ value: w.id, label: w.name }))}
                                        />
                                    </div>
                                </div>
                                <div className="flex items-center gap-4 min-w-0 xl:min-w-[280px]">
                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Product</label>
                                    <Select
                                        showSearch
                                        optionFilterProp="label"
                                        placeholder={selectedClient ? "SKU | Product Name" : "Select Client First"}
                                        className="flex-1 min-w-0"
                                        size="large"
                                        disabled={!selectedClient}
                                        allowClear
                                        dropdownMatchSelectWidth={false}
                                        listHeight={400}
                                        value={selectedProduct}
                                        onChange={handleProductSelect}
                                        options={prodOptions}
                                    />
                                </div>

                                {selectedProduct && (
                                    <>
                                        {/* 1. Inventory Summary Table */}
                                        <div className="mt-8">
                                            <h3 className="text-xl font-bold mb-3">Inventory</h3>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="w-full text-[11px] text-center">
                                                    <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                                                        <tr>
                                                            <th className="px-4 py-2 text-left border-r">Product SKU</th>
                                                            <th className="px-4 py-2 text-left border-r">Product</th>
                                                            <th className="px-4 py-2 text-left border-r">Client</th>
                                                            <th className="px-4 py-2 border-r">Total Stock</th>
                                                            <th className="px-4 py-2 border-r text-rose-600">Reserved</th>
                                                            <th className="px-4 py-2 border-r font-black text-indigo-600">Available</th>
                                                            <th className="px-4 py-2 border-r text-orange-600 text-[9px] leading-tight">Order<br />Demand</th>
                                                            <th className="px-4 py-2 text-left">Warehouse</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {(() => {
                                                            const prod = products.find(p => p.id === selectedProduct);
                                                            const stockLevel = stockBreakdown.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
                                                            const allocated = orderAllocations.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);
                                                            const onHand = stockLevel - allocated;
                                                            const clientObj = clients.find(c => Number(c.id) === Number(prod?.clientId || selectedClient));
                                                            return (
                                                                <tr className="border-b border-slate-100 italic font-medium">
                                                                    <td className="px-4 py-2.5 text-left border-r bg-slate-50/30">{prod?.sku || 'N/A'}</td>
                                                                    <td className="px-4 py-2.5 text-left border-r">{prod?.name || 'N/A'}</td>
                                                                    <td className="px-4 py-2.5 text-left border-r font-bold text-slate-500">{clientObj?.name || '—'}</td>
                                                                    <td className="px-4 py-2.5 border-r font-bold">{formatQuantity(stockLevel)}</td>
                                                                    <td className="px-4 py-2.5 border-r text-rose-600">{formatQuantity(stockBreakdown.reduce((sum, s) => sum + (Number(s.reserved) || 0), 0))}</td>
                                                                    <td className="px-4 py-2.5 border-r font-black text-indigo-600">{formatQuantity(stockLevel - stockBreakdown.reduce((sum, s) => sum + (Number(s.reserved) || 0), 0))}</td>
                                                                    <td className="px-4 py-2.5 border-r text-orange-600">{formatQuantity(allocated)}</td>
                                                                    <td className="px-4 py-2.5 text-left font-bold">{warehouses.find(w => w.id === selectedWarehouse)?.name || 'Main Warehouse'}</td>
                                                                </tr>
                                                            );
                                                        })()}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        {/* 2. Order Allocations Table */}
                                        <div className="mt-8">
                                            <h3 className="text-xl font-bold mb-3">Order Allocations</h3>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="w-full text-[11px] text-center">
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
                                                        {orderAllocations.length === 0 ? (
                                                            <tr><td colSpan={7} className="py-4 text-slate-300 italic">No allocations found</td></tr>
                                                        ) : orderAllocations.map((a, i) => (
                                                            <tr key={i} className={`border-b border-slate-100 ${a.isStock ? 'bg-indigo-50/30' : ''}`}>
                                                                <td className="px-4 py-2.5 text-left border-r underline text-blue-600 cursor-pointer font-bold">
                                                                    {a.isStock ? <span className="text-[9px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded-full mr-1">STOCK</span> : null}
                                                                    {a.orderNumber}
                                                                </td>
                                                                <td className="px-4 py-2.5 text-left border-r">{a.salesChannel}</td>
                                                                <td className={`px-4 py-2.5 border-r uppercase font-bold ${a.isStock ? 'text-indigo-600' : ''}`}>{a.status}</td>
                                                                <td className={`px-4 py-2.5 border-r font-black ${a.isStock ? 'text-indigo-600 bg-indigo-50' : ''}`}>{a.locationCode}</td>
                                                                <td className="px-4 py-2.5 border-r font-black text-slate-700">{formatQuantity(a.quantity)}</td>
                                                                <td className="px-4 py-2.5 border-r">{a.bbd}</td>
                                                                <td className="px-4 py-2.5 font-mono">{a.batch}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        {/* 3. Breakdown Table */}
                                        <div className="mt-8">
                                            <h3 className="text-xl font-bold mb-3">Breakdown</h3>
                                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                                <table className="w-full text-[11px] text-center">
                                                    <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                                                        <tr>
                                                            <th className="px-2 py-2 border-r w-12">Select</th>
                                                            <th className="px-4 py-2 text-left border-r">Client</th>
                                                            <th className="px-4 py-2 text-left border-r">Location</th>
                                                            <th className="px-4 py-2 border-r">Total</th>
                                                            <th className="px-4 py-2 border-r">Reserved</th>
                                                            <th className="px-4 py-2 border-r text-indigo-600">Available</th>
                                                            <th className="px-4 py-2 border-r">BBD</th>
                                                            <th className="px-4 py-2">Batch</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {stockBreakdown.length === 0 ? (
                                                            <tr><td colSpan={6} className="py-4 text-slate-300 italic">No items found</td></tr>
                                                        ) : stockBreakdown.map((s, i) => (
                                                            <tr key={i} className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => {
                                                                if (s.warehouseId) setSelectedWarehouse(s.warehouseId);
                                                                setSelectedLocation(s.locationId);
                                                                setSelectedClient(s.clientId || s.Client?.id || null);
                                                                setBatchNumber(s.batchNumber || '');
                                                                if (s.bestBeforeDate) setBestBeforeDate(dayjs(s.bestBeforeDate));
                                                            }}>
                                                                <td className="px-2 py-2.5 border-r"><input type="checkbox" checked={selectedLocation === s.locationId} readOnly className="cursor-pointer" /></td>
                                                                <td className="px-4 py-2.5 text-left border-r text-slate-700">{s.Client?.name || (s.clientId ? `ID ${s.clientId}` : '—')}</td>
                                                                <td className="px-4 py-2.5 text-left border-r font-semibold">{s.Location?.name || s.Location?.code || '—'}</td>
                                                                <td className="px-4 py-2.5 border-r font-bold">{formatQuantity(s.quantity)}</td>
                                                                <td className="px-4 py-2.5 border-r text-rose-500">{formatQuantity(s.reserved)}</td>
                                                                <td className="px-4 py-2.5 border-r font-black text-indigo-600 bg-indigo-50/20">{formatQuantity(Number(s.quantity) - Number(s.reserved))}</td>
                                                                <td className="px-4 py-2.5 border-r">{s.bestBeforeDate ? dayjs(s.bestBeforeDate).format('DD/MM/YYYY') : '—'}</td>
                                                                <td className="px-4 py-2.5 font-mono italic">{s.batchNumber || '—'}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        {/* 4. Action Details Section */}
                                        <div className="mt-12 space-y-4 max-w-[400px]">
                                            <div className="flex items-center gap-4">
                                                <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-32">Location</label>
                                                <Select
                                                    showSearch optionFilterProp="label"
                                                    placeholder="Pick Location"
                                                    className="flex-1" size="large"
                                                    allowClear
                                                    value={selectedLocation}
                                                    onChange={setSelectedLocation}
                                                    options={filteredLocations.map(l => ({ value: l.id, label: l.name || l.code }))}
                                                />
                                            </div>
                                            <div className="flex items-center gap-4">
                                                <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-32">Quantity</label>
                                                <InputNumber
                                                    min={1} value={qty} onChange={setQty}
                                                    className="flex-1 rounded-xl h-10 flex items-center text-base font-bold"
                                                />
                                            </div>
                                            {productNeedsExpiry(products.find((p) => p.id === selectedProduct)) && (
                                                <div className="flex items-center gap-4">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-32">Best Before</label>
                                                    <DatePicker
                                                        className="flex-1 rounded-xl h-10"
                                                        format="DD/MM/YYYY"
                                                        value={bestBeforeDate}
                                                        onChange={setBestBeforeDate}
                                                    />
                                                </div>
                                            )}
                                            {productNeedsBatch(products.find((p) => p.id === selectedProduct)) && (
                                                <div className="flex items-center gap-4">
                                                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-32">Batch No</label>
                                                    <Input
                                                        placeholder="Batch ID"
                                                        className="flex-1 rounded-xl h-10"
                                                        value={batchNumber}
                                                        onChange={(e) => setBatchNumber(e.target.value)}
                                                    />
                                                </div>
                                            )}
                                            <div className="flex items-center gap-4">
                                                <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest w-32">Reason</label>
                                                <Input
                                                    placeholder="Manual Entry"
                                                    className="flex-1 rounded-xl h-10"
                                                    value={reason}
                                                    onChange={e => setReason(e.target.value)}
                                                />
                                            </div>
                                        </div>

                                    </>
                                )}
                            </div>


                            <Divider className="my-1 border-slate-50" />


                            {/* Quantity & Actions */}
                            <div className="space-y-5">
                                <div className="flex-1">
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2 ml-1">Quantity to Book</label>
                                    <div className="flex gap-2">
                                        <InputNumber
                                            ref={qtyRef}
                                            min={1}
                                            precision={0}
                                            value={qty}
                                            onChange={setQty}
                                            className="w-full rounded-xl h-12 flex items-center text-lg font-black bg-slate-50 border-slate-200"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') handleAction('INCREASE');
                                            }}
                                        />
                                        <div className="grid grid-cols-2 gap-1 shrink-0">
                                            {[1, 10, 50, 100].map(n => (
                                                <Button
                                                    key={n}
                                                    size="small"
                                                    className="text-[9px] font-bold h-5 px-1 rounded bg-slate-100 border-slate-200 hover:bg-slate-200"
                                                    onClick={() => setQty(n)}
                                                >
                                                    {n}
                                                </Button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => handleAction('INCREASE')}
                                        disabled={processing || !selectedProduct || !selectedWarehouse || !selectedLocation || !selectedClient || !canCreate(user?.role)}
                                        className="flex items-center justify-center gap-2 py-2 bg-emerald-500 hover:bg-emerald-600 active:scale-95 transition-all rounded-full text-white shadow-md shadow-emerald-200/40 disabled:opacity-30 disabled:cursor-not-allowed"
                                    >
                                        <ArrowUpOutlined className="text-xs" />
                                        <span className="text-[10px] font-black uppercase italic tracking-tighter">Stock IN</span>
                                    </button>
                                    <button
                                        onClick={() => handleAction('DECREASE')}
                                        disabled={processing || !selectedProduct || !selectedWarehouse || !selectedLocation || !selectedClient || !canCreate(user?.role)}
                                        className="flex items-center justify-center gap-2 py-2 bg-rose-500 hover:bg-rose-600 active:scale-95 transition-all rounded-full text-white shadow-md shadow-rose-200/40 disabled:opacity-30 disabled:cursor-not-allowed"
                                    >
                                        <ArrowDownOutlined className="text-xs" />
                                        <span className="text-[10px] font-black uppercase italic tracking-tighter">Stock OUT</span>
                                    </button>
                                </div>
                            </div>

                            {/* Optional Details Hidden per user request */}
                        </div>
                    </Card>
                </div>

                {/* RIGHT COLUMN — Live Feed Activity (Collapsible) */}
                {!historyCollapsed && (
                    <div className="lg:col-span-5 min-w-0 animate-in slide-in-from-right duration-300">
                        <Card
                            className="rounded-2xl shadow-sm border-gray-100 flex flex-col"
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
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Loading history...</span>
                                </div>
                            ) : history.length === 0 ? (
                                <div className="py-24 text-center">
                                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span className="text-slate-400 font-bold italic">No inventory booked yet</span>} />
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100 max-h-[calc(100vh-200px)] overflow-y-auto custom-scrollbar">
                                    {history.map((entry, idx) => {
                                        const isIncrease = entry.type === 'INCREASE' || entry.type === 'IN' || entry.reason === 'SCAN_IN' || (entry.quantity > 0 && !['DECREASE', 'OUTBOUND', 'OUT'].includes(entry.type));
                                        const prod = entry.Product || entry.product || products.find((p) => Number(p.id) === Number(entry.productId)) || {};
                                        const dateStr = dayjs(entry.createdAt).format('DD/MM/YYYY, HH:mm:ss');
                                        const displayQty = formatQuantity(Math.abs(entry.quantity || 0));

                                        return (
                                            <div key={entry.id || idx} className="flex gap-3 px-4 py-4 hover:bg-slate-50 transition-all border-b border-slate-100 overflow-x-hidden">
                                                {/* Action Status Box (Shrinked & More Rounded) */}
                                                <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 font-black text-xs text-white ${
                                                    entry.type === 'PENDING_IN' ? 'bg-orange-500' : (isIncrease ? 'bg-[#4CAF50]' : 'bg-[#FF0000]')
                                                }`}>
                                                    {entry.type === 'PENDING_IN' ? '⏳' : (isIncrease ? '+' : '-')}{displayQty}
                                                </div>

                                                <div className="flex-1 min-w-0">
                                                    <div className="flex flex-col gap-1">
                                                        <p className="font-black text-slate-900 text-[13px] leading-tight truncate flex items-center gap-1.5">
                                                             {prod.sku || 'N/A'} <span className="text-[11px] font-medium text-slate-400">— {prod.name}</span>
                                                             {entry.type === 'PENDING_IN' && <Tag color="warning" className="text-[9px] px-1 py-0 rounded m-0">Pending ASN</Tag>}
                                                         </p>

                                                        <div className="grid grid-cols-1 gap-2 mt-2 text-[10px] font-bold text-slate-600">
                                                            <div className="flex gap-2">
                                                                <div className="flex-1 min-w-0">
                                                                    <span className="text-slate-400 font-medium">WH:</span>
                                                                    <p className="bg-slate-100 px-1.5 py-0.5 mt-0.5 rounded-sm truncate">{entry.Warehouse?.name || 'Main'}</p>
                                                                </div>
                                                                <div className="flex-1 min-w-0">
                                                                    <span className="text-slate-400 font-medium">Loc:</span>
                                                                    <p className="bg-slate-100 px-1.5 py-0.5 mt-0.5 rounded-sm truncate">{entry.Location?.name || entry.Location?.code || '—'}</p>
                                                                </div>
                                                            </div>
                                                            <div className="flex gap-2">
                                                                <div className="flex-1 min-w-0">
                                                                    <span className="text-slate-400 font-medium">Exp/Batch:</span>
                                                                    <p className="bg-slate-100 px-1.5 py-0.5 mt-0.5 rounded-sm truncate">
                                                                        {entry.bestBeforeDate ? dayjs(entry.bestBeforeDate).format('DD/MM/YY') : '—'} | {entry.batchNumber || '—'}
                                                                    </p>
                                                                </div>
                                                                <div className="flex-1 min-w-0">
                                                                    <span className="text-slate-400 font-medium">Client:</span>
                                                                    <p className="bg-slate-100 px-1.5 py-0.5 mt-0.5 rounded-sm truncate">{entry.Client?.name || 'KIAAN'}</p>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="mt-2 pt-2 border-t border-slate-50 flex justify-between items-center opacity-70">
                                                            <span className="text-[9px] text-slate-400 font-black uppercase">{dateStr}</span>
                                                            <span className="text-[9px] text-blue-500 truncate max-w-[120px]">{entry.User?.email || 'system'}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                        </Card>
                    </div>
                )}

                {/* COLLAPSED SIDEBAR HANDLE */}
                {historyCollapsed && (
                    <div className="w-12 h-screen fixed right-0 top-0 bg-white border-l border-slate-100 flex flex-col items-center pt-24 gap-12 animate-in slide-in-from-right duration-300 z-50 shadow-2xl">
                        <Button
                            type="text"
                            shape="circle"
                            icon={<ArrowLeftOutlined />}
                            onClick={() => setHistoryCollapsed(false)}
                            className="text-slate-400 hover:text-indigo-600 hover:bg-slate-50"
                        />
                        <div className="[writing-mode:vertical-lr] rotate-180 font-black text-[10px] tracking-[0.4em] text-slate-300 uppercase">
                            Activity Feed
                        </div>
                    </div>
                )}
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
                .custom-scrollbar::-webkit-scrollbar { width: 5px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #cbd5e1; }
            `}} />

            <Modal
                title="Barcode not found"
                open={unknownModalOpen}
                onCancel={closeUnknownModal}
                footer={null}
                destroyOnClose
            >
                {unknownModalStep === 'menu' && (
                    <div className="space-y-3">
                        <p className="text-sm text-slate-600">
                            Barcode <span className="font-mono font-bold">{lastUnknownBarcode}</span> system me register nahi hai.
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                            <Button type="primary" onClick={() => {
                                setUnknownModalStep('create');
                                setNewProductSku(lastUnknownBarcode);
                            }}>
                                Create New Product
                            </Button>
                            <Button onClick={() => setUnknownModalStep('carton')}>
                                Add as Carton to Existing Product
                            </Button>
                            <Button onClick={() => {
                                closeUnknownModal();
                                setTimeout(() => barcodeRef.current?.focus(), 100);
                            }}>
                                Retry Scan
                            </Button>
                        </div>
                    </div>
                )}

                {unknownModalStep === 'create' && (
                    <div className="space-y-3">
                        <Input value={lastUnknownBarcode} readOnly addonBefore="Barcode" />
                        <Input
                            placeholder="Product name"
                            value={newProductName}
                            onChange={(e) => setNewProductName(e.target.value)}
                        />
                        <Input
                            placeholder="SKU"
                            value={newProductSku}
                            onChange={(e) => setNewProductSku(e.target.value)}
                        />
                        {/* addonBefore="Price" */}
                        <InputNumber
                            className="w-full"
                            min={0}
                            step={0.01}
                            value={newProductCostPrice}
                            onChange={(v) => setNewProductCostPrice(Number(v) || 0)}
                            addonBefore="Case Cost"
                        />
                        <InputNumber
                            className="w-full"
                            min={1}
                            value={newProductPackSize}
                            onChange={(v) => setNewProductPackSize(Math.max(1, Number(v) || 1))}
                            addonBefore="Pack Size"
                        />
                        <div className="flex bg-slate-50 p-2 rounded border border-slate-100 justify-between items-center">
                            <span className="text-[10px] font-bold text-slate-500 uppercase">Unit Cost:</span>
                            <span className="text-sm font-black text-blue-600">
                                £{(Number(newProductCostPrice) / (Number(newProductPackSize) || 1)).toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button onClick={() => setUnknownModalStep('menu')}>Back</Button>
                            <Button type="primary" loading={creatingProduct} onClick={handleCreateProductFromUnknown}>
                                Save and Add
                            </Button>
                        </div>
                    </div>
                )}

                {unknownModalStep === 'carton' && (
                    <div className="space-y-3">
                        <Input value={lastUnknownBarcode} readOnly addonBefore="Carton Barcode" />
                        <Select
                            showSearch
                            optionFilterProp="label"
                            placeholder="Select product"
                            value={cartonProductId}
                            onChange={setCartonProductId}
                            options={prodOptions}
                        />
                        <InputNumber
                            className="w-full"
                            min={1}
                            value={cartonQty}
                            onChange={(v) => setCartonQty(Math.max(1, Number(v) || 1))}
                            addonBefore="Qty per carton"
                        />
                        <div className="flex justify-end gap-2">
                            <Button onClick={() => setUnknownModalStep('menu')}>Back</Button>
                            <Button type="primary" loading={mappingCarton} onClick={handleMapUnknownAsCarton}>
                                Map and Add
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </MainLayout>
    );
};

export default BookInventory;
