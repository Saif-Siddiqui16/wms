import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Card, Modal, Form, message, Drawer, Space, InputNumber, Progress, Popconfirm, Tooltip, Divider, Typography, Alert } from 'antd';
import {
    SearchOutlined,
    ReloadOutlined,
    EyeOutlined,
    DeleteOutlined,
    InboxOutlined,
    FileTextOutlined,
    CloseCircleOutlined,
    InfoCircleOutlined,
    TruckOutlined,
    CalendarOutlined,
    BarcodeOutlined,
    CheckCircleOutlined,
    EnvironmentOutlined,
    FireOutlined,
    DeploymentUnitOutlined,
    DownloadOutlined,
    UploadOutlined,
    ArrowLeftOutlined,
    PlusOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { formatDate, getStatusColor } from '../../utils';
import { useAuthStore } from '../../store/authStore';
import { MainLayout } from '../../components/layout/MainLayout';
import { apiRequest, apiUrl, downloadFile } from '../../api/client';

const { Search } = Input;
const { Option } = Select;
const { Title } = Typography;

function isTruthyYes(value) {
    const normalized = String(value == null ? '' : value).trim().toLowerCase();
    return ['yes', 'true', '1', 'y', 'on'].includes(normalized);
}

function grStatusColor(s) {
    const t = (s || '').toLowerCase();
    if (t === 'pending') return 'orange';
    if (t === 'in_progress') return 'blue';
    if (t === 'completed') return 'green';
    return 'default';
}

function getLocalDateString(dateVal) {
    if (!dateVal) return null;
    if (typeof dateVal === 'string') {
        return dateVal.split('T')[0];
    }
    return dateVal;
}

function normalizeGRN(gr) {
    const items = (gr.GoodsReceiptItems || []).map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.Product?.name || i.productName,
        productSku: i.Product?.sku || i.productSku,
        expectedQty: i.expectedQty,
        receivedQty: i.receivedQty,
        qualityStatus: i.qualityStatus,
    }));
    const totalDamaged = items
        .filter((i) => (i.qualityStatus || '').toUpperCase() === 'DAMAGED')
        .reduce((s, i) => s + (Number(i.receivedQty) || 0), 0);
    return {
        id: gr.id,
        grNumber: gr.grNumber,
        poNumber: gr.PurchaseOrder?.poNumber || gr.poNumber || '-',
        supplier: gr.PurchaseOrder?.Supplier?.name || gr.PurchaseOrder?.supplierName || '-',
        status: (gr.status || 'pending').toLowerCase(),
        totalExpected: Number(gr.totalExpected) || 0,
        totalReceived: Number(gr.totalReceived) || 0,
        scannedProgress: (gr.GoodsReceiptItems || []).reduce((s, i) => s + (Number(i.qtyToBook) || 0), 0),
        totalDamaged,
        notes: gr.notes,
        warehouse: gr.Warehouse?.name || '-',
        warehouseId: gr.warehouseId,
        deliveryType: gr.deliveryType || 'carton',
        eta: gr.eta,
        receivedDate: (gr.status || '').toLowerCase() === 'completed' ? gr.updatedAt : null,
        items: (gr.GoodsReceiptItems || []).map(i => ({
            ...i,
            productName: i.Product?.name || i.productName,
            productSku: i.Product?.sku || i.productSku,
            qtyToBook: i.qtyToBook != null ? Number(i.qtyToBook) : 0,
            packSize: i.packSize || i.Product?.packSize || 1,
            batchId: i.batchId,
            bestBeforeDate: i.bestBeforeDate,
            locationId: i.locationId,
            qualityStatus: i.qualityStatus || 'GOOD',
            requireBatchTracking: isTruthyYes(i.Product?.requireBatchTracking),
            isPerishable: isTruthyYes(i.Product?.isPerishable) || isTruthyYes(i.Product?.perishable),
            isHeatSensitive: isTruthyYes(i.Product?.heatSensitive),
        })),
    };
}

