import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, Button, Tag, Tabs, Card, Input, InputNumber, Space, Modal, Form, Select, DatePicker, Drawer, Alert, Popconfirm, message, Tooltip, Image, Switch, Radio, Popover, Divider, Checkbox } from 'antd';
import {
    PlusOutlined, InboxOutlined, CheckCircleOutlined, WarningOutlined, StopOutlined,
    SearchOutlined, ExportOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ReloadOutlined, HomeOutlined, EnvironmentOutlined, ClockCircleOutlined, PictureOutlined, BoxPlotOutlined,
    SettingOutlined, ArrowUpOutlined, ArrowDownOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { MainLayout } from '../components/layout/MainLayout';
import { apiRequest, apiUrl } from '../api/client';
import { formatNumber, formatQuantity } from '../utils';

dayjs.extend(relativeTime);

const { Search } = Input;
const { Option } = Select;

function normalizeStock(item) {
    return {
        ...item,
        product: item.Product || item.product,
        warehouse: item.Warehouse || item.warehouse,
        location: item.Location || item.location,
    };
}

function aggregateClientInventoryRows(rows) {
    const map = new Map();
    rows.forEach((raw) => {
        const item = normalizeStock(raw);
        const product = item.product || {};
        const productId = Number(item.productId || product.id || 0);
        const key = productId ? String(productId) : `p-${product.name || 'unknown'}-${product.sku || 'unknown'}`;
        const quantity = Number(item.quantity || 0);
        const reserved = Number(item.reserved || 0);
        const available = item.status === 'PENDING' ? 0 : (quantity - reserved);
        const warehouseId = item.warehouseId || item.warehouse?.id || null;
        const warehouseName = item.warehouse?.name || '-';

        if (!map.has(key)) {
            map.set(key, {
                id: key,
                productId: productId || null,
                productName: product.name || '-',
                sku: product.sku || '-',
                images: product.images || null,
                totalQuantity: 0,
                availableQuantity: 0,
                reservedQuantity: 0,
                warehouseCount: 0,
                warehouseDetails: [],
                updatedAt: item.updatedAt,
            });
        }

        const entry = map.get(key);
        entry.totalQuantity += quantity;
        entry.reservedQuantity += reserved;
        entry.availableQuantity += available;
        if (!entry.updatedAt || new Date(item.updatedAt) > new Date(entry.updatedAt)) {
            entry.updatedAt = item.updatedAt;
        }

        // Add to raw entries for expanded view
        if (!entry.rawEntries) entry.rawEntries = [];
        entry.rawEntries.push({
            ...item,
            id: item.id,
            warehouseName: item.warehouse?.name || '-',
            locationName: item.location?.name || item.location?.code || '-',
            batchNumber: item.batchNumber || '-',
            bestBeforeDate: item.bestBeforeDate,
            quantity: quantity,
            reserved: reserved,
            available: available,
            updatedAt: item.updatedAt,
            clientName: item.Client?.name || item.client?.name || '—'
        });

        const wh = entry.warehouseDetails.find((w) => String(w.warehouseId ?? '') === String(warehouseId ?? ''));
        if (wh) {
            wh.quantity += quantity;
            wh.reservedQuantity += reserved;
            wh.availableQuantity += available;
        } else {
            entry.warehouseDetails.push({
                warehouseId,
                warehouseName,
                quantity,
                reservedQuantity: reserved,
                availableQuantity: available,
            });
            entry.warehouseCount += 1;
        }
    });
    return Array.from(map.values());
}

const ResizableHeaderCell = (props) => {
    const { onResize, width, children, ...restProps } = props;
    const [isHovered, setIsHovered] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    if (!width) {
        return <th {...restProps} style={{ ...restProps.style, cursor: restProps.draggable ? 'grab' : 'auto' }}>{children}</th>;
    }

    return (
        <th
            {...restProps}
            style={{
                ...restProps.style,
                position: 'relative',
                userSelect: isDragging ? 'none' : 'auto',
                cursor: restProps.draggable ? 'grab' : 'auto',
            }}
        >
            {children}
            <div
                style={{
                    position: 'absolute',
                    right: 0,
                    top: 0,
                    width: '6px',
                    height: '100%',
                    cursor: 'col-resize',
                    zIndex: 10,
                    background: isHovered || isDragging ? '#3b82f6' : 'transparent',
                    transition: 'background 0.2s',
                }}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDragging(true);
                    const startX = e.clientX;
                    const startWidth = width;

                    const handleMouseMove = (moveEvent) => {
                        const nextWidth = Math.max(startWidth + (moveEvent.clientX - startX), 60);
                        onResize(nextWidth);
                    };

                    const handleMouseUp = () => {
                        setIsDragging(false);
                        document.removeEventListener('mousemove', handleMouseMove);
                        document.removeEventListener('mouseup', handleMouseUp);
                    };

                    document.addEventListener('mousemove', handleMouseMove);
                    document.addEventListener('mouseup', handleMouseUp);
                }}
            />
        </th>
    );
};

