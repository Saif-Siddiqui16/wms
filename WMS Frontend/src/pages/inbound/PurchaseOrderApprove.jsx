import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, DatePicker, Form, Input, InputNumber, message } from 'antd';
import { ArrowLeftOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { MainLayout } from '../../components/layout/MainLayout';
import { useAuthStore } from '../../store/authStore';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../utils';

export default function PurchaseOrderApprove() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuthStore();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [poSummary, setPoSummary] = useState(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const poRes = await apiRequest(`/api/purchase-orders/${id}`, { method: 'GET' }, token);
      const po = poRes?.data;
      if (!po) throw new Error('PO not found');
      const st = (po.status || '').toLowerCase();
      if (st !== 'pending' && st !== 'draft') {
        message.warning('This PO is not pending approval');
        navigate('/purchase-orders');
        return;
      }
      setPoSummary({
        poNumber: po.poNumber,
        supplier: po.Supplier?.name || '—',
        totalAmount: po.totalAmount,
      });
      const items = (po.PurchaseOrderItems || []).map((it) => ({
        lineId: it.id,
        productName: it.productName || it.Product?.name || it.productSku || `Product #${it.productId}`,
        productSku: it.productSku || it.Product?.sku,
        confirmedQuantity: Number(it.supplierQuantity || it.quantity || 0),
      }));
      form.setFieldsValue({
        expectedDeliveryDate: po.expectedDelivery ? dayjs(po.expectedDelivery) : undefined,
        items,
      });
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

  const onFinish = async (values) => {
    setSubmitting(true);
    try {
      await apiRequest(
        `/api/purchase-orders/${id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: 'approve',
            expectedDeliveryDate: values.expectedDeliveryDate
              ? dayjs(values.expectedDeliveryDate).format('YYYY-MM-DD')
              : undefined,
            items: (values.items || []).map((it) => ({
              id: it.lineId,
              confirmedQuantity: Number(it.confirmedQuantity) || 0,
            })),
          }),
        },
        token
      );
      message.success('PO approved — ASN / goods receipt created');
      navigate('/purchase-orders');
    } catch (err) {
      message.error(err?.data?.message || err?.message || 'Approval failed');
    } finally {
      setSubmitting(false);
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
      <div className="space-y-6 pb-12 max-w-3xl mx-auto px-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-medium text-green-700 flex items-center gap-2">
              <CheckCircleOutlined /> Approve purchase order
            </h1>
            <p className="text-gray-500 text-sm mt-1">
              {poSummary?.poNumber} · {poSummary?.supplier} · Total {formatCurrency(poSummary?.totalAmount ?? 0)}
            </p>
          </div>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/purchase-orders')}>
            Back
          </Button>
        </div>

        <Card variant="outlined" className="rounded-xl shadow-sm border-gray-100">
          <Form form={form} layout="vertical" onFinish={onFinish}>
            <Form.Item
              label="Expected delivery date"
              name="expectedDeliveryDate"
              rules={[{ required: true, message: 'Required for ASN' }]}
            >
              <DatePicker className="w-full max-w-md" format="YYYY-MM-DD" />
            </Form.Item>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Confirm quantities</div>
            <Form.List name="items">
              {(fields) => (
                <div className="space-y-2 max-h-[min(50vh,400px)] overflow-y-auto pr-1">
                  {fields.map((field) => (
                    <div key={field.key} className="grid grid-cols-12 gap-2 items-end border rounded-lg p-3 bg-gray-50/80">
                      <Form.Item name={[field.name, 'lineId']} hidden>
                        <Input type="hidden" />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'productName']}
                        className="col-span-7 mb-0"
                        label={field.name === 0 ? 'Product' : ''}
                      >
                        <Input disabled className="text-sm" />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'confirmedQuantity']}
                        className="col-span-5 mb-0"
                        label={field.name === 0 ? 'Confirmed qty' : ''}
                        rules={[{ required: true, message: 'Required' }]}
                      >
                        <InputNumber min={0} className="w-full" />
                      </Form.Item>
                    </div>
                  ))}
                </div>
              )}
            </Form.List>
            <div className="flex justify-end gap-2 mt-6">
              <Button onClick={() => navigate('/purchase-orders')}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={submitting} className="bg-green-600">
                Approve & create ASN
              </Button>
            </div>
          </Form>
        </Card>
        <p className="text-xs text-gray-400">
          After approval, an inbound record (GRN/ASN) is created. Choose the destination warehouse when you start goods receiving — not on this screen.
        </p>
      </div>
    </MainLayout>
  );
}
