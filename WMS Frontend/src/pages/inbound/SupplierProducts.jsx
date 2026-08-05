import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Card, Modal, Form, message, Space, InputNumber, Upload, Checkbox } from 'antd';
import {
    SearchOutlined,
    PlusOutlined,
    DeleteOutlined,
    UploadOutlined,
    DownloadOutlined,
    LinkOutlined,
} from '@ant-design/icons';
import { apiRequest, API_BASE_URL } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';

const { Search } = Input;

function csvEscape(v) {
    const s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

function bulkPayload(res) {
    const body = res?.data != null ? res.data : res;
    return body?.results;
}

const BULK_IMPORT_CLIENT_HELP = `Nothing was saved. Please check:

• File must be CSV saved as UTF-8 (not Excel .xlsx)
• Columns must include supplier id or supplier name, and internal SKU or product id
• Each SKU must already exist under Products; each supplier must exist under Suppliers

Tip: use Export CSV on this page, then upload that file without edits to confirm the format works.`;

const BULK_IMPORT_NO_DIAG_HINT =
    'We could not load detailed import information from the server. Try refreshing the page and uploading again. If this keeps happening, your IT team may need to confirm the app and server are up to date and connected correctly.';

const BULK_IMPORT_TECH_DETAILS = `If the response is missing importDiagnostics, the browser is often talking to an older API or the wrong server URL.

• In Wms-frontend/.env set VITE_API_URL to your backend (e.g. http://localhost:3001), then restart npm run dev and restart the backend after pulling latest code.
• In the browser: F12 → Network → bulk-upload → inspect Response JSON for created, updated, errors, importDiagnostics.`;

function buildSmartSkipLine(skip) {
    if (!skip || (skip.skippedApprox ?? 0) <= 0) return null;
    const bits = [];
    if (skip.emptyRows) bits.push(`${skip.emptyRows} empty row(s)`);
    if (skip.invalidProductOrSku) bits.push(`${skip.invalidProductOrSku} invalid or missing internal SKU/product`);
    if (skip.supplierNotFound) bits.push(`${skip.supplierNotFound} supplier not found`);
    const fmt = (skip.formatOrMissing || 0) + (skip.other || 0);
    if (fmt) bits.push(`${fmt} format or other issue(s)`);
    if (bits.length === 0) return `0 rows processed. ${skip.skippedApprox} row(s) needed attention.`;
    return `0 rows processed. ${skip.skippedApprox} row(s) skipped — ${bits.join('; ')}.`;
}

export default function SupplierProducts() {
    const { token } = useAuthStore();
    const bulkUploadLock = useRef(false);
    const [loading, setLoading] = useState(false);
    const [importing, setImporting] = useState(false);
    const [mappings, setMappings] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [products, setProducts] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [tablePage, setTablePage] = useState(1);
    const [tablePageSize, setTablePageSize] = useState(10);
    const [createModalOpen, setCreateModalOpen] = useState(false);
    /** true = POST forceCreate — insert every row; duplicate supplier+product keys get unique supplierSku suffixes */
    const [forceCreateImport, setForceCreateImport] = useState(false);
    const [form] = Form.useForm();

    useEffect(() => {
        setTablePage(1);
    }, [searchText]);

    const fetchData = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        try {
            const ts = Date.now();
            const [mapRes, supRes, prodRes] = await Promise.all([
                apiRequest(`/api/supplier-products?_t=${ts}`, { method: 'GET', cache: 'no-store' }, token),
                apiRequest(`/api/suppliers?_t=${ts}`, { method: 'GET', cache: 'no-store' }, token),
                apiRequest(`/api/inventory/products?_t=${ts}`, { method: 'GET', cache: 'no-store' }, token),
            ]);
            const mapList = Array.isArray(mapRes?.data) ? mapRes.data : Array.isArray(mapRes) ? mapRes : [];
            setMappings(mapList);
            setSuppliers(Array.isArray(supRes?.data) ? supRes.data : []);
            setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);
        } catch (err) {
            message.error('Failed to load data');
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleCreate = async (values) => {
        // Since we only have bulk upload in the controller right now, 
        // let's just use the same bulk upload endpoint for single creation as well
        try {
            const product = products.find(p => p.id === values.productId);
            const mapping = {
                supplierId: values.supplierId,
                sku: product?.sku,
                supplierSku: values.supplierSku,
                supplierProductName: values.supplierProductName,
                packSize: values.packSize,
                costPrice: values.costPrice
            };
            const res = await apiRequest('/api/supplier-products/bulk-upload', {
                method: 'POST',
                body: JSON.stringify([mapping])
            }, token);
            const r = bulkPayload(res);
            if (r?.errors?.length && (r.created || 0) + (r.updated || 0) === 0) {
                message.error(r.errors.slice(0, 4).join(' · ') || 'Failed to create mapping');
                return;
            }
            if (r?.errors?.length) message.warning(r.errors.slice(0, 2).join(' · '));
            message.success('Mapping created!');
            setCreateModalOpen(false);
            form.resetFields();
            setSearchText('');
            await fetchData();
        } catch (err) {
            message.error('Failed to create mapping');
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/supplier-products/${id}`, { method: 'DELETE' }, token);
            message.success('Mapping deleted');
            fetchData();
        } catch (err) {
            message.error('Delete failed');
        }
    };

    const handleBulkUpload = async (info) => {
        if (info.file.status !== 'done') return;
        const fileObj = info.file.originFileObj;
        if (!fileObj) {
            message.error('Could not read file — try again');
            return;
        }
        if (bulkUploadLock.current) return;
        bulkUploadLock.current = true;
        try {
            setImporting(true);
            const formData = new FormData();
            formData.append('file', fileObj);
            formData.append('forceCreate', forceCreateImport ? 'true' : 'false');
            formData.append('createNew', forceCreateImport ? '1' : '0');
            const base = (API_BASE_URL || '').replace(/\/$/, '');
            const q = new URLSearchParams();
            if (forceCreateImport) {
                q.set('forceCreate', 'true');
                q.set('createNew', '1');
            }
            const qs = q.toString();
            const response = await fetch(`${base}/api/supplier-products/bulk-upload${qs ? `?${qs}` : ''}`, {
                method: 'POST',
                headers: token ? { Authorization: `Bearer ${token}` } : {},
                body: formData,
            });
            let data;
            try {
                data = await response.json();
            } catch {
                throw new Error('Server returned a non-JSON response. Is the API running?');
            }
            if (!response.ok) {
                throw new Error(data.message || `Upload failed (${response.status})`);
            }
            if (!data.success) {
                throw new Error(data.message || 'Upload failed');
            }
            const r = data.results || {};
            const created = r.created ?? 0;
            const updated = r.updated ?? 0;
            const errs = r.errors || [];
            const emptySkipped = r.emptySkipped ?? 0;
            const succeeded = r.succeededRows ?? created + updated;
            const skip = r.skipSummary;
            const smartLine = buildSmartSkipLine(skip);
            const diag = r.importDiagnostics;
            const fileRowsParsed = diag?.fileRowsParsed ?? r.totalRowsReceived ?? 0;
            const approxDataLines = diag?.approxNonEmptyDataLines;
            const failedRowCount = r.failedRowCount ?? errs.length;
            const attemptedRows = r.attemptedRows ?? Math.max(0, fileRowsParsed - emptySkipped);
            setSearchText('');

            const showDetailModal = (title) => {
                Modal.warning({
                    title,
                    width: 560,
                    content: (
                        <pre style={{ maxHeight: 280, overflow: 'auto', whiteSpace: 'pre-wrap', margin: 0, fontSize: 12 }}>
                            {errs.join('\n')}
                        </pre>
                    ),
                });
            };

            const showZeroSavedModal = () => {
                Modal.warning({
                    title: 'Import did not save any rows',
                    width: 620,
                    okText: 'OK',
                    content: (
                        <div>
                            <p style={{ marginBottom: 12, fontSize: 13, color: 'rgba(0,0,0,0.85)' }}>
                                <strong>Import failed:</strong> 0 rows were processed. This may be due to an outdated connection, the wrong file type, missing columns, or SKUs/suppliers that are not in the system yet. Please verify your file and try again. If the issue persists, contact support.
                            </p>
                            {diag ? (
                                <div
                                    style={{
                                        marginBottom: 14,
                                        padding: 10,
                                        background: '#e6f7ff',
                                        border: '1px solid #91d5ff',
                                        borderRadius: 6,
                                        fontSize: 13,
                                    }}
                                >
                                    <div style={{ marginBottom: 6, fontWeight: 600 }}>What we read from your file</div>
                                    <div>
                                        <strong>Data rows:</strong> {diag.fileRowsParsed ?? 0}
                                        {diag.endpoint ? ` · ${diag.endpoint}` : ''}
                                    </div>
                                    <div style={{ marginTop: 6, wordBreak: 'break-word' }}>
                                        <strong>Columns found:</strong>{' '}
                                        {diag.headerKeys && diag.headerKeys.length
                                            ? diag.headerKeys.join(', ')
                                            : '(none — check that the file is CSV UTF-8, not Excel)'}
                                    </div>
                                    {diag.hint ? <div style={{ marginTop: 6 }}>{diag.hint}</div> : null}
                                </div>
                            ) : (
                                <p style={{ marginBottom: 12, fontSize: 13, color: 'rgba(0,0,0,0.65)' }}>
                                    {BULK_IMPORT_NO_DIAG_HINT}
                                </p>
                            )}
                            <p style={{ whiteSpace: 'pre-line', marginBottom: 12, color: 'rgba(0,0,0,0.85)' }}>
                                {BULK_IMPORT_CLIENT_HELP}
                            </p>
                            <details style={{ marginBottom: 12, fontSize: 12, color: '#595959' }}>
                                <summary style={{ cursor: 'pointer', userSelect: 'none' }}>Technical details (for IT)</summary>
                                <pre
                                    style={{
                                        marginTop: 8,
                                        marginBottom: 0,
                                        whiteSpace: 'pre-wrap',
                                        fontFamily: 'inherit',
                                        fontSize: 12,
                                    }}
                                >
                                    {BULK_IMPORT_TECH_DETAILS}
                                </pre>
                            </details>
                            {smartLine ? <p style={{ marginBottom: 12, fontWeight: 600 }}>{smartLine}</p> : null}
                            {errs.length > 0 ? (
                                <pre
                                    style={{
                                        maxHeight: 220,
                                        overflow: 'auto',
                                        whiteSpace: 'pre-wrap',
                                        margin: 0,
                                        fontSize: 12,
                                        background: '#f5f5f5',
                                        padding: 8,
                                        borderRadius: 4,
                                    }}
                                >
                                    {errs.join('\n')}
                                </pre>
                            ) : null}
                        </div>
                    ),
                });
            };

            if (succeeded === 0) {
                showZeroSavedModal();
            } else {
                if (diag?.parseHeaderUsable === false) {
                    message.warning(
                        'CSV header did not look like the expected columns (supplier + internal SKU / product id). Check comma vs semicolon in the file, or use Export CSV from this page and upload that file.'
                    );
                }
                if (
                    approxDataLines != null &&
                    fileRowsParsed > 0 &&
                    approxDataLines > fileRowsParsed
                ) {
                    message.warning(
                        `CSV read ${fileRowsParsed} record(s) but the file has about ${approxDataLines} data line(s) after the header. If you expected one record per line, fix unquoted commas or stray line breaks — or re-export from this page and upload without opening in Excel.`
                    );
                }
                if (diag?.lineSplitFallbackUsed) {
                    message.info(
                        'Import used a line-based CSV read (helps when Excel adds curly quotes or a stray " merges rows). Check the table; if a row looks wrong, fix the CSV and upload again.'
                    );
                }
                if (emptySkipped > 0) {
                    const details = r.emptySkippedDetails;
                    const sample =
                        Array.isArray(details) && details.length
                            ? ` Example file column names on skipped lines: ${details
                                  .slice(0, 3)
                                  .map((d) => `(line ${d.line}: ${(d.fileColumns || []).join(', ')})`)
                                  .join(' ')}`
                            : '';
                    message.warning(
                        `${emptySkipped} row(s) were skipped: after reading the header, those lines had no supplier + internal SKU / product id mapped.${sample} Use this page’s Export CSV as a template, or rename columns (Supplier / supplierId / sku / productId).`
                    );
                }
                if (errs.length) {
                    message.warning(
                        `Saved ${succeeded} of ${attemptedRows} non-empty row(s) (${created} created, ${updated} updated). ${failedRowCount} row(s) failed — see details.`
                    );
                    showDetailModal('Some rows were skipped');
                } else {
                    const allNonEmptySaved = attemptedRows > 0 && succeeded === attemptedRows;
                    if (forceCreateImport && r.importMode !== 'forceCreate' && updated > 0 && created === 0) {
                        message.warning(
                            'forceCreate server par apply nahi hua — latest Wms-backend deploy karo. Abhi import ne merge (update) kiya.'
                        );
                    }
                    if (r.importMode === 'forceCreate') {
                        message.success(
                            `Force-create: ${created} new row(s), ${updated} updated. Re-upload the same file to grow the table (e.g. 2→4→6); duplicate supplier SKUs become “(1)”, “(2)”…`
                        );
                    } else {
                        message.success(
                            allNonEmptySaved
                                ? `Uploaded ${succeeded} row(s): ${created} created, ${updated} updated (every non-empty row was saved).`
                                : `Uploaded: ${created} created, ${updated} updated — ${succeeded} saved of ${attemptedRows} non-empty row(s) (${fileRowsParsed} CSV record(s) in file). The table shows one row per supplier + product + supplier SKU.`
                        );
                    }
                }
            }
            await fetchData();
        } catch (err) {
            const msg = err?.message || '';
            const netFail =
                msg === 'Failed to fetch' ||
                msg.includes('NetworkError') ||
                err?.name === 'TypeError';
            if (netFail) {
                message.error(
                    'Server tak connect nahi ho paya. Wms-backend folder mein `npm run dev` chalao (port 3001), phir frontend restart karo. Agar pehle se chal raha hai to terminal mein DB error check karo.'
                );
            } else {
                message.error(msg || 'Bulk upload failed');
            }
        } finally {
            bulkUploadLock.current = false;
            setImporting(false);
        }
    };

    const exportCsv = () => {
        // supplierId first so re-upload resolves supplier reliably (same round-trip as Locations export)
        const header = 'supplierId,supplierName,supplierCode,productId,sku,supplierSku,supplierProductName,packSize,costPrice,effectiveDate\n';
        const rows = mappings.map((m) =>
            [
                csvEscape(String(m.supplierId ?? m.Supplier?.id ?? '')),
                csvEscape(m.Supplier?.name),
                csvEscape(m.Supplier?.code ?? ''),
                csvEscape(String(m.productId ?? m.Product?.id ?? '')),
                csvEscape(m.Product?.sku),
                csvEscape(m.supplierSku || ''),
                csvEscape(m.supplierProductName || ''),
                m.packSize,
                m.costPrice,
                m.effectiveDate != null ? csvEscape(String(m.effectiveDate).slice(0, 10)) : '',
            ].join(',')
        ).join('\n');
        const blob = new Blob([`\uFEFF${header}${rows}`], { type: 'text/csv;charset=utf-8' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'supplier_product_mapping.csv';
        a.click();
    };

    const filteredMappings = mappings.filter(m => {
        const q = searchText.toLowerCase();
        return (
            (m.Supplier?.name || '').toLowerCase().includes(q) ||
            (m.Product?.name || '').toLowerCase().includes(q) ||
            (m.Product?.sku || '').toLowerCase().includes(q) ||
            (m.supplierSku || '').toLowerCase().includes(q)
        );
    });

    const columns = [
        { title: 'Supplier', dataIndex: ['Supplier', 'name'], key: 'supplier' },
        { title: 'Internal Product', dataIndex: ['Product', 'name'], key: 'product' },
        { title: 'Internal SKU', dataIndex: ['Product', 'sku'], key: 'sku' },
        { title: 'Supplier SKU', dataIndex: 'supplierSku', key: 'supplierSku' },
        { title: 'Supplier Name', dataIndex: 'supplierProductName', key: 'supplierProductName' },
        { title: 'Pack Size', dataIndex: 'packSize', key: 'packSize' },
        { title: 'Case Cost', dataIndex: 'costPrice', key: 'costPrice', render: (v) => `£${Number(v).toFixed(2)}` },
        { title: 'Unit Cost', key: 'unitCost', render: (_, r) => `£${(Number(r.costPrice || 0) / Number(r.packSize || 1)).toFixed(2)}` },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, r) => (
                <Button type="link" danger icon={<DeleteOutlined />} onClick={() => handleDelete(r.id)} />
            )
        }
    ];

    return (
        <MainLayout>
            <div className="space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-bold flex items-center gap-2">
                            <LinkOutlined className="text-blue-600" /> Supplier Product Mapping
                        </h1>
                        <p className="text-gray-500">
                            Export CSV, edit, then bulk upload — same flow as warehouse locations. Internal SKUs must already exist under Products.
                        </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                        <Checkbox
                            checked={forceCreateImport}
                            onChange={(e) => setForceCreateImport(e.target.checked)}
                            className="text-sm"
                        >
                            <span className="font-medium text-gray-800">Always create new rows</span>
                            <span className="text-gray-500 font-normal"> (forceCreate)</span>
                        </Checkbox>
                        <div className="text-[11px] text-gray-500 max-w-md text-right pl-6">
                            Off: merge by supplier + product + supplier SKU. On: every CSV line inserts — re-upload same file grows the table (2→4→6…); colliding SKUs get “(1)”, “(2)”.
                        </div>
                        <Space>
                            <Upload customRequest={({ onSuccess }) => onSuccess('ok')} onChange={handleBulkUpload} showUploadList={false} disabled={importing}>
                                <Button icon={<UploadOutlined />} loading={importing}>Bulk Upload CSV</Button>
                            </Upload>
                            <Button icon={<DownloadOutlined />} onClick={exportCsv}>Export CSV</Button>
                            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModalOpen(true)}>New Mapping</Button>
                        </Space>
                    </div>
                </div>

                <Card>
                    <Search
                        placeholder="Search mapping..."
                        onChange={(e) => setSearchText(e.target.value)}
                        className="max-w-md mb-4"
                        prefix={<SearchOutlined />}
                        allowClear
                    />
                    <Table
                        columns={columns}
                        dataSource={filteredMappings}
                        rowKey="id"
                        loading={loading || importing}
                        pagination={{
                            current: tablePage,
                            pageSize: tablePageSize,
                            total: filteredMappings.length,
                            showSizeChanger: true,
                            pageSizeOptions: ['10', '20', '50', '100'],
                            showTotal: (total) => `Total ${total} mapping${total === 1 ? '' : 's'}`,
                            onChange: (page, size) => {
                                setTablePage(page);
                                if (size !== tablePageSize) {
                                    setTablePageSize(size);
                                    setTablePage(1);
                                }
                            },
                        }}
                    />
                </Card>

                <Modal
                    title="Create Supplier Mapping"
                    open={createModalOpen}
                    maskClosable={false}
                    onCancel={() => {
                        setCreateModalOpen(false);
                        form.resetFields();
                    }}
                    onOk={() => form.submit()}
                >
                    <Form form={form} layout="vertical" onFinish={handleCreate}>
                        <Form.Item name="supplierId" label="Supplier" rules={[{ required: true }]}>
                            <Select showSearch optionFilterProp="label" options={suppliers.map(s => ({ value: s.id, label: s.name }))} />
                        </Form.Item>
                        <Form.Item name="productId" label="Internal Product" rules={[{ required: true }]}>
                            <Select showSearch optionFilterProp="label" options={products.map(p => ({ value: p.id, label: `${p.name} (${p.sku})` }))} />
                        </Form.Item>
                        <Form.Item name="supplierSku" label="Supplier SKU">
                            <Input placeholder="Supplier's SKU code..." />
                        </Form.Item>
                        <Form.Item name="supplierProductName" label="Supplier Product Name">
                            <Input placeholder="Supplier's product name..." />
                        </Form.Item>
                        <div className="grid grid-cols-2 gap-4">
                            <Form.Item name="packSize" label="Pack Size" initialValue={1}>
                                <InputNumber min={1} className="w-full" />
                            </Form.Item>
                            <Form.Item name="costPrice" label="Case Cost (£)" initialValue={0}>
                                <InputNumber min={0} step={0.01} className="w-full" addonBefore="£" />
                            </Form.Item>
                        </div>
                    </Form>
                </Modal>
            </div>
        </MainLayout>
    );
}
