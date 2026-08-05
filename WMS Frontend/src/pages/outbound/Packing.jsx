import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Card, Modal, Form, message, Tabs, Space, Tooltip, Progress, InputNumber } from 'antd';
import { SearchOutlined, EyeOutlined, EditOutlined, DeleteOutlined, RocketOutlined, ReloadOutlined, PrinterOutlined, ArrowLeftOutlined, CheckCircleOutlined, BarcodeOutlined, LoadingOutlined, CheckOutlined, CloseOutlined, InboxOutlined, EnvironmentOutlined, InfoCircleOutlined, MailOutlined, PhoneOutlined } from '@ant-design/icons';
import PackingSlipPrint from '../../components/PackingSlipPrint';
import { useNavigate, Link, useParams } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { formatCustomerName } from '../../utils';

const { Search } = Input;

// Plays lightweight synthesizer tones using Web Audio API (no external asset dependencies)
const playSynthSound = (type) => {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'beep') {
            // High frequency confirm chirp
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
            osc.start();
            osc.stop(ctx.currentTime + 0.1);
        } else if (type === 'error') {
            // Low sawtooth buzzer
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(130, ctx.currentTime); // Low buzz
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.start();
            osc.stop(ctx.currentTime + 0.35);
        } else if (type === 'tada') {
            // Success chord (three quick notes rising)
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

            const osc3 = ctx.createOscillator();
            const gain3 = ctx.createGain();
            osc3.connect(gain3);
            gain3.connect(ctx.destination);
            osc3.type = 'sine';
            osc3.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
            gain3.gain.setValueAtTime(0.08, ctx.currentTime + 0.2);
            osc3.start();

            osc.stop(ctx.currentTime + 0.45);
            osc2.stop(ctx.currentTime + 0.45);
            osc3.stop(ctx.currentTime + 0.45);
        }
    } catch (e) {
        console.warn('Web Audio synthesis failed:', e);
    }
};

// Generates premium geometric visual identicons for products based on their SKU/Name
const renderProductIdenticon = (sku, name) => {
    const hash = String(sku || name).split('').reduce((acc, char) => char.charCodeAt(0) + (acc << 5) - acc, 0);
    const hue = Math.abs(hash % 360);
    const color1 = `hsl(${hue}, 70%, 55%)`;
    const color2 = `hsl(${(hue + 60) % 360}, 80%, 40%)`;

    return (
        <div className="w-14 h-14 rounded-xl flex items-center justify-center overflow-hidden shadow-inner relative flex-shrink-0" style={{ background: `linear-gradient(135deg, ${color1}, ${color2})` }}>
            <svg className="w-full h-full opacity-25 absolute inset-0" viewBox="0 0 100 100">
                <polygon points="50,15 90,85 10,85" fill="#fff" />
                <circle cx="50" cy="50" r="25" fill="#fff" />
                <rect x="25" y="25" width="50" height="50" transform="rotate(45 50 50)" fill="#fff" />
            </svg>
            <span className="text-white font-extrabold text-sm relative z-10 uppercase select-none">
                {String(sku || name || 'PR').slice(0, 2)}
            </span>
        </div>
    );
};

