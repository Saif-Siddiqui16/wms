import React, { useState, useCallback } from 'react';
import { Card, Button, Upload, Steps, Table, Alert, Space, App, Tag, Tooltip } from 'antd';
import {
    ArrowLeftOutlined,
    DownloadOutlined,
    UploadOutlined,
    FileExcelOutlined,
    CheckCircleOutlined,
    InboxOutlined,
    PlusCircleOutlined,
    MinusCircleOutlined,
    ExclamationCircleOutlined
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';

const TEMPLATE_HEADERS = [
    'SKU', 'Product Name', 'Warehouse', 'Location', 'BB Date', 'Batch Number', 'Quantity', 'Client'
];

function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return { headers: [], rows: [] };

    const parseLine = (line) => {
        const result = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (char === ',' && !inQuotes) {
                result.push(cur.trim());
                cur = '';
            } else {
                cur += char;
            }
        }
        result.push(cur.trim());
        return result;
    };

    const headers = parseLine(lines[0]);
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const values = parseLine(lines[i]);
        const row = {};
        headers.forEach((h, j) => {
            if (h) {
                // strip quotes
                let val = values[j] !== undefined ? values[j] : '';
                if (val.startsWith('"') && val.endsWith('"')) {
                    val = val.slice(1, -1);
                }
                row[h.trim()] = val;
            }
        });
        rows.push(row);
    }
    return { headers, rows };
}

function rowToStock(row) {
    const get = (keys) => {
        if (!Array.isArray(keys)) keys = [keys];
        for (const k of keys) {
            if (row[k] !== undefined && row[k] !== '' && row[k] !== null) {
                return String(row[k]).trim();
            }
            const foundKey = Object.keys(row).find(rk => rk.toLowerCase().trim() === k.toLowerCase().trim());
            if (foundKey && row[foundKey] !== undefined && row[foundKey] !== '' && row[foundKey] !== null) {
                return String(row[foundKey]).trim();
            }
        }
        return null;
    };

    const getNum = (keys) => {
        const v = get(keys);
        if (v === null || v === '') return null;
        const n = Number(v.replace(/[^0-9.-]/g, ''));
        return isNaN(n) ? null : n;
    };

    const product = get(['SKU', 'sku', 'Product SKU', 'product sku', 'Product', 'product', 'Product Name', 'product name']);
    const warehouse = get(['Warehouse', 'warehouse', 'Warehouse Code', 'warehouse code']);
    const location = get(['Location', 'location', 'Location Code', 'location code']);
    const quantity = getNum(['Quantity', 'quantity', 'Qty', 'qty', 'Stock', 'stock', 'Booked Quantity', 'Amount']);
    const client = get(['Client', 'client', 'Client Code', 'client code', 'Client Name', 'client name', 'Customer', 'customer']);

    if (!product || !warehouse || !location || quantity === null || !client) return null;

    return {
        product,
        warehouse,
        location,
        quantity,
        client,
        batchNumber: get(['Batch Number', 'batch number', 'Batch ID', 'batch id', 'BatchId', 'batchId', 'Lot Number', 'lot number']),
        bestBeforeDate: get(['BB Date', 'bb date', 'Best Before Date', 'best before date', 'Expiry Date', 'expiry date', 'Best Before', 'best before']),
    };
}

