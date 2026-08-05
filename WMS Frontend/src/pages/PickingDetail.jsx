import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Table, Tag, Progress, message, InputNumber, Space, Input } from 'antd';
import { ArrowLeftOutlined, PlayCircleOutlined, CheckCircleOutlined, ReloadOutlined, PlusOutlined, MinusOutlined, BarcodeOutlined } from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { MainLayout } from '../components/layout/MainLayout';
import { apiRequest } from '../api/client';
import { formatCustomerName, formatQuantity } from '../utils';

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
            osc.frequency.setValueAtTime(900, ctx.currentTime); // High pitch chirp
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
            osc.start();
            osc.stop(ctx.currentTime + 0.12);
        } else if (type === 'error') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(140, ctx.currentTime); // Low buzz
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
            osc.start();
            osc.stop(ctx.currentTime + 0.3);
        } else if (type === 'tada') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            osc.start();

            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
            gain2.gain.setValueAtTime(0.08, ctx.currentTime + 0.1);
            osc2.start();

            osc.stop(ctx.currentTime + 0.4);
            osc2.stop(ctx.currentTime + 0.4);
        }
    } catch (e) {
        console.warn('Web Audio synthesis failed:', e);
    }
};

export default function PickingDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [pickList, setPickList] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

    // Track responsive resizing
    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth < 768);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const fetchDetail = useCallback(async () => {
        if (!token || !id) return;
        try {
            setLoading(true);
            const data = await apiRequest(`/api/picking/${id}`, { method: 'GET' }, token);
            setPickList(data?.data ?? data);
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Pick list not found');
            setPickList(null);
        } finally {
            setLoading(false);
        }
    }, [token, id]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    const handleStart = async () => {
        try {
            setSubmitting(true);
            await apiRequest(`/api/picking/${id}/start`, { method: 'POST' }, token);
            message.success('Picking started');
            playSynthSound('beep');
            fetchDetail();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to start');
        } finally {
            setSubmitting(false);
        }
    };

    const handleComplete = async () => {
        try {
            setSubmitting(true);
            await apiRequest(`/api/picking/${id}/complete`, { method: 'POST' }, token);
            message.success('Picking completed – order moved to packing');
            playSynthSound('tada');
            fetchDetail();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to complete');
        } finally {
            setSubmitting(false);
        }
    };

    const handleQtyChange = async (itemId, qty) => {
        try {
            await apiRequest(`/api/picking/${id}/items/${itemId}`, {
                method: 'PUT',
                body: JSON.stringify({ quantityPicked: qty }),
                headers: { 'Content-Type': 'application/json' },
            }, token);
            fetchDetail();
        } catch (err) {
            message.error('Failed to update quantity');
        }
    };

    const items = pickList?.PickListItems || pickList?.pickItems || [];
    const totalReq = items.reduce((s, i) => s + Number(i.quantityRequired || 0), 0);
    const totalPicked = items.reduce((s, i) => s + Number(i.quantityPicked || 0), 0);
    const percent = totalReq ? Math.round((totalPicked / totalReq) * 100) : 0;
    const status = (pickList?.status || '').toLowerCase();
    const isPending = status === 'pending' || status === 'not_started' || status === 'assigned';
    const isInProgress = status === 'in_progress' || status === 'partially_picked' || status === 'picking_in_progress';
    const isCompleted = status === 'completed' || status === 'picked';
    const orderNumber = pickList?.SalesOrder?.orderNumber || pickList?.salesOrderId || '—';
    const customerName = formatCustomerName(pickList?.SalesOrder);

    // Zebra global keypress scanner listener
    useEffect(() => {
        if (!id || !isInProgress) return;
        let buffer = '';
        let lastKeyTime = Date.now();

        const handleGlobalScan = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
                return;
            }

            const currentTime = Date.now();
            if (currentTime - lastKeyTime > 100) {
                buffer = '';
            }
            lastKeyTime = currentTime;

            if (e.key === 'Enter') {
                if (buffer.length > 0) {
                    const scannedCode = buffer.trim().toUpperCase();
                    buffer = '';

                    const matchedItem = items.find(i => {
                        const skuVal = (i.Product?.sku || i.product?.sku || '').toUpperCase();
                        const barcodeVal = (i.Product?.barcode || i.product?.barcode || '').toUpperCase();
                        
                        let altSkus = [];
                        try {
                            altSkus = typeof i.Product?.alternativeSkus === 'string'
                                ? JSON.parse(i.Product.alternativeSkus)
                                : (Array.isArray(i.Product?.alternativeSkus) ? i.Product.alternativeSkus : []);
                        } catch (_) {
                            altSkus = [];
                        }

                        return skuVal === scannedCode || barcodeVal === scannedCode || altSkus.some(a => String(a).toUpperCase() === scannedCode);
                    });

                    if (matchedItem) {
                        const current = matchedItem.quantityPicked || 0;
                        const required = matchedItem.quantityRequired || 0;
                        if (current >= required) {
                            message.warning(`${matchedItem.Product?.sku} is already fully picked`);
                            playSynthSound('error');
                        } else {
                            handleQtyChange(matchedItem.id, current + 1);
                            message.success(`Picked: ${matchedItem.Product?.sku} (+1)`);
                            playSynthSound('beep');
                        }
                    } else {
                        message.error(`Unknown barcode: ${scannedCode}`);
                        playSynthSound('error');
                    }
                }
            } else if (e.key.length === 1) {
                buffer += e.key;
            }
        };

        window.addEventListener('keydown', handleGlobalScan);
        return () => window.removeEventListener('keydown', handleGlobalScan);
    }, [id, isInProgress, items]);

    if (loading && !pickList) {
        return (
            <MainLayout>
                <div className="p-8 text-center text-gray-500 font-semibold">Loading Pick List details...</div>
            </MainLayout>
        );
    }

    if (!pickList) {
        return (
            <MainLayout>
                <div className="p-8">
                    <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/picking')}>Back to Picking</Button>
                    <p className="mt-4 text-gray-500">Pick list not found.</p>
                </div>
            </MainLayout>
        );
    }

    // DESKTOP TABLE COLUMNS
    const columns = [
        { title: 'Product Name', key: 'product', render: (_, r) => r.Product?.name || '—' },
        { title: 'SKU', key: 'sku', render: (_, r) => <span className="font-mono font-bold bg-slate-100 px-2 py-1 rounded text-slate-700 text-xs">{r.Product?.sku || '—'}</span> },
        { 
            title: 'Warehouse', 
            key: 'warehouse', 
            render: (_, r) => (
                r.Warehouse?.name ? (
                    <Tag color="blue" className="font-black text-xs px-2.5 py-0.5 border-none rounded-md">🏢 {r.Warehouse.name}</Tag>
                ) : <span className="text-slate-400 text-xs">—</span>
            ) 
        },
        { 
            title: 'Location', 
            key: 'loc', 
            render: (_, r) => (
                r.Location?.name ? (
                    <Tag color="warning" className="font-black text-xs px-2.5 py-0.5 border-none rounded-md">📍 {r.Location.name}</Tag>
                ) : <span className="text-slate-400 text-xs">—</span>
            ) 
        },
        { 
            title: 'Bin', 
            key: 'bin', 
            render: (_, r) => (
                r.Location?.bin ? (
                    <Tag color="purple" className="font-black text-xs px-2.5 py-0.5 border-none rounded-md">📦 {r.Location.bin}</Tag>
                ) : <span className="text-slate-400 text-xs">—</span>
            ) 
        },
        { 
            title: 'BBD / Batch', 
            key: 'bbd', 
            render: (_, r) => (
                (r.bestBeforeDate || r.batchNumber) ? (
                    <Space direction="vertical" size={2}>
                        {r.batchNumber && <Tag color="blue" className="font-black text-xs px-2.5 py-0.5 border-none rounded-md">🏷️ {r.batchNumber}</Tag>}
                        {r.bestBeforeDate && <Tag color="cyan" className="font-black text-xs px-2.5 py-0.5 border-none rounded-md">📅 {getSpecifics(r)}</Tag>}
                    </Space>
                ) : <span className="text-slate-400 text-xs">—</span>
            )
        },
        { title: 'Required', dataIndex: 'quantityRequired', key: 'req', width: 100, render: (v) => <span className="font-black">{formatQuantity(v)}</span> },
        {
            title: 'Picked',
            key: 'picked',
            width: 140,
            render: (_, r) => (
                isInProgress ? (
                    <InputNumber
                        min={0}
                        max={r.quantityRequired || 999}
                        value={r.quantityPicked ?? 0}
                        onChange={(v) => handleQtyChange(r.id, v ?? 0)}
                        size="middle"
                        className="w-24 rounded-lg font-bold"
                    />
                ) : (
                    <span className="font-bold text-slate-800">{formatQuantity(r.quantityPicked ?? 0)}</span>
                )
            ),
        },
    ];

    const getSpecifics = (item) => {
        if (!item.bestBeforeDate) return '';
        const bbd = String(item.bestBeforeDate).trim();
        
        if (bbd.toLowerCase().startsWith('bb:')) {
            return bbd;
        }
        const match = bbd.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) {
            return `BB:${match[3]}/${match[2]}/${match[1]}`;
        }
        return `BB:${bbd}`;
    };

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-300 pb-16">
                
                {/* Header Section */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <Space size="middle">
                        <Button 
                            icon={<ArrowLeftOutlined />} 
                            onClick={() => navigate('/picking')}
                            className="rounded-xl h-10 w-10 flex items-center justify-center hover:text-indigo-600 hover:border-indigo-600"
                        />
                        <div>
                            <h1 className="text-xl sm:text-2xl font-black text-slate-900 m-0">Pick List PL-{id}</h1>
                            <p className="text-gray-500 text-xs sm:text-sm m-0">Order {orderNumber} · {customerName}</p>
                        </div>
                    </Space>
                    <Space size="small" className="w-full sm:w-auto justify-end">
                        <Button icon={<ReloadOutlined />} onClick={fetchDetail} className="rounded-xl h-10">Refresh</Button>
                        {isPending && (
                            <Button type="primary" icon={<PlayCircleOutlined />} loading={submitting} onClick={handleStart} className="bg-indigo-600 border-indigo-600 rounded-xl h-10 font-bold">
                                Start Picking
                            </Button>
                        )}
                        {isInProgress && (
                            <Button type="primary" icon={<CheckCircleOutlined />} loading={submitting} onClick={handleComplete} className="bg-emerald-600 border-emerald-600 rounded-xl h-10 font-bold hover:bg-emerald-700">
                                Complete Picking
                            </Button>
                        )}
                    </Space>
                </div>

                {/* Status Queue Indicator */}
                <Card className="rounded-2xl shadow-sm border-slate-100 overflow-hidden" bodyStyle={{ padding: '16px' }}>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <Tag color={isCompleted ? 'green' : isInProgress ? 'blue' : 'orange'} className="text-xs font-black px-3 py-1 rounded-md border-none uppercase m-0">
                                {pickList.status || 'PENDING'}
                            </Tag>
                            <span className="text-slate-700 font-bold text-sm">{formatQuantity(totalPicked)} / {formatQuantity(totalReq)} units picked</span>
                        </div>
                        <Progress percent={percent} strokeColor="#6366f1" className="w-full sm:w-64 m-0" size="small" />
                    </div>
                </Card>

                {/* Scan Helper Banner for Zebra */}
                {isInProgress && (
                    <div className="bg-indigo-950 text-indigo-200 px-4 py-3 rounded-2xl flex items-center gap-3 border border-indigo-850 shadow-sm animate-pulse-slow">
                        <BarcodeOutlined className="text-indigo-400 text-xl" />
                        <span className="text-xs font-semibold">
                            Zebra Handheld Ready: Simply scan item barcodes to pick (no input box selection needed).
                        </span>
                    </div>
                )}

                {/* MOBILE CARD LAYOUT (Zebra Handheld Optimized) */}
                {isMobile ? (
                    <div className="space-y-4">
                        {items.map((item, idx) => {
                            const isFullyPicked = item.quantityPicked >= item.quantityRequired;
                            
                            return (
                                <Card 
                                    key={item.id || idx}
                                    className={`rounded-2xl border transition-all duration-300 ${isFullyPicked ? 'bg-emerald-50/50 border-emerald-500/40 shadow-inner' : 'bg-white border-slate-100'}`}
                                    bodyStyle={{ padding: '16px' }}
                                >
                                    <div className="space-y-3">
                                        <div className="flex justify-between items-start gap-2">
                                            <div className="font-extrabold text-slate-800 text-sm leading-snug">{item.Product?.name || '—'}</div>
                                            <span className="font-mono text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{item.Product?.sku}</span>
                                        </div>

                                        {/* Locations, Warehouse, Bin, Batch details (Crucial picking details) */}
                                        <div className="flex flex-wrap items-center gap-2">
                                            {item.Warehouse?.name && (
                                                <Tag color="blue" className="font-black border-none text-[10px] px-2 py-0.5 rounded-md m-0">
                                                    🏢 Wh: {item.Warehouse.name}
                                                </Tag>
                                            )}
                                            {item.Location?.name && (
                                                <Tag color="warning" className="font-black border-none text-[10px] px-2 py-0.5 rounded-md m-0">
                                                    📍 Loc: {item.Location.name}
                                                </Tag>
                                            )}
                                            {item.Location?.bin && (
                                                <Tag color="purple" className="font-black border-none text-[10px] px-2 py-0.5 rounded-md m-0">
                                                    📦 Bin: {item.Location.bin}
                                                </Tag>
                                            )}
                                            {item.batchNumber && (
                                                <Tag color="geekblue" className="font-black border-none text-[10px] px-2 py-0.5 rounded-md m-0">
                                                    🏷️ Batch: {item.batchNumber}
                                                </Tag>
                                            )}
                                            {item.bestBeforeDate && (
                                                <Tag color="cyan" className="font-black border-none text-[10px] px-2 py-0.5 rounded-md m-0">
                                                    📅 Expiry: {getSpecifics(item)}
                                                </Tag>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                                            <div className="text-xs text-slate-500 font-bold uppercase">
                                                Required: <span className="text-slate-800 text-sm font-black">{formatQuantity(item.quantityRequired)}</span>
                                            </div>

                                            {/* Big, thumb-friendly incremental inputs for Zebra screens */}
                                            {isInProgress ? (
                                                <div className="flex items-center gap-3">
                                                    <Button 
                                                        icon={<MinusOutlined />} 
                                                        disabled={(item.quantityPicked || 0) <= 0}
                                                        onClick={() => handleQtyChange(item.id, (item.quantityPicked || 0) - 1)}
                                                        className="h-10 w-10 flex items-center justify-center rounded-xl bg-slate-50 border-slate-200"
                                                    />
                                                    <span className="font-mono font-black text-base w-8 text-center text-slate-800">
                                                        {item.quantityPicked ?? 0}
                                                    </span>
                                                    <Button 
                                                        icon={<PlusOutlined />} 
                                                        disabled={(item.quantityPicked || 0) >= item.quantityRequired}
                                                        onClick={() => handleQtyChange(item.id, (item.quantityPicked || 0) + 1)}
                                                        className="h-10 w-10 flex items-center justify-center rounded-xl bg-indigo-50 border-indigo-200 text-indigo-600 font-black"
                                                    />
                                                </div>
                                            ) : (
                                                <div className="text-right">
                                                    <div className="text-xs text-slate-400 font-bold">PICKED</div>
                                                    <div className="font-black text-slate-800 text-sm">{formatQuantity(item.quantityPicked ?? 0)}</div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </Card>
                            );
                        })}
                        {items.length === 0 && (
                            <div className="text-center py-8 text-slate-400 bg-white rounded-2xl border border-slate-100">No items to pick.</div>
                        )}
                    </div>
                ) : (
                    /* DESKTOP TABLE VIEW */
                    <Card className="rounded-2xl shadow-sm border-slate-100 overflow-hidden" bodyStyle={{ padding: '0px' }}>
                        <Table 
                            columns={columns} 
                            dataSource={items} 
                            rowKey="id" 
                            pagination={false} 
                            size="middle"
                            className="px-4"
                        />
                    </Card>
                )}
            </div>
        </MainLayout>
    );
}
