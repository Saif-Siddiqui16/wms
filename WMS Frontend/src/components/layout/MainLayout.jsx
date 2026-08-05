import React, { useState, useEffect, useRef } from 'react';
import { Layout, Menu, Avatar, Dropdown, Badge, Input, Button, Drawer, Space, theme } from 'antd';
import {
    DashboardOutlined,
    ShopOutlined,
    InboxOutlined,
    ShoppingCartOutlined,
    SettingOutlined,
    UserOutlined,
    BellOutlined,
    SearchOutlined,
    MenuOutlined,
    MenuFoldOutlined,
    MenuUnfoldOutlined,
    LogoutOutlined,
    HomeOutlined,
    AppstoreOutlined,
    BoxPlotOutlined,
    DatabaseOutlined,
    BarChartOutlined,
    TeamOutlined,
    CarOutlined,
    UndoOutlined,
    PrinterOutlined,
    ContactsOutlined,
    UsergroupAddOutlined,
    ApiOutlined,
    DollarOutlined,
    ThunderboltOutlined,
    ScanOutlined,
    ArrowUpOutlined,
    ArrowDownOutlined,
    SolutionOutlined,
    SwapOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { APP_NAME } from '../../constants';
import { hasRoutePermission, isPicker, isPacker, isViewer, isSuperAdmin, isCompanyAdmin, isInventoryManager, isWarehouseManager, isAdmin, isStaff, isClient } from '../../permissions';
import { apiRequest } from '../../api/client';

const { Header, Sider, Content, Footer } = Layout;

export const MainLayout = ({ children }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, logout, token } = useAuthStore();
    const { sidebarCollapsed, toggleSidebar } = useUIStore();
    const [openKeys, setOpenKeys] = useState([]);
    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
    const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 768);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState({ orders: [], products: [], customers: [] });
    const [searchLoading, setSearchLoading] = useState(false);
    const [searchDropdownVisible, setSearchDropdownVisible] = useState(false);
    const searchContainerRef = useRef(null);
    const [notifications, setNotifications] = useState([]);
    const [notifLoading, setNotifLoading] = useState(false);

    /** Sidebar selected item: detail URLs map to parent menu key (picker/packer picking & packing). */
    const sidebarSelectedKeys = (() => {
        const path = location.pathname;
        if (path.startsWith('/picking/')) return ['/picking'];
        if (path.startsWith('/packing/')) return ['/packing'];
        if (path === '/inventory/by-best-before-date') return ['/inventory/bb-date'];

        // Handle Dashboard highlight for all dashboard variants
        if (path === '/dashboard' || path.startsWith('/dashboards/')) {
            // If the current menu has '/dashboard' but the URL is '/dashboards/company' (or vice versa)
            // we return both or the most likely one to ensure highlight works.
            const userRole = user?.role || '';
            if (isCompanyAdmin(userRole) && path.includes('/dashboards/')) return ['/dashboard'];
            return [path];
        }

        return [path];
    })();

    // Current path ka parent submenu open rakho – ek hi submenu open (accordion)
    useEffect(() => {
        const path = location.pathname;
        const role = user?.role || '';

        // Picker / Packer: flat menus only
        if (isPicker(role) || isPacker(role)) {
            setOpenKeys([]);
            return;
        }

        // List of all navigation group keys
        const navKeys = [
            'nav-warehouses', 'nav-products', 'nav-inventory',
            'nav-integrations', 'nav-inbound', 'nav-outbound',
            'nav-fulfillment', 'nav-replenishment', 'nav-analytics'
        ];

        // Find which nav group the current path belongs to
        const pathParts = path.split('/').filter(Boolean);
        if (pathParts.length >= 1) {
            const firstPart = pathParts[0];

            // Explicit mapping for submenus that don't follow the 'nav-{firstPart}' pattern
            const specialMappings = {
                'purchase-orders': 'nav-inbound',
                'supplier-products': 'nav-inbound',
                'goods-receiving': 'nav-inbound',
                'sales-orders': 'nav-outbound',
                'customers': 'nav-outbound',
                'picking': 'nav-fulfillment',
                'packing': 'nav-fulfillment',
                'analytics': 'nav-analytics',
                'replenishment': 'nav-replenishment',
            };

            if (specialMappings[firstPart]) {
                setOpenKeys([specialMappings[firstPart]]);
            } else {
                const navKeys = [
                    'nav-warehouses', 'nav-products', 'nav-inventory',
                    'nav-integrations', 'nav-inbound', 'nav-outbound',
                    'nav-fulfillment', 'nav-replenishment', 'nav-analytics'
                ];
                const matchingNavKey = navKeys.find(key => key === `nav-${firstPart}`);
                if (matchingNavKey) {
                    setOpenKeys([matchingNavKey]);
                }
            }
        }
    }, [location.pathname, user?.role]);

    const handleMenuClick = ({ key }) => {
        if (key.startsWith('/')) {
            navigate(key);
            setMobileDrawerOpen(false);
        }
    };

    const runSearch = async () => {
        const term = searchQuery.trim();
        if (!term) {
            setSearchDropdownVisible(false);
            return;
        }
        setSearchLoading(true);
        setSearchDropdownVisible(true);
        try {
            const res = await apiRequest(`/api/search?q=${encodeURIComponent(term)}`, { method: 'GET' }, token);
            setSearchResults(res.data || { orders: [], products: [], customers: [] });
        } catch {
            setSearchResults({ orders: [], products: [], customers: [] });
        } finally {
            setSearchLoading(false);
        }
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
                setSearchDropdownVisible(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const fetchNotifications = async () => {
        if (!token) return;
        try {
            const res = await apiRequest('/api/dashboard/notifications', { method: 'GET' }, token);
            setNotifications(res.data || []);
        } catch (err) {
            console.error('Failed to fetch notifications:', err);
        }
    };

    useEffect(() => {
        fetchNotifications();
        const interval = setInterval(fetchNotifications, 60000); // refresh every minute
        return () => clearInterval(interval);
    }, [token]);

    useEffect(() => {
        const mq = window.matchMedia('(max-width: 767px)');
        const handler = () => setIsMobile(mq.matches);
        mq.addEventListener('change', handler);
        handler();
        return () => mq.removeEventListener('change', handler);
    }, []);

    const canAccessMenuItem = (route) => {
        if (!user?.role) return false;
        return hasRoutePermission(user.role, route);
    };

    const filterMenuChildren = (children) => {
        return children.filter(child => {
            if (typeof child.key === 'string' && child.key.startsWith('/')) {
                return canAccessMenuItem(child.key);
            }
            return true;
        });
    };

    const getPickerMenu = () => [
        { key: '/dashboards/picker', icon: <DashboardOutlined />, label: 'My Dashboard' },
        { key: '/book-inventory', icon: <SolutionOutlined />, label: 'Book Inventory' },
        { key: '/inventory/transfer', icon: <SwapOutlined />, label: 'Transfer Inventory' },
        { key: '/picking', icon: <BoxPlotOutlined />, label: 'Pick Lists' },
    ];

    const getPackerMenu = () => [
        { key: '/dashboards/packer', icon: <DashboardOutlined />, label: 'My Dashboard' },
        { key: '/book-inventory', icon: <SolutionOutlined />, label: 'Book Inventory' },
        { key: '/inventory/transfer', icon: <SwapOutlined />, label: 'Transfer Inventory' },
        { key: '/packing', icon: <BoxPlotOutlined />, label: 'Packing Tasks' },
    ];

    const getViewerMenu = () => [
        { key: '/dashboards/viewer', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/sales-orders', icon: <ShoppingCartOutlined />, label: 'Orders Overview' },
        { key: '/inventory', icon: <DatabaseOutlined />, label: 'Stock Overview' },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
        {
            key: 'nav-analytics',
            icon: <BarChartOutlined />,
            label: 'Analytics & Revenue',
            children: [
                { key: '/analytics/pricing-calculator', label: 'Pricing Calculator' },
                { key: '/analytics/margins', label: 'Margin Analysis' },
            ],
        },
    ];

    const getSuperAdminMenu = () => [
        { key: '/dashboards/super-admin', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/companies', icon: <ShopOutlined />, label: 'Company Management' },
        { key: '/users', icon: <TeamOutlined />, label: 'User Management' },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
        { key: '/settings', icon: <SettingOutlined />, label: 'System Settings' },
    ];

    const getCompanyAdminMenu = () => [
        { key: '/dashboards/company', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/users', icon: <TeamOutlined />, label: 'User Management' },
        {
            key: 'nav-warehouses',
            icon: <HomeOutlined />,
            label: 'Warehouses',
            children: [
                { key: '/warehouses', label: 'All Warehouses' },
                { key: '/warehouses/zones', label: 'Zones' },
                { key: '/warehouses/locations', label: 'Locations' },
            ],
        },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
        { key: '/settings', icon: <SettingOutlined />, label: 'Settings' },
    ];

    const getInventoryManagerMenu = () => [
        { key: '/dashboards/inventory-manager', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/book-inventory', icon: <SolutionOutlined />, label: 'Book Inventory' },
        { key: '/inventory/transfer', icon: <SwapOutlined />, label: 'Transfer Inventory' },
        { key: '/inventory', icon: <DatabaseOutlined />, label: 'Low Stock Alerts' },
        { key: '/predictions', icon: <ThunderboltOutlined />, label: 'Smart Reorder (AI)' },
        { key: '/inventory/movements', icon: <DatabaseOutlined />, label: 'Events' },
        {
            key: 'nav-products',
            icon: <AppstoreOutlined />,
            label: 'Products',
            children: [
                { key: '/products', label: 'Add/Edit Products' },
                { key: '/products/categories', label: 'SKU / Categories' },
                { key: '/products/import-export', label: 'Import/Export' },
            ],
        },
        {
            key: 'nav-stock',
            icon: <InboxOutlined />,
            label: 'Stock Management',
            children: [
                { key: '/purchase-orders', label: 'Stock In (PO)' },
                { key: '/goods-receiving', label: 'Stock In (Receiving)' },
                { key: '/sales-orders', label: 'Stock Out (Orders)' },
            ],
        },
        {
            key: 'nav-warehouses',
            icon: <HomeOutlined />,
            label: 'Warehouses',
            children: [
                { key: '/warehouses/locations', label: 'Location Management' },
            ],
        },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Stock Report / Movement History' },
    ];

    const getWarehouseManagerMenu = () => [
        { key: '/dashboards/manager', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/book-inventory', icon: <SolutionOutlined />, label: 'Book Inventory' },
        { key: '/inventory/transfer', icon: <SwapOutlined />, label: 'Transfer Inventory' },
        { key: '/picking', icon: <BoxPlotOutlined />, label: 'Pending Picks / Assign Pickers' },
        { key: '/packing', icon: <BoxPlotOutlined />, label: 'Pending Packs / Assign Packers' },
        { key: '/shipments', icon: <CarOutlined />, label: 'Shipments / Dispatch' },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Productivity Report' },
    ];

    const allMenuItems = [
        { key: '/dashboard', icon: <DashboardOutlined />, label: 'Dashboard' },
        { key: '/book-inventory', icon: <SolutionOutlined />, label: 'Book Inventory' },
        { key: '/inventory/transfer', icon: <SwapOutlined />, label: 'Transfer Inventory' },
        { key: '/companies', icon: <ShopOutlined />, label: 'Company Management' },
        {
            key: 'nav-warehouses',
            icon: <HomeOutlined />,
            label: 'Warehouses',
            children: [
                { key: '/warehouses', label: 'All Warehouses' },
                { key: '/warehouses/zones', label: 'Zones' },
                { key: '/warehouses/locations', label: 'Locations' },
            ],
        },
        {
            key: 'nav-products',
            icon: <AppstoreOutlined />,
            label: 'Products',
            children: [
                { key: '/products', label: 'All Products' },
                { key: '/products/categories', label: 'Categories' },
                { key: '/products/bundles', label: 'Bundles' },
                { key: '/products/import-export', label: 'Import/Export' },
            ],
        },
        {
            key: 'nav-inventory',
            icon: <DatabaseOutlined />,
            label: 'Inventory',
            children: [
                { key: '/inventory', label: 'Overview' },
                // { key: '/inventory/bb-date', label: 'By Best Before Date' },
                // { key: '/inventory/by-location', label: 'By Location' },
                { key: '/inventory/cycle-counts', label: 'Cycle Counts' },
                { key: '/inventory/batches', label: 'Batches' },
                { key: '/inventory/movements', label: 'Events' },
                { key: '/predictions', label: 'Smart Reorder (AI)', icon: <ThunderboltOutlined className="text-amber-400" /> },
            ],
        },
        {
            key: 'nav-integrations',
            icon: <ApiOutlined />,
            label: 'Integrations',
            children: [
                { key: '/integrations', label: 'Amazon & Shopify' },
            ],
        },
        {
            key: 'nav-inbound',
            icon: <InboxOutlined />,
            label: 'Inbound',
            children: [
                { key: '/purchase-orders', label: 'Purchase Orders' },
                { key: '/supplier-products', label: 'Supplier Mappings' },
                { key: '/goods-receiving', label: 'Goods Receiving' },
            ],
        },
        { key: '/suppliers', icon: <ContactsOutlined />, label: 'Suppliers' },
        {
            key: 'nav-outbound',
            icon: <ShoppingCartOutlined />,
            label: 'Outbound',
            children: [
                { key: '/sales-orders', label: 'Sales Orders' },
                { key: '/saved-addresses', label: 'Saved Addresses' },
                { key: '/courier-mappings', label: 'Courier Mapping' },
            ],
        },
        {
            key: 'nav-clients',
            icon: <UsergroupAddOutlined />,
            label: 'Clients',
            children: [
                { key: '/clients', label: 'Clients List' },
                { key: '/clients/dispatch-templates', label: 'Dispatch Note Templates' },
            ],
        },
        {
            key: 'nav-fulfillment',
            icon: <BoxPlotOutlined />,
            label: 'Fulfillment',
            children: [
                { key: '/picking', label: 'Picking' },
                { key: '/packing', label: 'Packing' },
            ],
        },
        { key: '/shipments', icon: <CarOutlined />, label: 'Shipments' },
        { key: '/returns', icon: <UndoOutlined />, label: 'Returns' },
        {
            key: 'nav-replenishment',
            icon: <InboxOutlined />,
            label: 'Replenishment',
            children: [
                { key: '/replenishment/tasks', label: 'Tasks' },
                { key: '/replenishment/settings', label: 'Settings' },
            ],
        },
        {
            key: 'nav-analytics',
            icon: <BarChartOutlined />,
            label: 'Analytics & Revenue',
            children: [
                { key: '/analytics/pricing-calculator', label: 'Pricing Calculator' },
                { key: '/analytics/margins', label: 'Margin Analysis' },
            ],
        },
        { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
        { key: '/settings', icon: <SettingOutlined />, label: 'Settings' },
        { key: '/users', icon: <TeamOutlined />, label: 'Users & Access' },
    ];

    const getMenuItems = () => {
        const userRole = user?.role || '';

        // 1. Specific roles FIRST (Priority)
        if (isSuperAdmin(userRole)) return getSuperAdminMenu();
        if (isPicker(userRole)) return getPickerMenu();
        if (isPacker(userRole)) return getPackerMenu();
        if (isInventoryManager(userRole)) return getInventoryManagerMenu();
        if (isWarehouseManager(userRole)) return getWarehouseManagerMenu();
        if (isViewer(userRole)) return getViewerMenu();

        // 2. Client role
        if (isClient(userRole)) {
            return allMenuItems.filter(item => {
                const allowed = ['/dashboard', 'nav-inventory', '/reports', '/analytics/pricing-calculator', '/sales-orders'].includes(item.key);
                if (item.children) {
                    const filtered = item.children.filter(c => ['/inventory', '/inventory/batches', '/sales-orders'].includes(c.key));
                    return filtered.length > 0 ? { ...item, children: filtered } : null;
                }
                return allowed;
            }).filter(Boolean);
        }

        // 3. General Staff role
        if (isStaff(userRole) && !isAdmin(userRole)) {
            return allMenuItems.filter(item => {
                const forbidden = ['/companies', '/users', '/settings', '/clients', 'nav-clients', '/integrations'];
                return !forbidden.includes(item.key);
            });
        }
        if (isCompanyAdmin(userRole)) {
            return allMenuItems
                .filter(item => item.key !== '/companies')
                .map(item => {
                    if (item.children) {
                        const filteredChildren = filterMenuChildren(item.children);
                        return filteredChildren.length > 0 ? { ...item, children: filteredChildren } : null;
                    }
                    if (typeof item.key === 'string' && item.key.startsWith('/')) {
                        return canAccessMenuItem(item.key) ? item : null;
                    }
                    return item;
                })
                .filter(Boolean);
        }
        if (isInventoryManager(userRole)) return getInventoryManagerMenu();
        if (isWarehouseManager(userRole)) return getWarehouseManagerMenu();
        if (isPicker(userRole)) return getPickerMenu();
        if (isPacker(userRole)) return getPackerMenu();
        if (isViewer(userRole)) return getViewerMenu();

        return allMenuItems.map(item => {
            if (item.children) {
                const filteredChildren = filterMenuChildren(item.children);
                return filteredChildren.length > 0 ? { ...item, children: filteredChildren } : null;
            }
            if (typeof item.key === 'string' && item.key.startsWith('/')) {
                return canAccessMenuItem(item.key) ? item : null;
            }
            return item;
        }).filter(Boolean);
    };

    const menuItems = getMenuItems();

    const handleLogout = async () => {
        await logout();
        navigate('/');
    };

    const notificationMenu = (
        <div className="bg-white rounded-xl shadow-2xl border border-gray-100 w-80 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="px-4 py-3 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
                <span className="font-semibold text-gray-800 text-sm">Notifications</span>
                <Badge count={notifications.length} size="small" className="scale-90" style={{ backgroundColor: '#3b82f6' }} />
            </div>
            <div className="max-h-96 overflow-y-auto">
                {notifications.length === 0 ? (
                    <div className="p-8 text-center">
                        <BellOutlined className="text-3xl text-gray-200 mb-2" />
                        <p className="text-gray-400 text-xs">No new notifications</p>
                    </div>
                ) : (
                    notifications.map((n) => (
                        <div
                            key={n.id}
                            onClick={() => { navigate(n.link); }}
                            className="px-4 py-3 border-b border-gray-50 hover:bg-blue-50/30 transition-colors cursor-pointer group"
                        >
                            <div className="flex gap-3">
                                <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${n.type === 'error' ? 'bg-red-500' :
                                    n.type === 'warning' ? 'bg-amber-500' :
                                        n.type === 'success' ? 'bg-emerald-500' : 'bg-blue-500'
                                    }`} />
                                <div className="space-y-0.5">
                                    <div className="text-sm font-medium text-gray-800 group-hover:text-blue-600 transition-colors">{n.title}</div>
                                    <div className="text-xs text-gray-500 leading-relaxed">{n.message}</div>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
            {notifications.length > 0 && (
                <div className="px-4 py-2 border-t border-gray-50 bg-gray-50/30 text-center">
                    <button className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 transition-colors">Clear all</button>
                </div>
            )}
        </div>
    );

    const userMenuItems = [
        { key: 'profile', icon: <UserOutlined />, label: 'Profile', onClick: () => navigate('/profile') },
        { key: 'settings', icon: <SettingOutlined />, label: 'Settings', onClick: () => navigate('/settings') },
        { type: 'divider' },
        { key: 'logout', icon: <LogoutOutlined />, label: 'Logout', danger: true, onClick: handleLogout },
    ];

    return (
        <Layout className="min-h-screen bg-gray-50">
            <Sider
                trigger={null}
                collapsible
                collapsed={sidebarCollapsed}
                width={260}
                collapsedWidth={80}
                className="shadow-xl bg-slate-900 border-r border-slate-700/80 hidden md:block"
                style={{
                    overflow: 'auto',
                    height: '100vh',
                    position: 'fixed',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    zIndex: 101,
                    background: 'linear-gradient(180deg, #0f172a 0%, #0c1222 100%)',
                }}
            >
                <div className="h-[72px] flex items-center px-5 transition-all duration-300 border-b border-slate-700/50 shrink-0">
                    <Link to="/dashboard" className="flex items-center gap-3 w-full min-w-0">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-lg shrink-0 bg-gradient-to-br from-blue-500 to-blue-600 border border-blue-400/20">
                            <BoxPlotOutlined className="text-lg text-white" />
                        </div>
                        {!sidebarCollapsed && (
                            <span className="text-white font-normal text-lg tracking-tight truncate">{APP_NAME}</span>
                        )}
                    </Link>
                </div>
                <div className="py-3 px-2">
                    <Menu
                        theme="dark"
                        mode="inline"
                        selectedKeys={sidebarSelectedKeys}
                        openKeys={openKeys}
                        onOpenChange={(keys) => {
                            const next = keys.length ? [keys[keys.length - 1]] : [];
                            setOpenKeys(next);
                        }}
                        items={menuItems}
                        onClick={handleMenuClick}
                        className="bg-transparent border-none custom-sidebar-menu"
                        style={{ background: 'transparent' }}
                    />
                </div>
            </Sider>
            <Drawer
                title={<span className="text-white font-normal text-lg">{APP_NAME}</span>}
                placement="left"
                onClose={() => setMobileDrawerOpen(false)}
                open={mobileDrawerOpen}
                width={280}
                className="mobile-sidebar-drawer"
                styles={{ body: { padding: 0, background: 'linear-gradient(180deg, #0f172a 0%, #0c1222 100%)', height: '100%' }, header: { background: '#0f172a', borderBottom: '1px solid rgba(148, 163, 184, 0.2)' } }}
                closeIcon={<span className="text-white text-xl leading-none">×</span>}
            >
                <Menu
                    theme="dark"
                    mode="inline"
                    selectedKeys={sidebarSelectedKeys}
                    openKeys={openKeys}
                    onOpenChange={(keys) => setOpenKeys(keys.length ? [keys[keys.length - 1]] : [])}
                    items={menuItems}
                    onClick={handleMenuClick}
                    className="bg-transparent border-none custom-sidebar-menu mt-2"
                    style={{ background: 'transparent' }}
                />
            </Drawer>

            <Layout className="transition-all duration-300" style={{ marginLeft: isMobile ? 0 : (sidebarCollapsed ? 80 : 260) }}>
                <Header className="bg-white border-b border-gray-200 px-4 sm:px-5 py-2 flex items-center justify-between h-14 sticky top-0 z-[100]">
                    <Button
                        type="text"
                        icon={isMobile ? <MenuOutlined /> : (sidebarCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />)}
                        onClick={() => (isMobile ? setMobileDrawerOpen(true) : toggleSidebar())}
                        className="text-gray-600 hover:bg-gray-100 rounded-lg w-10 h-10 flex items-center justify-center -ml-1 shrink-0 md:w-9 md:h-9"
                        aria-label={isMobile ? 'Open menu' : (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar')}
                    />

                    {/* Search Filter Here.... */}

                    {/* <div ref={searchContainerRef} className="hidden md:flex flex-1 max-w-2xl mx-4 relative items-center">
                        <div className="w-full flex items-stretch rounded-lg border border-gray-200 overflow-hidden bg-white shadow-sm h-9">
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onPressEnter={runSearch}
                                placeholder="Search orders, products, customers..."
                                variant="borderless"
                                className="flex-1 py-2 px-3 text-sm placeholder:text-gray-400 h-full"
                                prefix={<SearchOutlined className="text-gray-500 text-base mr-1.5" />}
                            />
                            <Button type="primary" onClick={runSearch} className="rounded-r-lg h-full min-h-0 px-4 bg-blue-600 hover:bg-blue-700 border-0 flex items-center justify-center shrink-0">
                                <SearchOutlined className="text-white text-base" />
                            </Button>
                        </div>
                        {searchDropdownVisible && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-[200] max-h-80 overflow-y-auto">
                                {searchLoading ? (
                                    <div className="p-4 text-center text-gray-500 text-sm">Searching...</div>
                                ) : (
                                    <>
                                        {searchResults.orders?.length > 0 && (
                                            <div className="p-2 border-b border-gray-100">
                                                <div className="px-2 py-1 text-xs font-semibold text-gray-500 uppercase">Orders</div>
                                                {searchResults.orders.map((o) => (
                                                    <div key={o.id} className="px-2 py-2 hover:bg-gray-50 rounded cursor-pointer text-sm" onClick={() => { navigate(`/sales-orders?highlight=${o.id}`); setSearchDropdownVisible(false); }}>
                                                        <span className="font-medium">{o.orderNumber}</span> {o.referenceNumber && <span className="text-gray-500">· {o.referenceNumber}</span>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {searchResults.products?.length > 0 && (
                                            <div className="p-2 border-b border-gray-100">
                                                <div className="px-2 py-1 text-xs font-semibold text-gray-500 uppercase">Products</div>
                                                {searchResults.products.map((p) => (
                                                    <div key={p.id} className="px-2 py-2 hover:bg-gray-50 rounded cursor-pointer text-sm" onClick={() => { navigate(`/products?highlight=${p.id}`); setSearchDropdownVisible(false); }}>
                                                        <span className="font-medium">{p.name}</span> <span className="text-gray-500">{p.sku}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {searchResults.customers?.length > 0 && (
                                            <div className="p-2">
                                                <div className="px-2 py-1 text-xs font-semibold text-gray-500 uppercase">Customers</div>
                                                {searchResults.customers.map((c) => (
                                                    <div key={c.id} className="px-2 py-2 hover:bg-gray-50 rounded cursor-pointer text-sm" onClick={() => { navigate(`/customers?highlight=${c.id}`); setSearchDropdownVisible(false); }}>
                                                        <span className="font-medium">{c.name}</span> {c.email && <span className="text-gray-500">· {c.email}</span>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {!searchLoading && searchResults.orders?.length === 0 && searchResults.products?.length === 0 && searchResults.customers?.length === 0 && searchQuery.trim() && (
                                            <div className="p-4 text-center text-gray-500 text-sm">No results found</div>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                    </div> */}

                    <div className="flex items-center gap-1 sm:gap-3">
                        <Dropdown popupRender={() => notificationMenu} placement="bottomRight" trigger={['click']} arrow>
                            <Badge count={notifications.length} offset={[-2, 2]} size="small" className="cursor-pointer" style={{ backgroundColor: '#ef4444' }}>
                                <Button type="text" icon={<BellOutlined className="text-base text-gray-600" />} className="w-9 h-9 rounded-lg hover:bg-gray-100 text-gray-600 min-w-9" />
                            </Badge>
                        </Dropdown>

                        <Dropdown menu={{ items: userMenuItems }} placement="bottomRight" arrow>
                            <div className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 py-1.5 pl-1 pr-2 rounded-lg border border-transparent hover:border-gray-200 transition-all">
                                <Avatar size={36} className="bg-gray-200 text-gray-500 border border-gray-200 shrink-0" icon={<UserOutlined />} />
                                <div className="hidden sm:block leading-tight text-left">
                                    <div className="text-xs font-semibold text-gray-800">{user?.name || (user?.role === 'super_admin' ? 'Super Administrator' : 'User')}</div>
                                    <div className="text-[11px] text-gray-500">{user?.role || 'No Role'}</div>
                                </div>
                            </div>
                        </Dropdown>
                    </div>
                </Header>

                <Content className="p-4 sm:p-6 min-h-[calc(100vh-56px)] overflow-x-hidden relative">
                    <div className="max-w-full mx-auto">
                        {children}
                    </div>
                </Content>

                {/* <Footer className="bg-white/50 py-6 px-12 border-t border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
                    <div className="text-gray-500 font-medium text-sm">
                        © {new Date().getFullYear()} <span className="text-blue-600 font-bold">{APP_NAME}</span>. Professional Warehouse Management.
                    </div>
                    <div className="flex gap-6 text-sm">
                        <Link to="/help" className="text-gray-400 hover:text-blue-600">Documentation</Link>
                        <Link to="/support" className="text-gray-400 hover:text-blue-600">Support</Link>
                        <span className="text-gray-200">|</span>
                        <span className="text-gray-400">v2.4.0 (Stable)</span>
                    </div>
                </Footer> */}
            </Layout>
        </Layout>
    );
};
