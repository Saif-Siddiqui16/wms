import React from 'react';
import { createPortal } from 'react-dom';
import Barcode from 'react-barcode';
import { formatDate } from '../utils';

function PackingSlipSingleOrder({ order }) {
  if (!order) return null;

  // Extract template configuration
  const t = order.DespatchNoteTemplate;
  const styleType = t?.templateStyle || 'Classic';

  // Extract short code (e.g. 0021 or 0023) for barcode value and footer text
  const shortCode = order.sequenceNumber
    ? String(order.sequenceNumber).padStart(4, '0')
    : (() => {
        const fullNum = order.orderNumber || '';
        const parts = fullNum.split('-');
        return parts[parts.length - 1] || fullNum;
      })();

  // Extract items
  const rawItems = order.OrderItems || order.orderItems || [];
  console.log("PackingSlipSingleOrder order:", order);
  console.log("PackingSlipSingleOrder rawItems:", rawItems);

  // Group and process items
  const items = React.useMemo(() => {
    // 1. Group items
    const groups = [];
    let currentParent = null;
    rawItems.forEach(item => {
      const sku = item.Product?.sku || item.product?.sku || '';
      if (sku.startsWith('>')) {
        if (currentParent) {
          currentParent.children.push(item);
        } else {
          groups.push({ isBundle: false, item, children: [] });
        }
      } else {
        const isBundle = item.Product?.productType === 'BUNDLE' || item.product?.productType === 'BUNDLE';
        const group = { isBundle, item, children: [] };
        groups.push(group);
        if (isBundle) {
          currentParent = group;
        } else {
          currentParent = null;
        }
      }
    });

    // 2. Sort the main groups based on sorting preference
    const sortOrder = t?.pickingTableSortOrder || 'DEFAULT';
    if (sortOrder === 'SKU_A_Z') {
      groups.sort((a, b) => {
        const skuA = (a.item.Product?.sku || a.item.product?.sku || '').toLowerCase();
        const skuB = (b.item.Product?.sku || b.item.product?.sku || '').toLowerCase();
        return skuA.localeCompare(skuB);
      });
    } else if (sortOrder === 'LOCATION_ZONE_PICK_SEQUENCE') {
      groups.sort((a, b) => {
        const locA = (a.item.Location?.name || a.item.Warehouse?.name || '').toLowerCase();
        const locB = (b.item.Location?.name || b.item.Warehouse?.name || '').toLowerCase();
        return locA.localeCompare(locB);
      });
    }

    // 3. Flatten the list based on display options
    const showBundles = t?.groupByBundle ?? false;
    const showTopLevelOnly = t?.groupByBundleShowTopLevelOnly ?? false;

    const flattened = [];
    groups.forEach(group => {
      if (group.isBundle) {
        if (showBundles) {
          // Add the parent bundle row
          flattened.push({ ...group.item, isBundleParent: true });
          if (!showTopLevelOnly) {
            // Add the child rows
            group.children.forEach(child => {
              flattened.push({ ...child, isBundleChild: true });
            });
          }
        } else {
          // If we don't group by bundle, we show both the parent row and child rows flatly
          flattened.push({ ...group.item, isBundleParent: false });
          group.children.forEach(child => {
            flattened.push({ ...child, isBundleChild: false });
          });
        }
      } else {
        // Normal non-bundle item
        flattened.push(group.item);
      }
    });

    console.log("PackingSlipSingleOrder computed items:", flattened);
    return flattened;
  }, [rawItems, t?.groupByBundle, t?.groupByBundleShowTopLevelOnly, t?.pickingTableSortOrder]);

  // Recipient details
  const recipientName = order.recipientName || order.Client?.name || '—';
  const addressLine1 = order.addressLine1 || order.Client?.address || '';
  const addressLine2 = order.addressLine2 || '';
  const addressLine3 = order.addressLine3 || '';
  const town = order.town || order.Client?.city || '';
  const county = order.county || order.Client?.state || '';
  const postcode = order.postcode || order.Client?.postcode || '';
  const country = order.country || order.Client?.country || 'UNITED KINGDOM';
  const phone = order.phone || order.Client?.phone || '—';

  // Calculate items quantity
  const totalItemsCount = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  // Calculate total pricing value if shown
  const totalValue = items.reduce((sum, item) => sum + (Number(item.quantity || 0) * Number(item.unitPrice || 0)), 0);

  const isB2B = order.orderType === 'WHOLESALE_B2B' || order.Client?.type === 'B2B';

  const computedNetValue = items.reduce((sum, item) => {
    const net = item.netPrice ?? (Number(item.unitPrice) / (1 + Number(item.vatRate || 20) / 100));
    return sum + (Number(item.quantity || 0) * net);
  }, 0);

  const computedVatValue = items.reduce((sum, item) => {
    const rate = Number(item.vatRate || 20);
    const vat = item.vatAmount ?? (Number(item.unitPrice) - (Number(item.unitPrice) / (1 + rate / 100)));
    return sum + (Number(item.quantity || 0) * vat);
  }, 0);

  const computedGrossValue = items.reduce((sum, item) => {
    const gross = item.grossPrice ?? item.unitPrice;
    return sum + (Number(item.quantity || 0) * gross);
  }, 0);

  // Format Specifics (e.g. BB:30/04/2027)
  const getSpecifics = (item) => {
    if (!item.bestBeforeDate) return '';
    const bbd = String(item.bestBeforeDate).trim();
    
    if (bbd.toLowerCase().startsWith('bb:')) {
      return bbd;
    }
    
    // Format YYYY-MM-DD to DD/MM/YYYY safely without timezone shifts
    const match = bbd.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `BB:${match[3]}/${match[2]}/${match[1]}`;
    }
    
    return `BB:${bbd}`;
  };

  // Determine styles and colors based on styleType
  let borderColor = '#a2c4ff';
  let labelBg = '#ebf3ff';
  let titleColor = '#000';

  if (styleType === 'Minimalist') {
    borderColor = '#cbd5e1';
    labelBg = '#f8fafc';
    titleColor = '#475569';
  } else if (styleType === 'Modern') {
    borderColor = '#cbd5e1';
    labelBg = '#f1f5f9';
    titleColor = '#1e293b';
  }

  const logoUrl = t?.topImageUrl || order.Client?.header_image_url || order.Company?.header_image_url;

  return (
    <div className={`packing-slip-page-wrapper style-${styleType.toLowerCase()}`}>
      {/* HEADER SECTION */}
      {logoUrl && (
        <div className="ffd-header-banner" style={{ width: '100%', marginBottom: '15px', textAlign: 'center' }}>
          <img 
            src={logoUrl} 
            alt="Logo Banner" 
            style={{ width: '100%', maxHeight: '220px', objectFit: 'contain' }} 
          />
        </div>
      )}

      <div className="ffd-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <div style={{ width: '45%', display: 'flex', justifyContent: 'flex-start' }}>
          {!logoUrl && (
            <div style={{ fontSize: '18px', fontWeight: 'bold', color: titleColor }}>
              {order.Client?.name || order.Company?.name || 'WMS'}
            </div>
          )}
        </div>
        <div style={{ width: '50%', textAlign: 'right', fontSize: '10px', color: '#444', lineHeight: '1.4' }}>
          {order.Client ? (
            <>
              <div style={{ fontWeight: 'bold', fontSize: '13px', color: '#000', marginBottom: '2px' }}>{order.Client.name}</div>
              {order.Client.address && <div style={{ whiteSpace: 'pre-line' }}>{order.Client.address}</div>}
              <div>
                {[order.Client.city, order.Client.state, order.Client.postcode].filter(Boolean).join(', ')}
              </div>
              {order.Client.phone && <div>Tel: {order.Client.phone}</div>}
              {order.Client.email && <div>Email: {order.Client.email}</div>}
            </>
          ) : (
            <>
              <div style={{ fontWeight: 'bold', fontSize: '13px', color: '#000', marginBottom: '2px' }}>{order.Company?.name || 'Free From Direct'}</div>
              <div>36 Gorsey Place, Skelmersdale</div>
              <div>WN8 9UP</div>
            </>
          )}
        </div>
      </div>

      {/* ORDER DETAILS SECTION */}
      <div className="ffd-section-title">ORDER DETAILS</div>
      <table className="ffd-details-table">
        <tbody>
          <tr>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Order Number</td>
            <td className="ffd-details-val ffd-details-bold" style={{ border: '1.5px solid ' + borderColor }}>{order.orderNumber || '—'}</td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Date</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>{formatDate(order.orderDate || order.createdAt)}</td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Requested Delivery Date</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>{order.requiredDeliveryDate || order.requiredDate ? formatDate(order.requiredDeliveryDate || order.requiredDate) : '—'}</td>
          </tr>
          <tr>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Order Status</td>
            <td className="ffd-details-val ffd-details-bold" style={{ textTransform: 'uppercase', border: '1.5px solid ' + borderColor }}>{order.status || '—'}</td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Courier Service</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>
              {order.courierName ? `${order.courierName} ${order.courierService || ''}`.trim() : '—'}
            </td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Part</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>{order.parts || `${order.noOfParcels || 1} of ${order.noOfParcels || 1}`}</td>
          </tr>
          <tr>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Order Weight</td>
            <td className="ffd-details-val ffd-details-bold" style={{ border: '1.5px solid ' + borderColor }}>{order.totalWeight ? `${Number(order.totalWeight).toFixed(3)} KG` : '—'}</td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Number Of Items</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>{totalItemsCount}</td>
            <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Contact Number</td>
            <td className="ffd-details-val" style={{ border: '1.5px solid ' + borderColor }}>{phone}</td>
          </tr>
          {order.notesFromBuyer && (
            <tr>
              <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Note From Buyer</td>
              <td colSpan={5} className="ffd-details-bold" style={{ whiteSpace: 'pre-line', border: '1.5px solid ' + borderColor }}>{order.notesFromBuyer}</td>
            </tr>
          )}
          {order.notesToBuyer && (
            <tr>
              <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Note To Buyer</td>
              <td colSpan={5} className="ffd-details-bold" style={{ whiteSpace: 'pre-line', border: '1.5px solid ' + borderColor }}>{order.notesToBuyer}</td>
            </tr>
          )}
          {order.notes && !order.notesFromBuyer && !order.notesToBuyer && (
            <tr>
              <td className="ffd-details-label" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Comments</td>
              <td colSpan={5} className="ffd-details-bold" style={{ whiteSpace: 'pre-line', border: '1.5px solid ' + borderColor }}>{order.notes}</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* PICKING LIST SECTION */}
      <div className="ffd-section-title">PICKING LIST</div>
      <table className="ffd-items-table">
        <thead>
          <tr>
            <th className="col-sku" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>StockCode</th>
            <th className="col-name" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Product Name</th>
            <th className="col-specifics" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Specifics</th>
            <th className="col-loc" style={{ border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Location</th>
            <th className="col-qty" style={{ textAlign: 'center', border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>QTY</th>
            {t?.showPricing && (
              <>
                <th style={{ width: '10%', textAlign: 'right', border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>
                  {isB2B ? 'Price (Net)' : 'Price (Gross)'}
                </th>
                <th style={{ width: '12%', textAlign: 'right', border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>
                  {isB2B ? 'Total (Net)' : 'Total (Gross)'}
                </th>
              </>
            )}
            <th className="col-tick" style={{ textAlign: 'center', border: '1.5px solid ' + borderColor, backgroundColor: labelBg }}>Tick</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => {
            const sku = item.Product?.sku || item.product?.sku || '';
            const isChildItem = item.isBundleChild || sku.startsWith('>');
            const isParentItem = item.isBundleParent;
            const rowClass = isChildItem ? 'row-child-item' : 'row-main-item';
            const showQtyHighlight = t?.highlightQuantities && Number(item.quantity) > 1;

            let displaySku = sku;
            if (isChildItem || sku.startsWith('>')) {
              displaySku = sku.startsWith('>') ? sku.substring(1) : sku;
            }

            let nameStyle = {};
            if (isChildItem && (t?.groupByBundle ?? false)) {
              nameStyle = { paddingLeft: '20px', color: '#666' };
            }

            return (
              <tr key={item.id || index} className={rowClass}>
                <td className="col-sku" style={{ border: '1.5px solid ' + borderColor, fontWeight: isParentItem ? 'bold' : 'normal' }}>
                  {displaySku || '—'}
                </td>
                <td className="col-name" style={{ border: '1.5px solid ' + borderColor, fontWeight: isParentItem ? 'bold' : 'normal', ...nameStyle }}>
                  {isChildItem && (t?.groupByBundle ?? false) && <span style={{ marginRight: '6px', color: '#888' }}>↳</span>}
                  {item.Product?.name || item.product?.name || '—'}
                </td>
                <td className="col-specifics" style={{ border: '1.5px solid ' + borderColor }}>{getSpecifics(item)}</td>
                <td className="col-loc" style={{ border: '1.5px solid ' + borderColor }}>{item.Location?.name || item.Warehouse?.name || '—'}</td>
                <td className="col-qty" style={{ 
                  textAlign: 'center', 
                  backgroundColor: showQtyHighlight ? '#fffbe6' : 'transparent',
                  border: '1.5px solid ' + borderColor,
                  fontWeight: isParentItem ? 'bold' : 'normal'
                }}>
                  {showQtyHighlight ? (
                    <span style={{ 
                      color: '#d46b08', 
                      backgroundColor: '#ffe7ba', 
                      padding: '2px 5px', 
                      borderRadius: '3px', 
                      border: '1px solid #ffd591',
                      fontSize: '11px',
                      fontWeight: '900'
                    }}>
                      {parseFloat(item.quantity) || 0}
                    </span>
                  ) : (
                    parseFloat(item.quantity) || 0
                  )}
                </td>
                {t?.showPricing && (
                  <>
                    <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor }}>
                      £{(isB2B 
                        ? (item.netPrice ?? (Number(item.unitPrice) / (1 + Number(item.vatRate || 20) / 100))) 
                        : (item.grossPrice ?? item.unitPrice)
                      ).toFixed(2)}
                    </td>
                    <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor }}>
                      £{((Number(item.quantity || 0) * (isB2B 
                        ? (item.netPrice ?? (Number(item.unitPrice) / (1 + Number(item.vatRate || 20) / 100))) 
                        : (item.grossPrice ?? item.unitPrice)
                      ))).toFixed(2)}
                    </td>
                  </>
                )}
                <td className="col-tick" style={{ border: '1.5px solid ' + borderColor }}></td>
              </tr>
            );
          })}
          {t?.showPricing && items.length > 0 && (
            isB2B ? (
              <>
                <tr style={{ fontWeight: 'bold', backgroundColor: labelBg }}>
                  <td colSpan={5} style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>Net Total:</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>—</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>£{computedNetValue.toFixed(2)}</td>
                  <td style={{ border: '1.5px solid ' + borderColor }}></td>
                </tr>
                <tr style={{ fontWeight: 'bold', backgroundColor: labelBg }}>
                  <td colSpan={5} style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>VAT Total:</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>—</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>£{computedVatValue.toFixed(2)}</td>
                  <td style={{ border: '1.5px solid ' + borderColor }}></td>
                </tr>
                <tr style={{ fontWeight: 'bold', backgroundColor: labelBg }}>
                  <td colSpan={5} style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>Gross Total:</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>—</td>
                  <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>£{computedGrossValue.toFixed(2)}</td>
                  <td style={{ border: '1.5px solid ' + borderColor }}></td>
                </tr>
              </>
            ) : (
              <tr style={{ fontWeight: 'bold', backgroundColor: labelBg }}>
                <td colSpan={5} style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>Total Value:</td>
                <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 'normal', color: '#555' }}>
                    (Tax Included: £{computedVatValue.toFixed(2)})
                  </span>
                </td>
                <td style={{ textAlign: 'right', border: '1.5px solid ' + borderColor, padding: '6px 8px' }}>£{computedGrossValue.toFixed(2)}</td>
                <td style={{ border: '1.5px solid ' + borderColor }}></td>
              </tr>
            )
          )}
          {items.length === 0 && (
            <tr>
              <td colSpan={t?.showPricing ? 8 : 6} style={{ textAlign: 'center', padding: '10px', border: '1.5px solid ' + borderColor }}>No items in this order.</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* CUSTOM INFO CARD */}
      {t?.infoTitle && t?.info && (
        <div style={{
          marginTop: '15px',
          marginBottom: '15px',
          border: '1.5px solid ' + borderColor,
          borderRadius: '6px',
          padding: '10px 15px',
          backgroundColor: labelBg,
          color: '#000',
          pageBreakInside: 'avoid'
        }}>
          <div style={{ fontWeight: 'bold', fontSize: '11px', marginBottom: '4px', textTransform: 'uppercase', color: titleColor }}>
            {t.infoTitle
          }</div>
          <div style={{ fontSize: '10px', whiteSpace: 'pre-line' }}>
            {t.info}
          </div>
        </div>
      )}

      {/* SHOPPING THANK YOU MESSAGE */}
      {t?.showFooterMessage !== false && order.Client?.packing_slip_footer && (
        <div className="ffd-shop-message">
          <div style={{ whiteSpace: 'pre-line', fontSize: '11px', fontWeight: 'bold' }}>
            {order.Client.packing_slip_footer}
          </div>
        </div>
      )}

      {/* PROMO GRAPHIC BANNER */}
      {t?.showFooterImage !== false && t?.promoImageUrl && (
        <div style={{ width: '100%', marginTop: '15px', marginBottom: '15px', textAlign: 'center', pageBreakInside: 'avoid' }}>
          <img 
            src={t.promoImageUrl} 
            alt="Promotion Banner" 
            style={{ maxWidth: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '4px' }} 
          />
        </div>
      )}

      {/* FOOTER SECTION: ADDRESSES & BARCODE */}
      <div className="ffd-footer">
        <div className="ffd-address-block">
          {/* Shipping Address */}
          <div className="ffd-shipping-address">
            <div className="name">{recipientName}</div>
            {addressLine1 && <div>{addressLine1}</div>}
            {addressLine2 && <div>{addressLine2}</div>}
            {addressLine3 && <div>{addressLine3}</div>}
            <div>{town}{county ? `, ${county}` : ''}</div>
            <div style={{ fontWeight: 'bold', fontSize: '12.5px', marginTop: '3px' }}>{postcode}</div>
            <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#555', marginTop: '2px' }}>{country.toUpperCase()}</div>
          </div>

          {/* Return Address */}
          <div className="ffd-return-address" style={{ borderTop: '1px dashed ' + borderColor }}>
            <strong>Return Address</strong><br />
            {t?.returnAddress ? (
              <div style={{ whiteSpace: 'pre-line' }}>{t.returnAddress}</div>
            ) : order.Client ? (
              <>
                {order.Client.name}
                {order.Client.address ? `, ${order.Client.address.replace(/\r?\n/g, ', ')}` : ''}
                {order.Client.city ? `, ${order.Client.city}` : ''}
                {order.Client.postcode ? `, ${order.Client.postcode}` : ''}
              </>
            ) : (
              "Free From Direct, 36 Gorsey Place, Skelmersdale, WN8 9UP"
            )}
          </div>
        </div>

        {/* Short Code Barcode */}
        <div className="ffd-barcode-area">
          <div className="ffd-barcode-wrapper">
            <Barcode 
              value={shortCode}
              format="CODE128"
              width={1.6}
              height={48}
              fontSize={10}
              margin={0}
              background="transparent"
            />
          </div>
          <div className="ffd-page-indicator">Page 1 of 1</div>
        </div>
      </div>
    </div>
  );
}

export default function PackingSlipPrint({ order, orders }) {
  const orderList = React.useMemo(() => {
    if (orders && orders.length > 0) return orders;
    if (order) return [order];
    return [];
  }, [order, orders]);

  if (orderList.length === 0) return null;

  return createPortal(
    <div className="print-only-packing-slip-container">
      <style>{`
        @media screen {
          .print-only-packing-slip-container {
            display: none !important;
          }
        }
        @media print {
          /* Hide the entire React app wrapper completely to break free of any margins/layouts */
          #root {
            display: none !important;
            height: 0 !important;
            overflow: hidden !important;
          }
          body {
            background-color: #fff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .print-only-packing-slip-container {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            background: #fff;
            color: #000;
            margin: 0;
            padding: 0;
          }
          @page {
            size: A4;
            margin: 10mm;
          }
          .packing-slip-page-wrapper {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            background: #fff;
            color: #000;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 11px;
            line-height: 1.4;
            padding: 0;
            margin: 0 0 20px 0;
            box-sizing: border-box;
            page-break-after: always;
            break-after: page;
          }
          .packing-slip-page-wrapper:last-child {
            page-break-after: avoid;
            break-after: avoid;
            margin-bottom: 0;
          }
          
          /* Header branding */
          .ffd-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 15px;
            padding-bottom: 8px;
          }
          .ffd-logo-area {
            display: flex;
            flex-direction: column;
          }
          .ffd-logo-title {
            display: flex;
            align-items: baseline;
            gap: 1px;
          }
          .ffd-logo-char-f {
            color: #591717;
            font-size: 42px;
            font-weight: bold;
            line-height: 0.8;
          }
          .ffd-logo-char-d {
            color: #591717;
            font-size: 42px;
            font-weight: bold;
            line-height: 0.8;
            margin-left: 2px;
          }
          .ffd-logo-sub {
            color: #ff7a00;
            font-size: 16px;
            font-weight: bold;
            margin-top: 4px;
          }
          .ffd-tagline-area {
            text-align: right;
          }
          .ffd-tagline {
            color: #ff7a00;
            font-size: 14px;
            font-weight: bold;
            margin-bottom: 1px;
          }
          .ffd-tagline-sub {
            color: #ff7a00;
            font-size: 12px;
            font-weight: bold;
            margin-bottom: 2px;
          }
          .ffd-website {
            color: #591717;
            font-size: 13px;
            font-weight: bold;
          }

          /* Sections */
          .ffd-section-title {
            font-size: 11px;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 15px 0 6px 0;
            padding-bottom: 2px;
          }

          /* Details Grid */
          .ffd-details-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 15px;
          }
          .ffd-details-table td {
            padding: 6px 10px;
            vertical-align: middle;
            font-size: 10.5px;
            color: #000;
          }
          .ffd-details-label {
            font-weight: normal;
            width: 15%;
          }
          .ffd-details-val {
            width: 18%;
          }
          .ffd-details-bold {
            font-weight: bold;
          }

          /* Picking List Table */
          .ffd-items-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
          }
          .ffd-items-table th {
            font-weight: bold;
            text-align: left;
            padding: 6px 8px;
            font-size: 10.5px;
            color: #000;
          }
          .ffd-items-table td {
            padding: 6px 8px;
            font-size: 10.5px;
            vertical-align: top;
          }
          .col-sku { width: 18%; font-family: monospace; }
          .col-name { width: 42%; }
          .col-specifics { width: 18%; }
          .col-loc { width: 12%; }
          .col-qty { width: 5%; text-align: center; }
          .col-tick { width: 5%; }

          /* Row style helpers */
          .row-main-item {
            font-weight: bold;
          }
          .row-main-item td {
            font-weight: bold;
          }
          .row-child-item {
            font-weight: normal;
            color: #222;
          }
          .row-child-item td {
            font-weight: normal;
          }

          /* Shop message */
          .ffd-shop-message {
            margin: 20px 0;
            font-size: 11px;
            line-height: 1.5;
            color: #000;
          }
          .ffd-shop-message-title {
            font-weight: bold;
            margin-bottom: 2px;
          }

          /* Footer structure */
          .ffd-footer {
            margin-top: 30px;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            page-break-inside: avoid;
          }
          
          .ffd-address-block {
            display: flex;
            flex-direction: column;
            gap: 10px;
            width: 60%;
          }

          .ffd-shipping-address {
            font-size: 11.5px;
            color: #000;
            line-height: 1.4;
          }
          .ffd-shipping-address .name {
            font-weight: bold;
            font-size: 12.5px;
            margin-bottom: 3px;
          }

          .ffd-return-address {
            font-size: 9px;
            color: #333;
            margin-top: 15px;
            padding-top: 5px;
          }

          .ffd-barcode-area {
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            width: 35%;
            text-align: right;
          }
          .ffd-barcode-wrapper {
            margin-bottom: 3px;
          }
          .ffd-page-indicator {
            font-size: 9px;
            color: #555;
            margin-top: 6px;
          }

          /* --- CLASSIC STYLE --- */
          .style-classic .ffd-details-table td {
            border: 1px solid #000 !important;
            padding: 6px 10px;
          }
          .style-classic .ffd-details-label {
            background-color: #f2f2f2 !important;
            font-weight: bold;
          }
          .style-classic .ffd-items-table th {
            background-color: #f2f2f2 !important;
            border: 1px solid #000 !important;
            font-weight: bold;
            padding: 6px 8px;
          }
          .style-classic .ffd-items-table td {
            border: 1px solid #000 !important;
            padding: 6px 8px;
          }
          .style-classic .ffd-section-title {
            border-bottom: 2px solid #000 !important;
            padding-bottom: 3px;
            margin-bottom: 10px;
            font-weight: bold;
            color: #000 !important;
          }
          .style-classic .ffd-header {
            border-bottom: 2px solid #000 !important;
          }

          /* --- MINIMALIST STYLE --- */
          .style-minimalist .ffd-details-table td {
            border: none !important;
            border-bottom: 1px solid #e2e8f0 !important;
            padding: 8px 10px;
          }
          .style-minimalist .ffd-details-label {
            background-color: transparent !important;
            color: #475569 !important;
            font-weight: 500;
          }
          .style-minimalist .ffd-items-table th {
            background-color: transparent !important;
            border: none !important;
            border-bottom: 2px solid #0f172a !important;
            font-weight: 600;
            color: #0f172a !important;
            padding: 8px 8px;
          }
          .style-minimalist .ffd-items-table td {
            border: none !important;
            border-bottom: 1px solid #e2e8f0 !important;
            padding: 8px 8px;
          }
          .style-minimalist .ffd-section-title {
            border: none !important;
            border-bottom: 1px solid #cbd5e1 !important;
            padding-bottom: 4px;
            margin-top: 25px;
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.8px;
            color: #475569 !important;
          }
          .style-minimalist .ffd-header {
            border-bottom: 1.5px solid #cbd5e1 !important;
          }
          .style-minimalist .ffd-return-address {
            border-top: 1px dashed #cbd5e1 !important;
          }

          /* --- MODERN STYLE --- */
          .style-modern .ffd-details-table {
            border: 1px solid #e2e8f0 !important;
            border-radius: 8px !important;
            overflow: hidden !important;
            border-collapse: separate !important;
            border-spacing: 0 !important;
          }
          .style-modern .ffd-details-table td {
            border: none !important;
            border-bottom: 1px solid #f1f5f9 !important;
            border-right: 1px solid #f1f5f9 !important;
            padding: 8px 12px;
          }
          .style-modern .ffd-details-table td:last-child {
            border-right: none !important;
          }
          .style-modern .ffd-details-table tr:last-child td {
            border-bottom: none !important;
          }
          .style-modern .ffd-details-label {
            background-color: #f8fafc !important;
            color: #0f172a !important;
            font-weight: 600;
          }
          .style-modern .ffd-items-table {
            border: 1px solid #e2e8f0 !important;
            border-radius: 8px !important;
            overflow: hidden !important;
            border-collapse: separate !important;
            border-spacing: 0 !important;
          }
          .style-modern .ffd-items-table th {
            background-color: #3b82f6 !important;
            color: #ffffff !important;
            font-weight: 600;
            border: none !important;
            padding: 10px 12px;
          }
          .style-modern .ffd-items-table td {
            border: none !important;
            border-bottom: 1px solid #f1f5f9 !important;
            padding: 10px 12px;
          }
          .style-modern .ffd-items-table tr:last-child td {
            border-bottom: none !important;
          }
          .style-modern .ffd-section-title {
            font-size: 11px;
            font-weight: 800;
            color: #3b82f6 !important;
            letter-spacing: 0.8px;
            margin-top: 20px;
            margin-bottom: 8px;
          }
          .style-modern .ffd-header {
            border-bottom: 2.5px solid #3b82f6 !important;
          }
          .style-modern .ffd-return-address {
            border-top: 1px dashed #cbd5e1 !important;
          }
        }
      `}</style>
      {orderList.map((ord, idx) => (
        <PackingSlipSingleOrder key={ord.id || idx} order={ord} />
      ))}
    </div>,
    document.body
  );
}
