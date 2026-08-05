import { useState, useRef } from "react";
import { scanBarcode } from "@/services/inventoryService";
import { App } from "antd";

/**
 * Reusable Barcode Scanner Hook
 * Handles loading state, rapid duplicate call protection, and success/error handling.
 */
export const useBarcodeScanner = ({ onSuccess, onError }) => {
    const [loading, setLoading] = useState(false);
    const isScanningRef = useRef(false);
    const { message } = App.useApp();

    const handleScan = async (barcode) => {
        const cleanBarcode = String(barcode || '').trim();
        if (!cleanBarcode || isScanningRef.current) return;

        try {
            isScanningRef.current = true;
            setLoading(true);
            console.log("[HOOK] Scanning barcode:", cleanBarcode);

            const response = await scanBarcode(cleanBarcode);

            if (response && (response.productId || response.product?.id || response.id)) {
                console.log("[HOOK] Scan success:", response);
                onSuccess(response);
            } else {
                console.error("[HOOK] Scan failed: Product not found");
                if (onError) onError({ message: "Product not found", status: 404, barcode: cleanBarcode });
                else message.warning("Product not found");
            }
        } catch (error) {
            console.error("[HOOK] Scan error:", error);
            const msg = error?.message || "Failed to scan barcode";
            
            if (onError) {
                onError({ ...error, message: msg, barcode: cleanBarcode });
            } else {
                if (msg.toLowerCase().includes("not found")) message.warning("Product not found");
                else message.error(msg);
            }
        } finally {
            setLoading(false);
            isScanningRef.current = false;
        }
    };

    return { handleScan, loading };
};
