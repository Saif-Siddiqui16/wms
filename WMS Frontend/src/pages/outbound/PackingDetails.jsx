import React, { useState, useEffect, useCallback } from 'react';
import { Button, Tag, Card, Space, message, Table } from 'antd';
import { ArrowLeftOutlined, PrinterOutlined, InboxOutlined, EnvironmentOutlined, InfoCircleOutlined, MailOutlined, PhoneOutlined, LoadingOutlined, RocketOutlined } from '@ant-design/icons';
import { useNavigate, useParams, Link } from 'react-router-dom';
import Barcode from 'react-barcode';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest } from '../../api/client';
import { formatCustomerName } from '../../utils';
import PackingSlipPrint from '../../components/PackingSlipPrint';

// Generates premium geometric visual identicons for products based on their SKU/Name
const renderProductIdenticon = (sku, name) => {
    const hash = String(sku || name).split('').reduce((acc, char) => char.charCodeAt(0) + (acc << 5) - acc, 0);
    const hue = Math.abs(hash % 360);
    const color1 = `hsl(${hue}, 70%, 55%)`;
    const color2 = `hsl(${(hue + 60) % 360}, 80%, 40%)`;

    return (
        <div className="w-12 h-12 rounded-xl flex items-center justify-center overflow-hidden shadow-inner relative flex-shrink-0" style={{ background: `linear-gradient(135deg, ${color1}, ${color2})` }}>
            <svg className="w-full h-full opacity-25 absolute inset-0" viewBox="0 0 100 100">
                <polygon points="50,15 90,85 10,85" fill="#fff" />
                <circle cx="50" cy="50" r="25" fill="#fff" />
                <rect x="25" y="25" width="50" height="50" transform="rotate(45 50 50)" fill="#fff" />
            </svg>
            <span className="text-white font-extrabold text-xs relative z-10 uppercase select-none">
                {String(sku || name || 'PR').slice(0, 2)}
            </span>
        </div>
    );
};

