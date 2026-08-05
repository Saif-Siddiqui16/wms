import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, DatePicker, Form, Input, InputNumber, Select, Tag, message } from 'antd';
import { ArrowLeftOutlined, MinusCircleOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../utils';

export default function PurchaseOrderEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuthStore();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [productSelectValue, setProductSelectValue] = useState(undefined);
  const [tempProductQty, setTempProductQty] = useState(1);
  const selectedSupplierId = Form.useWatch('supplierId', form);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const [poRes, supRes, clRes] = await Promise.all([
        apiRequest(`/api/purchase-orders/${id}`, { method: 'GET' }, token),
        apiRequest('/api/suppliers', { method: 'GET' }, token),
        apiRequest('/api/orders/customers', { method: 'GET' }, token).catch(() => ({ data: [] })),
      ]);
      const po = poRes?.data;
      if (!po) throw new Error('PO not found');
      setSuppliers(Array.isArray(supRes.data) ? supRes.data : []);
      setClients(Array.isArray(clRes.data) ? clRes.data : []);
      form.setFieldsValue({
        supplierId: po.supplierId,
        clientId: po.clientId || undefined,
        expectedDelivery: po.expectedDelivery ? dayjs(po.expectedDelivery) : undefined,
        notes: po.notes,
      });
      setSelectedItems(
        (po.PurchaseOrderItems || []).map((i) => ({
          lineId: i.id,
          productId: i.productId,
          productName: i.productName || i.Product?.name,
          productSku: i.productSku || i.Product?.sku,
          quantity: Number(i.quantity) || 0,
          supplierQuantity: Number(i.supplierQuantity) || 0,
          packSize: Number(i.packSize) || 1,
          unitPrice: Number(i.unitPrice) || 0,
          totalPrice: (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0),
        }))
      );
    } catch (err) {
      message.error(err?.message || 'Failed to load PO');
      navigate('/purchase-orders');
    } finally {
      setLoading(false);
    }
  }, [token, id, form, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (selectedSupplierId && token) {
      apiRequest(`/api/inventory/products?supplierId=${selectedSupplierId}`, { method: 'GET' }, token)
        .then((res) => setProducts(Array.isArray(res.data) ? res.data : []));
    } else {
      setProducts([]);
    }
  }, [selectedSupplierId, token]);

  const handleProductSelect = async (productId) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    let unitPrice = Number(product.costPrice) || 0;
    let packSize = 1;
    let productName = product.name;
    let productSku = product.sku;
    const currentSupplierId = form.getFieldValue('supplierId');
    if (currentSupplierId && token) {
      try {
        const res = await apiRequest(
          `/api/supplier-products?supplierId=${currentSupplierId}&productId=${productId}`,
          { method: 'GET' },
          token
        );
        if (res.data?.length) {
          const mapping = res.data[0];
          unitPrice = Number(mapping.costPrice) || unitPrice;
          packSize = Number(mapping.packSize) || 1;
          productName = mapping.supplierProductName || productName;
          productSku = mapping.supplierSku || productSku;
        }
      } catch (_) {
        /* ignore */
      }
    }
    const q = tempProductQty || 1;
    if (!selectedItems.find((i) => i.productId === productId)) {
      setSelectedItems([
        ...selectedItems,
        {
          lineId: null,
          productId,
          productName,
          productSku,
          packSize,
          quantity: q,
          supplierQuantity: q,
          unitPrice,
          totalPrice: q * unitPrice,
        },
      ]);
    } else {
      setSelectedItems(
        selectedItems.map((item) =>
          item.productId === productId
            ? {
              ...item,
              quantity: item.quantity + q,
              totalPrice: (item.quantity + q) * item.unitPrice,
            }
            : item
        )
      );
    }
    setProductSelectValue(undefined);
    setTempProductQty(1);
  };

  const removeItem = (productId) => {
    setSelectedItems(selectedItems.filter((item) => item.productId !== productId));
  };

  const updateItemCases = (productId, cases) => {
    setSelectedItems(
      selectedItems.map((item) => {
        if (item.productId === productId) {
          const ps = Number(item.packSize || 1);
          const quantity = Number(cases) * ps;
          return {
            ...item,
            supplierQuantity: cases,
            quantity,
            totalPrice: quantity * item.unitPrice
          };
        }
        return item;
      })
    );
  };

  const updateItemQuantity = (productId, quantity) => {
    setSelectedItems(
      selectedItems.map((item) => {
        if (item.productId === productId) {
          const ps = Number(item.packSize || 1);
          return {
            ...item,
            quantity,
            supplierQuantity: quantity / ps,
            totalPrice: quantity * item.unitPrice
          };
        }
        return item;
      })
    );
  };

  const calculateTotal = () => selectedItems.reduce((sum, item) => sum + item.totalPrice, 0);

  const onFinish = async (values) => {
    if (!selectedItems.length) {
      message.error('Add at least one product');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(
        `/api/purchase-orders/${id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            supplierId: Number(values.supplierId),
            clientId: values.clientId ? Number(values.clientId) : null,
            expectedDelivery: values.expectedDelivery ? dayjs(values.expectedDelivery).format('YYYY-MM-DD') : undefined,
            notes: values.notes || undefined,
            items: selectedItems.map((item) => ({
              productId: item.productId,
              productName: item.productName,
              productSku: item.productSku,
              quantity: item.quantity,
              supplierQuantity: item.supplierQuantity ?? item.quantity,
              packSize: item.packSize || 1,
              unitPrice: item.unitPrice,
            })),
          }),
        },
        token
      );
      message.success('Purchase order updated');
      navigate('/purchase-orders');
    } catch (err) {
      message.error(err?.data?.message || err?.message || 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <MainLayout>
        <div className="p-8 text-center text-gray-500">Loading…</div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6 pb-12 max-w-5xl mx-auto px-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-medium text-blue-600">Edit Purchase Order</h1>
            <p className="text-gray-500 text-sm mt-0.5">PO #{id} — changes save to the server; no modal, no accidental dismiss.</p>
          </div>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/purchase-orders')}>
            Back to list
          </Button>
        </div>

        <Card className="rounded-xl shadow-sm border-gray-100">
          <Form form={form} layout="vertical" onFinish={onFinish} className="pt-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Form.Item label="Client" name="clientId">
                <Select allowClear placeholder="Select client" options={clients.map((c) => ({ value: c.id, label: c.name }))} />
              </Form.Item>
              <Form.Item label="Supplier" name="supplierId" rules={[{ required: true, message: 'Select supplier' }]}>
                <Select allowClear placeholder="Select supplier" options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
              </Form.Item>
            </div>
            <Form.Item label="Expected delivery" name="expectedDelivery">
              <DatePicker className="w-full max-w-md" format="YYYY-MM-DD" />
            </Form.Item>
            <div className="border border-dashed border-gray-200 rounded-xl p-4 bg-gray-50/50">
              <h4 className="font-medium mb-3 flex items-center gap-2 text-gray-700">
                <ShoppingCartOutlined /> Line items
              </h4>
              <div className="flex flex-wrap gap-3 items-end mb-4 bg-white p-3 rounded-xl border border-gray-200">
                <div className="flex-[2] min-w-[16rem]">
                  <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Product</label>
                  <Select
                    showSearch
                    size="large"
                    placeholder="Add product"
                    allowClear
                    value={productSelectValue}
                    onChange={setProductSelectValue}
                    className="w-full"
                    optionFilterProp="label"
                    options={products.map((p) => {
                      const supMapping = p.SupplierProducts?.find(sp => Number(sp.supplierId) === Number(selectedSupplierId));
                      const supSku = supMapping?.supplierSku || p.supplierSku || '—';
                      return {
                        value: p.id,
                        label: `${p.name} (SUP: ${supSku} | OUR: ${p.sku || '—'})`,
                      };
                    })}
                  />
                </div>
                <div className="w-28">
                  <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Qty</label>
                  <InputNumber min={1} value={tempProductQty} onChange={(v) => setTempProductQty(v || 1)} className="w-full" />
                </div>
                <Button type="primary" className="bg-blue-600" onClick={() => productSelectValue && handleProductSelect(productSelectValue)}>
                  Add
                </Button>
              </div>
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {selectedItems.map((item) => (
                  <div key={`${item.lineId || 'new'}-${item.productId}`} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
                    <div className="flex flex-wrap gap-4 items-center mb-3">
                      <div className="flex-1 min-w-[200px]">
                        <div className="font-semibold text-gray-900">{item.productName}</div>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs text-indigo-600 font-mono">SKU: {item.productSku || '—'}</span>
                          <Tag className="text-[10px] m-0">Pack Size: {item.packSize || 1}</Tag>
                        </div>
                      </div>
                      <div className="text-sm font-bold text-blue-600">{formatCurrency(item.totalPrice)}</div>
                      <Button type="text" danger size="small" icon={<MinusCircleOutlined />} onClick={() => removeItem(item.productId)} />
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4 bg-slate-50 p-3 rounded-lg">
                      <div>
                        <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Ordered Cases</label>
                        <InputNumber
                          min={0}
                          value={item.supplierQuantity}
                          onChange={(v) => updateItemCases(item.productId, v || 0)}
                          className="w-full rounded-md"
                          precision={2}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Item Qty (Singles)</label>
                        <InputNumber
                          min={0}
                          value={item.quantity}
                          onChange={(v) => updateItemQuantity(item.productId, v || 0)}
                          className="w-full rounded-md"
                          readOnly
                          disabled
                        />
                      </div>
                      <div className="hidden md:block">
                        <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Unit Price (Single)</label>
                        <div className="text-sm font-medium pt-1">{formatCurrency(item.unitPrice)}</div>
                      </div>
                    </div>
                  </div>
                ))}
                {!selectedItems.length && <div className="text-center text-gray-400 py-6">No lines yet.</div>}
              </div>
              <div className="flex justify-end pt-3 border-t border-gray-200 mt-3">
                <span className="text-lg font-bold text-indigo-600">Total: {formatCurrency(calculateTotal())}</span>
              </div>
            </div>
            <Form.Item label="Notes" name="notes">
              <Input.TextArea rows={3} placeholder="Optional notes" />
            </Form.Item>
            <div className="flex justify-end gap-2">
              <Button onClick={() => navigate('/purchase-orders')}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={saving} className="bg-blue-600">
                Save changes
              </Button>
            </div>
          </Form>
        </Card>
      </div>
    </MainLayout>
  );
}