export default function GoodsReceiving() {
    const { token } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [receipts, setReceipts] = useState([]);
    const [products, setProducts] = useState([]);
    const [selectSearchText, setSelectSearchText] = useState('');
    const selectScannerRef = useRef(null);
    const [approvedPOs, setApprovedPOs] = useState([]);
    const [exportLoading, setExportLoading] = useState(false);
    const [importLoading, setImportLoading] = useState(false);
    const [selectedReceipt, setSelectedReceipt] = useState(null);
    const [selectedPOForCreate, setSelectedPOForCreate] = useState(null);
    const [createModalOpen, setCreateModalOpen] = useState(false);
    const [receiveModalOpen, setReceiveModalOpen] = useState(false);
    const [unexpectedModalOpen, setUnexpectedModalOpen] = useState(false);
    const [viewDrawerOpen, setViewDrawerOpen] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState(undefined);
    const [updatingAsn, setUpdatingAsn] = useState(false);
    const [warehouses, setWarehouses] = useState([]);
    const [locations, setLocations] = useState([]);
    const [form] = Form.useForm();
    const [receiveForm] = Form.useForm();
    const [scannerForm] = Form.useForm();
    const [scannerProduct, setScannerProduct] = useState(null);
    const receiveItems = Form.useWatch('items', receiveForm) || [];
    const receiveWarehouseId = Form.useWatch('warehouseId', receiveForm);
    const scannerRemainingQty = useMemo(() => {
        if (!scannerProduct) return 0;
        const expected = Number(scannerProduct.expectedQty || 0);
        const subItems = receiveItems.filter(i => Number(i.productId) === Number(scannerProduct.productId));
        const totalReceived = subItems.reduce((acc, curr) => acc + (Number(curr.qtyToBook) || 0), 0);
        return Math.max(0, expected - totalReceived);
    }, [scannerProduct, receiveItems]);
    const csvImportListRef = useRef(null);
    const [mismatchWarning, setMismatchWarning] = useState(null); // { id, mismatches: [{name, expected, received}] }
    const [finalizeLoading, setFinalizeLoading] = useState(false);

    const poProducts = useMemo(() => {
        if (!selectedReceipt) return [];
        const map = new Map();
        (selectedReceipt.items || []).forEach(i => {
            if (!map.has(i.productId)) {
                const catalogProd = products.find(p => Number(p.id) === Number(i.productId));
                const barcode = catalogProd?.barcode || '';

                let alternativeSkus = [];
                if (catalogProd?.alternativeSkus) {
                    if (Array.isArray(catalogProd.alternativeSkus)) {
                        alternativeSkus = catalogProd.alternativeSkus;
                    } else if (typeof catalogProd.alternativeSkus === 'string') {
                        try {
                            alternativeSkus = JSON.parse(catalogProd.alternativeSkus);
                        } catch (_) { }
                    }
                }

                let cartons = [];
                if (catalogProd?.cartons) {
                    if (Array.isArray(catalogProd.cartons)) {
                        cartons = catalogProd.cartons;
                    } else if (typeof catalogProd.cartons === 'string') {
                        try {
                            cartons = JSON.parse(catalogProd.cartons);
                        } catch (_) { }
                    }
                }

                map.set(i.productId, {
                    productId: i.productId,
                    productName: catalogProd?.name || i.productName,
                    productSku: catalogProd?.sku || i.productSku,
                    packSize: i.packSize,
                    expectedQty: 0,
                    isHeatSensitive: i.isHeatSensitive,
                    isPerishable: i.isPerishable,
                    requireBatchTracking: i.requireBatchTracking,
                    barcode,
                    alternativeSkus,
                    cartons
                });
            }
            map.get(i.productId).expectedQty += Number(i.expectedQty || 0);
        });
        return Array.from(map.values());
    }, [selectedReceipt, products]);

    const handleProductScan = async (val, scannedBarcode = '') => {
        const prod = poProducts.find(p => p.productId === val || p.productSku === val || p.productName === val);
        if (prod) {
            let activeLocations = [];
            try {
                // Fetch current stock locations for this product
                const res = await apiRequest(`/api/inventory/stock?productId=${prod.productId}`, { method: 'GET' }, token);
                const stockData = res?.data || res || [];
                // Group by location
                activeLocations = stockData.filter(s => s.locationId && s.quantity > 0).map(s => Number(s.locationId));
            } catch (e) { }

            const currentItems = receiveForm.getFieldValue('items') || [];
            // Find any existing item for this product that has BBD or Batch (from CSV import or previous scan)
            // Removed the qtyToBook===0 restriction so CSV-imported data always pre-fills
            const existingPrefilled = currentItems.find(i => i.productId === prod.productId && (i.batchId || i.bestBeforeDate));

            // Resolve scanner default quantity based on scanned barcode
            const searchVal = (scannedBarcode || selectSearchText || '').trim().toLowerCase();
            let defaultQty = undefined;
            if (searchVal) {
                const matchedCarton = (prod.cartons || []).find(c => String(c?.barcode || '').trim().toLowerCase() === searchVal);
                if (matchedCarton) {
                    defaultQty = Number(matchedCarton.caseSize ?? matchedCarton.quantity ?? matchedCarton.unitsPerCarton ?? 1);
                } else if (String(prod.barcode || '').trim().toLowerCase() === searchVal) {
                    defaultQty = 1;
                }
            }

            setScannerProduct({ ...prod, activeLocations });
            scannerForm.setFieldsValue({
                productId: prod.productId,
                qtyToBook: defaultQty,
                batchId: existingPrefilled?.batchId || undefined,
                bestBeforeDate: existingPrefilled?.bestBeforeDate ? existingPrefilled.bestBeforeDate.split('T')[0] : undefined,
                locationId: undefined,
                qualityStatus: 'GOOD'
            });

            // Clear search text state
            setSelectSearchText('');
        } else {
            message.warning('Product not found in this ASN');
        }
    };

    const handleAddScannedEntry = async () => {
        try {
            const values = await scannerForm.validateFields();
            const currentItems = [...(receiveForm.getFieldValue('items') || [])];

            // First, try to find an EXACT match for Product, Batch, BBD, and Location.
            const matchIndex = currentItems.findIndex(i =>
                Number(i.productId) === Number(values.productId) &&
                (i.batchId || null) === (values.batchId || null) &&
                (getLocalDateString(i.bestBeforeDate) || null) === (getLocalDateString(values.bestBeforeDate) || null) &&
                Number(i.locationId || 0) === Number(values.locationId || 0)
            );

            const placeholderIndex = currentItems.findIndex(i =>
                Number(i.productId) === Number(values.productId) &&
                i.id &&
                !i.batchId &&
                !i.bestBeforeDate &&
                (!i.qtyToBook || i.qtyToBook === 0)
            );

            // Calculate total qty for this product if we proceed
            let projectedTotal = 0;
            currentItems.forEach((i) => {
                if (i.productId === values.productId) {
                    projectedTotal += (Number(i.qtyToBook) || 0);
                }
            });
            projectedTotal += Number(values.qtyToBook);

            const expectedQty = poProducts.find(p => p.productId === values.productId)?.expectedQty || 0;

            const proceedWithAdd = () => {
                if (matchIndex >= 0) {
                    // If an exact match exists, ADD to its quantity instead of overwriting!
                    currentItems[matchIndex] = {
                        ...currentItems[matchIndex],
                        qtyToBook: Number(currentItems[matchIndex].qtyToBook || 0) + Number(values.qtyToBook),
                        locationId: values.locationId || currentItems[matchIndex].locationId,
                        qualityStatus: values.qualityStatus || 'GOOD'
                    };
                } else {
                    if (placeholderIndex >= 0) {
                        currentItems[placeholderIndex] = {
                            ...currentItems[placeholderIndex],
                            qtyToBook: Number(values.qtyToBook),
                            batchId: values.batchId || null,
                            bestBeforeDate: values.bestBeforeDate || null,
                            locationId: values.locationId,
                            qualityStatus: values.qualityStatus || 'GOOD'
                        };
                    } else {
                        const baseProd = poProducts.find(p => p.productId === values.productId);
                        currentItems.push({
                            productId: values.productId,
                            productName: baseProd.productName,
                            productSku: baseProd.productSku,
                            expectedQty: 0,
                            qtyToBook: Number(values.qtyToBook),
                            batchId: values.batchId || null,
                            bestBeforeDate: values.bestBeforeDate || null,
                            locationId: values.locationId,
                            qualityStatus: values.qualityStatus || 'GOOD',
                            isHeatSensitive: baseProd.isHeatSensitive,
                            isPerishable: baseProd.isPerishable,
                            requireBatchTracking: baseProd.requireBatchTracking,
                            key: Date.now()
                        });
                    }
                }

                receiveForm.setFieldsValue({ items: currentItems });
                if (projectedTotal <= expectedQty) {
                    message.success('Entry added');
                } else {
                    message.success('Over-received entry added');
                }

                scannerForm.resetFields();
                setScannerProduct(null);
                handleUpdateAsn(receiveForm.getFieldsValue(), true);
                setTimeout(() => {
                    selectScannerRef.current?.focus();
                }, 150);
            };

            if (projectedTotal > expectedQty) {
                Modal.confirm({
                    title: 'Over-receiving Warning',
                    content: `You are receiving more than the Expected Qty (${projectedTotal} > ${expectedQty}). Do you want to continue?`,
                    okText: 'Yes, Confirm',
                    cancelText: 'Cancel',
                    onOk: () => {
                        proceedWithAdd();
                    }
                });
            } else {
                proceedWithAdd();
            }
        } catch (e) {
            console.error(e);
        }
    };

    const handleRemoveEntry = (index) => {
        const currentItems = [...(receiveForm.getFieldValue('items') || [])];
        const itemToRemove = currentItems[index];
        if (itemToRemove.id) {
            // Keep it but reset its values so it acts as "empty" but isn't deleted from db
            currentItems[index] = {
                ...itemToRemove,
                qtyToBook: 0,
                batchId: undefined,
                bestBeforeDate: undefined,
                locationId: undefined
            };
        } else {
            // It's a split entry, just remove it
            currentItems.splice(index, 1);
        }
        receiveForm.setFieldsValue({ items: currentItems });
        handleUpdateAsn(receiveForm.getFieldsValue(), true);
    };
    const getReceiveLocationOptions = (itemIsHeatSensitive) => {
        let base = locations;
        if (!receiveWarehouseId) {
            base = locations;
        } else {
            base = locations.filter((l) => {
                const whId = l.warehouseId || l.Warehouse?.id || l.Zone?.warehouseId || l.Zone?.Warehouse?.id;
                return Number(whId) === Number(receiveWarehouseId);
            });
        }

        if (itemIsHeatSensitive) {
            base = base.filter(l => isTruthyYes(l.heatSensitive));
        }

        let options = base.map((l) => ({ value: l.id, label: l.name || l.code || `Loc ${l.id}` }));

        // Prioritize active stock locations for the scanned product
        if (scannerProduct?.activeLocations && scannerProduct.activeLocations.length > 0) {
            options = options.sort((a, b) => {
                const aActive = scannerProduct.activeLocations.includes(Number(a.value));
                const bActive = scannerProduct.activeLocations.includes(Number(b.value));
                if (aActive && !bActive) return -1;
                if (!aActive && bActive) return 1;
                return a.label.localeCompare(b.label);
            });
            // Annotate labels
            options = options.map(opt => {
                if (scannerProduct.activeLocations.includes(Number(opt.value))) {
                    return { ...opt, label: `${opt.label} (Current Stock)` };
                }
                return opt;
            });
        }

        return options;
    };

    const fetchReceipts = useCallback(async () => {
        if (!token) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const [poRes, grRes, whRes, locRes, prodRes] = await Promise.all([
                apiRequest('/api/purchase-orders', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/goods-receiving', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/warehouses', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/locations', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/inventory/products', { method: 'GET' }, token).catch(() => ({ data: [] })),
            ]);
            const poList = Array.isArray(poRes.data) ? poRes.data : [];
            setWarehouses(Array.isArray(whRes.data) ? whRes.data : []);
            setLocations(Array.isArray(locRes.data) ? locRes.data : []);
            setProducts(Array.isArray(prodRes?.data) ? prodRes.data : Array.isArray(prodRes) ? prodRes : []);
            const grList = Array.isArray(grRes?.data) ? grRes.data : [];
            const receivedPoIds = new Set(grList.map(gr => Number(gr.purchaseOrderId)).filter(Boolean));

            setApprovedPOs(
                poList
                    .filter((po) =>
                        ['approved', 'pending', 'draft', 'asn_sent'].includes((po.status || '').toLowerCase()) &&
                        !receivedPoIds.has(Number(po.id))
                    )
                    .map((po) => ({
                        ...po,
                        supplier: po.Supplier ? { name: po.Supplier.name } : { name: '-' },
                    }))
            );
            setReceipts(
                grList.map((gr) => normalizeGRN(gr))
            );
        } catch (_) {
            setApprovedPOs([]);
            setReceipts([]);
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchReceipts();
    }, [fetchReceipts]);

    const handleAddUnexpectedProduct = (catalogProductId) => {
        const prod = products.find(p => Number(p.id) === Number(catalogProductId));
        if (!prod) return;

        const exists = selectedReceipt.items?.some(i => Number(i.productId) === Number(prod.id));
        if (exists) {
            message.warning('Product is already in the list');
            return;
        }

        const newMockItem = {
            id: undefined,
            productId: prod.id,
            productName: prod.name,
            productSku: prod.sku,
            expectedQty: 0,
            qtyToBook: 0,
            receivedQty: 0,
            packSize: prod.packSize || 1,
            batchId: null,
            bestBeforeDate: null,
            locationId: null,
            qualityStatus: 'GOOD',
            requireBatchTracking: isTruthyYes(prod.requireBatchTracking),
            isPerishable: isTruthyYes(prod.isPerishable) || isTruthyYes(prod.perishable),
            isHeatSensitive: isTruthyYes(prod.heatSensitive),
            isUnexpected: true
        };

        const updatedReceipt = {
            ...selectedReceipt,
            items: [...(selectedReceipt.items || []), newMockItem]
        };
        setSelectedReceipt(updatedReceipt);

        const currentFormItems = receiveForm.getFieldValue('items') || [];
        receiveForm.setFieldsValue({
            items: [...currentFormItems, {
                productId: prod.id,
                productName: prod.name,
                productSku: prod.sku,
                expectedQty: 0,
                qtyToBook: 0,
                batchId: null,
                bestBeforeDate: null,
                locationId: null,
                qualityStatus: 'GOOD',
                requireBatchTracking: isTruthyYes(prod.requireBatchTracking),
                isPerishable: isTruthyYes(prod.isPerishable) || isTruthyYes(prod.perishable),
                isHeatSensitive: isTruthyYes(prod.heatSensitive),
            }]
        });

        message.success(`Unexpected product added: ${prod.sku}`);
        setUnexpectedModalOpen(false);
    };

    const handleCreate = async (values) => {
        if (!token) return;
        try {
            await apiRequest('/api/goods-receiving', {
                method: 'POST',
                body: JSON.stringify({
                    purchaseOrderId: Number(values.purchaseOrderId),
                    warehouseId: Number(values.warehouseId),
                    notes: values.notes,
                }),
            }, token);
            message.success('GRN created!');
            setCreateModalOpen(false);
            setSelectedPOForCreate(null);
            form.resetFields();
            fetchReceipts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Failed to create receipt');
        }
    };

    const handleOpenReceive = (record) => {
        setSelectedReceipt(record);
        setReceiveModalOpen(true);
        setTimeout(() => {
            receiveForm.setFieldsValue({
                deliveryType: record.deliveryType || 'carton',
                eta: record.eta ? (typeof record.eta === 'string' ? record.eta.split('T')[0] : record.eta) : undefined,
                warehouseId: record.warehouseId,
                items: (record.items || []).map((i) => ({
                    id: i.id,
                    productId: i.productId,
                    productName: i.productName,
                    productSku: i.productSku,
                    expectedQty: i.expectedQty,
                    receivedQty: i.receivedQty ?? i.expectedQty,
                    qtyToBook: i.qtyToBook != null ? i.qtyToBook : 0,
                    batchId: i.batchId,
                    bestBeforeDate: i.bestBeforeDate ? (typeof i.bestBeforeDate === 'string' ? i.bestBeforeDate.split('T')[0] : i.bestBeforeDate) : undefined,
                    locationId: i.locationId,
                    qualityStatus: i.qualityStatus || 'GOOD',
                    requireBatchTracking: !!i.requireBatchTracking,
                    isPerishable: !!i.isPerishable,
                    isHeatSensitive: !!i.isHeatSensitive,
                })),
            });
        }, 0);
    };

    const handleUpdateAsn = async (values, isSilentMode = false) => {
        if (!selectedReceipt?.id || !token) return;
        if (!isSilentMode) setUpdatingAsn(true);
        try {
            const body = {
                deliveryType: values.deliveryType,
                eta: values.eta,
                warehouseId: values.warehouseId,
                items: (values.items || []).map((item, idx) => {
                    const line =
                        (selectedReceipt.items || []).find((x) => Number(x.id) === Number(item.id)) ||
                        (selectedReceipt.items || [])[idx] ||
                        {};
                    const needBatch = !!line.requireBatchTracking;
                    const needBbd = !!line.isPerishable;
                    return {
                        id: item.id,
                        productId: item.productId,
                        productName: item.productName || line.productName,
                        productSku: item.productSku || line.productSku,
                        qtyToBook: item.qtyToBook,
                        batchId: item.batchId || null,
                        bestBeforeDate: item.bestBeforeDate || null,
                        locationId: item.locationId,
                        qualityStatus: item.qualityStatus,
                    };
                }),
            };
            const res = await apiRequest(`/api/goods-receiving/${selectedReceipt.id}/asn`, {
                method: 'PUT',
                body: JSON.stringify(body)
            }, token);

            const grData = res?.data || res;
            const normalized = normalizeGRN(grData);

            if (isSilentMode === true) {
                setSelectedReceipt(normalized);
                receiveForm.setFieldsValue({
                    items: normalized.items.map(i => ({
                        id: i.id,
                        productId: i.productId,
                        productName: i.productName,
                        productSku: i.productSku,
                        expectedQty: i.expectedQty,
                        receivedQty: i.receivedQty ?? i.expectedQty,
                        qtyToBook: i.qtyToBook,
                        batchId: i.batchId,
                        bestBeforeDate: i.bestBeforeDate ? (typeof i.bestBeforeDate === 'string' ? i.bestBeforeDate.split('T')[0] : i.bestBeforeDate) : undefined,
                        locationId: i.locationId,
                        qualityStatus: i.qualityStatus || 'GOOD',
                        requireBatchTracking: !!i.requireBatchTracking,
                        isPerishable: !!i.isPerishable,
                        isHeatSensitive: !!i.isHeatSensitive,
                    }))
                });
                message.success('Progress auto-saved');
            } else {
                message.success('ASN updated successfully');
                setReceiveModalOpen(false);
                receiveForm.resetFields();
            }
            fetchReceipts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Update failed');
        } finally {
            if (!isSilentMode) setUpdatingAsn(false);
        }
    };

    const doFinalize = async (id) => {
        if (!token) return;
        setFinalizeLoading(true);
        try {
            await apiRequest(`/api/goods-receiving/${id}/finalize`, { method: 'POST' }, token);
            message.success('Inventory booked successfully!');
            setMismatchWarning(null);
            setViewDrawerOpen(false);
            fetchReceipts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Finalization failed');
        } finally {
            setFinalizeLoading(false);
        }
    };

    const handleFinalizeRecieving = async (id) => {
        if (!token) return;

        // Find the record and check for mismatches between expected vs received
        const record = receipts.find(r => r.id === id);
        if (!record) return;

        // Group items by productId and compute received (qtyToBook) vs expected
        const byProduct = {};
        (record.items || []).forEach(i => {
            const pid = i.productId;
            if (!byProduct[pid]) {
                byProduct[pid] = {
                    name: i.productName || i.productSku || `#${pid}`,
                    expected: 0,
                    received: 0,
                };
            }
            // expectedQty > 0 means it's an original PO row
            if (Number(i.expectedQty || 0) > 0) {
                byProduct[pid].expected += Number(i.expectedQty);
            }
            byProduct[pid].received += Number(i.qtyToBook || 0);
        });

        const mismatches = Object.values(byProduct).filter(p => p.expected > 0 && p.received !== p.expected);

        if (mismatches.length > 0) {
            // Show mismatch warning with full breakdown
            const allProducts = Object.values(byProduct).filter(p => p.expected > 0);
            setMismatchWarning({ id, mismatches: allProducts });
            return;
        }

        // Everything matches — finalize directly
        await doFinalize(id);
    };

    const handleReceiveItems = async (values) => {
        if (!selectedReceipt?.id || !token) return;
        try {
            const items = (values.items || []).map((item, idx) => {
                const line = selectedReceipt.items?.[idx];
                return {
                    id: line?.id,
                    productId: line?.productId,
                    receivedQty: item?.receivedQty ?? line?.expectedQty,
                    qualityStatus: item?.qualityStatus || 'GOOD',
                };
            });
            const res = await apiRequest(
                `/api/goods-receiving/${selectedReceipt.id}/receive`,
                { method: 'PUT', body: JSON.stringify({ items }) },
                token
            );
            const data = res?.data ?? res;
            if (data?.stockWarning) message.warning(data.stockWarning, 6);
            if (data?.stockUpdated) {
                message.success(
                    <span>Received quantity added to stock. View: <Link to="/inventory">Stock Overview (Inventory)</Link> or <Link to="/products">Products</Link> → Stock column.</span>,
                    6
                );
            } else {
                message.success('Receipt updated.');
            }
            setReceiveModalOpen(false);
            setSelectedReceipt(null);
            fetchReceipts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Receipt failed');
        }
    };

    const handleDelete = async (id) => {
        if (!token) {
            message.error('Login required');
            return;
        }
        if (id == null || id === undefined) return;
        try {
            await apiRequest(`/api/goods-receiving/${id}`, { method: 'DELETE' }, token);
            message.success('Goods receipt deleted');
            setViewDrawerOpen(false);
            setSelectedReceipt(null);
            fetchReceipts();
        } catch (err) {
            message.error(err?.data?.message || err?.message || 'Delete failed');
        }
    };

    const handleExportCsv = async (id) => {
        if (!token) return;
        setExportLoading(true);
        try {
            const url = apiUrl(`/api/goods-receiving/${id}/csv-template`);
            const filename = `Template_${selectedReceipt?.poNumber || 'PO'}.csv`;
            await downloadFile(url, filename, token);
        } catch (err) {
            message.error(err.message || 'CSV Export failed');
        } finally {
            setExportLoading(false);
        }
    };

    const handleImportCsv = async (file) => {
        if (!selectedReceipt?.id || !token) return;
        setImportLoading(true);
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const text = e.target.result;
                const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
                const headers = lines[0].split(',').map(h => h.trim());
                const rows = lines.slice(1).map(line => {
                    const values = line.split(',');
                    const row = {};
                    headers.forEach((h, i) => { row[h] = values[i]; });
                    return row;
                });

                await apiRequest(`/api/goods-receiving/${selectedReceipt.id}/csv-import-bbd`, {
                    method: 'POST',
                    body: JSON.stringify({ rows })
                }, token);

                message.success('Data imported from CSV');
                fetchReceipts();
                // Refresh modal data
                const updatedRes = await apiRequest(`/api/goods-receiving/${selectedReceipt.id}`, { method: 'GET' }, token);
                const updated = updatedRes.data || updatedRes;
                handleOpenReceive(updated);
            } catch (err) {
                message.error('CSV Import failed');
            } finally {
                setImportLoading(false);
            }
        };
        reader.readAsText(file);
        return false;
    };

    const filteredReceipts = receipts.filter((r) => {
        if (statusFilter != null && statusFilter !== '') {
            if (r.status !== statusFilter) return false;
        }
        if (searchText.trim()) {
            const q = searchText.toLowerCase().trim();
            const match =
                (r.grNumber || '').toLowerCase().includes(q) ||
                (r.poNumber || '').toLowerCase().includes(q) ||
                (r.supplier || '').toLowerCase().includes(q);
            if (!match) return false;
        }
        return true;
    });

    const pendingCount = receipts.filter((r) => r.status === 'pending').length;
    const inProgressCount = receipts.filter((r) => r.status === 'in_progress').length;
    const completedCount = receipts.filter((r) => r.status === 'completed').length;
    const itemsReceivedTotal = receipts.reduce((s, r) => s + r.totalReceived, 0);

    const columns = [
        {
            title: 'PO Number',
            dataIndex: 'poNumber',
            key: 'poNumber',
            width: 150,
            sorter: (a, b) => (a.poNumber || '').localeCompare(b.poNumber || ''),
            render: (v) => (
                <span className="font-semibold text-blue-600">{v}</span>
            ),
        },
        { title: 'Supplier', dataIndex: 'supplier', key: 'supplier', width: 140 },
        { title: 'Warehouse', dataIndex: 'warehouse', key: 'warehouse', width: 130 },
        {
            title: 'Type',
            dataIndex: 'deliveryType',
            key: 'deliveryType',
            width: 100,
            render: (v) => <Tag className="capitalize">{v}</Tag>
        },
        {
            title: 'Delivery Date (ETA)',
            dataIndex: 'eta',
            key: 'eta',
            width: 140,
            render: (v) => v ? formatDate(v) : '—'
        },
        {
            title: 'Products',
            key: 'products',
            width: 200,
            ellipsis: true,
            render: (_, r) => {
                const names = (r.items || []).map((i) => i.productName || i.productSku || `#${i.productId}`).filter(Boolean);
                const isHS = (r.items || []).some(i => i.isHeatSensitive);
                const isBT = (r.items || []).some(i => i.requireBatchTracking);

                const text = names.length === 0 ? '—' : (names.length <= 2 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2} more`);

                return (
                    <div className="flex flex-col">
                        <span className="text-gray-800 text-xs truncate max-w-[180px]" title={names.join(', ')}>{text}</span>
                        {(isHS || isBT) && (
                            <Space size={4} className="mt-0.5">
                                {isHS && <Tag color="error" icon={<FireOutlined />} className="text-[9px] px-1 h-3.5 flex items-center">HEAT</Tag>}
                                {isBT && <Tag color="warning" icon={<DeploymentUnitOutlined />} className="text-[9px] px-1 h-3.5 flex items-center">BATCH</Tag>}
                            </Space>
                        )}
                    </div>
                );
            },
        },
        {
            title: 'Expected (units)',
            dataIndex: 'totalExpected',
            key: 'expected',
            width: 100,
            align: 'center',
            render: (v) => (
                <Space size="small">
                    <Tag color="blue" className="m-0 text-sm font-bold">
                        {Number(v || 0).toString()}
                    </Tag>
                </Space>
            ),
        },
        {
            title: 'Received (units)',
            dataIndex: 'totalReceived',
            key: 'received',
            width: 160,
            render: (v, r) => {
                const total = r.totalExpected || 0;
                const currentRec = (r.status === 'completed' || r.status === 'finalized') ? r.totalReceived : r.scannedProgress;
                const exp = Number(total).toString();
                const rec = Number(currentRec || 0).toString();
                const pct = total ? Math.round((Number(currentRec) / total) * 100) : 0;
                return (
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-semibold text-gray-700">{rec} / {exp} received</span>
                        <Progress
                            percent={pct}
                            size="small"
                            status={pct >= 100 ? 'success' : 'active'}
                            strokeColor={pct >= 100 ? undefined : '#fa8c16'}
                        />
                    </div>
                );
            },
        },
        {
            title: 'Damaged',
            dataIndex: 'totalDamaged',
            key: 'damaged',
            width: 90,
            align: 'center',
            render: (v) => Number(v) > 0 ? <Tag color="red">{Number(v).toString()}</Tag> : <span className="text-gray-400">0</span>,
        },
        {
            title: 'Received Date',
            dataIndex: 'receivedDate',
            key: 'receivedDate',
            width: 130,
            render: (v) => (v ? formatDate(v) : 'Not received'),
        },
        {
            title: 'Status',
            dataIndex: 'status',
            key: 'status',
            width: 110,
            render: (s) => (
                <Tag color={grStatusColor(s)} className="uppercase font-medium">
                    {s === 'in_progress' ? 'In Progress' : s}
                </Tag>
            ),
        },
        {
            title: 'Actions',
            key: 'actions',
            width: 220,
            fixed: 'right',
            render: (_, record) => (
                <Space size="small" wrap onClick={(e) => e.stopPropagation()}>
                    <Button
                        type="link"
                        size="small"
                        icon={<EyeOutlined />}
                        className="text-blue-600 p-0"
                        onClick={() => {
                            setSelectedReceipt(record);
                            setViewDrawerOpen(true);
                        }}
                    >
                        View
                    </Button>
                    {record.status !== 'completed' && (
                        <Button
                            type="link"
                            size="small"
                            icon={<FileTextOutlined />}
                            className="text-blue-600 p-0"
                            onClick={() => handleOpenReceive(record)}
                        >
                            Receive
                        </Button>
                    )}
                    {record.status !== 'completed' && (
                        <Button
                            type="link"
                            size="small"
                            icon={<DownloadOutlined />}
                            className="text-blue-600 p-0"
                            onClick={() => {
                                setSelectedReceipt(record);
                                handleExportCsv(record.id);
                            }}
                        >
                            Exp CSV
                        </Button>
                    )}
                    {record.status !== 'completed' && (
                        <Button
                            type="link"
                            size="small"
                            icon={<UploadOutlined />}
                            className="text-blue-600 p-0"
                            onClick={() => {
                                setSelectedReceipt(record);
                                setTimeout(() => csvImportListRef.current?.click(), 0);
                            }}
                        >
                            Imp CSV
                        </Button>
                    )}
                    {record.status !== 'completed' && (
                        <Button
                            type="link"
                            size="small"
                            icon={<CheckCircleOutlined />}
                            className="text-green-600 p-0"
                            onClick={() => handleFinalizeRecieving(record.id)}
                        >
                            Finalize
                        </Button>
                    )}
                    <Popconfirm
                        title="Delete this goods receipt?"
                        okText="Yes"
                        cancelText="No"
                        onConfirm={() => handleDelete(record.id)}
                    >
                        <Button type="link" size="small" danger icon={<DeleteOutlined />} className="p-0">
                            Delete
                        </Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <MainLayout>
            {!receiveModalOpen && (
                <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                    <div className="flex justify-between items-center">
                        <div>
                            <h1 className="text-2xl font-semibold text-green-600">Goods Receiving</h1>
                            <p className="text-gray-500 text-sm mt-0.5">
                                Receive and process incoming inventory from purchase orders
                            </p>
                        </div>
                        <Button
                            type="primary"
                            icon={<TruckOutlined />}
                            className="bg-blue-600 border-blue-600 rounded-lg"
                            onClick={() => {
                                fetchReceipts();
                                setCreateModalOpen(true);
                            }}
                        >
                            Receive Goods
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <Card className="rounded-xl shadow-sm border-gray-100">
                            <div className="text-gray-500 text-sm font-normal">Pending</div>
                            <div className="text-xl font-medium text-orange-600">{pendingCount}</div>
                        </Card>
                        <Card className="rounded-xl shadow-sm border-gray-100">
                            <div className="text-gray-500 text-sm font-normal">In Progress</div>
                            <div className="text-xl font-medium text-blue-600">{inProgressCount}</div>
                        </Card>
                        <Card className="rounded-xl shadow-sm border-gray-100">
                            <div className="text-gray-500 text-sm font-normal">Completed</div>
                            <div className="text-xl font-medium text-green-600">{completedCount}</div>
                        </Card>
                        <Card className="rounded-xl shadow-sm border-gray-100">
                            <div className="text-gray-500 text-sm font-normal">Items Received</div>
                            <div className="text-xl font-medium text-purple-600">{Number(itemsReceivedTotal).toString()}</div>
                        </Card>
                    </div>

                    <Card className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                        <div className="flex flex-wrap items-center gap-3 mb-4 px-1">
                            <Search
                                placeholder="Search by PO or supplier..."
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                                className="max-w-xs rounded-lg"
                                prefix={<SearchOutlined className="text-blue-500" />}
                                allowClear
                            />
                            <Select
                                placeholder="All Status"
                                allowClear
                                value={statusFilter}
                                onChange={setStatusFilter}
                                className="w-40 rounded-lg"
                                options={[
                                    { value: 'pending', label: 'Pending' },
                                    { value: 'in_progress', label: 'In Progress' },
                                    { value: 'completed', label: 'Completed' },
                                ]}
                            />
                            <Button
                                icon={<ReloadOutlined />}
                                onClick={fetchReceipts}
                                loading={loading}
                                className="rounded-lg"
                            >
                                Refresh
                            </Button>
                        </div>
                        <Table
                            columns={columns}
                            dataSource={filteredReceipts}
                            rowKey="id"
                            loading={loading}
                            pagination={{
                                showSizeChanger: true,
                                showTotal: (t) => `Total ${t} receipts`,
                                defaultPageSize: 10,
                            }}
                            scroll={{ x: 1100 }}
                            className="[&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:whitespace-nowrap"
                        />
                    </Card>
                </div>
            )}

            {/* Hidden CSV input for list-level import (always in DOM) */}
            <input
                ref={csvImportListRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                    if (e.target.files?.[0]) handleImportCsv(e.target.files[0]);
                    e.target.value = '';
                }}
            />

            {/* Create GRN Modal */}
            <Modal
                title="Receive Goods"
                open={createModalOpen}
                onCancel={() => { setCreateModalOpen(false); setSelectedPOForCreate(null); }}
                footer={null}
                width={560}
                maskClosable={false}
                destroyOnHidden
                className="rounded-xl"
            >
                <Form form={form} layout="vertical" onFinish={handleCreate} className="pt-2">
                    <Form.Item
                        label="Purchase Order"
                        name="purchaseOrderId"
                        rules={[{ required: true, message: 'Select a PO to receive' }]}
                    >
                        <Select
                            placeholder="Select PO to receive (PO number, supplier & products)"
                            className="rounded-lg w-full"
                            optionLabelProp="label"
                            onChange={(val) => {
                                const po = approvedPOs.find((p) => p.id === val);
                                setSelectedPOForCreate(po || null);
                            }}
                        >
                            {approvedPOs.map((po) => {
                                const supplierName = po.supplier?.name || po.Supplier?.name || '-';
                                const names = (po.PurchaseOrderItems || []).map((i) => i.productName || i.Product?.name || i.productSku || i.Product?.sku || `#${i.productId}`).filter(Boolean);
                                const productLabel = names.length ? names.join(', ') : 'No products';
                                const shortLabel = `${po.poNumber || po.id} - ${supplierName} · ${(po.PurchaseOrderItems || []).length} items`;
                                return (
                                    <Option key={po.id} value={po.id} label={shortLabel}>
                                        <div className="py-0.5">
                                            <div className="font-medium text-gray-900">{po.poNumber || po.id} — {supplierName}</div>
                                            <div className="text-xs text-gray-600 mt-0.5">Products: {productLabel}</div>
                                        </div>
                                    </Option>
                                );
                            })}
                        </Select>
                    </Form.Item>
                    <Form.Item
                        label="Warehouse"
                        name="warehouseId"
                        rules={[{ required: true, message: 'Select warehouse' }]}
                    >
                        <Select
                            placeholder="Select receiving warehouse"
                            className="rounded-lg w-full"
                            options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                        />
                    </Form.Item>
                    {selectedPOForCreate && (selectedPOForCreate.PurchaseOrderItems || []).length > 0 && (
                        <div className="mb-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
                            <div className="text-xs font-medium text-gray-500 uppercase mb-2">Products in this PO (will be received)</div>
                            <ul className="space-y-1.5 text-sm text-gray-800">
                                {(selectedPOForCreate.PurchaseOrderItems || []).map((item, idx) => (
                                    <li key={item.id || idx} className="flex justify-between">
                                        <span className="font-medium">{item.productName || item.Product?.name || `Product #${item.productId}`}</span>
                                        <span className="text-gray-500">SKU: {item.productSku || item.Product?.sku || '—'} · Qty: {Number(item.quantity).toString()}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <Form.Item label="Notes (Optional)" name="notes">
                        <Input.TextArea rows={3} placeholder="Add any notes..." className="rounded-lg" />
                    </Form.Item>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button onClick={() => setCreateModalOpen(false)} className="rounded-lg">
                            Cancel
                        </Button>
                        <Button type="primary" htmlType="submit" className="bg-blue-600 border-blue-600 rounded-lg">
                            Create GRN
                        </Button>
                    </div>
                </Form>
            </Modal>

            {receiveModalOpen && (
                <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                    <div className="flex items-center justify-between bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                        <div className="flex items-center gap-4">
                            <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => { setReceiveModalOpen(false); receiveForm.resetFields(); }} className="hover:bg-gray-100">Back</Button>
                            <h2 className="text-xl font-semibold m-0 text-gray-800">{selectedReceipt ? `Receive: ${selectedReceipt.grNumber}` : 'Receive goods'}</h2>
                        </div>
                        <div className="flex items-center gap-3">
                            <Button icon={<EyeOutlined />} onClick={() => handleExportCsv(selectedReceipt?.id)} loading={exportLoading}>Export CSV</Button>
                            <Space>
                                <span className="text-xs text-gray-400">Import BBD/Batch:</span>
                                <input
                                    type="file"
                                    accept=".csv"
                                    style={{ display: 'none' }}
                                    id="csv-import-input"
                                    onChange={(e) => {
                                        if (e.target.files?.[0]) handleImportCsv(e.target.files[0]);
                                    }}
                                />
                                <Button icon={<ReloadOutlined />} onClick={() => document.getElementById('csv-import-input').click()} loading={importLoading}>Upload CSV</Button>
                            </Space>
                            <Button type="primary" loading={updatingAsn} onClick={() => receiveForm.submit()} className="bg-blue-600 ml-2">
                                Check-in Items
                            </Button>
                        </div>
                    </div>

                    <Card className="rounded-xl shadow-sm border-gray-100 p-2">
                        <Form form={receiveForm} layout="vertical" onFinish={handleUpdateAsn} className="pt-2">
                            <div className="grid grid-cols-2 gap-4 mb-4">
                                <Form.Item label="Delivery Type" name="deliveryType">
                                    <Select className="rounded-lg">
                                        <Option value="carton">Carton</Option>
                                        <Option value="pallet">Pallet</Option>
                                    </Select>
                                </Form.Item>
                                <Form.Item label="Delivery Date (ETA)" name="eta">
                                    <Input type="date" className="rounded-lg" />
                                </Form.Item>
                            </div>
                            <Form.Item label="Destination Warehouse" name="warehouseId" rules={[{ required: true, message: 'Select warehouse' }]}>
                                <Select placeholder="Select warehouse" className="rounded-lg">
                                    {warehouses.map((w) => (
                                        <Option key={w.id} value={w.id}>
                                            {w.name}
                                        </Option>
                                    ))}
                                </Select>
                            </Form.Item>

                            <div className="bg-gray-50 rounded-xl p-4 border border-gray-100 mb-6">
                                <div className="flex items-center justify-between mb-3">
                                    <div className="flex items-center gap-2">
                                        <BarcodeOutlined className="text-xl text-blue-600" />
                                        <h3 className="text-sm font-bold uppercase tracking-widest text-gray-700 m-0">Scanner / Product Entry</h3>
                                    </div>
                                </div>
                                <div className="mb-4">
                                    <Select
                                        ref={selectScannerRef}
                                        showSearch
                                        placeholder="Scan barcode or select a product..."
                                        className="w-full rounded-lg"
                                        size="large"
                                        value={scannerProduct?.productId}
                                        onChange={(val) => handleProductScan(val)}
                                        onSearch={setSelectSearchText}
                                        searchValue={selectSearchText}
                                        onInputKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                const scanned = selectSearchText.trim();
                                                if (scanned) {
                                                    const found = poProducts.find(p => {
                                                        const norm = scanned.toLowerCase();
                                                        const skuMatch = String(p.productSku || '').toLowerCase() === norm;
                                                        const nameMatch = String(p.productName || '').toLowerCase() === norm;
                                                        const barcodeMatch = String(p.barcode || '').toLowerCase() === norm;

                                                        let alternativeSkus = [];
                                                        if (p.alternativeSkus) {
                                                            if (Array.isArray(p.alternativeSkus)) {
                                                                alternativeSkus = p.alternativeSkus;
                                                            } else if (typeof p.alternativeSkus === 'string') {
                                                                try {
                                                                    alternativeSkus = JSON.parse(p.alternativeSkus);
                                                                } catch (_) { }
                                                            }
                                                        }

                                                        let cartons = [];
                                                        if (p.cartons) {
                                                            if (Array.isArray(p.cartons)) {
                                                                cartons = p.cartons;
                                                            } else if (typeof p.cartons === 'string') {
                                                                try {
                                                                    cartons = JSON.parse(p.cartons);
                                                                } catch (_) { }
                                                            }
                                                        }

                                                        const altSkuMatch = alternativeSkus.some(alt =>
                                                            String(alt?.sku || '').toLowerCase() === norm
                                                        );
                                                        const cartonMatch = cartons.some(c =>
                                                            String(c?.barcode || '').toLowerCase() === norm
                                                        );
                                                        return skuMatch || nameMatch || barcodeMatch || altSkuMatch || cartonMatch;
                                                    });
                                                    if (found) {
                                                        handleProductScan(found.productId, scanned);
                                                    } else {
                                                        message.warning('Product or barcode not found in this ASN');
                                                    }
                                                }
                                            }
                                        }}
                                        filterOption={(input, option) => {
                                            const q = input.toLowerCase().trim();
                                            if (!q) return true;
                                            const p = poProducts.find(prod => prod.productId === option.value);
                                            if (!p) return false;

                                            const skuMatch = String(p.productSku || '').toLowerCase().includes(q);
                                            const nameMatch = String(p.productName || '').toLowerCase().includes(q);
                                            const barcodeMatch = String(p.barcode || '').toLowerCase().includes(q);

                                            let alternativeSkus = [];
                                            if (p.alternativeSkus) {
                                                if (Array.isArray(p.alternativeSkus)) {
                                                    alternativeSkus = p.alternativeSkus;
                                                } else if (typeof p.alternativeSkus === 'string') {
                                                    try {
                                                        alternativeSkus = JSON.parse(p.alternativeSkus);
                                                    } catch (_) { }
                                                }
                                            }

                                            let cartons = [];
                                            if (p.cartons) {
                                                if (Array.isArray(p.cartons)) {
                                                    cartons = p.cartons;
                                                } else if (typeof p.cartons === 'string') {
                                                    try {
                                                        cartons = JSON.parse(p.cartons);
                                                    } catch (_) { }
                                                }
                                            }

                                            const altSkuMatch = alternativeSkus.some(alt =>
                                                String(alt?.sku || '').toLowerCase().includes(q)
                                            );
                                            const cartonMatch = cartons.some(c =>
                                                String(c?.barcode || '').toLowerCase().includes(q)
                                            );
                                            return skuMatch || nameMatch || barcodeMatch || altSkuMatch || cartonMatch;
                                        }}
                                        options={poProducts.map(p => ({
                                            value: p.productId,
                                            label: `${p.productSku} - ${p.productName} (Expected: ${p.expectedQty})`
                                        }))}
                                    />
                                </div>

                                {scannerProduct && (
                                    <Form form={scannerForm} layout="vertical" className="bg-white p-4 rounded-lg shadow-sm border border-blue-50">
                                        <div className="flex justify-between items-start mb-4">
                                            <div>
                                                <div className="font-bold text-gray-900">{scannerProduct.productName}</div>
                                                <div className="text-xs text-gray-500">SKU: {scannerProduct.productSku}</div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-xs text-gray-500 uppercase font-bold">Remaining Qty</div>
                                                <Tooltip title="Click to auto-fill remaining quantity">
                                                    <div 
                                                        className="text-lg font-black text-blue-600 cursor-pointer hover:text-blue-800 transition-colors border border-dashed border-blue-200 hover:border-blue-400 rounded px-2 py-0.5 mt-0.5 inline-block"
                                                        onClick={() => scannerForm.setFieldValue('qtyToBook', scannerRemainingQty)}
                                                    >
                                                        {scannerRemainingQty}
                                                    </div>
                                                </Tooltip>
                                            </div>
                                        </div>

                                        <Form.Item name="productId" hidden><Input /></Form.Item>

                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            <Form.Item
                                                name="qtyToBook"
                                                label="Quantity"
                                                rules={[{ required: true, message: 'Qty required' }]}
                                            >
                                                <InputNumber min={1} className="w-full rounded-lg" size="large" />
                                            </Form.Item>

                                            <Form.Item
                                                name="batchId"
                                                label={<>Batch Number {scannerProduct.requireBatchTracking && <span className="text-red-500 ml-1">*</span>}</>}
                                                rules={[{ required: !!scannerProduct.requireBatchTracking, message: 'Required' }]}
                                            >
                                                <Input className="rounded-lg" size="large" />
                                            </Form.Item>

                                            <Form.Item
                                                name="bestBeforeDate"
                                                label={<>Best Before {scannerProduct.isPerishable && <span className="text-red-500 ml-1">*</span>}</>}
                                                rules={[{ required: !!scannerProduct.isPerishable, message: 'Required' }]}
                                            >
                                                <Input type="date" className="rounded-lg" size="large" />
                                            </Form.Item>

                                            <Form.Item
                                                name="locationId"
                                                label={<>Location {scannerProduct.isHeatSensitive && <Tag color="error" className="ml-1 text-[10px]">HEAT</Tag>}</>}
                                                rules={[{ required: true, message: 'Required' }]}
                                            >
                                                <Select
                                                    showSearch
                                                    placeholder="Select or scan location"
                                                    className="w-full rounded-lg"
                                                    size="large"
                                                    options={getReceiveLocationOptions(scannerProduct.isHeatSensitive)}
                                                    filterOption={(input, option) =>
                                                        (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                                                    }
                                                />
                                            </Form.Item>
                                        </div>

                                        <Form.Item name="qualityStatus" hidden initialValue="GOOD"><Input /></Form.Item>

                                        <div className="flex justify-end mt-2">
                                            <Button type="primary" onClick={handleAddScannedEntry} icon={<CheckCircleOutlined />} className="bg-green-600 border-green-600 rounded-lg h-10 px-6 font-bold">
                                                Add Entry
                                            </Button>
                                        </div>
                                    </Form>
                                )}
                            </div>

                            <div className="mb-2 text-xs font-bold text-gray-400 uppercase tracking-widest flex justify-between items-end">
                                <span>Scanned Items</span>
                            </div>

                            <Table
                                dataSource={poProducts}
                                rowKey="productId"
                                pagination={false}
                                size="small"
                                className="border border-gray-100 rounded-lg mb-4 [&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:whitespace-nowrap"
                                expandable={{
                                    expandedRowRender: (record) => {
                                        const subItems = receiveItems.filter(i => i.productId === record.productId && (i.qtyToBook > 0 || (i.id && i.expectedQty > 0)));
                                        if (subItems.length === 0) return <div className="text-gray-400 text-xs italic p-2">No items scanned yet</div>;
                                        return (
                                            <Table
                                                dataSource={subItems}
                                                rowKey={(r, idx) => r.id || r.key || idx}
                                                pagination={false}
                                                showHeader={true}
                                                size="small"
                                                className="bg-gray-50 border-0 [&_.ant-table-thead_th]:whitespace-nowrap"
                                                columns={[
                                                    { title: 'Qty', dataIndex: 'qtyToBook', width: 100, render: (v) => <Tag color="blue" className="font-bold text-xs">{v || 0}</Tag> },
                                                    { title: 'Batch', dataIndex: 'batchId', width: 120, render: (v) => <div className="text-xs">{v || '—'}</div> },
                                                    { title: 'BBD', dataIndex: 'bestBeforeDate', width: 120, render: (v) => <div className="text-xs">{v ? formatDate(v) : '—'}</div> },
                                                    { title: 'Location', dataIndex: 'locationId', render: (v) => <div className="text-xs font-medium text-gray-500">{locations.find(l => l.id === v)?.name || '—'}</div> },
                                                    {
                                                        title: '', width: 50, render: (_, r) => {
                                                            const isSavedAndReceived = r.id && r.qtyToBook > 0;
                                                            if (isSavedAndReceived) {
                                                                return (
                                                                    <Tooltip title="Once entries are added to the ASN they cannot be deleted">
                                                                        <Button type="text" danger icon={<DeleteOutlined />} disabled size="small" style={{ opacity: 0.5, cursor: 'not-allowed' }} />
                                                                    </Tooltip>
                                                                );
                                                            }
                                                            return (
                                                                <Button type="text" danger icon={<DeleteOutlined />} onClick={() => handleRemoveEntry(receiveItems.indexOf(r))} size="small" />
                                                            );
                                                        }
                                                    }
                                                ]}
                                            />
                                        );
                                    },
                                }}
                                columns={[
                                    {
                                        title: 'Product',
                                        render: (_, r) => <div className="text-sm font-bold text-gray-800">{r.productSku} <span className="font-normal text-gray-500">- {r.productName}</span></div>
                                    },
                                    {
                                        title: 'Expected Qty',
                                        dataIndex: 'expectedQty',
                                        width: 120,
                                        render: (v) => <span className="text-sm">{v}</span>
                                    },
                                    {
                                        title: 'Expected BBD',
                                        width: 140,
                                        render: (_, r) => {
                                            // Find any item for this product that has a BBD (no quantity restriction)
                                            // const prefilled = receiveItems.find(i => i.productId === r.productId && i.bestBeforeDate && (!i.qtyToBook || i.qtyToBook === 0));
                                            const prefilled = receiveItems.find(i => i.productId === r.productId && i.bestBeforeDate);
                                            return <span className="text-sm text-gray-500">{prefilled?.bestBeforeDate ? formatDate(prefilled.bestBeforeDate) : '—'}</span>;
                                        }
                                    },
                                    {
                                        title: 'Received Qty',
                                        width: 120,
                                        render: (_, r) => {
                                            const subItems = receiveItems.filter(i => i.productId === r.productId && i.qtyToBook > 0);
                                            const totalReceived = subItems.reduce((acc, curr) => acc + (curr.qtyToBook || 0), 0);
                                            return <Tag color="green" className="text-sm font-bold">{totalReceived}</Tag>;
                                        }
                                    },
                                    {
                                        title: 'Remaining Qty',
                                        width: 130,
                                        render: (_, r) => {
                                            const subItems = receiveItems.filter(i => i.productId === r.productId && i.qtyToBook > 0);
                                            const totalReceived = subItems.reduce((acc, curr) => acc + (curr.qtyToBook || 0), 0);
                                            const rem = r.expectedQty - totalReceived;
                                            return <span className={`text-sm font-bold ${rem > 0 ? 'text-orange-500' : 'text-gray-400'}`}>{rem}</span>;
                                        }
                                    }
                                ]}
                            />

                            <Form.Item name="items" hidden><Input /></Form.Item>
                        </Form>
                    </Card>
                </div>
            )}

            {/* View Drawer */}
            <Drawer
                title={`PO: ${selectedReceipt?.poNumber}`}
                width={560}
                open={viewDrawerOpen}
                onClose={() => setViewDrawerOpen(false)}
                className="rounded-l-3xl"
                destroyOnClose
            >
                {selectedReceipt && (
                    <div className="space-y-6">
                        <div className="flex justify-between items-center">
                            <Tag color={grStatusColor(selectedReceipt.status)} className="uppercase">
                                {selectedReceipt.status === 'in_progress' ? 'In Progress' : selectedReceipt.status}
                            </Tag>
                            <span className="text-gray-500 text-sm">
                                {selectedReceipt.receivedDate
                                    ? formatDate(selectedReceipt.receivedDate)
                                    : 'Not received'}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                                <div className="text-gray-500 text-xs font-medium uppercase mb-1">PO Number</div>
                                <div className="font-medium text-gray-800">{selectedReceipt.poNumber}</div>
                            </div>
                            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                                <div className="text-gray-500 text-xs font-medium uppercase mb-1">Type</div>
                                <div className="font-medium text-gray-800 capitalize">{selectedReceipt.deliveryType}</div>
                            </div>
                            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                                <div className="text-gray-500 text-xs font-medium uppercase mb-1">ETA</div>
                                <div className="font-medium text-gray-800">{selectedReceipt.eta ? formatDate(selectedReceipt.eta) : '—'}</div>
                            </div>
                        </div>
                        <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                            <div className="text-blue-500 text-xs font-medium uppercase mb-1">Target Warehouse</div>
                            <div className="font-bold text-blue-800">{selectedReceipt.warehouse}</div>
                        </div>
                        <Divider className="my-2" />
                        <Title level={5} className="!mb-3">
                            Line Items
                        </Title>
                        <Table
                            dataSource={selectedReceipt.items || []}
                            size="small"
                            pagination={false}
                            rowKey="id"
                            className="[&_.ant-table-thead_th]:whitespace-nowrap"
                            columns={[
                                { title: 'Product', dataIndex: 'productName', key: 'productName', render: (v, r) => v || r.productSku || `#${r.productId}` },
                                { title: 'Batch / BBD', key: 'batch', render: (_, r) => <div className="text-xs"><div>{r.batchId || '—'}</div><div className="text-gray-400">{r.bestBeforeDate ? formatDate(r.bestBeforeDate) : ''}</div></div> },
                                { title: 'Location', key: 'loc', render: (_, r) => locations.find(l => l.id === r.locationId)?.name || '—' },
                                {
                                    title: 'Qty (Pack | Units)',
                                    key: 'qtyDisplay',
                                    width: 140,
                                    align: 'center',
                                    render: (_, r) => {
                                        const packs = Number(r.qtyToBook).toString();
                                        const units = Number(r.qtyToBook * (r.packSize || 1)).toString();
                                        return (
                                            <div className="text-xs font-bold text-blue-600">
                                                {packs} <span className="text-gray-300 mx-1">|</span> {units}
                                            </div>
                                        );
                                    }
                                },
                                {
                                    title: 'Condition',
                                    dataIndex: 'qualityStatus',
                                    key: 'qualityStatus',
                                    width: 90,
                                    render: (v) => (
                                        <Tag color={v === 'DAMAGED' ? 'red' : 'green'}>{v || '—'}</Tag>
                                    ),
                                },
                            ]}
                        />
                        <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                            <span className="text-gray-600 font-medium">Total received</span>
                            <span className="font-semibold text-gray-900">
                                {Number(selectedReceipt.totalReceived).toString()} / {Number(selectedReceipt.totalExpected).toString()}
                            </span>
                        </div>
                        {selectedReceipt.status !== 'completed' && (
                            <div className="pt-4">
                                <Popconfirm title="Finalize receiving and book to inventory?" onConfirm={() => handleFinalizeRecieving(selectedReceipt.id)}>
                                    <Button type="primary" block size="large" icon={<CheckCircleOutlined />} className="bg-green-600 border-green-600 rounded-xl h-12 text-lg font-bold">
                                        Finalize & Book Stock
                                    </Button>
                                </Popconfirm>
                            </div>
                        )}
                    </div>
                )}
            </Drawer>

            {/* Add Unexpected Product Modal */}
            <Modal
                title="Add Unexpected Product"
                open={unexpectedModalOpen}
                onCancel={() => setUnexpectedModalOpen(false)}
                footer={null}
                width={520}
                destroyOnClose
            >
                <div className="space-y-4 pt-2">
                    <p className="text-gray-500 text-xs">
                        Select a product from your catalog that was not originally part of this PO. It will be added to the receive list with an Expected Qty of 0.
                    </p>
                    <Select
                        showSearch
                        placeholder="Search by SKU, name, or barcode..."
                        className="w-full rounded-lg"
                        size="large"
                        optionFilterProp="label"
                        onChange={handleAddUnexpectedProduct}
                        options={products.map(p => ({
                            value: p.id,
                            label: `${p.sku} - ${p.name}`
                        }))}
                    />
                </div>
            </Modal>
            {/* ASN Mismatch Warning Modal */}
            <Modal
                open={!!mismatchWarning}
                onCancel={() => setMismatchWarning(null)}
                footer={null}
                width={520}
                centered
                closable={false}
                styles={{ body: { padding: '0' } }}
            >
                {mismatchWarning && (
                    <div>
                        {/* Header */}
                        <div style={{
                            background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                            borderRadius: '8px 8px 0 0',
                            padding: '20px 24px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}>
                            <div style={{
                                width: 40, height: 40,
                                borderRadius: '50%',
                                background: 'rgba(255,255,255,0.25)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 20,
                            }}>⚠️</div>
                            <div>
                                <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>ASN Mismatch Detected</div>
                                <div style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>Some received quantities differ from the ASN</div>
                            </div>
                        </div>

                        {/* Body */}
                        <div style={{ padding: '20px 24px' }}>
                            <div style={{ fontSize: 13, color: '#374151', marginBottom: 14, fontWeight: 500 }}>
                                Expected vs Received:
                            </div>

                            {/* Product rows */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                                {/* Table header */}
                                <div style={{
                                    display: 'grid', gridTemplateColumns: '1fr 90px 90px',
                                    padding: '6px 12px',
                                    background: '#f3f4f6',
                                    borderRadius: 6,
                                    fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em'
                                }}>
                                    <span>Product</span>
                                    <span style={{ textAlign: 'center' }}>Expected</span>
                                    <span style={{ textAlign: 'center' }}>Received</span>
                                </div>

                                {mismatchWarning.mismatches.map((p, idx) => {
                                    const isMismatch = p.received !== p.expected;
                                    const isOver = p.received > p.expected;
                                    const isUnder = p.received < p.expected;
                                    return (
                                        <div key={idx} style={{
                                            display: 'grid', gridTemplateColumns: '1fr 90px 90px',
                                            padding: '10px 12px',
                                            borderRadius: 8,
                                            border: `1px solid ${isMismatch ? (isOver ? '#fbbf24' : '#fca5a5') : '#d1fae5'}`,
                                            background: isMismatch ? (isOver ? '#fffbeb' : '#fff5f5') : '#f0fdf4',
                                            alignItems: 'center',
                                        }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <span style={{ fontSize: 14 }}>
                                                    {isMismatch ? (isOver ? '🔼' : '🔽') : '✅'}
                                                </span>
                                                <span style={{ fontSize: 13, fontWeight: 600, color: '#1f2937' }}>{p.name}</span>
                                            </div>
                                            <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 600, color: '#374151' }}>
                                                {p.expected}
                                            </div>
                                            <div style={{
                                                textAlign: 'center', fontSize: 13, fontWeight: 700,
                                                color: isMismatch ? (isOver ? '#d97706' : '#dc2626') : '#16a34a'
                                            }}>
                                                {p.received}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Info note */}
                            <div style={{
                                background: '#eff6ff',
                                border: '1px solid #bfdbfe',
                                borderRadius: 8,
                                padding: '10px 14px',
                                fontSize: 12,
                                color: '#1d4ed8',
                                marginBottom: 20,
                                display: 'flex', alignItems: 'flex-start', gap: 8,
                            }}>
                                <span style={{ fontSize: 14, marginTop: 1 }}>ℹ️</span>
                                <span>Only <strong>received quantities</strong> will be finalized. Missing items will <strong>not</strong> be auto-received.</span>
                            </div>

                            {/* Actions */}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                                <Button
                                    onClick={() => setMismatchWarning(null)}
                                    style={{ borderRadius: 8, minWidth: 90 }}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="primary"
                                    loading={finalizeLoading}
                                    onClick={() => doFinalize(mismatchWarning.id)}
                                    style={{
                                        borderRadius: 8, minWidth: 120,
                                        background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                                        border: 'none',
                                        fontWeight: 600,
                                    }}
                                >
                                    Finalize Anyway
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
        </MainLayout>
    );
}
