import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Select, InputNumber, Button, message, Tag, Spin, Card, Divider, Space, DatePicker } from 'antd';
import { Link } from 'react-router-dom';
import {
    QrcodeOutlined, ArrowUpOutlined, ArrowDownOutlined,
    CheckCircleOutlined, WarningOutlined, ReloadOutlined, DeleteOutlined,
    BarcodeOutlined, EnvironmentOutlined, PlusOutlined, MinusOutlined,
    CheckOutlined, CloseOutlined, CompassOutlined, DesktopOutlined,
    MobileOutlined, InfoCircleOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { MainLayout } from '../components/layout/MainLayout';
import { useAuthStore } from '../store/authStore';
import { apiRequest } from '../api/client';
import { formatQuantity } from '../utils';

// Helper to validate truthy yes/true values from API/db properties
const isTruthyYes = (value) => {
    if (value === undefined || value === null) return false;
    const str = String(value).trim().toLowerCase();
    return str === 'yes' || str === 'true' || str === '1';
};

// Plays synthesized audio feedback using browser's AudioContext
const playSynthSound = (type) => {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'beep') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(950, ctx.currentTime); // High pitch chirp
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
            osc.start();
            osc.stop(ctx.currentTime + 0.12);
        } else if (type === 'error') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(140, ctx.currentTime); // Low buzz
            gain.gain.setValueAtTime(0.18, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.start();
            osc.stop(ctx.currentTime + 0.35);
        } else if (type === 'success') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            osc.start();

            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
            gain2.gain.setValueAtTime(0.08, ctx.currentTime + 0.08);
            osc2.start();

            osc.stop(ctx.currentTime + 0.35);
            osc2.stop(ctx.currentTime + 0.35);
        }
    } catch (e) {
        console.warn('Audio feedback failed:', e);
    }
};

// Stock status indicator
function StockBadge({ qty }) {
    if (qty === null || qty === undefined) return null;
    if (qty <= 0) return <Tag color="red" icon={<WarningOutlined />}>Out of Stock</Tag>;
    if (qty <= 50) return <Tag color="orange" icon={<WarningOutlined />}>Low Stock</Tag>;
    return <Tag color="green" icon={<CheckCircleOutlined />}>In Stock</Tag>;
}

