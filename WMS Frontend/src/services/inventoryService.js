import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';

/**
 * [STRICT] Inventory Service
 * Pattern: Named Exports ONLY (Preferred)
 */

export const scanBarcode = async (barcode) => {
    const token = useAuthStore.getState().token;
    console.log('[DEBUG] inventoryService.scanBarcode called with:', barcode);
    
    // Using api.get shorthand as requested
    const res = await api.get(`/api/inventory/scan/${encodeURIComponent(barcode)}`, token);
    
    console.log('[DEBUG] scanBarcode response received:', res);
    return res.data;
};

export const getStock = async (params = {}) => {
    const token = useAuthStore.getState().token;
    const query = new URLSearchParams(params).toString();
    const res = await api.get(`/api/inventory/stock${query ? `?${query}` : ''}`, token);
    return res.data;
};