export default function PackingDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [taskDetails, setTaskDetails] = useState(null);
    const [printOrder, setPrintOrder] = useState(null);
    const [printing, setPrinting] = useState(false);

    const fetchTaskDetails = useCallback(async () => {
        if (!token || !id) return;
        try {
            setLoading(true);
            const res = await apiRequest(`/api/packing/${id}`, { method: 'GET' }, token);
            const fullTask = res?.data ?? res;
            setTaskDetails(fullTask);
        } catch (err) {
            message.error(err.message || 'Failed to load complete task details');
            navigate('/packing');
        } finally {
            setLoading(false);
        }
    }, [token, id, navigate]);

    useEffect(() => {
        fetchTaskDetails();
    }, [fetchTaskDetails]);

    const handlePrintPackingSlip = async (order) => {
        if (!order || !order.id) return;
        setPrinting(true);
        try {
            await apiRequest(`/api/orders/sales/${order.id}/printed`, { method: 'POST' }, token);
            const res = await apiRequest(`/api/orders/sales/${order.id}`, { method: 'GET' }, token);
            const fullOrder = res?.data ?? res;
            setPrintOrder(fullOrder);
            fetchTaskDetails();
            setTimeout(() => {
                window.print();
                setPrinting(false);
            }, 800);
        } catch (err) {
            message.error('Failed to load full order details for printing');
            setPrinting(false);
        }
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

    if (loading) {
        return (
            <MainLayout>
                <div className="py-24 text-center text-slate-500 font-semibold flex flex-col items-center justify-center gap-3">
                    <LoadingOutlined className="text-4xl text-indigo-600 animate-spin" />
                    <span className="text-slate-600 text-sm">Loading complete packing details...</span>
                </div>
            </MainLayout>
        );
    }

    if (!taskDetails) {
        return (
            <MainLayout>
                <div className="py-12 text-center text-slate-400 font-medium">Failed to load task details.</div>
            </MainLayout>
        );
    }

    const order = taskDetails.SalesOrder || {};
    const fullNum = order.orderNumber || '';
    const parts = fullNum.split('-');
    const shortCode = parts[parts.length - 1] || fullNum;

    return (
        <MainLayout>
            <div className="space-y-6 max-w-5xl mx-auto pb-12 animate-in fade-in duration-300">
                {/* Back and Page Header Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <Button 
                        type="text" 
                        icon={<ArrowLeftOutlined />} 
                        onClick={() => navigate('/packing')}
                        className="flex items-center text-slate-600 hover:text-indigo-600 font-semibold text-sm rounded-xl pl-0"
                    >
                        Back to Packing List
                    </Button>

                    <Space size="middle">
                        {taskDetails.status !== 'PACKED' && (
                            <Button 
                                type="primary" 
                                size="large"
                                className="bg-indigo-600 border-indigo-600 hover:bg-indigo-700 text-xs sm:text-sm font-semibold rounded-xl px-5 h-10 flex items-center justify-center"
                                onClick={() => navigate(`/packing/${taskDetails.id}`)}
                            >
                                <InboxOutlined className="mr-1" /> Open Packing Workspace
                            </Button>
                        )}
                        {/* <Button 
                            icon={<PrinterOutlined />} 
                            onClick={() => handlePrintPackingSlip(order)} 
                            type="primary" 
                            size="large"
                            className="bg-amber-600 border-amber-600 hover:bg-amber-700 hover:border-amber-700 text-xs sm:text-sm font-semibold rounded-xl px-5 h-10 flex items-center justify-center"
                            loading={printing}
                        >
                            Print Packing Slip
                        </Button> */}
                    </Space>
                </div>

                {/* Top Info Banner containing generated barcode */}
                <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 p-6 rounded-2xl text-white shadow-md flex flex-col md:flex-row justify-between items-center gap-6">
                    <div className="space-y-3 text-center md:text-left">
                        <div>
                            <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">Task / Packing Order ID</div>
                            <div className="flex items-center justify-center md:justify-start gap-2 mt-1">
                                <Tag color="purple" className="font-mono font-bold m-0 border-none bg-indigo-500/20 text-indigo-300 text-sm px-2.5 py-0.5">
                                    PL-{String(taskDetails.id).slice(0, 8)}
                                </Tag>
                                <span className="font-mono text-slate-200 text-sm font-bold">{order.orderNumber}</span>
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">Fulfillment Status</div>
                            <Tag color={(taskDetails.status || '').toUpperCase() === 'PACKED' ? 'green' : 'blue'} className="font-black mt-1.5 m-0 uppercase px-4 py-1 rounded-full border-none text-xs">
                                {(taskDetails.status || 'PENDING').toUpperCase()}
                            </Tag>
                        </div>
                    </div>

                    {/* Barcode representation */}
                    <div className="bg-white p-4 rounded-xl shadow-inner flex flex-col items-center border border-slate-700/30">
                        <div className="bg-transparent overflow-hidden">
                            <Barcode 
                                value={shortCode}
                                format="CODE128"
                                width={1.8}
                                height={50}
                                fontSize={11}
                                margin={0}
                                background="transparent"
                            />
                        </div>
                        <span className="text-[9px] font-bold text-slate-400 mt-1 uppercase tracking-widest">Scan code to open task</span>
                    </div>
                </div>

                {/* Special Instructions Alert (if notes exist) */}
                {order.notes && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-2xl flex items-start gap-3 shadow-sm">
                        <InfoCircleOutlined className="text-amber-600 mt-0.5 text-lg flex-shrink-0" />
                        <div>
                            <div className="font-extrabold text-xs uppercase tracking-wider text-amber-800">Special Instructions / Customer Notes</div>
                            <div className="text-xs text-amber-700 mt-0.5 leading-relaxed">{order.notes}</div>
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
                        <Card className="rounded-2xl border-slate-100 shadow-sm relative overflow-hidden flex flex-col justify-between" bodyStyle={{ padding: '20px', minHeight: '210px' }}>
                            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50/20 rounded-full blur-2xl pointer-events-none"></div>
                            <div className="space-y-2">
                                <div className="font-black text-slate-800 text-base">{order.recipientName || '—'}</div>
                                <div className="text-slate-600 text-xs leading-relaxed space-y-0.5">
                                    {order.addressLine1 && <div>{order.addressLine1}</div>}
                                    {order.addressLine2 && <div>{order.addressLine2}</div>}
                                    {order.addressLine3 && <div>{order.addressLine3}</div>}
                                    <div>{order.town}{order.county ? `, ${order.county}` : ''}</div>
                                    <div className="font-bold text-slate-800 mt-1.5 text-sm">{order.postcode}</div>
                                    <div className="text-[10px] uppercase font-bold text-slate-400 mt-1">{order.country || 'UNITED KINGDOM'}</div>
                                </div>
                            </div>
                            
                            {/* Contact Details */}
                            {(order.phone || order.email) && (
                                <div className="pt-3 border-t border-slate-100 space-y-1.5 text-[11px] mt-4">
                                    {order.email && (
                                        <div className="flex items-center gap-2 text-slate-500 truncate">
                                            <MailOutlined className="text-slate-400 text-xs flex-shrink-0" />
                                            <span className="truncate hover:text-indigo-600 cursor-pointer">{order.email}</span>
                                        </div>
                                    )}
                                    {order.phone && (
                                        <div className="flex items-center gap-2 text-slate-500">
                                            <PhoneOutlined className="text-slate-400 text-xs flex-shrink-0" />
                                            <span>{order.phone}</span>
                                        </div>
                                    )}
                                </div>
                            )}
                        </Card>
                    </div>

                    {/* Logistics Details */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-1.5 text-xs uppercase font-extrabold text-indigo-600 tracking-wider">
                            <InboxOutlined />
                            <span>Logistics & Assignment</span>
                        </div>
                        <div className="grid grid-cols-2 gap-4" style={{ minHeight: '210px' }}>
                            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
                                <div>
                                    <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Courier & Service</div>
                                    <div className="font-extrabold text-slate-800 text-sm mt-1 truncate" title={order.courierName}>
                                        {order.courierName || '—'}
                                    </div>
                                </div>
                                <div className="text-[10px] text-indigo-600 font-semibold truncate mt-1 bg-indigo-50 px-2 py-1 rounded-lg" title={order.courierService}>
                                    {order.courierService || '—'}
                                </div>
                            </div>
                            
                            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
                                <div>
                                    <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Assigned Packer</div>
                                    <div className="font-extrabold text-slate-800 text-sm mt-1">
                                        {taskDetails.User?.name || 'Unassigned'}
                                    </div>
                                </div>
                                <div className="text-[9px] text-slate-400 truncate mt-1 bg-slate-50 px-2 py-0.5 rounded">
                                    {taskDetails.User?.email || '—'}
                                </div>
                            </div>

                            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Weight (Est)</div>
                                <div className="font-mono font-black text-slate-800 text-base mt-1.5">
                                    {order.totalWeight ? `${Number(order.totalWeight).toFixed(3)} KG` : '—'}
                                </div>
                                <div className="text-[9px] text-slate-400 mt-1">Auto weight validation</div>
                            </div>

                            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Parcels Count</div>
                                <div className="font-mono font-black text-slate-800 text-base mt-1.5">
                                    {order.noOfParcels || 1} Box(es)
                                </div>
                                <div className="text-[9px] text-slate-400 mt-1">Adjustable in workspace</div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Additional Logistics Metadata */}
                <Card className="rounded-2xl border border-slate-100 shadow-sm" bodyStyle={{ padding: '16px' }}>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                        <div>
                            <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Order Date:</span>
                            <span className="font-mono text-slate-700 font-black ml-1.5 block md:inline mt-0.5 md:mt-0">{order.orderDate || '—'}</span>
                        </div>
                        <div>
                            <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Despatch By:</span>
                            <span className="font-mono text-slate-700 font-black ml-1.5 block md:inline mt-0.5 md:mt-0">{order.requiredDespatchDate || '—'}</span>
                        </div>
                        <div>
                            <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Delivery Date:</span>
                            <span className="font-mono text-slate-700 font-black ml-1.5 block md:inline mt-0.5 md:mt-0">{order.requiredDeliveryDate || order.requiredDate || '—'}</span>
                        </div>
                        <div>
                            <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Sales Channel:</span>
                            <Tag className="font-mono border-none bg-slate-100 text-slate-600 m-0 px-2.5 py-0.5 text-[9px] font-black uppercase ml-1.5">
                                {order.salesChannel || 'DIRECT'}
                            </Tag>
                        </div>
                    </div>
                </Card>

                {/* Items Table */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="text-xs uppercase font-extrabold text-indigo-600 tracking-wider">Order Items List</div>
                        <Tag color="indigo" className="font-black text-[10px] m-0 border-none px-3 py-1 rounded-lg uppercase">
                            {order.OrderItems?.length || 0} Products
                        </Tag>
                    </div>
                    <Card className="rounded-2xl border border-slate-100 shadow-sm overflow-hidden" bodyStyle={{ padding: '0px' }}>
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-extrabold uppercase text-[9px] tracking-wider">
                                    <th className="p-4 pl-6">Product SKU & Name</th>
                                    <th className="p-4">Location</th>
                                    <th className="p-4">Best Before</th>
                                    <th className="p-4 text-center pr-6">Qty</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(order.OrderItems || []).map((item, idx) => {
                                    const isMain = !(item.Product?.sku || '').startsWith('>');
                                    return (
                                        <tr key={item.id || idx} className="border-b border-slate-50 hover:bg-slate-50/30">
                                            <td className="p-4 pl-6">
                                                <div className="flex items-center gap-4">
                                                    {renderProductIdenticon(item.Product?.sku, item.Product?.name)}
                                                    <div>
                                                        <div className={`text-slate-800 text-sm ${isMain ? 'font-bold' : 'font-normal text-slate-500'}`}>
                                                            {item.Product?.name || '—'}
                                                        </div>
                                                        <div className="font-mono text-[10px] text-slate-400 mt-0.5">{item.Product?.sku}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-4">
                                                {item.Location?.name ? (
                                                    <Tag color="warning" className="font-bold border-none text-[10px] py-0.5 px-2.5 rounded-md m-0">
                                                        📍 {item.Location.name}
                                                    </Tag>
                                                ) : <span className="text-slate-400">—</span>}
                                            </td>
                                            <td className="p-4">
                                                {item.bestBeforeDate ? (
                                                    <Tag color="cyan" className="font-bold border-none text-[10px] py-0.5 px-2.5 rounded-md m-0">
                                                        📅 {getSpecifics(item)}
                                                    </Tag>
                                                ) : <span className="text-slate-400">—</span>}
                                            </td>
                                            <td className="p-4 text-center pr-6 font-mono font-black text-slate-700 text-sm">
                                                {Math.round(Number(item.quantity))}
                                                {isMain && (
                                                    <span className="text-[10px] text-slate-400 font-normal ml-0.5"> pcs</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {(!order.OrderItems || order.OrderItems.length === 0) && (
                                    <tr>
                                        <td colSpan={4} className="p-8 text-center text-slate-400 font-medium">No items in this order.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </Card>
                </div>
            </div>
            <PackingSlipPrint order={printOrder} />
        </MainLayout>
    );
}