export default function ScanScreen() {
    const { token } = useAuthStore();
    const inputRef = useRef(null);

    // View Mode Active
    const [isZebraMode, setIsZebraMode] = useState(() => {
        return localStorage.getItem('is_zebra_mode') !== 'false';
    });

    // Context / Cache List States
    const [products, setProducts] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loadingDeps, setLoadingDeps] = useState(true);

    // Form Selection States
    const [selectedWarehouse, setSelectedWarehouse] = useState(() => {
        return Number(localStorage.getItem('zebra_warehouse')) || null;
    });
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [selectedLocation, setSelectedLocation] = useState(null);

    // Resolved Objects (scanned/selected cache)
    const [scannedProduct, setScannedProduct] = useState(null);
    const [activeLocation, setActiveLocation] = useState(null);

    // Booking transaction variables
    const [qty, setQty] = useState(1);
    const [action, setAction] = useState('IN');
    const [barcodeInput, setBarcodeInput] = useState('');
    const [batchNumber, setBatchNumber] = useState('');
    const [bestBeforeDate, setBestBeforeDate] = useState(null);
    const [processing, setProcessing] = useState(false);

    // Session log history & Inbound ASNs
    const [history, setHistory] = useState([]);
    const [asnList, setAsnList] = useState([]);
    const [loadingAsn, setLoadingAsn] = useState(false);

    // Current stock indicator
    const [currentStock, setCurrentStock] = useState(null);
    const [loadingStock, setLoadingStock] = useState(false);

    // Synchronize ID states to resolved objects
    const selectProductById = useCallback((prodId) => {
        setSelectedProduct(prodId);
        const found = products.find(p => p.id === prodId);
        setScannedProduct(found || null);
    }, [products]);

    const selectLocationById = useCallback((locId) => {
        setSelectedLocation(locId);
        const found = locations.find(l => l.id === locId);
        setActiveLocation(found || null);
    }, [locations]);

    // Keep Zebra barcode scan input focused continuously
    const keepFocus = useCallback(() => {
        if (!isZebraMode) return;
        const active = document.activeElement?.tagName;
        if (active !== 'INPUT' && active !== 'SELECT' && active !== 'TEXTAREA') {
            inputRef.current?.focus();
        }
    }, [isZebraMode]);

    useEffect(() => {
        keepFocus();
        const interval = setInterval(keepFocus, 1000);
        return () => clearInterval(interval);
    }, [keepFocus]);

    // Load dependencies
    useEffect(() => {
        if (!token) return;
        const fetchDeps = async () => {
            setLoadingDeps(true);
            try {
                const [prodRes, whRes, locRes] = await Promise.all([
                    apiRequest('/api/inventory/products', { method: 'GET' }, token),
                    apiRequest('/api/warehouses', { method: 'GET' }, token),
                    apiRequest('/api/locations', { method: 'GET' }, token),
                ]);
                setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
                setWarehouses(Array.isArray(whRes.data) ? whRes.data : []);
                setLocations(Array.isArray(locRes.data) ? locRes.data : []);

                // Select default warehouse if not cached
                const whs = Array.isArray(whRes.data) ? whRes.data : [];
                if (whs.length > 0 && !localStorage.getItem('zebra_warehouse')) {
                    setSelectedWarehouse(whs[0].id);
                    localStorage.setItem('zebra_warehouse', whs[0].id);
                }
            } catch (err) {
                message.error('Failed to load scanner context metadata');
            } finally {
                setLoadingDeps(false);
            }
        };
        fetchDeps();
    }, [token]);

    // Fetch Inbound ASNs (used for PC sidebar overview)
    const fetchAsn = useCallback(async () => {
        if (!token) return;
        setLoadingAsn(true);
        try {
            const res = await apiRequest('/api/goods-receiving', { method: 'GET' }, token);
            const list = Array.isArray(res?.data) ? res.data : [];
            const open = list.filter((r) => ['pending', 'in_progress'].includes(String(r.status || '').toLowerCase()));
            setAsnList(
                open.map((gr) => ({
                    id: gr.id,
                    grNumber: gr.grNumber,
                    poNumber: gr.PurchaseOrder?.poNumber || gr.poNumber || '—',
                    supplier: gr.PurchaseOrder?.Supplier?.name || '—',
                    eta: gr.eta,
                    status: gr.status,
                    totalExpected: gr.totalExpected,
                }))
            );
        } catch {
            setAsnList([]);
        } finally {
            setLoadingAsn(false);
        }
    }, [token]);

    useEffect(() => {
        if (!isZebraMode) {
            fetchAsn();
        }
    }, [isZebraMode, fetchAsn]);

    // Load current stock dynamically when product, warehouse, or location is set
    const fetchCurrentStock = useCallback(async () => {
        if (!token || !selectedProduct || !selectedWarehouse) { setCurrentStock(null); return; }
        setLoadingStock(true);
        try {
            const res = await apiRequest('/api/inventory/stock', { method: 'GET' }, token);
            const all = Array.isArray(res.data) ? res.data : [];
            const match = all.find(i =>
                (i.productId === selectedProduct || i.Product?.id === selectedProduct) &&
                (i.warehouseId === selectedWarehouse || i.Warehouse?.id === selectedWarehouse) &&
                (!selectedLocation || i.locationId === selectedLocation)
            );
            setCurrentStock(match ? (match.quantity || 0) : 0);
        } catch {
            setCurrentStock(null);
        } finally {
            setLoadingStock(false);
        }
    }, [token, selectedProduct, selectedWarehouse, selectedLocation]);

    useEffect(() => { fetchCurrentStock(); }, [fetchCurrentStock]);

    const handleWarehouseChange = (val) => {
        setSelectedWarehouse(val);
        localStorage.setItem('zebra_warehouse', val);
        selectLocationById(null); // Reset location when switching warehouse
        message.info(`Warehouse changed`);
        if (isZebraMode) {
            setTimeout(() => inputRef.current?.focus(), 150);
        }
    };

    // Barcode listener (Zebra scan box)
    const handleBarcodeSubmit = async (e) => {
        e.preventDefault();
        const cleanCode = barcodeInput.trim();
        if (!cleanCode) return;

        // Reset text field
        setBarcodeInput('');

        if (!selectedWarehouse) {
            playSynthSound('error');
            message.warning('Select warehouse first!');
            return;
        }

        // 1. Match Location barcode
        const matchingLoc = locations.find(l => {
            const codeVal = String(l.code || '').toUpperCase();
            const nameVal = String(l.name || '').toUpperCase();
            const searchVal = cleanCode.toUpperCase();
            return codeVal === searchVal || nameVal === searchVal;
        });

        if (matchingLoc) {
            selectLocationById(matchingLoc.id);
            playSynthSound('beep');
            message.success(`📍 Location Set: ${matchingLoc.name}`);
            return;
        }

        // 2. Query Product barcode via scan API
        setProcessing(true);
        try {
            const res = await apiRequest(`/api/inventory/scan/${encodeURIComponent(cleanCode)}`, { method: 'GET' }, token);
            const responseData = res?.data ?? res;
            if (responseData && (responseData.id || responseData.productId)) {
                const pid = responseData.productId || responseData.id;
                selectProductById(pid);
                setQty(responseData.quantity || 1);
                playSynthSound('beep');
                message.success(`📦 Product Set: ${responseData.sku || responseData.name}`);
            } else {
                playSynthSound('error');
                message.error(`Unknown barcode / location: "${cleanCode}"`);
            }
        } catch (err) {
            playSynthSound('error');
            message.error(err?.data?.message || err?.message || `Scan failed for "${cleanCode}"`);
        } finally {
            setProcessing(false);
        }
    };

    // Confirm book button triggers (Centralized IN / OUT book service)
    const handleConfirmBooking = async (overrideAction) => {
        const targetAction = overrideAction || action;
        if (!selectedWarehouse) {
            playSynthSound('error');
            message.warning('Select Warehouse first!');
            return;
        }
        if (!selectedLocation) {
            playSynthSound('error');
            message.warning('Select Location first!');
            return;
        }
        if (!selectedProduct) {
            playSynthSound('error');
            message.warning('Select Product first!');
            return;
        }
        if (!qty || qty <= 0) {
            playSynthSound('error');
            message.warning('Quantity must be greater than zero!');
            return;
        }

        const product = scannedProduct || products.find(p => p.id === selectedProduct);
        if (!product) return;

        const needsBatch = isTruthyYes(product.requireBatchTracking);
        const needsExpiry = isTruthyYes(product.isPerishable) || isTruthyYes(product.perishable);

        if (needsBatch && !batchNumber.trim()) {
            playSynthSound('error');
            message.error('Batch number is required for this product!');
            return;
        }
        if (needsExpiry && !bestBeforeDate) {
            playSynthSound('error');
            message.error('Expiry date is required for this product!');
            return;
        }

        setProcessing(true);
        try {
            const signedQty = targetAction === 'IN' ? Math.abs(qty) : -Math.abs(qty);
            const body = {
                productId: product.productId || product.id,
                warehouseId: Number(selectedWarehouse),
                locationId: selectedLocation,
                clientId: product.clientId || product.client?.id || 1, // Fallback safely
                quantity: signedQty,
                batchNumber: batchNumber || null,
                bestBeforeDate: bestBeforeDate ? bestBeforeDate.format('YYYY-MM-DD') : null,
                reason: targetAction === 'IN' ? 'SCAN_IN' : 'SCAN_OUT',
                notes: `Quick Scan — ${new Date().toLocaleTimeString()}`
            };

            await apiRequest('/api/inventory/adjustments', {
                method: 'POST',
                body: JSON.stringify(body)
            }, token);

            playSynthSound('success');
            message.success(`Successfully booked: ${qty} x ${product.sku || product.name}`);

            const locObj = activeLocation || locations.find(l => l.id === selectedLocation);

            // Add to session log history list
            setHistory(prev => [
                {
                    id: Date.now(),
                    action: targetAction,
                    qty,
                    product: product.name,
                    sku: product.sku,
                    location: locObj?.name || 'Unassigned',
                    time: new Date().toLocaleTimeString()
                },
                ...prev
            ]);

            // Clean product context, RETAIN location context for consecutive bookings!
            selectProductById(null);
            setQty(1);
            setBatchNumber('');
            setBestBeforeDate(null);
            
            // Re-focus scanner text box in Zebra mode
            if (isZebraMode) {
                setTimeout(() => inputRef.current?.focus(), 150);
            }
        } catch (err) {
            playSynthSound('error');
            message.error(err?.data?.message || err?.message || 'Failed to record transaction');
        } finally {
            setProcessing(false);
        }
    };

    if (loadingDeps) {
        return (
            <MainLayout>
                <div className="flex items-center justify-center min-h-[70vh]">
                    <Spin size="large" tip="Loading scanner dependencies..." />
                </div>
            </MainLayout>
        );
    }

    const currentWarehouseName = warehouses.find(w => w.id === selectedWarehouse)?.name || 'Select Warehouse';

    const prodOptions = products.map(p => ({
        value: p.id,
        label: `${p.name} (${p.sku})`,
    }));

    const filteredLocations = locations.filter(l => l.zone?.warehouseId === selectedWarehouse || l.warehouseId === selectedWarehouse);

    return (
        <MainLayout>
            <div className="mx-auto pb-16 animate-in fade-in duration-200">
                
                {/* 1. LAYOUT TOGGLE SELECTOR */}
                <div className="flex justify-center mb-6">
                    <div className="bg-slate-100 p-1.5 rounded-2xl flex gap-1 shadow-inner border border-slate-200">
                        <button
                            onClick={() => {
                                setIsZebraMode(false);
                                localStorage.setItem('is_zebra_mode', 'false');
                                playSynthSound('beep');
                            }}
                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-300 ${!isZebraMode
                                ? 'bg-white text-indigo-600 shadow-sm scale-100'
                                : 'text-slate-500 hover:text-slate-800 bg-transparent'}`}
                        >
                            <DesktopOutlined />
                            PC Mode
                        </button>
                        <button
                            onClick={() => {
                                setIsZebraMode(true);
                                localStorage.setItem('is_zebra_mode', 'true');
                                playSynthSound('beep');
                            }}
                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-300 ${isZebraMode
                                ? 'bg-indigo-600 text-white shadow-md scale-100'
                                : 'text-slate-500 hover:text-slate-800 bg-transparent'}`}
                        >
                            <MobileOutlined />
                            Zebra Handheld
                        </button>
                    </div>
                </div>

                {isZebraMode ? (
                    /* ========================================================================= */
                    /*                       📱 ZEBRA HANDHELD VIEW WORKFLOW                     */
                    /* ========================================================================= */
                    <div className="max-w-[440px] mx-auto">
                        
                        {/* sticky top active warehouse bar */}
                        <div className="bg-slate-950 text-slate-100 p-4 rounded-3xl mb-4 border border-slate-800 shadow-md">
                            <div className="flex justify-between items-center">
                                <div className="flex items-center gap-2">
                                    <EnvironmentOutlined className="text-emerald-500 text-lg" />
                                    <div>
                                        <div className="text-[10px] text-slate-500 font-extrabold uppercase tracking-widest">Zebra Handheld active</div>
                                        <div className="font-extrabold text-xs text-slate-200 truncate max-w-[200px]">{currentWarehouseName}</div>
                                    </div>
                                </div>
                                <Select
                                    placeholder="Change Wh"
                                    value={selectedWarehouse}
                                    onChange={handleWarehouseChange}
                                    options={warehouses.map(w => ({ value: w.id, label: w.code || w.name }))}
                                    className="w-28 text-xs font-black dark-mode-select rounded-lg"
                                    dropdownStyle={{ background: '#090d16', color: '#fff' }}
                                />
                            </div>
                        </div>

                        {/* Barcode-First scanner input box */}
                        <Card className="rounded-3xl border-slate-800 bg-slate-900 text-white shadow-xl overflow-hidden mb-4" bodyStyle={{ padding: '16px' }}>
                            <form onSubmit={handleBarcodeSubmit} className="space-y-4">
                                <div className="flex justify-between items-center">
                                    <div className="flex items-center gap-1.5">
                                        <BarcodeOutlined className="text-indigo-400 text-lg" />
                                        <span className="text-[10px] text-indigo-300 font-black tracking-widest uppercase">Zebra Scanner input</span>
                                    </div>
                                    <Tag color="cyan" className="font-black text-[9px] border-none rounded-md m-0 px-2 py-0.5 animate-pulse">
                                        SCANNER ALWAYS LISTENING
                                    </Tag>
                                </div>

                                <div className="relative">
                                    <input
                                        ref={inputRef}
                                        type="text"
                                        value={barcodeInput}
                                        onChange={(e) => setBarcodeInput(e.target.value)}
                                        placeholder="Scan location, SKU or carton..."
                                        className="w-full h-14 bg-slate-950 border-2 border-indigo-900 rounded-2xl px-4 text-white text-base font-bold placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-all font-mono shadow-inner text-center"
                                        disabled={processing}
                                    />
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center">
                                        {processing ? <Spin size="small" /> : <CompassOutlined className="text-slate-500 text-lg animate-spin-slow" />}
                                    </div>
                                </div>

                                {/* Scanner workflow step checkups */}
                                <div className="grid grid-cols-2 gap-2 text-[10px] font-black tracking-wide uppercase pt-1.5 border-t border-slate-800">
                                    <div className={`flex items-center gap-1.5 p-2 rounded-xl border ${activeLocation ? 'bg-emerald-950/40 border-emerald-900 text-emerald-400' : 'bg-slate-950 border-slate-800 text-slate-500'}`}>
                                        {activeLocation ? <CheckCircleOutlined className="text-emerald-500" /> : <EnvironmentOutlined />}
                                        <span>1. Scan Location</span>
                                    </div>
                                    <div className={`flex items-center gap-1.5 p-2 rounded-xl border ${scannedProduct ? 'bg-emerald-950/40 border-emerald-900 text-emerald-400' : 'bg-slate-950 border-slate-800 text-slate-500'}`}>
                                        {scannedProduct ? <CheckCircleOutlined className="text-emerald-500" /> : <BarcodeOutlined />}
                                        <span>2. Scan product</span>
                                    </div>
                                </div>
                            </form>
                        </Card>

                        {/* Scanned Location Indicator */}
                        {activeLocation && (
                            <div className="bg-amber-950 border border-amber-900 rounded-2xl p-3 flex justify-between items-center text-amber-100 mb-4 shadow-sm">
                                <div className="flex items-center gap-2">
                                    <span className="text-base">📍</span>
                                    <div>
                                        <div className="text-[9px] text-amber-500 font-extrabold uppercase">Selected Bin Location</div>
                                        <div className="text-sm font-black text-amber-200">{activeLocation.name || activeLocation.code}</div>
                                    </div>
                                </div>
                                <Button 
                                    icon={<CloseOutlined className="text-xs" />} 
                                    onClick={() => { selectLocationById(null); playSynthSound('beep'); }}
                                    className="bg-transparent border-none text-amber-500 hover:text-amber-300 w-8 h-8 rounded-full flex items-center justify-center p-0"
                                />
                            </div>
                        )}

                        {/* Scanned Product Information & Confirmed Actions */}
                        {scannedProduct ? (
                            <Card 
                                className="rounded-3xl border-indigo-900 bg-white text-slate-900 shadow-xl overflow-hidden mb-4"
                                bodyStyle={{ padding: '16px' }}
                            >
                                <div className="space-y-4">
                                    <div className="flex justify-between items-start gap-2">
                                        <div className="space-y-0.5">
                                            <div className="text-[9px] text-indigo-600 font-black tracking-widest uppercase">Loaded item</div>
                                            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 m-0 leading-tight">
                                                {scannedProduct.name}
                                            </h2>
                                        </div>
                                        <Tag color="indigo" className="font-mono font-bold text-xs px-2 py-0.5 border-none rounded m-0">
                                            {scannedProduct.sku}
                                        </Tag>
                                    </div>

                                    {/* Expiry Date & Batch numbers */}
                                    {(() => {
                                        const p = scannedProduct;
                                        const needsBatch = isTruthyYes(p.requireBatchTracking);
                                        const needsExpiry = isTruthyYes(p.isPerishable) || isTruthyYes(p.perishable);
                                        
                                        return (needsBatch || needsExpiry) ? (
                                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                                                <div className="text-[10px] text-slate-500 font-extrabold uppercase tracking-wide">Allocated Lot Details</div>
                                                {needsBatch && (
                                                    <div className="flex items-center gap-3">
                                                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Batch No *</label>
                                                        <input
                                                            type="text"
                                                            value={batchNumber}
                                                            onChange={(e) => setBatchNumber(e.target.value)}
                                                            placeholder="Enter Batch"
                                                            className="flex-1 h-9 bg-white border border-slate-300 rounded-xl px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                                                        />
                                                    </div>
                                                )}
                                                {needsExpiry && (
                                                    <div className="flex items-center gap-3">
                                                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Expiry Date *</label>
                                                        <DatePicker
                                                            value={bestBeforeDate}
                                                            onChange={setBestBeforeDate}
                                                            format="DD/MM/YYYY"
                                                            placeholder="Set Expiry"
                                                            className="flex-1 h-9 rounded-xl text-xs font-bold border-slate-300"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        ) : null;
                                    })()}

                                    {/* Stock levels inside location */}
                                    {selectedProduct && selectedWarehouse && (
                                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between text-xs">
                                            <span className="text-slate-500 font-semibold">Active Bin Stock:</span>
                                            {loadingStock ? <Spin size="small" /> : (
                                                <div className="flex items-center gap-2">
                                                    <span className="font-black text-slate-800 text-sm">{currentStock ?? 0} units</span>
                                                    <StockBadge qty={currentStock} />
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Large quantity selectors */}
                                    <div className="space-y-2 pt-2 border-t border-slate-100">
                                        <div className="text-[10px] text-slate-500 font-extrabold uppercase tracking-wide text-center">Adjust quantity</div>
                                        <div className="flex items-center justify-between gap-4 max-w-[280px] mx-auto">
                                            <Button 
                                                icon={<MinusOutlined className="text-lg" />} 
                                                disabled={qty <= 1}
                                                onClick={() => { setQty(prev => Math.max(1, prev - 1)); playSynthSound('beep'); }}
                                                className="h-12 w-12 flex items-center justify-center rounded-2xl bg-slate-100 border-slate-200 text-slate-800 font-black"
                                            />
                                            <InputNumber
                                                min={1}
                                                value={qty}
                                                onChange={(v) => setQty(v || 1)}
                                                className="flex-1 rounded-xl text-center font-black text-lg border-slate-300 h-12 flex items-center"
                                                controls={false}
                                            />
                                            <Button 
                                                icon={<PlusOutlined className="text-lg" />} 
                                                onClick={() => { setQty(prev => prev + 1); playSynthSound('beep'); }}
                                                className="h-12 w-12 flex items-center justify-center rounded-2xl bg-indigo-50 border-indigo-200 text-indigo-600 font-black"
                                            />
                                        </div>
                                        
                                        <div className="grid grid-cols-4 gap-2 pt-2">
                                            {['+1', '+5', '+10', '+20'].map((label) => {
                                                const value = parseInt(label.replace('+', ''));
                                                return (
                                                    <button 
                                                        key={label}
                                                        onClick={() => { setQty(prev => prev + value); playSynthSound('beep'); }}
                                                        className="h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-xs text-slate-700 active:scale-95 transition-all"
                                                    >
                                                        {label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Action bookings */}
                                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                                        <button
                                            onClick={() => handleConfirmBooking('IN')}
                                            disabled={processing}
                                            className="flex flex-col items-center justify-center gap-1 py-3.5 px-3 rounded-2xl text-white font-bold bg-emerald-600 hover:bg-emerald-700 active:scale-95 shadow-md shadow-emerald-100 disabled:opacity-50 transition-all"
                                        >
                                            <ArrowUpOutlined className="text-base" />
                                            <span className="text-xs uppercase">Book Stock In</span>
                                        </button>
                                        <button
                                            onClick={() => handleConfirmBooking('OUT')}
                                            disabled={processing}
                                            className="flex flex-col items-center justify-center gap-1 py-3.5 px-3 rounded-2xl text-white font-bold bg-rose-600 hover:bg-rose-700 active:scale-95 shadow-md shadow-rose-100 disabled:opacity-50 transition-all"
                                        >
                                            <ArrowDownOutlined className="text-base" />
                                            <span className="text-xs uppercase">Book Stock Out</span>
                                        </button>
                                    </div>

                                    {/* Reset details */}
                                    <Button 
                                        type="dashed"
                                        danger 
                                        icon={<CloseOutlined />}
                                        onClick={() => { selectProductById(null); playSynthSound('beep'); }}
                                        className="w-full rounded-2xl h-10 font-bold mt-1"
                                    >
                                        Cancel Current Product
                                    </Button>
                                </div>
                            </Card>
                        ) : (
                            <Card className="rounded-3xl border-slate-800 bg-slate-950 text-slate-500 text-center py-10 shadow-inner">
                                <BarcodeOutlined className="text-4xl text-slate-700 mb-2 animate-pulse-slow" />
                                <h3 className="font-extrabold text-slate-400 text-sm leading-snug">Waiting for Scanned Item</h3>
                                <p className="text-xs text-slate-600 max-w-[260px] mx-auto mt-1 leading-normal">
                                    Scan a Bin Location barcode to select bin context, then scan a Product barcode to load booking panel.
                                </p>
                            </Card>
                        )}

                        {/* Recent session history logs list */}
                        {history.length > 0 && (
                            <Card 
                                className="rounded-3xl border-slate-200 bg-white text-slate-800 shadow-lg mt-4"
                                title={<span className="font-black text-xs text-slate-800 uppercase tracking-widest">Session Scan Log</span>}
                                extra={
                                    <Button 
                                        type="text" 
                                        size="small" 
                                        danger
                                        icon={<DeleteOutlined />} 
                                        onClick={() => { setHistory([]); playSynthSound('beep'); }}
                                        className="font-bold text-xs"
                                    >
                                        Clear
                                    </Button>
                                }
                                bodyStyle={{ padding: '0px' }}
                            >
                                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                                    {history.map((h) => (
                                        <div key={h.id} className="p-3 flex justify-between items-center text-xs">
                                            <div className="min-w-0">
                                                <div className="font-black text-slate-800 truncate max-w-[200px]">{h.product}</div>
                                                <div className="text-[10px] text-slate-400 font-mono">
                                                    {h.sku} · Loc: <span className="font-bold text-slate-600">{h.location}</span>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <Tag color={h.action === 'IN' ? 'green' : 'red'} className="font-black text-[9px] px-1.5 py-0.5 border-none rounded-md m-0">
                                                    {h.action === 'IN' ? `+${h.qty} IN` : `-${h.qty} OUT`}
                                                </Tag>
                                                <div className="text-[9px] text-slate-400 font-medium mt-0.5">{h.time}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}

                    </div>
                ) : (
                    /* ========================================================================= */
                    /*                         🖥️ PC VIEWDASHBOARD LAYOUT                        */
                    /* ========================================================================= */
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-6xl mx-auto">
                        
                        {/* LEFT COLUMN: Booking Form details */}
                        <div className="lg:col-span-7 space-y-6">
                            <Card 
                                className="rounded-3xl shadow-md border-slate-100 overflow-hidden bg-white"
                                title={<div className="font-extrabold text-slate-800 text-base">🖥️ PC Quick Scan Form</div>}
                                bodyStyle={{ padding: '24px' }}
                            >
                                <div className="space-y-5">
                                    
                                    {/* Warehouse dropdown selector */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1.5">🏭 Select Warehouse</label>
                                        <Select
                                            placeholder="Choose Warehouse..."
                                            value={selectedWarehouse}
                                            onChange={handleWarehouseChange}
                                            options={warehouses.map(w => ({ value: w.id, label: w.name }))}
                                            className="w-full h-11"
                                            size="large"
                                        />
                                    </div>

                                    {/* Location dropdown selector */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1.5">📍 Location Bin</label>
                                        <Select
                                            showSearch
                                            optionFilterProp="label"
                                            placeholder={selectedWarehouse ? "Select Location..." : "Select Warehouse First"}
                                            value={selectedLocation}
                                            onChange={selectLocationById}
                                            options={filteredLocations.map(l => ({ value: l.id, label: l.name || l.code }))}
                                            disabled={!selectedWarehouse}
                                            className="w-full h-11"
                                            size="large"
                                        />
                                    </div>

                                    {/* Product autocomplete selector */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1.5">📦 Select Product SKU</label>
                                        <Select
                                            showSearch
                                            optionFilterProp="label"
                                            placeholder="Search product name or SKU..."
                                            value={selectedProduct}
                                            onChange={selectProductById}
                                            options={prodOptions}
                                            className="w-full h-11"
                                            size="large"
                                        />
                                    </div>

                                    {/* Stock levels indicators */}
                                    {selectedProduct && selectedWarehouse && (
                                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                                            <span className="text-slate-500 font-semibold">Current Stock Level:</span>
                                            {loadingStock ? <Spin size="small" /> : (
                                                <div className="flex items-center gap-2">
                                                    <span className="font-black text-slate-800 text-sm">{currentStock ?? 0} units</span>
                                                    <StockBadge qty={currentStock} />
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* LOT details if required */}
                                    {(() => {
                                        const p = scannedProduct;
                                        if (!p) return null;
                                        const needsBatch = isTruthyYes(p.requireBatchTracking);
                                        const needsExpiry = isTruthyYes(p.isPerishable) || isTruthyYes(p.perishable);
                                        
                                        return (needsBatch || needsExpiry) ? (
                                            <div className="p-3 bg-indigo-50/40 border border-indigo-100 rounded-2xl space-y-3">
                                                <div className="text-[10px] text-indigo-800 font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                                                    <InfoCircleOutlined className="text-indigo-500" /> Allocated Lot details Required
                                                </div>
                                                {needsBatch && (
                                                    <div className="flex items-center gap-3">
                                                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Batch No *</label>
                                                        <input
                                                            type="text"
                                                            value={batchNumber}
                                                            onChange={(e) => setBatchNumber(e.target.value)}
                                                            placeholder="Enter Batch Number"
                                                            className="flex-1 h-9 bg-white border border-slate-300 rounded-xl px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                                                        />
                                                    </div>
                                                )}
                                                {needsExpiry && (
                                                    <div className="flex items-center gap-3">
                                                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest w-24 shrink-0">Expiry Date *</label>
                                                        <DatePicker
                                                            value={bestBeforeDate}
                                                            onChange={setBestBeforeDate}
                                                            format="DD/MM/YYYY"
                                                            placeholder="Set Expiry Date"
                                                            className="flex-1 h-9 rounded-xl text-xs font-bold border-slate-300"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        ) : null;
                                    })()}

                                    {/* Action toggles (Stock in vs out) */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">Select Action</label>
                                        <div className="grid grid-cols-2 gap-3">
                                            <button
                                                onClick={() => setAction('IN')}
                                                className={`flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border-2 ${action === 'IN'
                                                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
                                                    : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}
                                            >
                                                <ArrowUpOutlined />
                                                Stock In
                                            </button>
                                            <button
                                                onClick={() => setAction('OUT')}
                                                className={`flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border-2 ${action === 'OUT'
                                                    ? 'bg-rose-600 border-rose-600 text-white shadow-md'
                                                    : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}
                                            >
                                                <ArrowDownOutlined />
                                                Stock Out
                                            </button>
                                        </div>
                                    </div>

                                    {/* Quantity inputs and quick touch controls */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Enter Quantity</label>
                                        <div className="flex gap-3">
                                            <InputNumber
                                                min={1}
                                                value={qty}
                                                onChange={(v) => setQty(v || 1)}
                                                className="w-32 rounded-xl text-center font-bold text-sm h-11 flex items-center border-slate-300"
                                                size="large"
                                            />
                                            <div className="flex-1 grid grid-cols-4 gap-2">
                                                {['+1', '+5', '+10', '+20'].map((label) => {
                                                    const value = parseInt(label.replace('+', ''));
                                                    return (
                                                        <button 
                                                            key={label}
                                                            onClick={() => { setQty(prev => prev + value); playSynthSound('beep'); }}
                                                            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-xs text-slate-700 active:scale-95 transition-all"
                                                        >
                                                            {label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Big confirm book button */}
                                    <button
                                        onClick={() => handleConfirmBooking()}
                                        disabled={processing || !selectedProduct || !selectedWarehouse || !selectedLocation}
                                        className={`w-full py-4 rounded-xl text-white text-sm font-black uppercase tracking-widest transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${action === 'IN'
                                            ? 'bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800'
                                            : 'bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-700 hover:to-rose-800'}`}
                                    >
                                        {processing
                                            ? '⏳ Processing Booking...'
                                            : action === 'IN'
                                                ? `Book Stock In (+${qty})`
                                                : `Book Stock Out (-${qty})`
                                        }
                                    </button>

                                </div>
                            </Card>
                        </div>

                        {/* RIGHT COLUMN: GRNs list & scan log */}
                        <div className="lg:col-span-5 space-y-6">
                            
                            {/* Inbound ASNs info card */}
                            <Card
                                className="rounded-3xl shadow-sm border-slate-100 bg-slate-50/40"
                                title={<span className="font-bold text-slate-800 text-xs uppercase tracking-wider">🚚 Inbound — open ASNs / GRNs</span>}
                                extra={
                                    <Button type="link" size="small" icon={<ReloadOutlined />} loading={loadingAsn} onClick={fetchAsn}>
                                        Refresh
                                    </Button>
                                }
                            >
                                {loadingAsn && !asnList.length ? (
                                    <div className="py-6 text-center">
                                        <Spin />
                                    </div>
                                ) : asnList.length === 0 ? (
                                    <p className="text-xs text-slate-500 py-2">No pending inbound. Approve a PO to create an ASN, then receive in Goods Receiving.</p>
                                ) : (
                                    <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto bg-white rounded-2xl px-3 border border-slate-200">
                                        {asnList.map((a) => (
                                            <li key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                                <div>
                                                    <span className="font-mono font-semibold text-slate-800">{a.grNumber}</span>
                                                    <span className="text-slate-400 mx-2">·</span>
                                                    <span>{a.poNumber}</span>
                                                    <div className="text-[10px] text-slate-400">{a.supplier}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Tag color="orange" className="text-[9px] font-black border-none rounded">{(a.status || '').replace('_', ' ')}</Tag>
                                                    <Link to="/goods-receiving" className="text-indigo-600 font-black text-[10px] hover:underline whitespace-nowrap">
                                                        Receive →
                                                    </Link>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Card>

                            {/* Session Logs summary logs card */}
                            {history.length > 0 ? (
                                <Card
                                    className="rounded-3xl shadow-sm border-slate-100"
                                    title={<span className="font-bold text-slate-800 text-xs uppercase tracking-wider">📋 Session Scan Log</span>}
                                    extra={
                                        <Button 
                                            type="text" 
                                            size="small" 
                                            danger
                                            icon={<DeleteOutlined />} 
                                            onClick={() => setHistory([])}
                                            className="font-bold text-xs"
                                        >
                                            Clear
                                        </Button>
                                    }
                                    bodyStyle={{ padding: '0px' }}
                                >
                                    <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                                        {history.map((entry) => (
                                            <div key={entry.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 font-black text-xs ${entry.action === 'IN'
                                                    ? 'bg-emerald-50 text-emerald-600'
                                                    : 'bg-rose-50 text-rose-600'
                                                }`}>
                                                    {entry.action === 'IN' ? '+' : '-'}{entry.qty}
                                                </div>

                                                <div className="flex-1 min-w-0">
                                                    <div className="font-semibold text-slate-800 text-xs truncate">{entry.product}</div>
                                                    <div className="text-[10px] text-slate-400">{entry.sku} · Loc: <span className="font-bold text-slate-600">{entry.location}</span></div>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <Tag
                                                        color={entry.action === 'IN' ? 'green' : 'red'}
                                                        className="text-[9px] font-black border-none rounded"
                                                    >
                                                        {entry.action === 'IN' ? '▲ IN' : '▼ OUT'}
                                                    </Tag>
                                                    <div className="text-[9px] text-slate-400 mt-0.5">{entry.time}</div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex justify-between text-xs rounded-b-3xl">
                                        <span className="text-slate-500">{history.length} scans this session</span>
                                    </div>
                                </Card>
                            ) : (
                                <Card className="rounded-3xl border-slate-200 bg-slate-50/20 text-slate-400 text-center py-8 shadow-inner">
                                    <QrcodeOutlined className="text-3xl text-slate-300 mb-1" />
                                    <p className="text-xs m-0">No bookings recorded in this session yet.</p>
                                </Card>
                            )}

                        </div>

                    </div>
                )}

            </div>
        </MainLayout>
    );
}