export default function Packing() {
    const navigate = useNavigate();
    const { id } = useParams(); // Selected packing task ID
    const { token, user } = useAuthStore();
    const isPacker = (user?.role || '').toLowerCase() === 'packer';
    const [loading, setLoading] = useState(false);
    const [printOrder, setPrintOrder] = useState(null);

    // REST of state for list page
    const [packingTasks, setPackingTasks] = useState([]);
    const [activeTab, setActiveTab] = useState('NOT_STARTED');
    const [searchText, setSearchText] = useState('');

    const [assignForm] = Form.useForm();
    const [packers, setPackers] = useState([]);
    const [assignModalOpen, setAssignModalOpen] = useState(false);
    const [selectedTask, setSelectedTask] = useState(null);

    // WORKSPACE MODE STATE
    const [workspaceTask, setWorkspaceTask] = useState(null);
    const [workspaceItems, setWorkspaceItems] = useState([]);
    const [workspaceLog, setWorkspaceLog] = useState([]);
    const [currentStep, setCurrentStep] = useState('scanning'); // 'scanning', 'printer', 'printing', 'success'
    const [selectedPrinter, setSelectedPrinter] = useState('');
    const [parcelsCount, setParcelsCount] = useState(1);
    const [wrongScanFlash, setWrongScanFlash] = useState(false);
    const terminalEndRef = useRef(null);

    const handlePrintPackingSlip = async (order) => {
        if (!order || !order.id) return;
        setLoading(true);
        try {
            await apiRequest(`/api/orders/sales/${order.id}/printed`, { method: 'POST' }, token);
            const res = await apiRequest(`/api/orders/sales/${order.id}`, { method: 'GET' }, token);
            const fullOrder = res?.data ?? res;
            setPrintOrder(fullOrder);
            fetchPacking();
            setTimeout(() => {
                window.print();
                setLoading(false);
            }, 800);
        } catch (err) {
            message.error('Failed to load full order details for printing');
            setLoading(false);
        }
    };

    const fetchPacking = useCallback(async () => {
        if (!token) return;
        try {
            setLoading(true);
            const data = await apiRequest('/api/packing', { method: 'GET' }, token);
            setPackingTasks(Array.isArray(data.data) ? data.data : data.data || []);
        } catch (err) {
            message.error(err.message || 'Failed to load packing tasks');
            setPackingTasks([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchPacking();
    }, [fetchPacking]);

    const fetchPackers = useCallback(async () => {
        if (!token) return;
        try {
            const data = await apiRequest('/api/users?role=packer', { method: 'GET' }, token);
            setPackers(Array.isArray(data?.data) ? data.data : []);
        } catch (_) {
            setPackers([]);
        }
    }, [token]);

    useEffect(() => {
        if (!isPacker) {
            fetchPackers();
        }
    }, [fetchPackers, isPacker]);

    // LOAD WORKSPACE DETAIL
    const fetchWorkspaceTaskDetail = useCallback(async () => {
        if (!token || !id) return;
        try {
            setLoading(true);
            const data = await apiRequest(`/api/packing/${id}`, { method: 'GET' }, token);
            const task = data?.data ?? data;
            setWorkspaceTask(task);
            
            // Map items adding a local scannedQty counter
            const orderItems = task?.SalesOrder?.OrderItems || [];
            setWorkspaceItems(orderItems.map(item => ({
                ...item,
                scannedQty: 0
            })));
            setParcelsCount(task?.SalesOrder?.noOfParcels || 1);
            setWorkspaceLog(['Workspace opened. Ready to scan items.']);
            setCurrentStep('scanning');
        } catch (err) {
            message.error(err.message || 'Failed to load packing task');
            navigate('/packing');
        } finally {
            setLoading(false);
        }
    }, [token, id, navigate]);

    useEffect(() => {
        if (id) {
            fetchWorkspaceTaskDetail();
        } else {
            setWorkspaceTask(null);
            setWorkspaceItems([]);
        }
    }, [id, fetchWorkspaceTaskDetail]);

    // SCROLL LOG TERMINAL TO BOTTOM
    useEffect(() => {
        if (terminalEndRef.current) {
            terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [workspaceLog]);

    const triggerFlash = () => {
        setWrongScanFlash(true);
        setTimeout(() => setWrongScanFlash(false), 500);
    };

    // ITEM & PRINTER VERIFICATION HANDLER
    const handleBarcodeScanned = (barcode) => {
        const code = barcode.trim().toUpperCase();
        if (!code) return;

        const addLog = (msg) => {
            setWorkspaceLog(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
        };

        if (currentStep === 'scanning') {
            // Find item by SKU, barcode, or alternative SKUs
            const matchIndex = workspaceItems.findIndex(item => {
                const skuVal = (item.Product?.sku || '').toUpperCase();
                const barcodeVal = (item.Product?.barcode || '').toUpperCase();
                
                let altSkus = [];
                try {
                    altSkus = typeof item.Product?.alternativeSkus === 'string'
                        ? JSON.parse(item.Product.alternativeSkus)
                        : (Array.isArray(item.Product?.alternativeSkus) ? item.Product.alternativeSkus : []);
                } catch (e) {
                    altSkus = [];
                }

                return skuVal === code || 
                       barcodeVal === code || 
                       altSkus.some(a => String(a).toUpperCase() === code);
            });

            if (matchIndex > -1) {
                const updated = [...workspaceItems];
                const item = updated[matchIndex];

                if (item.scannedQty < Math.round(Number(item.quantity))) {
                    item.scannedQty += 1;
                    setWorkspaceItems(updated);
                    addLog(`Scanned: ${item.Product?.sku} (${Math.round(Number(item.scannedQty))}/${Math.round(Number(item.quantity))})`);
                    playSynthSound('beep');

                    // Check if all items are fully scanned
                    const allVerified = updated.every(it => it.scannedQty >= Math.round(Number(it.quantity)));
                    if (allVerified) {
                        setCurrentStep('printer');
                        playSynthSound('beep');
                        addLog('🎉 Verification Complete! Scan Printer Barcode to print shipping labels.');
                    }
                } else {
                    addLog(`⚠️ Warning: ${item.Product?.sku} is already fully scanned!`);
                    playSynthSound('error');
                    triggerFlash();
                }
            } else {
                addLog(`❌ Unrecognized SKU or barcode: "${code}"`);
                playSynthSound('error');
                triggerFlash();
            }
        } else if (currentStep === 'printer') {
            // Any scanned input starting with printer prefix or length > 2 acts as selecting a printer
            setSelectedPrinter(code);
            setCurrentStep('printing');
            addLog(`Selected Printer: ${code}. Requesting shipping label...`);
            playSynthSound('beep');

            setTimeout(async () => {
                try {
                    await apiRequest(`/api/packing/${id}/complete`, {
                        method: 'POST',
                        body: JSON.stringify({ noOfParcels: parcelsCount, courierService: workspaceTask?.SalesOrder?.courierService })
                    }, token);

                    setCurrentStep('success');
                    playSynthSound('tada');
                    addLog('✅ Order completed and dispatched successfully! Loading next order...');

                    setTimeout(() => {
                        navigate('/packing');
                    }, 2500);
                } catch (err) {
                    message.error(err.message || 'Failed to dispatch order');
                    setCurrentStep('printer');
                    addLog(`❌ API Dispatch error: ${err.message || 'Connection failed'}`);
                    playSynthSound('error');
                }
            }, 1800);
        }
    };

    // MANUAL SCAN BUTTON HANDLER (For overrides/touchscreens)
    const handleManualItemScan = (itemIndex) => {
        if (currentStep !== 'scanning') return;
        const updated = [...workspaceItems];
        const item = updated[itemIndex];
        const code = item.Product?.sku;
        handleBarcodeScanned(code);
    };

    // SEARCH SCAN AUTO-ROUTE LISTENER
    const handleSearchBarcode = (val) => {
        const query = val.trim().toLowerCase();
        if (!query) return;
        const foundTask = packingTasks.find(task => {
            const fullNum = (task.SalesOrder?.orderNumber || '').toLowerCase();
            const parts = fullNum.split('-');
            const suffix = parts[parts.length - 1];
            return fullNum === query || suffix === query || String(task.id).toLowerCase() === query;
        });
        if (foundTask) {
            navigate(`/packing/${foundTask.id}`);
            setSearchText('');
        } else {
            message.warning(`No packing task found for barcode: ${val}`);
        }
    };

    // GLOBAL BARCODE SCOPE KEYPRESS CAPTURE
    useEffect(() => {
        let buffer = '';
        let lastKeyTime = Date.now();

        const handleKeyPress = (e) => {
            // Skip scanner capture if target is input/textarea (like searching, editing parcels count)
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
                return;
            }

            const currentTime = Date.now();
            if (currentTime - lastKeyTime > 500) {
                buffer = '';
            }
            lastKeyTime = currentTime;

            if (e.key === 'Enter') {
                if (buffer.length > 0) {
                    handleBarcodeScanned(buffer);
                    buffer = '';
                }
            } else if (e.key.length === 1) {
                buffer += e.key;
            }
        };

        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [workspaceItems, currentStep, parcelsCount]);

    // GLOBAL SEARCH LISTENER FOR LIST QUEUE
    useEffect(() => {
        if (id) return; // Only bind list search scanner on list mode
        let listBuffer = '';
        let lastListTime = Date.now();

        const handleListKeyPress = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
                return;
            }

            const currentTime = Date.now();
            if (currentTime - lastListTime > 500) {
                listBuffer = '';
            }
            lastListTime = currentTime;

            if (e.key === 'Enter') {
                if (listBuffer.length > 0) {
                    message.info(`Scanned Barcode: "${listBuffer}"`);
                    handleSearchBarcode(listBuffer);
                    listBuffer = '';
                }
            } else if (e.key.length === 1) {
                listBuffer += e.key;
            }
        };

        window.addEventListener('keydown', handleListKeyPress);
        return () => window.removeEventListener('keydown', handleListKeyPress);
    }, [packingTasks, id]);


    // QUEUE COLUMNS CONFIGURATION
    const columns = [
        { title: 'Task ID', dataIndex: 'id', key: 'ps', render: (v, r) => <Link to={`/packing/${r.id}`} className="font-semibold text-blue-600 hover:underline">{String(v).slice(0, 8)}</Link> },
        { title: 'Sales Order', key: 'order', render: (_, r) => <span className="font-medium text-slate-700">{r.SalesOrder?.orderNumber || '—'}</span> },
        { title: 'Warehouse', key: 'warehouse', render: (_, r) => <Tag color="blue">{r.PickList?.Warehouse?.name || '—'}</Tag> },
        { title: 'Customer', key: 'customer', render: (_, r) => formatCustomerName(r.SalesOrder) },
        {
            title: 'Status', dataIndex: 'status', key: 'status', render: (s) => (
                <Tag color={(s || '').toUpperCase() === 'PACKED' ? 'green' : (s || '').toUpperCase() === 'PACKING' ? 'blue' : 'default'}>
                    {s || 'NOT_STARTED'}
                </Tag>
            )
        },
        {
            title: 'Actions',
            key: 'act',
            render: (_, r) => (
                <Space size="small">
                    {r.status !== 'PACKED' && (
                        <Button 
                            type="primary" 
                            size="small" 
                            className="bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold rounded px-2"
                            onClick={() => navigate(`/packing/${r.id}`)}
                        >
                            Pack
                        </Button>
                    )}
                    <Button type="text" icon={<PrinterOutlined className="text-amber-600" />} onClick={() => handlePrintPackingSlip(r.SalesOrder)} title="Print Packing Slip" />
                    <Button type="text" icon={<EyeOutlined />} onClick={() => navigate(`/packing/${r.id}/details`)} title="View" />
                    <Button type="text" icon={<EditOutlined className="text-blue-500" />} onClick={() => handleEditClick(r)} title="Edit" />
                    <Button type="text" danger icon={<DeleteOutlined />} title="Delete" />
                </Space>
            )
        }
    ];

    const shortenOrderNumber = (num) => {
        if (!num) return '—';
        const parts = String(num).split('-');
        return parts.length === 3 ? parts[2] : num;
    };

    const filteredTasks = packingTasks.filter(task => {
        const matchesSearch = !searchText ||
            (task.SalesOrder?.orderNumber || '').toLowerCase().includes(searchText.toLowerCase()) ||
            formatCustomerName(task.SalesOrder).toLowerCase().includes(searchText.toLowerCase());

        if (!matchesSearch) return false;

        const s = (task.status || 'NOT_STARTED').toUpperCase();
        if (activeTab === 'NOT_STARTED') {
            const { user } = useAuthStore.getState();
            if ((user?.role || '').toLowerCase() === 'packer') {
                return ['ASSIGNED'].includes(s);
            }
            return ['NOT_STARTED', 'PENDING'].includes(s);
        }
        if (activeTab === 'ASSIGNED') return s === 'ASSIGNED';
        if (activeTab === 'PACKING') return ['PACKING', 'IN_PROGRESS'].includes(s);

        return s === activeTab;
    });

    const handleAssign = async (values) => {
        if (!selectedTask) return;
        try {
            await apiRequest(`/api/packing/${selectedTask.id}/assign`, {
                method: 'POST',
                body: JSON.stringify({ userId: values.userId })
            }, token);
            message.success('Packer Assigned Successfully');
            setAssignModalOpen(false);
            fetchPacking();
        } catch (err) {
            message.error(err.message || 'Assignment failed');
        }
    };

    const handleAccept = async () => {
        if (!selectedTask) return;
        try {
            await apiRequest(`/api/packing/${selectedTask.id}/start`, { method: 'POST' }, token);
            message.success('Task Accepted - Moved to In Progress');
            setAcceptRejectModalOpen(false);
            fetchPacking();
        } catch (err) {
            message.error(err.message || 'Failed to accept');
        }
    };

    const handleReject = async () => {
        if (!selectedTask) return;
        try {
            await apiRequest(`/api/packing/${selectedTask.id}/reject`, { method: 'POST' }, token);
            message.success('Task Rejected - Returned to Pending');
            setAcceptRejectModalOpen(false);
            fetchPacking();
        } catch (err) {
            message.error(err.message || 'Failed to reject');
        }
    };

    const handleDispatch = async () => {
        if (!selectedTask) return;
        try {
            await apiRequest(`/api/packing/${selectedTask.id}/complete`, { method: 'POST' }, token);
            message.success('Dispatch Successful - Shipment Created');
            setDispatchModalOpen(false);
            fetchPacking();
        } catch (err) {
            message.error(err.message || 'Dispatch failed');
        }
    };

    const handleEditClick = (task) => {
        setSelectedTask(task);
        const { user } = useAuthStore.getState();
        if ((user?.role || '').toLowerCase() === 'packer') {
            const status = (task.status || '').toUpperCase();
            if (['PACKING', 'IN_PROGRESS'].includes(status)) {
                // Open workspace page instead of modal
                navigate(`/packing/${task.id}`);
            } else {
                setAcceptRejectModalOpen(true);
            }
        } else {
            if (task.assignedTo) {
                assignForm.setFieldsValue({ userId: task.assignedTo });
            } else {
                assignForm.resetFields();
            }
            setAssignModalOpen(true);
        }
    };

    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [viewTaskDetails, setViewTaskDetails] = useState(null);
    const [viewLoading, setViewLoading] = useState(false);
    const [acceptRejectModalOpen, setAcceptRejectModalOpen] = useState(false);
    const [dispatchModalOpen, setDispatchModalOpen] = useState(false);

    const handleViewClick = async (task) => {
        setSelectedTask(task);
        setViewModalOpen(true);
        setViewLoading(true);
        setViewTaskDetails(null);
        try {
            const res = await apiRequest(`/api/packing/${task.id}`, { method: 'GET' }, token);
            const fullTask = res?.data ?? res;
            setViewTaskDetails(fullTask);
        } catch (err) {
            message.error('Failed to load complete task details');
        } finally {
            setViewLoading(false);
        }
    };

    const renderCards = () => {
        if (isPacker) {
            return (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Card className="rounded-xl border border-gray-100 shadow-sm" bodyStyle={{ padding: '16px' }}>
                        <div className="text-slate-600 text-xs font-medium mb-1">Pending</div>
                        <div className="text-xl font-bold text-slate-800">{packingTasks.filter(t => ['NOT_STARTED', 'PENDING', 'ASSIGNED'].includes((t.status || '').toUpperCase())).length}</div>
                    </Card>
                    <Card className="rounded-xl border border-gray-100 shadow-sm" bodyStyle={{ padding: '16px' }}>
                        <div className="text-blue-600 text-xs font-medium mb-1">In Progress</div>
                        <div className="text-xl font-bold text-slate-800">{packingTasks.filter(t => ['PACKING', 'IN_PROGRESS'].includes((t.status || '').toUpperCase())).length}</div>
                    </Card>
                    <Card className="rounded-xl border border-gray-100 shadow-sm" bodyStyle={{ padding: '16px' }}>
                        <div className="text-green-600 text-xs font-medium mb-1">Completed</div>
                        <div className="text-xl font-bold text-slate-800">{packingTasks.filter(t => (t.status || '').toUpperCase() === 'PACKED').length}</div>
                    </Card>
                </div>
            );
        }
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: 'Pending', count: packingTasks.filter(t => ['NOT_STARTED', 'PENDING'].includes((t.status || '').toUpperCase())).length },
                    { label: 'Assigned', count: packingTasks.filter(t => (t.status || '').toUpperCase() === 'ASSIGNED').length },
                    { label: 'In Progress', count: packingTasks.filter(t => ['PACKING', 'IN_PROGRESS'].includes((t.status || '').toUpperCase())).length },
                    { label: 'Completed', count: packingTasks.filter(t => (t.status || '').toUpperCase() === 'PACKED').length }
                ].map((stat, i) => (
                    <Card key={i} className="rounded-xl border border-gray-100 shadow-sm" bodyStyle={{ padding: '16px' }}>
                        <div className="text-slate-600 text-xs font-medium mb-1">{stat.label}</div>
                        <div className="text-xl font-bold text-slate-800">{stat.count}</div>
                    </Card>
                ))}
            </div>
        );
    };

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

    // RENDER WORKSPACE WORKSTATION VIEW
    if (id && workspaceTask) {
        const order = workspaceTask.SalesOrder || {};
        const suffixCode = String(order.orderNumber || '').split('-').pop();

        return (
            <MainLayout>
                {/* Custom animations block */}
                <style>{`
                    @keyframes border-pulse {
                        0%, 100% { border-color: rgba(99, 102, 241, 0.4); box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.15); }
                        50% { border-color: rgba(99, 102, 241, 0.9); box-shadow: 0 0 10px 2px rgba(99, 102, 241, 0.25); }
                    }
                    @keyframes text-pulse {
                        0%, 100% { opacity: 0.6; }
                        50% { opacity: 1; }
                    }
                    @keyframes shake {
                        0%, 100% { transform: translateX(0); }
                        20%, 60% { transform: translateX(-8px); }
                        40%, 80% { transform: translateX(8px); }
                    }
                    @keyframes slide-out-label {
                        0% { transform: translateY(-40px) scaleY(0.01) scaleX(0.95); opacity: 0; }
                        25% { opacity: 1; }
                        100% { transform: translateY(0) scaleY(1) scaleX(1); opacity: 1; }
                    }
                    @keyframes green-glowing-pulse {
                        0%, 100% { box-shadow: 0 0 5px rgba(16, 185, 129, 0.2); }
                        50% { box-shadow: 0 0 15px rgba(16, 185, 129, 0.6); }
                    }
                    @keyframes scale-up-spring {
                        0% { transform: scale(0.6); opacity: 0; }
                        70% { transform: scale(1.1); }
                        100% { transform: scale(1); opacity: 1; }
                    }
                    .animate-border-pulse {
                        animation: border-pulse 1.8s infinite;
                    }
                    .animate-pulse-slow {
                        animation: text-pulse 1.5s infinite;
                    }
                    .animate-shake {
                        animation: shake 0.25s ease-in-out 2;
                    }
                    .animate-slide-out {
                        animation: slide-out-label 1s cubic-bezier(0.19, 1, 0.22, 1) forwards;
                    }
                    .animate-spring {
                        animation: scale-up-spring 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
                    }
                    .animate-glow-green {
                        animation: green-glowing-pulse 2s infinite;
                    }
                    .thermal-label-container {
                        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.12);
                        transform-origin: top center;
                    }
                    /* Grid and dots blueprints */
                    .grid-blueprint {
                        background-size: 16px 16px;
                        background-image: radial-gradient(circle, rgba(99, 102, 241, 0.05) 1px, transparent 1px);
                    }
                    /* Scanlines overlay for terminal */
                    .terminal-scanlines {
                        position: relative;
                        overflow: hidden;
                    }
                    .terminal-scanlines::before {
                        content: " ";
                        display: block;
                        position: absolute;
                        top: 0; left: 0; bottom: 0; right: 0;
                        background: linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.25) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.06), rgba(0, 255, 0, 0.02), rgba(0, 0, 255, 0.06));
                        z-index: 2;
                        background-size: 100% 2px, 3px 100%;
                        pointer-events: none;
                    }
                `}</style>

                <div className={`space-y-6 max-w-7xl mx-auto pb-12 ${wrongScanFlash ? 'animate-shake' : ''}`}>
                    {/* Header bar */}
                    <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white p-5 rounded-2xl shadow-lg border border-slate-800 relative overflow-hidden">
                        {/* Soft ambient light source background */}
                        <div className="absolute top-0 right-1/4 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
                        <div className="absolute -bottom-8 -left-8 w-32 h-32 bg-indigo-600/10 rounded-full blur-2xl pointer-events-none"></div>
                        
                        <Space size="middle" className="relative z-10">
                            <Button 
                                type="text" 
                                icon={<ArrowLeftOutlined className="text-slate-300 hover:text-white" />} 
                                onClick={() => navigate('/packing')}
                                className="flex items-center justify-center h-10 w-10 rounded-xl hover:bg-white/10 hover:text-white transition-colors"
                            />
                            <div>
                                <h1 className="text-xl font-black text-white m-0 flex items-center gap-2">
                                    Packing Station <span className="text-indigo-300 text-sm font-mono font-bold">#{id}</span>
                                </h1>
                                <p className="text-slate-400 text-xs m-0">Double-Scan confirmation dashboard</p>
                            </div>
                        </Space>

                        {/* Scanner Status Badge */}
                        <div className="flex items-center gap-3 bg-slate-950/80 backdrop-blur-sm px-4 py-2 rounded-xl border border-slate-800/80 relative z-10 shadow-inner">
                            <span className="relative flex h-2.5 w-2.5">
                                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${currentStep === 'scanning' ? 'bg-indigo-400' : currentStep === 'printer' ? 'bg-amber-400' : 'bg-emerald-400'}`}></span>
                                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${currentStep === 'scanning' ? 'bg-indigo-500' : currentStep === 'printer' ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
                            </span>
                            <span className="text-[10px] font-mono font-bold text-slate-300 tracking-wider">
                                {currentStep === 'scanning' && 'READY: SCAN ITEM SKU/BARCODE'}
                                {currentStep === 'printer' && 'AWAITING PRINTER BARCODE'}
                                {currentStep === 'printing' && 'GENERATING SHIPPING LABEL...'}
                                {currentStep === 'success' && 'ORDER DISPATCHED'}
                            </span>
                        </div>
                    </div>

                    {/* Step Alerts */}
                    {currentStep === 'printer' && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-6 py-4 rounded-2xl flex items-center justify-between shadow-sm animate-in slide-in-from-top-4 duration-300">
                            <Space size="middle">
                                <div className="text-2xl">🖨️</div>
                                <div>
                                    <div className="font-extrabold text-sm uppercase tracking-wider">All Items Fully Verified!</div>
                                    <div className="text-xs text-amber-700 font-medium">Please scan a label printer's barcode (e.g. <code>Zebra-01</code> or <code>Printer-1</code>) to print the label.</div>
                                </div>
                            </Space>
                            <div className="hidden sm:flex items-center gap-2">
                                <Input 
                                    placeholder="Enter Printer Code..." 
                                    size="middle" 
                                    className="w-48 rounded-lg font-bold"
                                    id="printer-manual-input"
                                    onPressEnter={(e) => {
                                        const val = e.target.value.trim();
                                        if (val) {
                                            handleBarcodeScanned(val);
                                            e.target.value = '';
                                        }
                                    }}
                                />
                                <Button 
                                    type="primary" 
                                    className="bg-amber-600 border-amber-600 hover:bg-amber-700 rounded-lg font-bold text-white"
                                    onClick={() => {
                                        const inputEl = document.getElementById('printer-manual-input');
                                        const val = inputEl?.value.trim();
                                        if (val) {
                                            handleBarcodeScanned(val);
                                            inputEl.value = '';
                                        }
                                    }}
                                >
                                    Submit
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Split View Panels */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        
                        {/* LEFT PANEL: ORDER & RECIPIENT INFORMATION */}
                        <div className="lg:col-span-1 space-y-6">
                            <Card className="rounded-2xl border-slate-100 shadow-lg hover:shadow-xl transition-shadow duration-300 overflow-hidden" bodyStyle={{ padding: '0px' }}>
                                <div className="bg-slate-50 p-4 border-b border-slate-100 flex items-center justify-between">
                                    <span className="text-xs uppercase font-extrabold text-slate-500 tracking-wider">Order & Recipient</span>
                                    <Tag color="blue" className="font-mono font-bold">{suffixCode}</Tag>
                                </div>
                                <div className="p-6 space-y-5 grid-blueprint relative">
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-indigo-500/10 to-purple-500/10 rounded-full blur-2xl pointer-events-none"></div>
                                    
                                    {/* Order number */}
                                    <div>
                                        <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Full Order Number</div>
                                        <div className="font-mono font-bold text-slate-700 text-sm mt-0.5">{order.orderNumber}</div>
                                    </div>

                                    {/* Recipient Address */}
                                    <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-100 relative">
                                        <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider mb-1">Customer / Consignee</div>
                                        <div className="font-black text-slate-800 text-base">{order.recipientName || '—'}</div>
                                        <div className="text-slate-600 text-xs mt-1.5 leading-relaxed space-y-0.5 font-medium">
                                            {order.addressLine1 && <div>{order.addressLine1}</div>}
                                            {order.addressLine2 && <div>{order.addressLine2}</div>}
                                            {order.addressLine3 && <div>{order.addressLine3}</div>}
                                            <div>{order.town}{order.county ? `, ${order.county}` : ''}</div>
                                            <div className="font-extrabold text-slate-800 mt-2 text-sm">{order.postcode}</div>
                                            <div className="font-bold text-slate-400 text-[10px] tracking-wide uppercase mt-1">{order.country || 'UNITED KINGDOM'}</div>
                                        </div>
                                    </div>

                                    {/* Shipping details */}
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                            <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Courier Name</div>
                                            <div className="flex items-center gap-1.5 mt-1">
                                                <RocketOutlined className="text-indigo-500 text-xs" />
                                                <span className="font-extrabold text-slate-700 text-xs uppercase">{order.courierName || 'Standard'}</span>
                                            </div>
                                        </div>
                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                            <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Service Selected</div>
                                            <div className="text-xs font-bold text-indigo-600 mt-1 truncate" title={order.courierService}>{order.courierService || '—'}</div>
                                        </div>
                                    </div>

                                    {/* Parcels count */}
                                    <div className="pt-4 border-t border-slate-100/80 flex items-center justify-between">
                                        <div>
                                            <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">No. of Parcels</div>
                                            <div className="text-[11px] text-slate-500">Edit if packing multiple boxes</div>
                                        </div>
                                        <InputNumber 
                                            min={1} 
                                            max={10} 
                                            value={parcelsCount} 
                                            onChange={setParcelsCount}
                                            disabled={currentStep !== 'scanning' && currentStep !== 'printer'}
                                            className="w-18 rounded-lg font-black text-center text-slate-800" 
                                            size="middle"
                                        />
                                    </div>
                                </div>
                            </Card>

                            {/* SCANNER LOG TERMINAL */}
                            <Card className="rounded-2xl border-slate-950 bg-slate-950 shadow-2xl overflow-hidden" bodyStyle={{ padding: '0px' }}>
                                <div className="bg-slate-900 p-3 flex items-center justify-between border-b border-slate-950">
                                    <div className="flex items-center gap-1.5">
                                        {/* macOS window control buttons */}
                                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
                                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-2 font-mono">Terminal Console</span>
                                    </div>
                                    <span className="text-[9px] font-mono text-indigo-400 animate-pulse">● LIVE CONNECTION</span>
                                </div>
                                <div className="p-4 font-mono text-[11px] h-48 overflow-y-auto text-slate-300 space-y-2 scrollbar-thin terminal-scanlines">
                                    {workspaceLog.map((log, idx) => {
                                        let col = 'text-slate-300';
                                        let prefix = '> ';
                                        if (log.includes('Scanned:')) {
                                            col = 'text-emerald-400 font-semibold drop-shadow-[0_0_2px_rgba(52,211,153,0.3)]';
                                            prefix = '✔ ';
                                        }
                                        if (log.includes('Warning:')) {
                                            col = 'text-amber-400 font-semibold drop-shadow-[0_0_2px_rgba(251,191,36,0.3)]';
                                            prefix = '⚠ ';
                                        }
                                        if (log.includes('❌') || log.includes('Unrecognized')) {
                                            col = 'text-rose-500 font-bold drop-shadow-[0_0_2px_rgba(244,63,94,0.3)]';
                                            prefix = '✖ ';
                                        }
                                        if (log.includes('🎉') || log.includes('✅')) {
                                            col = 'text-cyan-400 font-extrabold drop-shadow-[0_0_3px_rgba(34,211,238,0.4)]';
                                            prefix = '★ ';
                                        }

                                        return <div key={idx} className={`${col} leading-relaxed flex items-start gap-1`}>
                                            <span className="opacity-60 select-none">{prefix}</span>
                                            <span>{log}</span>
                                        </div>;
                                    })}
                                    <div ref={terminalEndRef} />
                                </div>
                            </Card>
                        </div>

                        {/* RIGHT & CENTER PANEL: DOUBLE-CHECK PRODUCTS SCANNING OR SHIPPING LABEL ANIMATION */}
                        <div className="lg:col-span-2">
                            {currentStep === 'scanning' || currentStep === 'printer' ? (
                                <Card className="rounded-2xl border-slate-100 shadow-lg hover:shadow-xl transition-shadow duration-300" title={
                                    <div className="flex items-center justify-between py-1">
                                        <span className="text-xs uppercase font-extrabold text-slate-500 tracking-wider">Double-Check Product Verification</span>
                                        <span className="text-xs text-slate-400 font-semibold">Tap cards to verify manually if barcode is unscannable</span>
                                    </div>
                                }>
                                    <div className="space-y-4">
                                        {/* Manual Barcode Entry Box */}
                                        {currentStep === 'scanning' && (
                                            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100/80 flex flex-col sm:flex-row gap-3 items-center justify-between mb-4">
                                                <div className="flex items-center gap-2 text-slate-700">
                                                    <BarcodeOutlined className="text-indigo-600 text-lg animate-pulse" />
                                                    <div>
                                                        <div className="text-xs font-black text-slate-800">Manual Barcode Verification</div>
                                                        <div className="text-[10px] text-slate-400 font-medium">Type barcode/SKU and click submit</div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                                    <Input 
                                                        placeholder="e.g. SKU or Barcode..." 
                                                        size="middle" 
                                                        className="rounded-lg font-mono font-bold w-full sm:w-64"
                                                        id="manual-barcode-input"
                                                        onPressEnter={(e) => {
                                                            const val = e.target.value.trim();
                                                            if (val) {
                                                                handleBarcodeScanned(val);
                                                                e.target.value = '';
                                                            }
                                                        }}
                                                    />
                                                    <Button 
                                                        type="primary" 
                                                        className="bg-indigo-600 border-indigo-600 hover:bg-indigo-700 rounded-lg font-bold"
                                                        onClick={() => {
                                                            const inputEl = document.getElementById('manual-barcode-input');
                                                            const val = inputEl?.value.trim();
                                                            if (val) {
                                                                handleBarcodeScanned(val);
                                                                inputEl.value = '';
                                                            }
                                                        }}
                                                    >
                                                        Submit
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                        {workspaceItems.map((item, idx) => {
                                            const isMainItem = !(item.Product?.sku || '').startsWith('>');
                                            const isFullyVerified = item.scannedQty >= Math.round(Number(item.quantity));
                                            const progressPercent = Math.min(100, Math.round((item.scannedQty / Math.round(Number(item.quantity))) * 100));

                                            return (
                                                <div 
                                                    key={item.id || idx}
                                                    onClick={() => handleManualItemScan(idx)}
                                                    className={`p-4 rounded-2xl border transition-all duration-300 cursor-pointer select-none flex items-start justify-between gap-4 group relative overflow-hidden ${
                                                        isFullyVerified 
                                                            ? 'bg-emerald-50/30 border-emerald-500/30 hover:bg-emerald-50/50 shadow-inner' 
                                                            : item.scannedQty > 0 
                                                                ? 'bg-indigo-50/10 border-indigo-400 hover:border-indigo-500 hover:shadow-sm' 
                                                                : 'bg-white border-slate-100 hover:border-indigo-200 hover:shadow-md hover:-translate-y-0.5'
                                                    }`}
                                                >
                                                    {/* Glowing background indicator for fully verified */}
                                                    {isFullyVerified && (
                                                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-emerald-500 animate-glow-green animate-glow-green"></div>
                                                    )}
                                                    {!isFullyVerified && item.scannedQty > 0 && (
                                                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-indigo-500"></div>
                                                    )}
                                                    <div className="flex items-start gap-4">
                                                        {renderProductIdenticon(item.Product?.sku, item.Product?.name)}
                                                        <div className="space-y-1.5">
                                                            <div className={`text-slate-800 text-sm leading-snug transition-colors group-hover:text-indigo-900 ${isMainItem ? 'font-black' : 'font-normal text-slate-600'}`}>
                                                                {item.Product?.name || '—'}
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-mono text-[10px] bg-slate-100 border border-slate-200/60 px-2 py-0.5 rounded-md text-slate-600 font-extrabold">{item.Product?.sku}</span>
                                                                {item.Location?.name && (
                                                                    <Tag color="warning" className="font-bold border-none text-[9px] py-0.5 px-2.5 rounded-md m-0">
                                                                        📍 {item.Location.name}
                                                                    </Tag>
                                                                )}
                                                                {item.bestBeforeDate && (
                                                                    <Tag color="cyan" className="font-bold border-none text-[9px] py-0.5 px-2.5 rounded-md m-0">
                                                                        📅 {getSpecifics(item)}
                                                                    </Tag>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-col items-end justify-between self-stretch h-14 w-32">
                                                        {isFullyVerified ? (
                                                            <Tag color="success" className="font-black text-[9px] border-none py-0.5 px-2 rounded-md flex items-center gap-1 m-0">
                                                                <CheckOutlined /> VERIFIED
                                                            </Tag>
                                                        ) : (
                                                            <Tag color={item.scannedQty > 0 ? 'processing' : 'default'} className="font-black text-[9px] border-none py-0.5 px-2 rounded-md m-0">
                                                                {item.scannedQty > 0 ? 'VERIFYING' : 'AWAITING SCAN'}
                                                            </Tag>
                                                        )}
                                                        
                                                        <div className="w-full text-right">
                                                            <div className="text-[11px] font-mono font-black text-slate-700 mb-1">
                                                                {Math.round(Number(item.scannedQty))} / {Math.round(Number(item.quantity))} units
                                                            </div>
                                                            <Progress 
                                                                percent={progressPercent} 
                                                                showInfo={false} 
                                                                strokeColor={isFullyVerified ? '#10b981' : '#6366f1'} 
                                                                size="small"
                                                                className="m-0"
                                                                strokeWidth={6}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </Card>
                            ) : (
                                /* PRINTER MOCKUP & LABEL OUTPUT SCREEN */
                                <Card className="rounded-2xl border-slate-100 shadow-xl flex flex-col items-center justify-center min-h-[500px] overflow-hidden relative bg-slate-50/50">
                                    <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-100/30 rounded-full blur-3xl pointer-events-none"></div>
                                    <div className="absolute bottom-0 left-0 w-64 h-64 bg-emerald-100/20 rounded-full blur-3xl pointer-events-none"></div>
                                    
                                    {currentStep === 'printing' ? (
                                        <div className="text-center space-y-6 animate-in fade-in duration-300 flex flex-col items-center justify-center">
                                            {/* Beautiful Pulsing Printer Icon */}
                                            <div className="w-24 h-24 bg-indigo-50 rounded-full flex items-center justify-center text-4xl text-indigo-600 shadow-lg border border-indigo-100/50 relative">
                                                <div className="absolute inset-0 rounded-full bg-indigo-500/10 animate-ping"></div>
                                                🖨️
                                            </div>
                                            <div className="space-y-2 max-w-sm">
                                                <h3 className="text-xl font-black text-slate-800">Generating Shipping Document</h3>
                                                <p className="text-slate-500 text-xs flex items-center justify-center gap-2 font-medium">
                                                    <LoadingOutlined className="text-indigo-600" /> Transmitting request to printer <span className="font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">{selectedPrinter}</span>
                                                </p>
                                            </div>
                                        </div>
                                    ) : (
                                        /* DISPATCHED SUCCESS LABEL SLIDE OUT */
                                        <div className="w-full flex flex-col items-center py-6 space-y-6">
                                            <div className="flex flex-col items-center text-center space-y-2.5 animate-spring">
                                                <div className="h-16 w-16 bg-emerald-500 rounded-full flex items-center justify-center text-white text-3xl shadow-lg shadow-emerald-500/20 animate-glow-green">
                                                    <CheckOutlined />
                                                </div>
                                                <h2 className="text-2xl font-black text-slate-900 tracking-tight">Order Dispatched Successfully!</h2>
                                                <p className="text-slate-500 text-xs font-semibold">Label printed on printer <strong className="font-mono font-black text-slate-800 bg-slate-100 px-2 py-0.5 rounded border">{selectedPrinter}</strong></p>
                                            </div>

                                            {/* Virtual Printer chassis illustrating label printout */}
                                            <div className="flex flex-col items-center w-full">
                                                {/* Printer slot chassis */}
                                                <div className="w-72 h-6 bg-gradient-to-b from-slate-700 to-slate-800 rounded-t-xl shadow-md border-b-4 border-slate-950 relative z-20 flex items-center justify-center">
                                                    <div className="w-64 h-1.5 bg-black rounded-full shadow-inner border border-slate-900"></div>
                                                    {/* Small status light on printer */}
                                                    <div className="absolute right-4 w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>
                                                </div>

                                                {/* Printed paper slides out downwards */}
                                                <div className="relative z-10 animate-slide-out -mt-0.5">
                                                    <div className="w-64 bg-white border-2 border-slate-950 p-4 rounded-b-lg text-black font-sans text-left thermal-label-container">
                                                        <div className="flex justify-between items-start border-b-2 border-dashed border-black pb-2.5 mb-2.5">
                                                            <div className="font-black text-base leading-none tracking-tighter text-black">
                                                                {order.courierName?.toUpperCase() || 'DPD'}
                                                            </div>
                                                            <div className="text-right leading-none">
                                                                <span className="border-2 border-black font-black text-[9px] px-1.5 py-0.5 bg-white text-black">CLASS 1</span>
                                                            </div>
                                                        </div>

                                                        <div className="text-[8px] font-black text-black uppercase tracking-widest mb-1">Ship To:</div>
                                                        <div className="text-[11px] leading-tight font-black mb-4 text-black">
                                                            <div className="uppercase text-black font-black mb-0.5">{order.recipientName}</div>
                                                            <div className="font-extrabold text-black">{order.addressLine1}</div>
                                                            {order.addressLine2 && <div className="font-extrabold text-black">{order.addressLine2}</div>}
                                                            <div className="font-extrabold text-black">{order.town}</div>
                                                            <div className="text-xs font-black mt-1 text-black">{order.postcode}</div>
                                                            <div className="text-[9px] font-black text-black mt-1 uppercase">{order.country || 'UNITED KINGDOM'}</div>
                                                        </div>

                                                        <div className="flex justify-between items-end border-t-2 border-black pt-2 mb-3 text-[9px] font-black text-black">
                                                            <div>
                                                                ORDER: <span className="font-black text-black">{suffixCode}</span><br />
                                                                WEIGHT: <span className="font-black text-black">{order.totalWeight ? `${Number(order.totalWeight).toFixed(3)} KG` : '0.450 KG'}</span>
                                                            </div>
                                                            <div className="text-right font-black">
                                                                PARCELS: <span className="font-black text-black">{parcelsCount}</span>
                                                            </div>
                                                        </div>

                                                        {/* Barcode inside thermal label */}
                                                        <div className="flex flex-col items-center pt-1.5 border-t-2 border-black">
                                                            <div className="w-full h-10 bg-white relative flex items-center justify-center">
                                                                <div className="w-full h-full flex justify-around px-2 py-1 bg-white select-none">
                                                                    {Array.from({ length: 42 }).map((_, i) => (
                                                                        <div 
                                                                            key={i} 
                                                                            className="bg-black h-full" 
                                                                            style={{ width: `${(i % 5 === 0 ? 3 : i % 7 === 0 ? 1 : i % 3 === 0 ? 1.5 : 2)}px` }}
                                                                        />
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="font-mono text-[9px] font-black mt-1.5 uppercase text-black">*{order.orderNumber}*</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </Card>
                            )}
                        </div>
                    </div>
                </div>
            </MainLayout>
        );
    }

    // LIST VIEW MODE (Default)
    return (
        <MainLayout>
            <div className="space-y-8 animate-in fade-in duration-300">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Packing</h1>
                        <p className="text-gray-500 text-sm mt-1">Final stage verification and containerization</p>
                    </div>
                    {/* Pulsing prompt to guide packers */}
                    <div className="hidden md:flex items-center gap-2 bg-indigo-50 border border-indigo-100 py-2 px-4 rounded-xl">
                        <BarcodeOutlined className="text-indigo-600 text-lg animate-pulse" />
                        <span className="text-xs text-indigo-700 font-semibold animate-pulse-slow">
                            Packers: Scan order barcode anytime to pack!
                        </span>
                    </div>
                </div>

                {renderCards()}

                <Card className="rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="p-4 bg-gray-50/80 border-b border-gray-100 flex flex-wrap items-center gap-3">
                        <Search
                            placeholder="Search order suffix (e.g. 0023) or customer..."
                            className="max-w-md"
                            value={searchText}
                            onChange={e => setSearchText(e.target.value)}
                            onSearch={handleSearchBarcode}
                            prefix={<SearchOutlined />}
                            allowClear
                        />
                        <div className="flex-1 flex justify-end gap-2 min-w-0">
                            <Tabs
                                activeKey={activeTab}
                                onChange={setActiveTab}
                                items={[
                                    { key: 'NOT_STARTED', label: 'Pending' },
                                    ...(isPacker ? [] : [{ key: 'ASSIGNED', label: 'Assigned' }]),
                                    { key: 'PACKING', label: 'In Progress' },
                                    { key: 'PACKED', label: 'Completed' }
                                ]}
                                className="min-w-0"
                            />
                        </div>
                        <Button icon={<ReloadOutlined />} onClick={fetchPacking}>Refresh</Button>
                    </div>
                    <Table columns={columns} dataSource={filteredTasks} rowKey="id" loading={loading} className="px-4" />
                </Card>

                {/* MODALS */}
                <Modal title="Accept or Reject Assignment" open={acceptRejectModalOpen} onCancel={() => setAcceptRejectModalOpen(false)} footer={null}>
                    {selectedTask && (
                        <div className="text-center space-y-6">
                            <div className="bg-gray-50 p-4 rounded-xl">
                                <h3 className="text-lg font-bold text-gray-800 mb-2">{shortenOrderNumber(selectedTask.SalesOrder?.orderNumber)}</h3>
                                <p className="text-gray-500">Task ID: {selectedTask.id}</p>
                                <p className="text-gray-500">Customer: {formatCustomerName(selectedTask.SalesOrder)}</p>
                            </div>
                            <div className="flex justify-center gap-4">
                                <Button size="large" danger className="w-32 h-12 rounded-xl font-bold" onClick={handleReject}>Reject</Button>
                                <Button size="large" type="primary" className="w-32 h-12 rounded-xl font-bold bg-green-500 hover:bg-green-600 border-none" onClick={handleAccept}>Accept</Button>
                            </div>
                        </div>
                    )}
                </Modal>

                <Modal title="Confirm Dispatch" open={dispatchModalOpen} onCancel={() => setDispatchModalOpen(false)} footer={null}>
                    {selectedTask && (
                        <div className="text-center space-y-6">
                            <div className="bg-gray-50 p-4 rounded-xl">
                                <h3 className="text-lg font-bold text-gray-800 mb-2">{shortenOrderNumber(selectedTask.SalesOrder?.orderNumber)}</h3>
                                <p className="text-gray-500">Customer: {formatCustomerName(selectedTask.SalesOrder)}</p>
                                <p className="text-sm text-blue-500 font-bold mt-2">Ready to create shipment?</p>
                            </div>
                            <div className="flex justify-center gap-4">
                                <Button size="large" onClick={() => setDispatchModalOpen(false)} className="w-32 h-12 rounded-xl border-slate-200">Cancel</Button>
                                <Button size="large" type="primary" className="w-32 h-12 rounded-xl font-bold bg-purple-600 hover:bg-purple-700 border-none" onClick={handleDispatch} icon={<RocketOutlined />}>Dispatch</Button>
                            </div>
                        </div>
                    )}
                </Modal>

                <Modal title="Assign Packer" open={assignModalOpen} onCancel={() => setAssignModalOpen(false)} onOk={() => assignForm.submit()} className="assign-modal">
                    {selectedTask && (
                        <div className="mb-4 p-4 bg-gray-50 rounded-lg">
                            <p><strong>Order #:</strong> {shortenOrderNumber(selectedTask.SalesOrder?.orderNumber)}</p>
                            <p><strong>Customer:</strong> {formatCustomerName(selectedTask.SalesOrder)}</p>
                            <p><strong>Items:</strong> {selectedTask.PickList?.PickListItems?.length || 0}</p>
                        </div>
                    )}
                    <Form form={assignForm} layout="vertical" onFinish={handleAssign}>
                        <Form.Item label="Select Packer" name="userId" rules={[{ required: true, message: 'Please select a packer' }]}>
                            <Select placeholder="Select a packer" className="w-full">
                                {packers.filter(p => (p.role || '').toLowerCase() === 'packer').map(p => (
                                    <Select.Option key={p.id} value={p.id}>{p.name} ({p.role})</Select.Option>
                                ))}
                            </Select>
                        </Form.Item>
                    </Form>
                </Modal>

                <Modal 
                    title={
                        <div className="flex items-center gap-2 text-slate-800 font-extrabold text-base">
                            <span className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center">
                                <InboxOutlined className="text-lg" />
                            </span>
                            <span>Packing Task Details</span>
                        </div>
                    } 
                    open={viewModalOpen} 
                    onCancel={() => setViewModalOpen(false)} 
                    width={800}
                    footer={
                        <Space>
                            {selectedTask && selectedTask.status !== 'PACKED' && (
                                <Button 
                                    type="primary" 
                                    className="bg-indigo-600 border-indigo-600 hover:bg-indigo-700 text-xs font-semibold rounded-lg"
                                    onClick={() => {
                                        setViewModalOpen(false);
                                        navigate(`/packing/${selectedTask.id}`);
                                    }}
                                >
                                    Open Packing Workspace
                                </Button>
                            )}
                            <Button 
                                icon={<PrinterOutlined />} 
                                onClick={() => handlePrintPackingSlip(selectedTask?.SalesOrder)} 
                                type="primary" 
                                className="bg-amber-600 border-amber-600 hover:bg-amber-700 hover:border-amber-700 text-xs font-semibold rounded-lg"
                            >
                                Print Packing Slip
                            </Button>
                            <Button onClick={() => setViewModalOpen(false)} className="text-xs font-semibold rounded-lg">Close</Button>
                        </Space>
                    }
                >
                    {viewLoading ? (
                        <div className="py-12 text-center text-slate-500 font-semibold flex flex-col items-center justify-center gap-3">
                            <LoadingOutlined className="text-2xl text-indigo-600 animate-spin" />
                            <span>Loading complete packing task details...</span>
                        </div>
                    ) : viewTaskDetails ? (
                        <div className="space-y-6 max-h-[70vh] overflow-y-auto pr-1">
                            {/* Top Info Banner */}
                            <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 p-4 rounded-xl text-white shadow-sm">
                                <div>
                                    <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">Task / Order ID</div>
                                    <div className="flex items-center gap-2 mt-1">
                                        <Tag color="purple" className="font-mono font-bold m-0 border-none bg-indigo-500/20 text-indigo-300">
                                            PL-{String(viewTaskDetails.id).slice(0, 8)}
                                        </Tag>
                                        <span className="font-mono text-slate-200 text-xs font-bold">{viewTaskDetails.SalesOrder?.orderNumber}</span>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">Fulfillment Status</div>
                                    <Tag color={(viewTaskDetails.status || '').toUpperCase() === 'PACKED' ? 'green' : 'blue'} className="font-black mt-1 m-0 uppercase px-3 py-0.5 rounded-full border-none">
                                        {(viewTaskDetails.status || 'PENDING').toUpperCase()}
                                    </Tag>
                                </div>
                            </div>

                            {/* Special Instructions Alert (if notes exist) */}
                            {viewTaskDetails.SalesOrder?.notes && (
                                <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-xl flex items-start gap-3">
                                    <InfoCircleOutlined className="text-amber-600 mt-0.5 text-base flex-shrink-0" />
                                    <div>
                                        <div className="font-extrabold text-xs uppercase tracking-wider text-amber-800">Special Instructions / Customer Notes</div>
                                        <div className="text-xs text-amber-700 mt-0.5 leading-relaxed">{viewTaskDetails.SalesOrder.notes}</div>
                                    </div>
                                </div>
                            )}

                            {/* Two-Column Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {/* Shipping Address */}
                                <div className="space-y-4">
                                    <div className="flex items-center gap-1.5 text-xs uppercase font-extrabold text-indigo-600 tracking-wider">
                                        <EnvironmentOutlined />
                                        <span>Shipping Address</span>
                                    </div>
                                    <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-100 text-xs text-slate-600 space-y-2 relative overflow-hidden h-[190px] flex flex-col justify-between">
                                        <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-50/10 rounded-full blur-xl pointer-events-none"></div>
                                        <div>
                                            <div className="font-black text-slate-800 text-sm mb-1">{viewTaskDetails.SalesOrder?.recipientName || '—'}</div>
                                            <div className="space-y-0.5 leading-relaxed">
                                                {viewTaskDetails.SalesOrder?.addressLine1 && <div>{viewTaskDetails.SalesOrder.addressLine1}</div>}
                                                {viewTaskDetails.SalesOrder?.addressLine2 && <div>{viewTaskDetails.SalesOrder.addressLine2}</div>}
                                                {viewTaskDetails.SalesOrder?.addressLine3 && <div>{viewTaskDetails.SalesOrder.addressLine3}</div>}
                                                <div>{viewTaskDetails.SalesOrder?.town}{viewTaskDetails.SalesOrder?.county ? `, ${viewTaskDetails.SalesOrder.county}` : ''}</div>
                                                <div className="font-bold text-slate-800 mt-1">{viewTaskDetails.SalesOrder?.postcode}</div>
                                                <div className="text-[10px] uppercase font-bold text-slate-400 mt-0.5">{viewTaskDetails.SalesOrder?.country || 'UNITED KINGDOM'}</div>
                                            </div>
                                        </div>
                                        
                                        {/* Contact Details */}
                                        {(viewTaskDetails.SalesOrder?.phone || viewTaskDetails.SalesOrder?.email) && (
                                            <div className="pt-2 border-t border-slate-100 space-y-0.5 text-[11px]">
                                                {viewTaskDetails.SalesOrder?.email && (
                                                    <div className="flex items-center gap-1.5 text-slate-500 truncate">
                                                        <MailOutlined className="text-slate-400 text-xs flex-shrink-0" />
                                                        <span className="truncate">{viewTaskDetails.SalesOrder.email}</span>
                                                    </div>
                                                )}
                                                {viewTaskDetails.SalesOrder?.phone && (
                                                    <div className="flex items-center gap-1.5 text-slate-500">
                                                        <PhoneOutlined className="text-slate-400 text-xs flex-shrink-0" />
                                                        <span>{viewTaskDetails.SalesOrder.phone}</span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Logistics Details */}
                                <div className="space-y-4">
                                    <div className="flex items-center gap-1.5 text-xs uppercase font-extrabold text-indigo-600 tracking-wider">
                                        <InboxOutlined />
                                        <span>Logistics & Assignment</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4 h-[190px]">
                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col justify-between">
                                            <div>
                                                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Courier & Service</div>
                                                <div className="font-extrabold text-slate-700 text-xs mt-1 truncate" title={viewTaskDetails.SalesOrder?.courierName}>
                                                    {viewTaskDetails.SalesOrder?.courierName || '—'}
                                                </div>
                                            </div>
                                            <div className="text-[10px] text-slate-500 truncate mt-1 bg-slate-100/50 px-1.5 py-0.5 rounded" title={viewTaskDetails.SalesOrder?.courierService}>
                                                {viewTaskDetails.SalesOrder?.courierService || '—'}
                                            </div>
                                        </div>
                                        
                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col justify-between">
                                            <div>
                                                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Assigned Packer</div>
                                                <div className="font-extrabold text-slate-700 text-xs mt-1">
                                                    {viewTaskDetails.User?.name || 'Unassigned'}
                                                </div>
                                            </div>
                                            <div className="text-[9px] text-slate-400 truncate mt-1">
                                                {viewTaskDetails.User?.email || ''}
                                            </div>
                                        </div>

                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Weight (Est)</div>
                                            <div className="font-mono font-black text-slate-700 text-sm mt-1">
                                                {viewTaskDetails.SalesOrder?.totalWeight ? `${Number(viewTaskDetails.SalesOrder.totalWeight).toFixed(3)} KG` : '—'}
                                            </div>
                                            <div className="text-[9px] text-slate-400 mt-0.5">Scale weight</div>
                                        </div>

                                        <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                                            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Parcels Count</div>
                                            <div className="font-mono font-black text-slate-700 text-sm mt-1">
                                                {viewTaskDetails.SalesOrder?.noOfParcels || 1} Box(es)
                                            </div>
                                            <div className="text-[9px] text-slate-400 mt-0.5">Edit in Pack Workspace</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Additional Logistics Metadata */}
                            <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-3 grid grid-cols-2 md:grid-cols-4 gap-4 text-[10px]">
                                <div>
                                    <span className="text-slate-400 font-bold uppercase tracking-wider">Order Date:</span>{' '}
                                    <span className="font-mono text-slate-700 font-bold ml-1">{viewTaskDetails.SalesOrder?.orderDate || '—'}</span>
                                </div>
                                <div>
                                    <span className="text-slate-400 font-bold uppercase tracking-wider">Despatch By:</span>{' '}
                                    <span className="font-mono text-slate-700 font-bold ml-1">{viewTaskDetails.SalesOrder?.requiredDespatchDate || '—'}</span>
                                </div>
                                <div>
                                    <span className="text-slate-400 font-bold uppercase tracking-wider">Delivery:</span>{' '}
                                    <span className="font-mono text-slate-700 font-bold ml-1">{viewTaskDetails.SalesOrder?.requiredDeliveryDate || '—'}</span>
                                </div>
                                <div>
                                    <span className="text-slate-400 font-bold uppercase tracking-wider">Sales Channel:</span>{' '}
                                    <Tag className="font-mono border-none bg-slate-100 text-slate-600 m-0 px-2 text-[9px] font-black ml-1 uppercase">
                                        {viewTaskDetails.SalesOrder?.salesChannel || 'DIRECT'}
                                    </Tag>
                                </div>
                            </div>

                            {/* Items Table */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <div className="text-xs uppercase font-extrabold text-indigo-600 tracking-wider">Order Items List</div>
                                    <Tag color="indigo" className="font-black text-[10px] m-0 border-none px-2.5 py-0.5 rounded-md uppercase">
                                        {viewTaskDetails.SalesOrder?.OrderItems?.length || 0} Products
                                    </Tag>
                                </div>
                                <div className="border border-slate-100 rounded-xl overflow-hidden shadow-sm">
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-extrabold uppercase text-[9px] tracking-wider">
                                                <th className="p-3">Product SKU & Name</th>
                                                <th className="p-3">Location</th>
                                                <th className="p-3">Best Before</th>
                                                <th className="p-3 text-center">Qty</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(viewTaskDetails.SalesOrder?.OrderItems || []).map((item, idx) => {
                                                const isMain = !(item.Product?.sku || '').startsWith('>');
                                                return (
                                                    <tr key={item.id || idx} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                        <td className="p-3">
                                                            <div className="flex items-center gap-3">
                                                                {renderProductIdenticon(item.Product?.sku, item.Product?.name)}
                                                                <div>
                                                                    <div className={`text-slate-800 text-sm ${isMain ? 'font-bold' : 'font-normal text-slate-500'}`}>
                                                                        {item.Product?.name || '—'}
                                                                    </div>
                                                                    <div className="font-mono text-[10px] text-slate-400 mt-0.5">{item.Product?.sku}</div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="p-3">
                                                            {item.Location?.name ? (
                                                                <Tag color="warning" className="font-bold border-none text-[10px] py-0.5 px-2 rounded-md m-0">
                                                                    📍 {item.Location.name}
                                                                </Tag>
                                                            ) : <span className="text-slate-400 text-xs">—</span>}
                                                        </td>
                                                        <td className="p-3">
                                                            {item.bestBeforeDate ? (
                                                                <Tag color="cyan" className="font-bold border-none text-[10px] py-0.5 px-2 rounded-md m-0">
                                                                    📅 {getSpecifics(item)}
                                                                </Tag>
                                                            ) : <span className="text-slate-400 text-xs">—</span>}
                                                        </td>
                                                        <td className="p-3 text-center font-mono font-black text-slate-700 text-sm">
                                                            {Math.round(Number(item.quantity))}
                                                            {isMain && (
                                                                <span className="text-[10px] text-slate-400 font-normal ml-0.5"> pcs</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                            {(!viewTaskDetails.SalesOrder?.OrderItems || viewTaskDetails.SalesOrder.OrderItems.length === 0) && (
                                                <tr>
                                                    <td colSpan={4} className="p-6 text-center text-slate-400 font-medium">No items in this order.</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="p-6 text-center text-slate-400 font-medium">Failed to load task details.</div>
                    )}
                </Modal>
                <PackingSlipPrint order={printOrder} />
            </div>
        </MainLayout>
    );
}