export default function Inventory() {
    const navigate = useNavigate();
    const { token } = useAuthStore();
    const [inventory, setInventory] = useState([]);
    const [clients, setClients] = useState([]);
    const [selectedClient, setSelectedClient] = useState(() => {
        const saved = localStorage.getItem('inventory:selectedClient');
        return saved ? Number(saved) : undefined;
    });
    const [productFilterId, setProductFilterId] = useState(undefined);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalRecords, setTotalRecords] = useState(0);
    const [products, setProducts] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('all');
    const [searchText, setSearchText] = useState('');
    const [selectedInventory, setSelectedInventory] = useState(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [viewMode, setViewMode] = useState(false);
    const [saving, setSaving] = useState(false);
    const [clientsLoaded, setClientsLoaded] = useState(false);
    const [form] = Form.useForm();
    const selectedWarehouseId = Form.useWatch('warehouseId', form);
    const selectedProductId = Form.useWatch('productId', form);

    const [showBundles, setShowBundles] = useState(false);
    const [bundles, setBundles] = useState([]);
    const [bundlesLoading, setBundlesLoading] = useState(false);

    // --- Column Customization State (Unified Physical & Bundles) ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        const saved = localStorage.getItem('inventory_visible_cols');
        if (saved) {
            const parsed = JSON.parse(saved);
            if (!parsed.includes('bundleName')) {
                const idx = parsed.indexOf('productName');
                if (idx !== -1) {
                    parsed.splice(idx + 1, 0, 'bundleName');
                } else {
                    parsed.push('bundleName');
                }
            }
            return parsed;
        }
        return ['image', 'sku', 'productName', 'bundleName', 'totalQuantity', 'availableQuantity', 'reservedQuantity', 'warehouseSummary', 'updatedAt'];
    });

    const [columnWidths, setColumnWidths] = useState(() => {
        const saved = localStorage.getItem('inventory_col_widths');
        const defaults = {
            image: 70, sku: 120, productName: 240, bundleName: 240, totalQuantity: 120,
            availableQuantity: 170, reservedQuantity: 120, warehouseSummary: 220, updatedAt: 140
        };
        return saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
    });

    const [columnOrder, setColumnOrder] = useState(() => {
        const saved = localStorage.getItem('inventory_column_order');
        if (saved) {
            const parsed = JSON.parse(saved);
            if (!parsed.includes('bundleName')) {
                const idx = parsed.indexOf('productName');
                if (idx !== -1) {
                    parsed.splice(idx + 1, 0, 'bundleName');
                } else {
                    parsed.push('bundleName');
                }
            }
            return parsed;
        }
        return ['image', 'sku', 'productName', 'bundleName', 'totalQuantity', 'availableQuantity', 'reservedQuantity', 'warehouseSummary', 'updatedAt'];
    });

    useEffect(() => {
        localStorage.setItem('inventory_visible_cols', JSON.stringify(visibleColumns));
    }, [visibleColumns]);

    useEffect(() => {
        localStorage.setItem('inventory_col_widths', JSON.stringify(columnWidths));
    }, [columnWidths]);

    useEffect(() => {
        localStorage.setItem('inventory_column_order', JSON.stringify(columnOrder));
    }, [columnOrder]);

    // Dynamic bundle available stock calculation
    const getBundleAvailableStock = useCallback((bundle) => {
        if (!bundle.bundleItems || bundle.bundleItems.length === 0) return 0;
        let minStock = Infinity;

        for (const item of bundle.bundleItems) {
            const requiredQty = Number(item.quantity) || 1;
            const childId = item.productId || item.child?.id;
            if (!childId) continue;

            const childProduct = products.find(p => Number(p.id) === Number(childId));
            if (!childProduct) return 0; // If component is missing, bundle is out of stock

            let totalQty = 0;
            let reservedQty = 0;
            const stocks = (childProduct.ProductStocks || []).filter(s => s.status !== 'PENDING');

            if (selectedClient) {
                const filtered = stocks.filter(s => Number(s.clientId) === Number(selectedClient));
                filtered.forEach(s => {
                    totalQty += Number(s.quantity || 0);
                    reservedQty += Number(s.reserved || 0);
                });
            } else {
                stocks.forEach(s => {
                    totalQty += Number(s.quantity || 0);
                    reservedQty += Number(s.reserved || 0);
                });
            }

            const availableQty = Math.max(0, totalQty - reservedQty);
            const possibleBundles = Math.floor(availableQty / requiredQty);

            if (possibleBundles < minStock) {
                minStock = possibleBundles;
            }
        }

        return minStock === Infinity ? 0 : minStock;
    }, [products, selectedClient]);

    // Dynamic bundle total/on-hand stock calculation
    const getBundleTotalStock = useCallback((bundle) => {
        if (!bundle.bundleItems || bundle.bundleItems.length === 0) return 0;
        let minStock = Infinity;

        for (const item of bundle.bundleItems) {
            const requiredQty = Number(item.quantity) || 1;
            const childId = item.productId || item.child?.id;
            if (!childId) continue;

            const childProduct = products.find(p => Number(p.id) === Number(childId));
            if (!childProduct) return 0;

            let totalQty = 0;
            const stocks = (childProduct.ProductStocks || []).filter(s => s.status !== 'PENDING');

            if (selectedClient) {
                const filtered = stocks.filter(s => Number(s.clientId) === Number(selectedClient));
                filtered.forEach(s => {
                    totalQty += Number(s.quantity || 0);
                });
            } else {
                stocks.forEach(s => {
                    totalQty += Number(s.quantity || 0);
                });
            }

            const possibleBundles = Math.floor(totalQty / requiredQty);

            if (possibleBundles < minStock) {
                minStock = possibleBundles;
            }
        }

        return minStock === Infinity ? 0 : minStock;
    }, [products, selectedClient]);

    const fetchInventory = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        setError(null);
        try {
            const query = new URLSearchParams({
                search: searchText || '',
            });
            if (selectedClient) query.set('clientId', String(selectedClient));
            let data;
            data = await apiRequest(
                `/api/inventory/stock?${query.toString()}`,
                { method: 'GET' },
                token
            );
            const payload = data?.data;
            let list = Array.isArray(payload) ? payload : Array.isArray(payload?.rows) ? payload.rows : [];

            // Backward-compatible fallback:
            // Some older stock entries are not mapped with clientId, so client filter can look empty.
            if (selectedClient && !searchText && list.length === 0) {
                const fallbackQuery = new URLSearchParams(query.toString());
                fallbackQuery.delete('clientId');
                const fallback = await apiRequest(
                    `/api/inventory/stock?${fallbackQuery.toString()}`,
                    { method: 'GET' },
                    token
                );
                const fallbackPayload = fallback?.data;
                const fallbackList = Array.isArray(fallbackPayload)
                    ? fallbackPayload
                    : Array.isArray(fallbackPayload?.rows)
                        ? fallbackPayload.rows
                        : [];
                if (fallbackList.length > 0) {
                    list = fallbackList;
                    message.info('Selected client ke liye direct stock mapping nahi mila, isliye all-stock view dikhaya gaya hai.');
                }
            }

            const filteredList = list.filter(item => 
                Number(item.quantity ?? item.totalQuantity ?? 0) > 0 || 
                Number(item.reserved ?? item.reservedQuantity ?? 0) > 0
            );
            const looksAggregated = filteredList.length > 0 && ('productName' in filteredList[0] || 'totalQuantity' in filteredList[0]);
            const aggregatedList = looksAggregated ? filteredList : aggregateClientInventoryRows(filteredList);
            setInventory(aggregatedList.map(normalizeStock));
            setTotalRecords(aggregatedList.length);
        } catch (err) {
            setError(err.message || 'Failed to load stock');
            setInventory([]);
            setTotalRecords(0);
        } finally {
            setLoading(false);
        }
    }, [token, searchText, selectedClient]);

    const fetchDependencies = useCallback(async () => {
        if (!token) return;
        try {
            const [prodRes, whRes, locRes, clRes, bundleRes] = await Promise.all([
                apiRequest('/api/inventory/products', { method: 'GET' }, token),
                apiRequest('/api/warehouses', { method: 'GET' }, token),
                apiRequest('/api/locations', { method: 'GET' }, token),
                apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] })),
                apiRequest('/api/bundles', { method: 'GET' }, token).catch(() => ({ data: [] })),
            ]);
            setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
            setWarehouses(Array.isArray(whRes.data) ? whRes.data : []);
            setLocations(Array.isArray(locRes.data) ? locRes.data : []);
            setBundles(Array.isArray(bundleRes.data) ? bundleRes.data : []);
            const clientList = Array.isArray(clRes.data) ? clRes.data : [];
            setClients(clientList);
            setClientsLoaded(true);

            // Only validate/reset if clients are loaded and non-empty
            if (clientList.length > 0 && selectedClient != null) {
                const stillExists = clientList.some((c) => Number(c.id) === Number(selectedClient));
                if (!stillExists) {
                    setSelectedClient(undefined);
                }
            }
        } catch (_) {
            setProducts([]);
            setWarehouses([]);
            setLocations([]);
            setBundles([]);
            setClients([]);
            setClientsLoaded(true);
        }
    }, [token, selectedClient]);

    useEffect(() => {
        fetchInventory();
        fetchDependencies();
    }, [fetchInventory, fetchDependencies]);

    useEffect(() => {
        setCurrentPage(1);
    }, [pageSize, selectedClient, productFilterId, searchText, activeTab]);

    useEffect(() => {
        setProductFilterId(undefined);
    }, [selectedClient]);

    useEffect(() => {
        if (selectedClient == null) {
            localStorage.removeItem('inventory:selectedClient');
            return;
        }
        localStorage.setItem('inventory:selectedClient', String(selectedClient));
    }, [selectedClient]);

    const locationsByWarehouse = selectedWarehouseId
        ? locations.filter(l => (l.Zone && l.Zone.warehouseId === selectedWarehouseId) || l.warehouseId === selectedWarehouseId)
        : locations;
    const productFilterOptions = useMemo(() => {
        if (!selectedClient) {
            return products.map((p) => ({
                value: p.id,
                label: `${p.sku || '—'} · ${p.name || 'Product'}`,
            }));
        }
        const ids = new Set(
            inventory
                .map((row) => Number(row.productId ?? row.product?.id ?? 0))
                .filter((id) => id > 0)
        );
        return products
            .filter((p) => ids.has(Number(p.id)))
            .map((p) => ({
                value: p.id,
                label: `${p.sku || '—'} · ${p.name || 'Product'}`,
            }));
    }, [selectedClient, inventory, products]);

    useEffect(() => {
        if (productFilterId == null) return;
        if (!productFilterOptions.some((o) => Number(o.value) === Number(productFilterId))) {
            setProductFilterId(undefined);
        }
    }, [productFilterOptions, productFilterId]);

    const selectedProductConfig = useMemo(() => {
        const product = products.find((p) => Number(p.id) === Number(selectedProductId));
        const requireBatchTracking = String(product?.requireBatchTracking || '').toLowerCase();
        const isPerishable = String(product?.isPerishable || product?.perishable || '').toLowerCase();
        return {
            requireBatchTracking: ['yes', 'true', '1'].includes(requireBatchTracking),
            isPerishable: ['yes', 'true', '1'].includes(isPerishable),
        };
    }, [products, selectedProductId]);

    const matchesSearch = (item) => !searchText ||
        item.product?.name?.toLowerCase().includes(searchText.toLowerCase()) ||
        item.product?.sku?.toLowerCase().includes(searchText.toLowerCase()) ||
        (item.warehouse?.name || '').toLowerCase().includes(searchText.toLowerCase()) ||
        (item.lotNumber || '').toLowerCase().includes(searchText.toLowerCase()) ||
        (item.batchNumber || '').toLowerCase().includes(searchText.toLowerCase()) ||
        (item.productName || '').toLowerCase().includes(searchText.toLowerCase()) ||
        (item.sku || '').toLowerCase().includes(searchText.toLowerCase()) ||
        ((item.warehouseDetails || []).some((w) => (w.warehouseName || '').toLowerCase().includes(searchText.toLowerCase())));

    const getAvailableQty = (item) => {
        return Number(item.availableQuantity ?? Math.max(0, (item.quantity || 0) - (item.reserved || 0)));
    };

    const searchedBundles = useMemo(() => {
        return bundles.filter((b) => {
            if (searchText) {
                const lowerSearch = searchText.toLowerCase();
                const skuMatch = (b.sku || '').toLowerCase().includes(lowerSearch);
                const nameMatch = (b.name || '').toLowerCase().includes(lowerSearch);
                if (!skuMatch && !nameMatch) return false;
            }
            if (productFilterId != null && Number(productFilterId) > 0) {
                const hasComponent = (b.bundleItems || []).some(item => Number(item.productId || item.child?.id) === Number(productFilterId));
                if (!hasComponent) return false;
            }
            return true;
        });
    }, [bundles, searchText, productFilterId]);

    const searchedInventory = useMemo(() => {
        return inventory.filter((item) => {
            if (productFilterId != null && Number(productFilterId) > 0) {
                const pid = Number(item.productId ?? item.product?.id ?? item.Product?.id ?? 0);
                if (pid !== Number(productFilterId)) return false;
            }
            return matchesSearch(item);
        });
    }, [inventory, productFilterId, searchText]);

    const filteredBundlesList = useMemo(() => {
        return searchedBundles.filter((b) => {
            const available = getBundleAvailableStock(b);
            if (activeTab === 'in_stock') return available > 0;
            if (activeTab === 'low_stock') return available > 0 && available <= 5;
            if (activeTab === 'out_of_stock') return available <= 0;
            if (activeTab === 'expiring') return false;
            return true;
        });
    }, [searchedBundles, activeTab, getBundleAvailableStock]);

    const filteredInventory = useMemo(() => {
        return searchedInventory.filter((item) => {
            const available = getAvailableQty(item);
            if (activeTab === 'in_stock') return available > 0;
            if (activeTab === 'low_stock') return available > 0 && available <= 50;
            if (activeTab === 'out_of_stock') return available <= 0;
            if (activeTab === 'expiring') {
                return (item.rawEntries || []).some(r => r.bestBeforeDate && new Date(r.bestBeforeDate) <= new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
            }
            return true;
        });
    }, [searchedInventory, activeTab, getAvailableQty]);

    const combinedInventoryList = useMemo(() => {
        const phys = filteredInventory.map(item => ({
            ...item,
            isBundle: false,
            key: `phys-${item.id}`,
            sku: item.sku || '—',
            productName: item.productName || '—',
            bundleName: '—',
        }));

        const bndl = filteredBundlesList.map(b => {
            const total = getBundleTotalStock(b);
            const available = getBundleAvailableStock(b);
            return {
                ...b,
                isBundle: true,
                key: `bundle-${b.id}`,
                sku: b.sku || '—',
                productName: '—',
                bundleName: b.name || '—',
                totalQuantity: total,
                availableQuantity: available,
            };
        });

        const combined = [...phys, ...bndl];
        combined.sort((a, b) => String(a.sku || '').localeCompare(String(b.sku || '')));
        return combined;
    }, [filteredInventory, filteredBundlesList, getBundleTotalStock, getBundleAvailableStock]);

    const displayList = useMemo(() => {
        if (showBundles) {
            return combinedInventoryList.filter(x => x.isBundle);
        } else {
            return combinedInventoryList.filter(x => !x.isBundle);
        }
    }, [showBundles, combinedInventoryList]);

    const displayedInventory = useMemo(() => {
        return displayList.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    }, [displayList, currentPage, pageSize]);

    const totalUnits = inventory.reduce((s, i) => s + Number(i.totalQuantity || 0), 0);
    const totalAvailable = inventory.reduce((s, i) => s + getAvailableQty(i), 0);
    const totalReserved = inventory.reduce((s, i) => s + Math.max(0, Number(i.totalQuantity || 0) - Number(i.availableQuantity || 0)), 0);

    const totalBundleUnits = bundles.reduce((s, b) => s + getBundleTotalStock(b), 0);
    const totalBundleAvailable = bundles.reduce((s, b) => s + getBundleAvailableStock(b), 0);
    const totalBundleReserved = bundles.reduce((s, b) => s + Math.max(0, getBundleTotalStock(b) - getBundleAvailableStock(b)), 0);

    const allItemsCount = displayList.length;

    const handleSubmit = async (values) => {
        try {
            setSaving(true);
            setError(null);
            const payload = {
                productId: values.productId,
                warehouseId: values.warehouseId,
                locationId: values.locationId || null,
                quantity: values.quantity ?? 0,
                reserved: values.reserved ?? 0,
                status: values.status || 'ACTIVE',
                lotNumber: values.lotNumber || null,
                serialNumber: values.serialNumber || null,
                ...(selectedProductConfig.requireBatchTracking ? { batchNumber: values.batchNumber || null } : {}),
                ...(selectedProductConfig.isPerishable
                    ? { bestBeforeDate: values.bestBeforeDate ? dayjs(values.bestBeforeDate).format('YYYY-MM-DD') : null }
                    : {}),
            };
            if (selectedInventory) {
                await apiRequest(`/api/inventory/stock/${selectedInventory.id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
                setModalOpen(false);
                setSelectedInventory(null);
                fetchInventory();
            } else {
                await apiRequest('/api/inventory/stock', { method: 'POST', body: JSON.stringify(payload) }, token);
                setModalOpen(false);
                form.resetFields();
                fetchInventory();
            }
        } catch (err) {
            setError(err.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            await apiRequest(`/api/inventory/stock/${id}`, { method: 'DELETE' }, token);
            message.success('Record deleted');
            fetchInventory();
        } catch (err) {
            message.error(err?.message || 'Delete failed');
        }
    };

    const setFormValues = (record) => {
        form.setFieldsValue({
            productId: record.productId ?? record.Product?.id ?? record.product?.id,
            warehouseId: record.warehouseId ?? record.Warehouse?.id ?? record.warehouse?.id,
            locationId: record.locationId ?? record.Location?.id ?? record.location?.id,
            quantity: record.quantity,
            reserved: record.reserved ?? 0,
            status: record.status || 'ACTIVE',
            lotNumber: record.lotNumber,
            batchNumber: record.batchNumber,
            serialNumber: record.serialNumber,
            bestBeforeDate: record.bestBeforeDate ? dayjs(record.bestBeforeDate) : undefined,
        });
    };

    const renderProductImage = (images) => {
        let firstImg = null;
        if (Array.isArray(images) && images.length > 0) {
            const raw = images[0];
            firstImg = (raw && typeof raw === 'object') ? raw.url : raw;
        } else if (typeof images === 'string' && images.trim()) {
            if (images.startsWith('[') || images.startsWith('{')) {
                try {
                    const parsed = JSON.parse(images);
                    const raw = Array.isArray(parsed) ? parsed[0] : parsed;
                    firstImg = (raw && typeof raw === 'object') ? raw.url : raw;
                } catch (_) {
                    firstImg = images;
                }
            } else {
                firstImg = images;
            }
        }
        return (
            <div className="flex justify-center items-center h-8 w-8 bg-gray-50 rounded border border-gray-100 overflow-hidden">
                {firstImg ? (
                    <Image
                        src={firstImg}
                        width={32}
                        height={32}
                        className="object-cover cursor-pointer"
                        fallback="https://placehold.co/100x100?text=No+Img"
                        onClick={(e) => e.stopPropagation()}
                    />
                ) : (
                    <PictureOutlined className="text-gray-300" />
                )}
            </div>
        );
    };

    const allInventoryDefs = [
        {
            title: 'Image',
            key: 'image',
            width: columnWidths.image,
            align: 'center',
            render: (_, record) => {
                if (record.isBundle) {
                    return (
                        <div className="flex justify-center items-center h-8 w-8 bg-blue-50 rounded border border-blue-100 overflow-hidden">
                            <BoxPlotOutlined className="text-blue-500 text-base" />
                        </div>
                    );
                }
                const pid = record.productId;
                const p = products.find((prod) => Number(prod.id) === Number(pid));
                const images = p?.images || record.images;
                return renderProductImage(images);
            }
        },
        {
            title: 'SKU',
            dataIndex: 'sku',
            key: 'sku',
            width: columnWidths.sku,
            sorter: (a, b) => String(a.sku || '').localeCompare(String(b.sku || '')),
            defaultSortOrder: 'ascend',
            render: (v, record) => {
                const colorClass = record.isBundle ? "text-blue-600 font-semibold" : "text-indigo-600 font-medium";
                return <span className={colorClass}>{v || '—'}</span>;
            },
        },
        {
            title: 'Product Name',
            dataIndex: 'productName',
            key: 'productName',
            width: columnWidths.productName,
            sorter: (a, b) => String(a.productName || '').localeCompare(String(b.productName || '')),
            render: (v, record) => {
                if (record.isBundle) return <span className="text-gray-300">—</span>;
                return <span className="flex items-center gap-2"><InboxOutlined className="text-gray-400" />{v || '—'}</span>;
            },
        },
        {
            title: 'Bundle Name',
            dataIndex: 'bundleName',
            key: 'bundleName',
            width: columnWidths.bundleName || 240,
            sorter: (a, b) => String(a.bundleName || '').localeCompare(String(b.bundleName || '')),
            render: (v, record) => {
                if (!record.isBundle) return <span className="text-gray-300">—</span>;
                return <span className="flex items-center gap-2 font-medium text-blue-700"><BoxPlotOutlined className="text-blue-400" />{v || '—'}</span>;
            },
        },
        {
            title: 'Total Stock',
            dataIndex: 'totalQuantity',
            key: 'totalQuantity',
            width: columnWidths.totalQuantity,
            align: 'right',
            sorter: (a, b) => (Number(a.totalQuantity) || 0) - (Number(b.totalQuantity) || 0),
            render: (v) => <span className="font-bold">{formatQuantity(v || 0)}</span>,
        },
        {
            title: 'Available Stock Quantity',
            dataIndex: 'availableQuantity',
            key: 'availableQuantity',
            width: columnWidths.availableQuantity,
            align: 'right',
            sorter: (a, b) => (Number(a.availableQuantity) || 0) - (Number(b.availableQuantity) || 0),
            render: (v, record) => {
                const colorClass = record.isBundle 
                    ? "font-semibold text-emerald-600" 
                    : (Number(v) < 0 ? "font-semibold text-red-500 font-bold" : "font-semibold text-indigo-600");
                return <span className={colorClass}>{formatQuantity(v || 0)}</span>;
            },
        },
        {
            title: 'Reserved Stock',
            dataIndex: 'reservedQuantity',
            key: 'reservedQuantity',
            width: columnWidths.reservedQuantity,
            align: 'right',
            sorter: (a, b) => (Number(a.reservedQuantity) || 0) - (Number(b.reservedQuantity) || 0),
            render: (v) => <span className="text-gray-500">{formatQuantity(v || 0)}</span>,
        },
        {
            title: 'Warehouses / Components',
            key: 'warehouseSummary',
            width: columnWidths.warehouseSummary,
            sorter: (a, b) => {
                if (a.isBundle && b.isBundle) {
                    return (a.bundleItems?.length || 0) - (b.bundleItems?.length || 0);
                }
                const getWH = (row) => row.isBundle ? "" : Array.from(new Set((row.warehouseDetails || []).map(w => w.warehouseName || '-'))).join(', ');
                return getWH(a).localeCompare(getWH(b));
            },
            render: (_, row) => {
                if (row.isBundle) {
                    return <Tag color="blue" className="rounded font-normal">{(row.bundleItems?.length || 0)} components</Tag>;
                }
                const names = Array.from(
                    new Set((row.warehouseDetails || []).map((w) => (w.warehouseName || '-').trim()).filter(Boolean))
                );
                if (!names.length) return '-';
                if (names.length === 1) return names[0];
                if (names.length <= 3) return `${names.length} warehouses (${names.join(', ')})`;
                return `${names.length} warehouses (${names.slice(0, 2).join(', ')} +${names.length - 2} more)`;
            },
        },
        {
            title: 'Last Movement / Status',
            dataIndex: 'updatedAt',
            key: 'updatedAt',
            width: columnWidths.updatedAt,
            sorter: (a, b) => {
                if (a.isBundle && b.isBundle) {
                    return String(a.status || 'ACTIVE').localeCompare(String(b.status || 'ACTIVE'));
                }
                return new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0);
            },
            render: (v, record) => {
                if (record.isBundle) {
                    return <Tag color={record.status === 'ACTIVE' ? 'green' : 'default'}>{record.status || 'ACTIVE'}</Tag>;
                }
                return v ? (
                    <Tooltip title={dayjs(v).format('DD MMM YYYY, HH:mm')}>
                        <span className="text-xs text-gray-500 cursor-help flex items-center gap-1">
                            <ClockCircleOutlined /> {dayjs(v).fromNow()}
                        </span>
                    </Tooltip>
                ) : '—';
            }
        },
    ];

    const clientInventoryColumns = columnOrder
        .map(key => {
            const c = allInventoryDefs.find(col => col.key === key);
            if (!c) return null;
            const currentWidth = columnWidths[c.key] ?? c.width ?? 120;
            return {
                ...c,
                width: currentWidth,
                onHeaderCell: (column) => ({
                    width: column.width,
                    onResize: handleInventoryResize(c.key),
                    draggable: true,
                    onDragStart: (e) => {
                        e.dataTransfer.setData('text/plain', c.key);
                    },
                    onDragOver: (e) => {
                        e.preventDefault();
                    },
                    onDrop: (e) => {
                        const dragKey = e.dataTransfer.getData('text/plain');
                        const dropKey = c.key;
                        if (dragKey && dropKey && dragKey !== dropKey) {
                            handleReorderInventoryColumns(dragKey, dropKey);
                        }
                    }
                })
            };
        })
        .filter(Boolean)
        .filter(c => visibleColumns.includes(c.key));

    const moveInventoryColumn = (index, direction) => {
        const nextOrder = [...columnOrder];
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < nextOrder.length) {
            const temp = nextOrder[index];
            nextOrder[index] = nextOrder[targetIndex];
            nextOrder[targetIndex] = temp;
            setColumnOrder(nextOrder);
        }
    };

    const handleInventoryResize = (key) => (width) => {
        setColumnWidths((prev) => {
            const next = { ...prev, [key]: width };
            localStorage.setItem('inventory_col_widths', JSON.stringify(next));
            return next;
        });
    };

    const handleReorderInventoryColumns = (dragKey, dropKey) => {
        const nextOrder = [...columnOrder];
        const dragIdx = nextOrder.indexOf(dragKey);
        const dropIdx = nextOrder.indexOf(dropKey);

        if (dragIdx > -1 && dropIdx > -1) {
            nextOrder.splice(dragIdx, 1);
            nextOrder.splice(dropIdx, 0, dragKey);
            setColumnOrder(nextOrder);
            localStorage.setItem('inventory_column_order', JSON.stringify(nextOrder));
            message.success('Columns reordered successfully');
        }
    };

    const handleInventoryReset = () => {
        localStorage.removeItem('inventory_visible_cols');
        localStorage.removeItem('inventory_col_widths');
        localStorage.removeItem('inventory_column_order');
        window.location.reload();
    };

    const inventoryLabels = {
        image: 'Image',
        sku: 'SKU',
        productName: 'Product Name',
        bundleName: 'Bundle Name',
        totalQuantity: 'Total Stock',
        availableQuantity: 'Available Stock',
        reservedQuantity: 'Reserved Stock',
        warehouseSummary: 'Warehouses / Components',
        updatedAt: 'Last Movement / Status'
    };

    const settingsContent = (
        <div className="w-80 p-2 max-h-[80vh] overflow-y-auto">
            <div className="font-bold mb-3 flex items-center gap-2 sticky top-0 bg-white z-10 pb-2 border-b">
                <SettingOutlined className="text-blue-500" />
                Table Customization
            </div>

            <div className="space-y-4 pt-2">
                <div>
                    <div className="text-[11px] text-gray-400 uppercase font-bold mb-3 flex justify-between items-center">
                        <span>Visible Columns & Widths (px)</span>
                        <Button type="link" size="small" className="h-auto p-0 text-[10px]" onClick={handleInventoryReset}>Reset Defaults</Button>
                    </div>
                    <div className="space-y-2">
                        {columnOrder.map((key, idx) => {
                            const label = inventoryLabels[key] || key;
                            return (
                                <div key={key} className="flex items-center justify-between gap-2 p-1 hover:bg-gray-50 rounded">
                                    <Checkbox
                                        checked={visibleColumns.includes(key)}
                                        onChange={(e) => {
                                            const next = e.target.checked
                                                ? [...visibleColumns, key]
                                                : visibleColumns.filter(c => c !== key);
                                            setVisibleColumns(next);
                                        }}
                                    >
                                        <span className="text-xs font-medium">{label}</span>
                                    </Checkbox>
                                    <div className="flex items-center gap-1">
                                        {visibleColumns.includes(key) && (
                                            <InputNumber
                                                size="small"
                                                min={40}
                                                max={600}
                                                value={columnWidths[key] || 100}
                                                onChange={(v) => setColumnWidths(prev => ({ ...prev, [key]: v }))}
                                                className="w-16 rounded text-[11px] mr-1"
                                            />
                                        )}
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowUpOutlined className="text-[10px]" />}
                                            disabled={idx === 0}
                                            onClick={() => moveInventoryColumn(idx, -1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                        <Button
                                            size="small"
                                            type="text"
                                            icon={<ArrowDownOutlined className="text-[10px]" />}
                                            disabled={idx === columnOrder.length - 1}
                                            onClick={() => moveInventoryColumn(idx, 1)}
                                            className="w-6 h-6 p-0 flex items-center justify-center"
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <Divider className="my-2" />

                <div>
                    <div className="text-[11px] text-gray-400 uppercase font-bold mb-2">Presets</div>
                    <Space className="w-full">
                        <Button size="small" onClick={() => {
                            const next = {};
                            Object.keys(columnWidths).forEach(k => next[k] = Math.max(50, columnWidths[k] * 0.8));
                            setColumnWidths(next);
                        }}>Compact All</Button>
                        <Button size="small" onClick={() => {
                            const next = {};
                            Object.keys(columnWidths).forEach(k => next[k] = Math.min(600, columnWidths[k] * 1.2));
                            setColumnWidths(next);
                        }}>Wide All</Button>
                    </Space>
                </div>
            </div>
        </div>
    );
    const expandedBundleRowRender = (record) => {
        const dataSource = (record.bundleItems || []).map((item, index) => {
            const childId = item.productId || item.child?.id;
            const childProduct = products.find(p => Number(p.id) === Number(childId));

            let childTotal = 0;
            let childReserved = 0;
            if (childProduct) {
                const stocks = (childProduct.ProductStocks || []).filter(s => s.status !== 'PENDING');
                if (selectedClient) {
                    const filtered = stocks.filter(s => Number(s.clientId) === Number(selectedClient));
                    filtered.forEach(s => {
                        childTotal += Number(s.quantity || 0);
                        childReserved += Number(s.reserved || 0);
                    });
                } else {
                    stocks.forEach(s => {
                        childTotal += Number(s.quantity || 0);
                        childReserved += Number(s.reserved || 0);
                    });
                }
            }

            const childAvailable = Math.max(0, childTotal - childReserved);
            const required = Number(item.quantity) || 1;
            const possibleBundles = Math.floor(childAvailable / required);

            // Map raw stock entries for expansion
            let rawStocks = [];
            if (childProduct) {
                const allStocks = childProduct.ProductStocks || [];
                rawStocks = selectedClient
                    ? allStocks.filter(s => Number(s.clientId) === Number(selectedClient))
                    : allStocks;
            }

            const rawEntries = rawStocks.map(s => {
                const qty = Number(s.quantity || 0);
                const res = Number(s.reserved || 0);
                const avail = Math.max(0, qty - res);
                return {
                    id: s.id,
                    warehouseName: s.warehouse?.name || s.Warehouse?.name || '—',
                    locationName: s.location?.name || s.location?.code || s.Location?.name || s.Location?.code || '—',
                    clientName: s.client?.name || s.Client?.name || '—',
                    batchNumber: s.batchNumber || s.batch_number || '—',
                    bestBeforeDate: s.bestBeforeDate || s.best_before_date || null,
                    quantity: qty,
                    available: avail,
                    updatedAt: s.updatedAt || s.updated_at,
                    productId: childId,
                    ...s
                };
            });

            return {
                key: childId || index,
                sku: childProduct?.sku || '—',
                name: childProduct?.name || 'Unknown Product',
                requiredQty: required,
                availableQty: childAvailable,
                possibleQty: possibleBundles,
                rawEntries: rawEntries,
                images: childProduct?.images || null
            };
        });

        const bbBreakdown = (() => {
            const components = (record.bundleItems || []).map(item => {
                const childId = item.productId || item.child?.id;
                const childProduct = products.find(p => Number(p.id) === Number(childId));
                const required = Number(item.quantity) || 1;

                let rawStocks = [];
                if (childProduct) {
                    const stocks = (childProduct.ProductStocks || []).filter(s => s.status !== 'PENDING');
                    rawStocks = selectedClient
                        ? stocks.filter(s => Number(s.clientId) === Number(selectedClient))
                        : stocks;
                }

                // Map stocks to a clean available list and clone to avoid modifying original objects
                const stocks = rawStocks
                    .map(s => {
                        const qty = Number(s.quantity || 0);
                        const res = Number(s.reserved || 0);
                        const avail = Math.max(0, qty - res);
                        const bbd = s.bestBeforeDate || s.best_before_date;
                        return {
                            avail,
                            bestBeforeDate: bbd ? dayjs(bbd).format('YYYY-MM-DD') : null
                        };
                    })
                    .filter(s => s.avail > 0);

                // Sort: earliest date first, null dates last
                stocks.sort((a, b) => {
                    if (a.bestBeforeDate && b.bestBeforeDate) {
                        return a.bestBeforeDate.localeCompare(b.bestBeforeDate);
                    }
                    if (a.bestBeforeDate) return -1;
                    if (b.bestBeforeDate) return 1;
                    return 0;
                });

                return {
                    required,
                    stocks
                };
            });

            if (components.length === 0) return [];

            // Simulate building bundles using FEFO (First Expired First Out) allocation
            const bundlesByBBDate = {};
            let totalBundlesBuilt = 0;
            const maxSimulationLimit = 50000; // safety ceiling

            while (totalBundlesBuilt < maxSimulationLimit) {
                // Verify if we can build at least one bundle
                let canBuild = true;
                for (const comp of components) {
                    const totalAvail = comp.stocks.reduce((sum, s) => sum + s.avail, 0);
                    if (totalAvail < comp.required) {
                        canBuild = false;
                        break;
                    }
                }

                if (!canBuild) break;

                // Build 1 bundle:
                // Determine the BB date for this built bundle based on components' consumed stocks
                const consumedDates = [];

                for (const comp of components) {
                    let needed = comp.required;
                    const compDates = [];

                    for (const stock of comp.stocks) {
                        if (stock.avail <= 0) continue;

                        const take = Math.min(needed, stock.avail);
                        stock.avail -= take;
                        needed -= take;

                        if (stock.bestBeforeDate) {
                            compDates.push(stock.bestBeforeDate);
                        } else {
                            compDates.push(null); // represents no date
                        }

                        if (needed <= 0) break;
                    }

                    const validDates = compDates.filter(d => d !== null);
                    if (validDates.length > 0) {
                        // Earliest date of the consumed batches for this component
                        const minCompDate = validDates.reduce((min, d) => d < min ? d : min, validDates[0]);
                        consumedDates.push(minCompDate);
                    } else {
                        consumedDates.push(null);
                    }
                }

                // The BB date of the bundle is the minimum of the BB dates contributed by components
                const validBundleDates = consumedDates.filter(d => d !== null);
                let bundleBBDate = null;
                if (validBundleDates.length > 0) {
                    bundleBBDate = validBundleDates.reduce((min, d) => d < min ? d : min, validBundleDates[0]);
                }

                const dateKey = bundleBBDate || "No Date";
                bundlesByBBDate[dateKey] = (bundlesByBBDate[dateKey] || 0) + 1;
                totalBundlesBuilt++;
            }

            // Convert map to sorted breakdown array
            const breakdown = Object.entries(bundlesByBBDate).map(([date, count]) => ({
                date: date === "No Date" ? null : date,
                possible: count
            }));

            breakdown.sort((a, b) => {
                if (a.date && b.date) return a.date.localeCompare(b.date);
                if (a.date) return -1;
                if (b.date) return 1;
                return 0;
            });

            return breakdown;
        })();

        return (
            <div className="px-4 py-2 bg-blue-50/20 rounded-lg border border-blue-100/50 mx-4 my-2">
                <div className="text-[11px] text-blue-600 uppercase font-bold mb-2 tracking-wider flex items-center gap-2">
                    <BoxPlotOutlined />
                    Bundle Components & Stock Breakdown
                </div>
                <Table
                    size="small"
                    pagination={false}
                    dataSource={dataSource}
                    columns={[
                        {
                            title: 'Image',
                            key: 'image',
                            width: 60,
                            align: 'center',
                            render: (_, compRecord) => renderProductImage(compRecord.images)
                        },
                        { title: 'Component SKU', dataIndex: 'sku', key: 'sku', width: 150, render: (v) => <span className="font-mono text-xs">{v}</span> },
                        { title: 'Component Name', dataIndex: 'name', key: 'name', render: (v) => <span className="text-gray-700">{v}</span> },
                        { title: 'Required Quantity', dataIndex: 'requiredQty', key: 'requiredQty', align: 'center', width: 150, render: (q) => <span className="font-bold text-gray-800">×{q}</span> },
                        { title: 'Available Physical Stock', dataIndex: 'availableQty', key: 'availableQty', align: 'right', width: 180, render: (q) => <span className="font-semibold text-gray-700">{formatQuantity(q)}</span> },
                        { title: 'Possible Bundles Allowed', dataIndex: 'possibleQty', key: 'possibleQty', align: 'right', width: 180, render: (q) => <Tag color={q > 0 ? 'green' : 'red'} className="rounded font-medium">{formatQuantity(q)} bundles</Tag> },
                    ]}
                    expandable={{
                        rowExpandable: (compRecord) => Array.isArray(compRecord.rawEntries) && compRecord.rawEntries.length > 0,
                        expandedRowRender: (compRecord) => (
                            <div className="px-4 py-2 bg-slate-50/50 rounded-lg border border-slate-200/60 mx-4 my-1">
                                <div className="text-[10px] text-indigo-600 uppercase font-bold mb-1.5 tracking-wider flex items-center gap-1.5">
                                    <EnvironmentOutlined className="text-indigo-500 text-[10px]" />
                                    Detailed Stock Breakdown (Location & BBD)
                                </div>
                                <Table
                                    size="small"
                                    pagination={false}
                                    dataSource={compRecord.rawEntries || []}
                                    rowKey="id"
                                    columns={[
                                        { title: 'Warehouse', dataIndex: 'warehouseName', key: 'warehouse', width: 130 },
                                        { title: 'Location', dataIndex: 'locationName', key: 'location', width: 110, render: (v) => <Tag color="blue" className="rounded font-medium">{v}</Tag> },
                                        { title: 'Client', dataIndex: 'clientName', key: 'client', width: 120, render: (v) => <span className="text-gray-600">{v || '—'}</span> },
                                        { title: 'Status', dataIndex: 'status', key: 'status', width: 100, render: (v) => v === 'PENDING' ? <Tag color="warning">Pending ASN</Tag> : <Tag color="green">Active</Tag> },
                                        { title: 'Batch Number', dataIndex: 'batchNumber', key: 'batch', width: 120, render: (v) => <span className="font-mono text-gray-600">{v}</span> },
                                        { title: 'Best Before', dataIndex: 'bestBeforeDate', key: 'bbd', width: 110, render: (v) => v ? dayjs(v).format('DD/MM/YYYY') : <span className="text-gray-300">—</span> },
                                        { title: 'Quantity', dataIndex: 'quantity', key: 'quantity', align: 'right', width: 90, render: (v) => <span className="font-bold">{formatQuantity(v || 0)}</span> },
                                        { title: 'Available', dataIndex: 'available', key: 'available', align: 'right', width: 90, render: (v) => <span className="text-green-600 font-semibold">{formatQuantity(v || 0)}</span> },
                                        { title: 'Last Update', dataIndex: 'updatedAt', key: 'updated', width: 130, render: (v) => v ? dayjs(v).format('DD/MM/YY HH:mm') : '-' },
                                        {
                                            title: 'Actions',
                                            key: 'actions',
                                            width: 120,
                                            render: (_, subRecord) => (
                                                <Space>
                                                    <Tooltip title="View Details">
                                                        <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedInventory(subRecord); setViewMode(true); setModalOpen(true); setFormValues(subRecord); }} />
                                                    </Tooltip>
                                                    <Tooltip title="Edit Stock">
                                                        <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => { setSelectedInventory(subRecord); setViewMode(false); setFormValues(subRecord); setModalOpen(true); }} />
                                                    </Tooltip>
                                                    <Tooltip title="Delete Record">
                                                        <Popconfirm title="Delete this record?" onConfirm={() => handleDelete(subRecord.id)} okText="Yes" cancelText="No">
                                                            <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                                                        </Popconfirm>
                                                    </Tooltip>
                                                </Space>
                                            )
                                        }
                                    ]}
                                    className="[&_.ant-table-thead_th]:bg-transparent [&_.ant-table-thead_th]:border-b-0 [&_.ant-table-thead_th]:text-[11px] [&_.ant-table-thead_th]:text-gray-400 [&_.ant-table-thead_th]:uppercase [&_.ant-table-thead_th]:whitespace-nowrap"
                                />
                            </div>
                        )
                    }}
                    className="[&_.ant-table-thead_th]:bg-transparent [&_.ant-table-thead_th]:border-b-0 [&_.ant-table-thead_th]:text-[11px] [&_.ant-table-thead_th]:text-gray-400 [&_.ant-table-thead_th]:uppercase [&_.ant-table-thead_th]:whitespace-nowrap"
                />

                <div className="mt-4 pt-3 border-t border-blue-100/50">
                    <div className="text-[11px] text-blue-600 uppercase font-bold mb-2 tracking-wider flex items-center gap-2">
                        <ClockCircleOutlined className="text-blue-500" />
                        Calculated Expiry (Best Before) Breakdown
                    </div>
                    {bbBreakdown.length > 0 ? (
                        <div className="flex flex-wrap gap-2.5 mt-2">
                            {bbBreakdown.map((item, idx) => (
                                <div key={idx} className="bg-white border border-blue-100/70 rounded-lg px-3 py-1.5 shadow-sm flex items-center gap-3">
                                    <div className="text-xs text-gray-500 font-medium">BB: <span className="text-blue-600 font-semibold">{item.date ? dayjs(item.date).format('DD MMM YYYY') : 'No Expiry'}</span></div>
                                    <div className="h-4 w-px bg-gray-200"></div>
                                    <Tag color="blue" className="rounded font-medium m-0">{item.possible} bundles</Tag>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-xs text-gray-400 italic mt-1.5">No component Best Before (BB) dates recorded or stock unavailable for perishable components.</div>
                    )}
                </div>
            </div>
        );
    };

    const getRowClassName = (record) => {
        const available = record.availableQuantity ?? 0;
        if (record.isBundle) {
            if (available <= 0) return 'bg-red-50/50 hover:bg-red-100/50 transition-colors';
            if (available <= 5) return 'bg-yellow-50/50 hover:bg-yellow-100/50 transition-colors';
            return 'hover:bg-gray-50 transition-colors';
        }
        if (available <= 0) return 'bg-red-50/50 hover:bg-red-100/50 transition-colors';
        if (available <= 50) return 'bg-yellow-50/50 hover:bg-yellow-100/50 transition-colors';
        return 'hover:bg-gray-50 transition-colors';
    };

    const components = {
        header: {
            cell: ResizableHeaderCell,
        },
    };

    return (
        <MainLayout>
            <div className="space-y-6 animate-in fade-in duration-500 pb-12">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-medium text-blue-600">Inventory Management</h1>
                        <p className="text-gray-500 text-sm mt-0.5">
                            Products: {formatQuantity(searchedInventory.length)} (Stock: {formatQuantity(totalUnits)} | Avail: {formatQuantity(totalAvailable)}) | Bundles: {formatQuantity(searchedBundles.length)} (Stock: {formatQuantity(totalBundleUnits)} | Avail: {formatQuantity(totalBundleAvailable)}) | Live Tracking
                        </p>
                    </div>
                    <Space>
                        <Popover content={settingsContent} trigger="click" placement="bottomRight">
                            <Button icon={<SettingOutlined />}>Columns</Button>
                        </Popover>
                        <Button icon={<ReloadOutlined />} onClick={() => { fetchInventory(); fetchDependencies(); }}>Refresh</Button>
                        <Button icon={<ExportOutlined />} onClick={async () => {
                            if (!displayList.length) return message.warning('No data to export');

                            const format = await new Promise(resolve => {
                                Modal.confirm({
                                    title: 'Export Inventory',
                                    content: 'Select export format:',
                                    okText: 'PDF',
                                    okButtonProps: { className: 'bg-blue-600 border-blue-600' },
                                    cancelText: 'CSV',
                                    onOk: () => resolve('PDF'),
                                    onCancel: () => resolve('CSV')
                                });
                            });

                            if (format === 'CSV') {
                                const csvRows = [];
                                const headers = ['SKU', 'Product Name', 'Warehouse', 'Location', 'BB Date', 'Batch Number', 'Quantity', 'Client'];
                                csvRows.push(headers.join(','));

                                displayList.forEach((item) => {
                                    if (item.isBundle) return;
                                    const entries = item.rawEntries || [];
                                    if (entries.length > 0) {
                                        entries.forEach((r) => {
                                            const row = [
                                                `"${item.sku || ''}"`,
                                                `"${item.productName || ''}"`,
                                                `"${r.warehouseName !== '-' ? r.warehouseName : ''}"`,
                                                `"${r.locationName !== '-' ? r.locationName : ''}"`,
                                                `"${r.bestBeforeDate ? new Date(r.bestBeforeDate).toISOString().split('T')[0] : ''}"`,
                                                `"${r.batchNumber !== '-' ? r.batchNumber : ''}"`,
                                                r.quantity || 0,
                                                `"${r.clientName !== '—' && r.clientName !== '-' ? r.clientName : ''}"`
                                            ];
                                            csvRows.push(row.join(','));
                                        });
                                    } else {
                                        const row = [
                                            `"${item.sku || ''}"`,
                                            `"${item.productName || ''}"`,
                                            '""',
                                            '""',
                                            '""',
                                            '""',
                                            item.totalQuantity || 0,
                                            '""'
                                        ];
                                        csvRows.push(row.join(','));
                                    }
                                });

                                const csvContent = csvRows.join('\n');
                                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                                const link = document.createElement('a');
                                const url = URL.createObjectURL(blob);
                                link.setAttribute('href', url);
                                link.setAttribute('download', `inventory_export_${new Date().toISOString().slice(0, 10)}.csv`);
                                link.click();
                            } else {
                                if (showBundles) {
                                    message.info('PDF export currently supported for physical inventory. Exporting physical stock only.');
                                }
                                try {
                                    message.loading({ content: 'Generating PDF...', key: 'pdf' });
                                    const res = await apiRequest('/api/reports', {
                                        method: 'POST',
                                        body: JSON.stringify({
                                            reportType: 'INVENTORY',
                                            reportName: `Inventory Export ${new Date().toLocaleDateString()}`,
                                            format: 'PDF'
                                        })
                                    }, token);

                                    if (res?.data?.id) {
                                        const downloadRes = await fetch(apiUrl(`/api/reports/${res.data.id}/download`), {
                                            headers: { 'Authorization': `Bearer ${token}` }
                                        });
                                        const blob = await downloadRes.blob();
                                        const url = window.URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = `inventory_export_${new Date().toISOString().slice(0, 10)}.pdf`;
                                        a.click();
                                        message.success({ content: 'PDF Downloaded', key: 'pdf' });
                                    }
                                } catch (err) {
                                    message.error({ content: 'Failed to generate PDF', key: 'pdf' });
                                }
                            }
                        }}>Export</Button>
                        <Button type="primary" icon={<PlusOutlined />} className="bg-blue-600 border-blue-600 rounded-lg" onClick={() => navigate('/inventory/import')}>
                            Bulk Upload Inventory
                        </Button>
                    </Space>
                </div>
                <Tabs
                    activeKey={activeTab}
                    onChange={setActiveTab}
                    className="[&_.ant-tabs-tab]:font-normal"
                    items={[
                        { 
                            key: 'all', 
                            label: <>All Items ({
                                showBundles 
                                    ? searchedInventory.length + searchedBundles.length 
                                    : searchedInventory.length
                            })</>, 
                            icon: <InboxOutlined /> 
                        },
                        { 
                            key: 'in_stock', 
                            label: <>In Stock ({
                                showBundles 
                                    ? searchedInventory.filter(i => getAvailableQty(i) > 0).length + searchedBundles.filter(b => getBundleAvailableStock(b) > 0).length
                                    : searchedInventory.filter(i => getAvailableQty(i) > 0).length
                            })</>, 
                            icon: <CheckCircleOutlined /> 
                        },
                        { 
                            key: 'low_stock', 
                            label: <>Low Stock ({
                                showBundles 
                                    ? searchedInventory.filter(i => { const a = getAvailableQty(i); return a > 0 && a <= 50; }).length + searchedBundles.filter(b => { const a = getBundleAvailableStock(b); return a > 0 && a <= 5; }).length
                                    : searchedInventory.filter(i => { const a = getAvailableQty(i); return a > 0 && a <= 50; }).length
                            })</>, 
                            icon: <WarningOutlined /> 
                        },
                        { 
                            key: 'out_of_stock', 
                            label: <>Out of Stock ({
                                showBundles 
                                    ? searchedInventory.filter(i => getAvailableQty(i) <= 0).length + searchedBundles.filter(b => getBundleAvailableStock(b) <= 0).length
                                    : searchedInventory.filter(i => getAvailableQty(i) <= 0).length
                            })</>, 
                            icon: <StopOutlined /> 
                        },
                        { 
                            key: 'expiring', 
                            label: <>Expiring Soon ({
                                searchedInventory.filter(i => (i.rawEntries || []).some(r => r.bestBeforeDate && new Date(r.bestBeforeDate) <= new Date(Date.now() + 30 * 24 * 60 * 60 * 1000))).length
                            })</>, 
                            icon: <WarningOutlined /> 
                        },
                    ]}
                />

                <div className="rounded-xl shadow-sm border-gray-100 overflow-hidden">
                    <div className="p-6">
                        <div className="mb-4 flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">Client (stock owner)</span>
                                <Select
                                    placeholder="All clients — full stock rows"
                                    value={selectedClient}
                                    onChange={setSelectedClient}
                                    className="w-56 rounded-lg"
                                    allowClear
                                    loading={!clientsLoaded}
                                    disabled={!clientsLoaded && clients.length === 0}
                                    options={clients.map((c) => ({ value: c.id, label: c.name }))}
                                />
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">Product</span>
                                    <Select
                                        placeholder={selectedClient ? 'SKUs with stock for this client' : 'Filter by product'}
                                        value={productFilterId}
                                        onChange={setProductFilterId}
                                        className="min-w-[14rem] rounded-lg"
                                        allowClear
                                        showSearch
                                        optionFilterProp="label"
                                        options={productFilterOptions}
                                    />
                                </div>
                                {selectedClient ? (
                                    <span className="text-[11px] text-gray-400 pl-0.5">Product dropdown lists only items that have stock rows for the selected client.</span>
                                ) : null}
                            </div>
                            <Search placeholder="Search by product, SKU, or warehouse..." className="max-w-md" prefix={<SearchOutlined />} value={searchText} onChange={e => setSearchText(e.target.value)} allowClear />
                            
                            <div className="flex items-center gap-2 bg-blue-50/50 px-3.5 py-1.5 rounded-xl border border-blue-100 shadow-sm transition-all hover:bg-blue-50">
                                <span className="text-xs font-bold text-blue-700 flex items-center gap-1.5">
                                    <BoxPlotOutlined className="text-blue-600 text-sm" />
                                    Bundle View
                                </span>
                                <Switch
                                    checked={showBundles}
                                    onChange={(checked) => {
                                        setShowBundles(checked);
                                        setCurrentPage(1);
                                    }}
                                    checkedChildren="ON"
                                    unCheckedChildren="OFF"
                                    className={showBundles ? 'bg-blue-600' : 'bg-gray-300'}
                                    size="small"
                                />
                            </div>

                            <div className="flex gap-2">
                                <div className="flex items-center gap-1.5 text-xs text-gray-500 bg-green-50 px-2 py-1 rounded border border-green-100">
                                    <div className="w-2 h-2 rounded-full bg-green-500"></div> Good Stock
                                </div>
                                <div className="flex items-center gap-1.5 text-xs text-gray-500 bg-yellow-50 px-2 py-1 rounded border border-yellow-100">
                                    <div className="w-2 h-2 rounded-full bg-yellow-500"></div> Low Stock ({showBundles ? '\u22645' : '\u226450'})
                                </div>
                                <div className="flex items-center gap-1.5 text-xs text-gray-500 bg-red-50 px-2 py-1 rounded border border-red-100">
                                    <div className="w-2 h-2 rounded-full bg-red-500"></div> Out of Stock
                                </div>
                            </div>
                        </div>
                        <Table
                            dataSource={displayedInventory}
                            components={components}
                            columns={clientInventoryColumns}
                            rowKey="key"
                            loading={loading}
                            pagination={{
                                current: currentPage,
                                pageSize,
                                total: displayList.length,
                                showSizeChanger: true,
                                pageSizeOptions: ['10', '20', '25', '50', '100'],
                                showTotal: (t) => `Total ${t} items`,
                                onChange: (page, size) => {
                                    if (size != null && Number(size) !== pageSize) {
                                        setPageSize(Number(size));
                                        setCurrentPage(1);
                                        return;
                                    }
                                    setCurrentPage(Number(page) || 1);
                                },
                                onShowSizeChange: (_current, size) => {
                                    setPageSize(size);
                                    setCurrentPage(1);
                                },
                            }}
                            scroll={{ x: 1200 }}
                            expandable={{
                                rowExpandable: (record) => record.isBundle
                                    ? Array.isArray(record.bundleItems) && record.bundleItems.length > 0
                                    : Array.isArray(record.rawEntries) && record.rawEntries.length > 0,
                                expandedRowRender: (record) => record.isBundle
                                    ? expandedBundleRowRender(record)
                                    : (
                                        <div className="px-4 py-2 bg-gray-50/50 rounded-lg border border-gray-100 mx-4 my-2">
                                            <div className="text-[11px] text-gray-400 uppercase font-bold mb-2 tracking-wider flex items-center gap-2">
                                                <EnvironmentOutlined className="text-blue-500" />
                                                Detailed Stock Breakdown (Location & BBD)
                                            </div>
                                            <Table
                                                size="small"
                                                pagination={false}
                                                dataSource={record.rawEntries || []}
                                                rowKey="id"
                                                columns={[
                                                    { title: 'Warehouse', dataIndex: 'warehouseName', key: 'warehouse', width: 130 },
                                                    { title: 'Location', dataIndex: 'locationName', key: 'location', width: 110, render: (v) => <Tag color="blue" className="rounded font-medium">{v}</Tag> },
                                                    { title: 'Client', dataIndex: 'clientName', key: 'client', width: 120, render: (v) => <span className="text-gray-600">{v || '—'}</span> },
                                                    { title: 'Status', dataIndex: 'status', key: 'status', width: 100, render: (v) => v === 'PENDING' ? <Tag color="warning">Pending ASN</Tag> : <Tag color="green">Active</Tag> },
                                                    { title: 'Batch Number', dataIndex: 'batchNumber', key: 'batch', width: 120, render: (v) => <span className="font-mono text-gray-600">{v}</span> },
                                                    { title: 'Best Before', dataIndex: 'bestBeforeDate', key: 'bbd', width: 110, render: (v) => v ? dayjs(v).format('DD/MM/YYYY') : <span className="text-gray-300">—</span> },
                                                    { title: 'Quantity', dataIndex: 'quantity', key: 'quantity', align: 'right', width: 90, render: (v) => <span className="font-bold">{formatQuantity(v || 0)}</span> },
                                                    { title: 'Available', dataIndex: 'available', key: 'available', align: 'right', width: 90, render: (v) => <span className="text-green-600 font-semibold">{formatQuantity(v || 0)}</span> },
                                                    { title: 'Last Update', dataIndex: 'updatedAt', key: 'updated', width: 130, render: (v) => v ? dayjs(v).format('DD/MM/YY HH:mm') : '-' },
                                                    {
                                                        title: 'Actions',
                                                        key: 'actions',
                                                        width: 120,
                                                        render: (_, subRecord) => (
                                                            <Space>
                                                                <Tooltip title="View Details">
                                                                    <Button type="link" size="small" icon={<EyeOutlined />} className="text-blue-600 p-0 font-normal" onClick={() => { setSelectedInventory(subRecord); setViewMode(true); setModalOpen(true); setFormValues(subRecord); }} />
                                                                </Tooltip>
                                                                <Tooltip title="Edit Stock">
                                                                    <Button type="text" size="small" icon={<EditOutlined className="text-blue-600" />} onClick={() => { setSelectedInventory(subRecord); setViewMode(false); setFormValues(subRecord); setModalOpen(true); }} />
                                                                </Tooltip>
                                                                <Tooltip title="Delete Record">
                                                                    <Popconfirm title="Delete this record?" onConfirm={() => handleDelete(subRecord.id)} okText="Yes" cancelText="No">
                                                                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                                                                    </Popconfirm>
                                                                </Tooltip>
                                                            </Space>
                                                        )
                                                    }
                                                ]}
                                                className="[&_.ant-table-thead_th]:bg-transparent [&_.ant-table-thead_th]:border-b-0 [&_.ant-table-thead_th]:text-[11px] [&_.ant-table-thead_th]:text-gray-400 [&_.ant-table-thead_th]:uppercase [&_.ant-table-thead_th]:whitespace-nowrap"
                                            />
                                        </div>
                                    ),
                            }}
                            locale={{
                                emptyText: loading
                                    ? 'Fetching inventory data...'
                                    : (clients.length === 0
                                        ? 'No clients available'
                                        : (selectedClient
                                            ? 'No items found for selected client'
                                            : 'No items found')),
                            }}
                            className="compact-product-table [&_.ant-table-thead_th]:font-normal [&_.ant-table-thead_th]:text-[12px] [&_.ant-table-thead_th]:py-2 [&_.ant-table-thead_th]:whitespace-nowrap [&_.ant-table-tbody_td]:text-[12px] [&_.ant-table-tbody_td]:py-2"
                            rowClassName={getRowClassName}
                        />
                    </div>
                </div>

                <Drawer title="Inventory Details" open={drawerOpen} onClose={() => setDrawerOpen(false)} width={480}>
                    {selectedInventory && (
                        <div className="space-y-4">
                            <h2 className="text-lg font-medium text-gray-900">{selectedInventory.product?.name}</h2>
                            <Tag color="blue">{selectedInventory.product?.sku}</Tag>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-gray-50 p-4 rounded-lg">
                                    <div className="text-xs text-gray-500 font-normal">Quantity</div>
                                    <div className="text-xl font-medium">{selectedInventory.quantity}</div>
                                </div>
                                <div className="bg-gray-50 p-4 rounded-lg">
                                    <div className="text-xs text-gray-500 font-normal">Available</div>
                                    <div className="text-xl font-medium">{Math.max(0, (selectedInventory.quantity || 0) - (selectedInventory.reserved || 0))}</div>
                                </div>
                                <div className="bg-gray-50 p-4 rounded-lg">
                                    <div className="text-xs text-gray-500 font-normal">Location</div>
                                    <div className="text-xl font-medium">{selectedInventory.location?.name || selectedInventory.location?.code || '—'}</div>
                                </div>
                                <div className="bg-gray-50 p-4 rounded-lg">
                                    <div className="text-xs text-gray-500 font-normal">Last Moved</div>
                                    <div className="text-xl font-medium text-sm pt-1">{selectedInventory.updatedAt ? dayjs(selectedInventory.updatedAt).fromNow() : '—'}</div>
                                </div>
                            </div>
                        </div>
                    )}
                </Drawer>

                <Modal
                    title={viewMode ? 'View Inventory' : selectedInventory ? 'Edit record' : 'Add Inventory'}
                    open={modalOpen}
                    onCancel={() => { setModalOpen(false); setSelectedInventory(null); setViewMode(false); }}
                    onOk={viewMode ? undefined : () => form.submit()}
                    okButtonProps={{ className: 'bg-blue-600 border-blue-600', loading: saving }}
                    footer={viewMode ? [<Button key="close" onClick={() => { setModalOpen(false); setViewMode(false); setSelectedInventory(null); }}>Close</Button>] : undefined}
                    width={560}
                >
                    {error && <Alert type="error" message={error} className="mb-4" />}
                    {viewMode && selectedInventory ? (
                        <div className="pt-2 space-y-4">
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Product</div><div className="text-gray-900">{selectedInventory.product?.name} ({selectedInventory.product?.sku})</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Warehouse</div><div className="text-gray-900">{selectedInventory.warehouse?.name ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Location</div><div className="text-gray-900">{(selectedInventory.location?.name || selectedInventory.location?.code) ?? '—'}</div></div>
                            <div className="grid grid-cols-3 gap-3">
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Quantity</div><div className="text-gray-900">{selectedInventory.quantity ?? '—'}</div></div>
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Available</div><div className="text-gray-900">{Math.max(0, (selectedInventory.quantity || 0) - (selectedInventory.reserved || 0))}</div></div>
                                <div><div className="text-gray-500 text-sm font-normal mb-1">Reserved</div><div className="text-gray-900">{selectedInventory.reserved ?? '—'}</div></div>
                            </div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Status</div><div className="text-gray-900">{selectedInventory.status ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Lot Number</div><div className="text-gray-900">{selectedInventory.lotNumber ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Batch Number</div><div className="text-gray-900">{selectedInventory.batchNumber ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Serial Number</div><div className="text-gray-900">{selectedInventory.serialNumber ?? '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Best Before Date</div><div className="text-gray-900">{selectedInventory.bestBeforeDate ? dayjs(selectedInventory.bestBeforeDate).format('DD/MM/YYYY') : '—'}</div></div>
                            <div><div className="text-gray-500 text-sm font-normal mb-1">Last Updated</div><div className="text-gray-900">{selectedInventory.updatedAt ? dayjs(selectedInventory.updatedAt).format('DD MMM YYYY HH:mm') : '—'}</div></div>
                        </div>
                    ) : (
                        <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-4">
                            <Form.Item label="Product" name="productId" rules={[{ required: true, message: 'Select product' }]}>
                                <Select
                                    placeholder="Select product"
                                    className="rounded-lg"
                                    showSearch
                                    optionFilterProp="label"
                                    onChange={() => {
                                        form.setFieldValue('batchNumber', undefined);
                                        form.setFieldValue('bestBeforeDate', undefined);
                                    }}
                                    options={products.map(p => ({ label: `${p.name} (${p.sku})`, value: p.id }))}
                                />
                            </Form.Item>
                            <Form.Item label="Warehouse" name="warehouseId" rules={[{ required: true, message: 'Select warehouse' }]}>
                                <Select placeholder="Select warehouse" className="rounded-lg" onChange={() => form.setFieldValue('locationId', undefined)} options={warehouses.map(w => ({ label: w.name, value: w.id }))} />
                            </Form.Item>
                            <Form.Item label="Location" name="locationId" rules={[{ required: true, message: 'Select location' }]}>
                                <Select placeholder="Select location" className="rounded-lg" allowClear options={locationsByWarehouse.map(l => ({ label: l.name || l.code || l.id, value: l.id }))} />
                            </Form.Item>
                            <div className="grid grid-cols-2 gap-4">
                                <Form.Item label="Quantity" name="quantity" rules={[{ required: true, message: 'Required' }]}>
                                    <InputNumber className="w-full rounded-lg" min={0} />
                                </Form.Item>
                                <Form.Item label="Reserved" name="reserved">
                                    <InputNumber className="w-full rounded-lg" min={0} />
                                </Form.Item>
                            </div>
                            <p className="text-xs text-gray-500 -mt-2">Available = Quantity − Reserved (computed)</p>
                            <Form.Item label="Status" name="status" initialValue="ACTIVE">
                                <Select placeholder="Select status" className="rounded-lg">
                                    <Option value="ACTIVE">Active</Option>
                                    <Option value="INACTIVE">Inactive</Option>
                                </Select>
                            </Form.Item>
                            <Form.Item label="Lot Number" name="lotNumber">
                                <Input placeholder="Lot number" className="rounded-lg" />
                            </Form.Item>
                            {selectedProductConfig.requireBatchTracking && (
                                <Form.Item label="Batch Number" name="batchNumber" rules={[{ required: true, message: 'Batch number is mandatory' }]}>
                                    <Input placeholder="Batch number" className="rounded-lg" />
                                </Form.Item>
                            )}
                            <Form.Item label="Serial Number" name="serialNumber">
                                <Input placeholder="Serial number" className="rounded-lg" />
                            </Form.Item>
                            {selectedProductConfig.isPerishable && (
                                <Form.Item label="Best Before Date" name="bestBeforeDate" rules={[{ required: true, message: 'Expiry date is mandatory' }]}>
                                    <DatePicker className="w-full rounded-lg" format="DD/MM/YYYY" />
                                </Form.Item>
                            )}
                        </Form>
                    )}
                </Modal>
            </div>
        </MainLayout>
    );
}