export default function ImportExportInventory() {
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const { message } = App.useApp();
    const [step, setStep] = useState(0);
    const [fileList, setFileList] = useState([]);
    const [parsedRows, setParsedRows] = useState([]);
    const [importResult, setImportResult] = useState(null);
    const [importing, setImporting] = useState(false);

    const downloadTemplate = useCallback(() => {
        const headerLine = TEMPLATE_HEADERS.join(',');
        const exampleRows = [
            ['SKU-001', 'Chocolate Bars', 'Warehouse A', 'LOC-A-01', '2027-12-31', 'BATCH-9988', '150', 'Client Alpha Ltd'],
            ['SKU-002', 'Perishable Juice', 'Warehouse B', 'LOC-B-05', '26/08/2026', 'BATCH-1122', '-40', 'Client Beta Corp'],
            ['SKU-003', 'Storage Boxes', 'Warehouse A', 'LOC-A-02', '', '', '200', 'Client Alpha Ltd']
        ];
        const escape = (v) => (v == null || v === '' ? '' : (String(v).includes(',') || String(v).includes('"') ? `"${String(v).replace(/"/g, '""')}"` : v));
        const csv = '\uFEFF' + [headerLine, ...exampleRows.map((row) => row.map(escape).join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'inventory-bulk-adjustment-template.csv';
        a.click();
        URL.revokeObjectURL(url);
        message.success('Stock adjustment CSV template downloaded.');
    }, [message]);

    const handleFileUpload = (file) => {
        setFileList([{ uid: '1', name: file.name, status: 'done' }]);
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result || '';
                const { rows } = parseCSV(text);
                if (rows.length === 0) {
                    message.warning('No data rows in CSV file');
                    setFileList([]);
                    return;
                }
                setParsedRows(rows);
                setStep(1);
                message.success(`${rows.length} row(s) loaded`);
            } catch (err) {
                message.error('Failed to read CSV file');
                setFileList([]);
            }
        };
        reader.readAsText(file);
        return false;
    };

    const handleImport = async () => {
        if (!token || parsedRows.length === 0) return;

        setImporting(true);
        try {
            const stocks = parsedRows.map((row) => rowToStock(row)).filter(Boolean);
            if (stocks.length === 0) {
                message.error('No valid rows found. Ensure SKU, Warehouse, Location, Quantity, and Client are present for each row.');
                setImporting(false);
                return;
            }
            const res = await apiRequest('/api/inventory/stock/bulk', {
                method: 'POST',
                body: JSON.stringify({ stocks }),
            }, token);
            
            const data = res?.data ?? res;
            setImportResult(data);
            setStep(2);
            message.success(`Processing complete: ${data.successCount} adjustment(s) made successfully.`);
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Bulk adjustment failed');
        } finally {
            setImporting(false);
        }
    };

    const steps = [
        { title: 'Upload CSV', icon: <UploadOutlined /> },
        { title: 'Review Adjustments', icon: <FileExcelOutlined /> },
        { title: 'Processing Complete', icon: <CheckCircleOutlined /> },
    ];

    const previewColumns = [
        {
            title: 'Product (SKU/Name)',
            key: 'product',
            render: (_, r) => {
                const mapped = rowToStock(r);
                return mapped ? (
                    <div>
                        <div className="font-semibold text-blue-600">{mapped.product}</div>
                        {r['Product Name'] && <div className="text-xs text-gray-400">{r['Product Name']}</div>}
                    </div>
                ) : <span className="text-red-500 font-mono text-xs">Missing SKU</span>;
            }
        },
        {
            title: 'Warehouse & Location',
            key: 'wh_loc',
            render: (_, r) => {
                const mapped = rowToStock(r);
                return mapped ? (
                    <div>
                        <div className="text-xs text-gray-700 font-medium">WH: {mapped.warehouse}</div>
                        <div className="text-xs text-gray-500">Bin: {mapped.location}</div>
                    </div>
                ) : <span className="text-red-500 text-xs">Missing Warehouse/Bin</span>;
            }
        },
        {
            title: 'Batch ID & BB Date',
            key: 'batch_date',
            render: (_, r) => {
                const mapped = rowToStock(r);
                if (!mapped) return '—';
                return (
                    <div>
                        <div className="text-xs font-mono">{mapped.batchNumber || <span className="text-gray-300">No Batch</span>}</div>
                        {mapped.bestBeforeDate && <div className="text-[10px] text-gray-400">Exp: {mapped.bestBeforeDate}</div>}
                    </div>
                );
            }
        },
        {
            title: 'Client (Stock Owner)',
            key: 'client',
            render: (_, r) => {
                const mapped = rowToStock(r);
                return mapped ? <Tag color="geekblue">{mapped.client}</Tag> : <span className="text-red-500 text-xs">Missing Client</span>;
            }
        },
        {
            title: 'Quantity / Action',
            key: 'qty_action',
            align: 'right',
            render: (_, r) => {
                const mapped = rowToStock(r);
                if (!mapped) return '—';
                const qty = mapped.quantity;
                const isAdd = qty > 0;
                return (
                    <div className="flex flex-col items-end">
                        <span className={`font-bold ${isAdd ? 'text-green-600' : 'text-rose-600'}`}>
                            {isAdd ? `+${qty}` : qty}
                        </span>
                        <span className="text-[10px] uppercase tracking-wide">
                            {isAdd ? (
                                <span className="text-green-500 font-medium flex items-center gap-1">
                                    <PlusCircleOutlined /> Add Stock
                                </span>
                            ) : (
                                <span className="text-rose-500 font-medium flex items-center gap-1">
                                    <MinusCircleOutlined /> Remove Stock
                                </span>
                            )}
                        </span>
                    </div>
                );
            }
        }
    ];

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-500 pb-12 max-w-7xl mx-auto">
                <div className="flex items-center justify-between">
                    <div>
                        <Link to="/inventory" className="flex items-center gap-2 text-slate-600 hover:text-blue-600 font-medium mb-2 transition-colors">
                            <ArrowLeftOutlined /> Back to Inventory
                        </Link>
                        <h1 className="text-2xl font-medium text-blue-600">Bulk Stock Adjustments (CSV Migration)</h1>
                        <p className="text-gray-500 text-sm">Bulk import / adjust warehouse inventory levels by locations, best before dates, batch numbers, and stock owner clients.</p>
                    </div>
                    <Button type="primary" icon={<DownloadOutlined />} onClick={downloadTemplate} className="bg-blue-600 border-blue-600 hover:bg-blue-700 rounded-lg">
                        Download CSV template
                    </Button>
                </div>

                <Steps current={step} items={steps} className="mb-8" />

                {step === 0 && (
                    <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                        <Alert
                            type="info"
                            showIcon
                            message="Inventory Bulk Migration & Booking Flow"
                            description={
                                <div className="mt-2 text-sm text-gray-700 space-y-2">
                                    <p>During the software migration or when adjusting stock levels, use this secure CSV workflow instead of manual clicks.</p>
                                    <ul className="list-disc list-inside space-y-1 pl-2">
                                        <li><strong>Positive Quantities (&gt;0):</strong> Automatically creates or increments the stock row at the specific bin location for the assigned Client.</li>
                                        <li><strong>Negative Quantities (&lt;0):</strong> Deducts / books out the stock from the specific location, batch, and client combination.</li>
                                        <li><strong>Fields required:</strong> Product (SKU), Warehouse, Location, Quantity, Client. Batch ID and Expiry Date are mandatory for tracked / perishable items.</li>
                                        <li><strong>Safe validations:</strong> Verifies SKU, warehouses, locations, and clients in the system. Ensures heat-sensitive stock only goes into temperature-safe locations.</li>
                                    </ul>
                                </div>
                            }
                            className="mb-6 border-blue-100 bg-blue-50/50"
                        />
                        <Upload.Dragger
                            accept=".csv"
                            fileList={fileList}
                            beforeUpload={(file) => { handleFileUpload(file); return false; }}
                            onRemove={() => { setFileList([]); setParsedRows([]); }}
                            maxCount={1}
                            className="bg-gray-50 hover:border-blue-400 transition-colors py-8 rounded-lg border-dashed"
                        >
                            <p className="ant-upload-drag-icon"><InboxOutlined className="text-4xl text-blue-500" /></p>
                            <p className="ant-upload-text font-medium text-slate-700">Click or drag stock CSV file here to upload</p>
                            <p className="ant-upload-hint text-xs text-gray-400">Only standard CSV format is supported.</p>
                        </Upload.Dragger>
                    </Card>
                )}

                {step === 1 && (
                    <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="font-semibold text-slate-800 text-base">Review CSV Rows ({parsedRows.length} rows loaded)</h3>
                            <Space>
                                <Button onClick={() => { setStep(0); setParsedRows([]); setFileList([]); }} className="rounded-lg">Cancel</Button>
                                <Button type="primary" loading={importing} onClick={handleImport} className="bg-blue-600 border-blue-600 hover:bg-blue-700 rounded-lg">
                                    Process Stock Adjustments
                                </Button>
                            </Space>
                        </div>
                        <Table
                            size="small"
                            dataSource={parsedRows.map((r, i) => ({ ...r, key: i }))}
                            columns={previewColumns}
                            pagination={{ pageSize: 15 }}
                            scroll={{ x: 'max-content' }}
                            className="border border-gray-100 rounded-lg overflow-hidden"
                        />
                    </Card>
                )}

                {step === 2 && importResult && (
                    <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                        <div className="text-center py-8">
                            <CheckCircleOutlined className="text-5xl text-green-500 mb-4" />
                            <h3 className="text-xl font-bold text-slate-800 mb-2">Adjustments processed successfully!</h3>
                            <div className="flex justify-center gap-6 my-4">
                                <div className="bg-emerald-50 px-4 py-2 border border-emerald-100 rounded-lg">
                                    <div className="text-xs text-emerald-700 font-medium">Successful Entries</div>
                                    <div className="text-2xl font-bold text-emerald-800">{importResult.successCount}</div>
                                </div>
                                <div className="bg-rose-50 px-4 py-2 border border-rose-100 rounded-lg">
                                    <div className="text-xs text-rose-700 font-medium">Failed Entries</div>
                                    <div className="text-2xl font-bold text-rose-800">{importResult.failedCount}</div>
                                </div>
                            </div>
                            
                            {importResult.errors?.length > 0 && (
                                <div className="max-w-2xl mx-auto my-6 text-left">
                                    <Alert
                                        type="warning"
                                        showIcon
                                        message={`${importResult.errors.length} adjustments skipped due to validation issues`}
                                        description={
                                            <div className="max-h-60 overflow-y-auto space-y-1.5 mt-2 font-mono text-xs text-amber-900 pr-2">
                                                {importResult.errors.map((e, i) => (
                                                    <div key={i} className="flex gap-2 bg-amber-50 p-2 rounded border border-amber-100/50">
                                                        <span className="font-bold shrink-0 text-amber-700">Row {e.row}:</span>
                                                        <span>{e.message}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        }
                                        className="border-amber-100 bg-amber-50/50 rounded-lg"
                                    />
                                </div>
                            )}

                            <Space className="mt-4">
                                <Button onClick={() => { setStep(0); setParsedRows([]); setImportResult(null); setFileList([]); }} className="rounded-lg">Import another CSV</Button>
                                <Button type="primary" onClick={() => navigate('/inventory')} className="bg-blue-600 border-blue-600 hover:bg-blue-700 rounded-lg">Go to Inventory Dashboard</Button>
                            </Space>
                        </div>
                    </Card>
                )}
            </div>
        </MainLayout>
    );
}
