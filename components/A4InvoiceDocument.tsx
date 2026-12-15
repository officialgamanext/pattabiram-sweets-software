'use client';

import React, { forwardRef } from 'react';
import { Truck, Package, Clock, User, Sparkles } from 'lucide-react';
import { formatStoreAddress, formatStorePhone } from '@/lib/businessSettings';

export interface A4InvoiceDocumentProps {
  order: any;
  businessSettings: any;
  className?: string;
}

function numberToIndianWords(num: number): string {
  if (isNaN(num) || num <= 0) return 'Zero Rupees Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    let str = '';
    if (n > 99) {
      str += a[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n > 19) {
      str += b[Math.floor(n / 10)] + ' ' + a[n % 10];
    } else if (n > 0) {
      str += a[n];
    }
    return str.trim();
  };

  const integerPart = Math.floor(num);
  const decimalPart = Math.round((num - integerPart) * 100);

  const crore = Math.floor(integerPart / 10000000);
  const lakh = Math.floor((integerPart % 10000000) / 100000);
  const thousand = Math.floor((integerPart % 100000) / 1000);
  const remainder = integerPart % 1000;

  let result = '';
  if (crore > 0) result += inWords(crore) + ' Crore ';
  if (lakh > 0) result += inWords(lakh) + ' Lakh ';
  if (thousand > 0) result += inWords(thousand) + ' Thousand ';
  if (remainder > 0) result += inWords(remainder) + ' ';

  result = result.trim() + ' Rupees';
  if (decimalPart > 0) {
    result += ' and ' + inWords(decimalPart) + ' Paise';
  }
  return result + ' Only';
}

function formatDate(val: any): string {
  if (!val) return '—';
  if (typeof val === 'string' && val.trim()) {
    // If it's YYYY-MM-DD, convert to readable format
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const parts = val.split('-');
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return val;
  }
  if (val?.toDate) {
    try {
      return val.toDate().toLocaleDateString('en-IN');
    } catch {
      // fallback
    }
  }
  if (val?.seconds) {
    try {
      return new Date(val.seconds * 1000).toLocaleDateString('en-IN');
    } catch {
      // fallback
    }
  }
  return String(val);
}

function isFestivalBoxItem(it: any): boolean {
  if (!it) return false;
  if (it.isFestivalBox) return true;
  if (it.festivalBoxDetails) return true;
  if (it.category === 'Festival Boxes') return true;
  if (typeof it.itemName === 'string' && /🎁|Festival Box/i.test(it.itemName)) return true;
  if (typeof it.name === 'string' && /🎁|Festival Box/i.test(it.name)) return true;
  if (typeof it.manufacturingDescription === 'string' && it.manufacturingDescription.includes('[Festival Box:')) return true;
  if (typeof it.notes === 'string' && (it.notes.includes('[Festival Box:') || it.notes.includes('grid)'))) return true;
  return false;
}

interface BoxCompartmentCell {
  index: number;
  row: number;
  col: number;
  itemName?: string;
  pieces?: number;
  weightG?: number;
  isEmpty: boolean;
}

function getBoxCompartmentList(fbd: any, rows: number, cols: number, itemDesc?: string): BoxCompartmentCell[] {
  const totalSlots = Math.max(1, rows * cols);
  const list: BoxCompartmentCell[] = [];

  const rawComps = fbd?.compartments || {};

  // 1. Populate slots by index
  for (let idx = 0; idx < totalSlots; idx++) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const comp = rawComps[idx] ?? rawComps[String(idx)];

    if (comp && (comp.itemName || comp.name || comp.itemId)) {
      list.push({
        index: idx,
        row: r + 1,
        col: c + 1,
        itemName: comp.itemName || comp.name || 'Sweet',
        pieces: comp.pieces || comp.piecesCount || comp.count || 1,
        weightG: comp.weightG || comp.weight,
        isEmpty: false,
      });
    } else {
      list.push({
        index: idx,
        row: r + 1,
        col: c + 1,
        isEmpty: true,
      });
    }
  }

  // 2. If all slots came out empty, but itemsBreakdown exists, map from itemsBreakdown
  const hasFilled = list.some((c) => !c.isEmpty);
  if (!hasFilled && Array.isArray(fbd?.itemsBreakdown) && fbd.itemsBreakdown.length > 0) {
    let slotCounter = 0;
    fbd.itemsBreakdown.forEach((ib: any) => {
      if (Array.isArray(ib.compartmentIndices) && ib.compartmentIndices.length > 0) {
        ib.compartmentIndices.forEach((cIdx: number) => {
          if (list[cIdx]) {
            list[cIdx] = {
              ...list[cIdx],
              itemName: ib.itemName || ib.name || 'Sweet',
              pieces: ib.piecesPerBox || ib.piecesCount || ib.pieces || 1,
              weightG: ib.weightPerBoxKg ? (ib.weightPerBoxKg * 1000) / Math.max(1, ib.compartmentIndices.length) : undefined,
              isEmpty: false,
            };
          }
        });
      } else {
        const count = Math.max(1, Math.round(Number(ib.piecesPerBox || ib.piecesCount || ib.pieces || 1)));
        if (slotCounter < totalSlots) {
          list[slotCounter] = {
            ...list[slotCounter],
            itemName: ib.itemName || ib.name || 'Sweet',
            pieces: count,
            weightG: ib.weightPerBoxKg ? ib.weightPerBoxKg * 1000 : undefined,
            isEmpty: false,
          };
          slotCounter++;
        }
      }
    });
  }

  // 3. Fallback: Parse from description if still empty
  const stillEmpty = list.every((c) => c.isEmpty);
  if (stillEmpty && itemDesc && itemDesc.includes('[Festival Box:')) {
    const afterTag = itemDesc.replace(/\[Festival Box:[^\]]*\]/i, '').trim();
    const parts = afterTag.split(',').map((s) => s.trim()).filter(Boolean);
    let sIdx = 0;
    parts.forEach((p) => {
      if (sIdx < totalSlots) {
        // e.g. "Kaju Katli (4 pcs)" or "Laddu"
        const match = p.match(/^(.+?)(?:\s*\(([0-9.]+)\s*(?:pcs|pieces|kg)?\))?$/i);
        const name = match ? match[1].trim() : p;
        const pcs = match && match[2] ? parseInt(match[2], 10) : 1;
        list[sIdx] = {
          ...list[sIdx],
          itemName: name,
          pieces: pcs || 1,
          isEmpty: false,
        };
        sIdx++;
      }
    });
  }

  return list;
}

const A4InvoiceDocument = forwardRef<HTMLDivElement, A4InvoiceDocumentProps>(function A4InvoiceDocument(
  { order, businessSettings = {}, className = '' },
  ref
) {
  if (!order) return null;

  const invoiceNo = order.orderId || order.code || order.id || 'INV-001';
  const orderDate = formatDate(order.orderDate || order.createdAt);
  const deliveryDate = formatDate(order.expectedDeliveryDate || order.deliveryDate || order.manufacturingDate || orderDate);
  const isWholesale = Boolean(order.orderType === 'Wholesaler B2B' || order.wholesalerId || order.wholesalerName);

  const customerName = order.wholesalerName || order.customerName || 'Valued Customer';
  const companyName = order.companyName || '';
  const customerType = order.customerType || '';
  const customerMobile = order.wholesalerMobile || order.customerMobile || order.customerPhone || '—';
  const customerEmail = order.customerEmail || order.wholesalerEmail || '';
  const billingAddress = order.customerAddress || order.address || '';
  const deliveryAddress = order.deliveryAddress || order.customerAddress || order.address || '';
  const customerAddress = deliveryAddress;
  const customerGstin = order.wholesalerGstin || order.gstin || order.gstNumber || '';
  const orderStatus = order.orderStatus || order.status || '';
  const manufacturingDate = formatDate(order.manufacturingDate);

  const isTransport = Boolean(order.isTransportRequired);
  const transportCharges = Number(order.transportCharges) || 0;
  const packingCharges = Number(order.packingCharges) || 0;
  const additionalCharges = Number(order.additionalCharges) || 0;

  // Customisation extras
  const boxCharges = Number(order.boxChargesTotal || order.boxCharges) || 0;
  const stickerCharges = Number(order.stickerChargesTotal || order.stickerCharges) || 0;
  const shrinkCharges = Number(order.shrinkChargesTotal || order.shrinkCharges) || 0;
  const packetCharges = Number(order.packetChargesTotal || order.packetCharges) || 0;
  const discountAmount = Number(order.discountAmount) || 0;

  const grandTotal = Number(order.totalAmount || 0);
  const receivedAmount = Number(order.receivedAmount ?? order.advanceAmount ?? 0);
  const balanceDue = Math.max(0, grandTotal - receivedAmount);
  const paymentStatus = order.paymentStatus || (receivedAmount >= grandTotal - 0.01 ? 'Paid' : receivedAmount > 0 ? 'Partial' : 'Pending');
  const paymentMode = order.paymentMode || 'Credit';

  // Split payment details
  const hasSplitPayment = order.splitCash !== undefined || order.splitUpi !== undefined;
  const splitCash = Number(order.splitCash || 0);
  const splitUpi = Number(order.splitUpi || 0);

  // Staff / Cashier / Booked By
  const staffName = order.createdByName || order.cashierName || order.employeeName || order.takenBy || (typeof order.createdBy === 'string' ? order.createdBy : '');

  // Time details
  const orderTime = order.orderTime || order.time || '';
  const deliveryTime = order.deliveryTime || '';
  const slot = order.slot || '';

  // Custom box details
  const isCustomBox = Boolean(order.isCustomisation || order.customisationDetails);
  const customisationDetails = order.customisationDetails || {};

  // Payments / Installments history
  const paymentInstallments: any[] = Array.isArray(order.payments) ? order.payments : [];

  // Items mapping
  const items = (order.items || []).map((it: any) => {
    const qty = parseFloat(String(it.quantity ?? it.qty ?? it.count ?? 1)) || 1;
    let price = parseFloat(
      String(
        it.unitPrice ??
        it.assignedPrice ??
        it.standardPrice ??
        it.price ??
        it.rate ??
        it.unit_price ??
        it.sellingPrice ??
        0
      )
    ) || 0;
    let total = parseFloat(
      String(
        it.lineTotal ??
        it.totalAmount ??
        it.total ??
        it.amount ??
        (qty * price)
      )
    ) || 0;

    if (total === 0 && price > 0) {
      total = qty * price;
    } else if (price === 0 && total > 0 && qty > 0) {
      price = total / qty;
    } else if (price === 0 && total === 0 && (order.items || []).length === 1) {
      const fallbackTotal = Number(order.taxableAmount ?? order.subtotal ?? order.subTotal ?? order.totalAmount ?? 0);
      if (fallbackTotal > 0) {
        total = fallbackTotal;
        price = total / qty;
      }
    }

    const isFest = isFestivalBoxItem(it);
    const fbd = it.festivalBoxDetails || null;

    return {
      name: it.itemName || it.name || it.productName || 'Item',
      variationLabel:
        it.variationLabel ||
        (Array.isArray(it.selectedVariations)
          ? it.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
          : ''),
      code: it.itemCode || it.code || it.sku || '',
      category: it.category || '',
      qty,
      unit: it.unit || it.uom || 'Kg',
      price,
      total,
      isFestivalBox: isFest,
      festivalBoxDetails: fbd,
      festivalBoxName: it.festivalBoxName || '',
      hasPacket: Boolean(it.hasPacket),
      packetCharge: Number(it.packetCharge || 0),
      isCustomised: Boolean(it.isCustomised),
      itemCustomisation: it.itemCustomisation || null,
      manufacturingDescription: it.manufacturingDescription || it.mfgDesc || '',
      packingDescription: it.packingDescription || it.pckDesc || '',
      notes: it.notes || it.note || '',
    };
  });

  const computedItemsSubtotal = items.reduce((sum: number, it: any) => sum + (it.total || 0), 0);
  const subtotal = Number(order.taxableAmount ?? order.subtotal ?? order.subTotal ?? (computedItemsSubtotal > 0 ? computedItemsSubtotal : grandTotal));

  const cgstAmount = Number(order.cgstAmount ?? (order.taxAmount ? Number(order.taxAmount) / 2 : 0)) || 0;
  const sgstAmount = Number(order.sgstAmount ?? (order.taxAmount ? Number(order.taxAmount) / 2 : 0)) || 0;
  const cgstPercent = order.cgstPercent ?? 2.5;
  const sgstPercent = order.sgstPercent ?? 2.5;

  return (
    <div
      ref={ref}
      id="a4-invoice-printable"
      className={`w-full max-w-[800px] bg-white rounded-xl shadow-2xl border border-slate-200 p-7 sm:p-9 mb-8 print:mb-0 print:p-0 print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none text-slate-800 font-sans text-xs relative ${className}`}
      style={{ boxSizing: 'border-box' }}
    >
      {/* ── Top Header: Business Details & Tax Invoice Ribbon ── */}
      <div className="border-b-2 border-slate-900 pb-4 no-break" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
        <div className="flex items-start justify-between gap-4">
          {/* Left: Store Branding */}
          <div className="space-y-1 max-w-[58%]">
            <div className="flex items-center gap-2.5">
              {businessSettings.logoUrl ? (
                <img
                  src={businessSettings.logoUrl}
                  alt={businessSettings.businessName || 'Logo'}
                  className="w-11 h-11 object-contain rounded-lg border border-slate-200 p-0.5 shrink-0 bg-white"
                  crossOrigin="anonymous"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#02626D] text-white flex items-center justify-center font-black text-sm shrink-0">
                  PS
                </div>
              )}
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase leading-none">
                  {businessSettings.businessName || 'PATTABIRAM SWEETS'}
                </h1>
                {businessSettings.tagline && (
                  <p className="text-[11px] font-semibold text-[#02626D] tracking-wide mt-0.5">
                    {businessSettings.tagline}
                  </p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-600 leading-tight pt-0.5">
              {formatStoreAddress(businessSettings)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
              <span>Phone: <strong className="text-slate-800">{formatStorePhone(businessSettings)}</strong></span>
              {businessSettings.email && (
                <span>Email: <strong className="text-slate-800">{businessSettings.email}</strong></span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] font-mono text-slate-800">
              {businessSettings.gstNumber && (
                <span>GSTIN: <strong>{businessSettings.gstNumber}</strong></span>
              )}
              {businessSettings.fssaiNumber && (
                <span>FSSAI: <strong>{businessSettings.fssaiNumber}</strong></span>
              )}
            </div>
          </div>

          {/* Right: Invoice Metadata */}
          <div className="text-right space-y-1 shrink-0">
            <div className="inline-block px-3 py-1 bg-slate-900 text-white font-black text-xs tracking-wider uppercase rounded">
              TAX INVOICE
            </div>
            {isWholesale && (
              <div className="text-[10px] font-extrabold text-[#02626D] uppercase tracking-wide">
                Wholesale B2B Order
              </div>
            )}
            {isCustomBox && (
              <div className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wide">
                Custom Gift Box Order
              </div>
            )}
            <div className="text-[11px] space-y-0.5 pt-0.5">
              <p>
                Invoice / Bill No: <strong className="font-mono text-slate-900 font-bold">{invoiceNo}</strong>
              </p>
              <p>
                Booking Date: <strong className="text-slate-800">{orderDate}</strong>
                {orderTime ? <span className="text-slate-500 font-mono text-[10px] ml-1">({orderTime})</span> : null}
              </p>
              {manufacturingDate && manufacturingDate !== '—' && manufacturingDate !== orderDate && (
                <p>
                  Mfg Date: <strong className="text-slate-800">{manufacturingDate}</strong>
                </p>
              )}
              {deliveryDate && (
                <p>
                  Delivery Date: <strong className="text-slate-900 font-bold">{deliveryDate}</strong>
                </p>
              )}
              {(slot || deliveryTime) && (
                <p>
                  Delivery Slot: <strong className="text-slate-800">{slot}{slot && deliveryTime ? ` (${deliveryTime})` : deliveryTime}</strong>
                </p>
              )}
              {orderStatus && (
                <p>
                  Order Status: <strong className="text-[#02626D]">{orderStatus}</strong>
                </p>
              )}
              {staffName && (
                <p className="text-slate-500 text-[10px]">
                  Booked By: <strong className="text-slate-700">{staffName}</strong>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Customer / Buyer & Delivery Information Block ── */}
      <div className="grid grid-cols-2 gap-4 py-3 border-b border-slate-200 no-break" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
        {/* Buyer Details */}
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Billed To / Buyer:
          </span>
          <p className="text-sm font-bold text-slate-900">
            {customerName}
            {customerType ? (
              <span className="ml-1.5 text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200 align-middle">
                {customerType}
              </span>
            ) : null}
          </p>
          {companyName && companyName !== customerName && (
            <p className="text-xs font-semibold text-slate-700">{companyName}</p>
          )}
          <p className="text-xs text-slate-600">Mobile: <strong className="text-slate-800 font-mono">{customerMobile}</strong></p>
          {customerEmail && (
            <p className="text-xs text-slate-600">Email: <strong className="text-slate-800">{customerEmail}</strong></p>
          )}
          {customerGstin && (
            <p className="text-xs font-mono text-slate-800">
              GSTIN: <strong>{customerGstin}</strong>
            </p>
          )}
          {billingAddress && (
            <p className="text-xs text-slate-600 leading-tight">Address: {billingAddress}</p>
          )}
        </div>

        {/* Shipping / Settlement Info */}
        <div className="space-y-1 border-l border-slate-100 pl-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Shipping &amp; Fulfillment:
          </span>
          {isTransport ? (
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                <Truck size={12} />
                <span>Transport Delivery Required</span>
              </div>
              {customerAddress ? (
                <p className="text-xs text-slate-700 leading-tight pt-0.5">
                  <strong>Delivery Address:</strong> {customerAddress}
                </p>
              ) : (
                <p className="text-xs text-slate-500 italic">Address as per buyer instructions</p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-600 leading-tight">
              {customerAddress ? `Delivery: ${customerAddress}` : 'Counter Pickup / Direct Handover'}
            </p>
          )}

          <div className="pt-1 text-[11px] text-slate-600 space-y-0.5">
            <div>
              <span>Payment Mode: <strong className="text-slate-800 uppercase font-bold">{paymentMode}</strong></span>
              <span className="mx-2">•</span>
              <span>Status: <strong className={paymentStatus === 'Paid' ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>{paymentStatus}</strong></span>
            </div>
            {hasSplitPayment && (
              <p className="text-[10px] font-mono text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 inline-block">
                Split: Cash: ₹{splitCash.toFixed(2)} | UPI: ₹{splitUpi.toFixed(2)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ── Custom Box Order Packing Specifications (if customised) ── */}
      {isCustomBox && (
        <div
          className="my-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200/90 shadow-2xs no-break space-y-2"
          style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}
        >
          <div className="flex items-center justify-between border-b border-amber-200/80 pb-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-[#02626D] text-white px-2 py-0.5 rounded">
                📦 Custom Box Order Specifications
              </span>
              <span className="text-xs font-bold text-slate-900">
                {customisationDetails?.boxType || order.boxType || 'Custom Gift Box'}
              </span>
            </div>
            <div className="text-[11px] font-bold text-amber-950 font-mono">
              {customisationDetails?.noOfBoxes || order.noOfBoxes
                ? `${customisationDetails?.noOfBoxes || order.noOfBoxes} Boxes @ ₹${Number(customisationDetails?.boxPrice || order.boxPrice || 0).toFixed(2)}`
                : ''}
            </div>
          </div>

          {/* Selected Sweets inside the Custom Box */}
          {Array.isArray(customisationDetails?.selectedSweets) && customisationDetails.selectedSweets.length > 0 && (
            <div className="space-y-1">
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-amber-900 block">
                Custom Box Sweets Combination:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px]">
                {customisationDetails.selectedSweets.map((s: any, idx: number) => {
                  const sName = s.itemName || s.name || 'Sweet';
                  const sQty = s.count ? `${s.count} pcs` : s.weight ? `${s.weight} ${s.unit || 'g'}` : '';
                  const mfg = s.manufacturingDescription || s.note;
                  return (
                    <div
                      key={idx}
                      className="bg-white/90 p-1.5 rounded-lg border border-amber-200/70 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-slate-900">• {sName}</span>
                        {sQty && <span className="ml-1 text-amber-800 font-semibold font-mono">({sQty})</span>}
                        {mfg && (
                          <p className="text-[8.5px] text-slate-500 italic mt-0.5">
                            Mfg Note: {mfg}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Packaging add-ons & Packing Boxes */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-200/60 text-[9.5px]">
            {Number(customisationDetails?.packingBoxesCount || 0) > 0 && (
              <span className="bg-teal-50 text-teal-900 font-semibold px-2 py-0.5 rounded border border-teal-200">
                📦 Packing Boxes: {customisationDetails.packingBoxesCount} × ₹{Number(customisationDetails.packingBoxPrice || 0).toFixed(2)} (+₹{Number(customisationDetails.packingBoxesTotal || 0).toFixed(2)})
              </span>
            )}
            {customisationDetails?.hasShrink && (
              <span className="bg-cyan-50 text-cyan-900 font-semibold px-2 py-0.5 rounded border border-cyan-200">
                📦 Shrink Wrap: {customisationDetails.shrinkType || 'Standard'} (+₹{Number(customisationDetails.shrinkPrice || 0).toFixed(2)})
              </span>
            )}
            {customisationDetails?.hasSticker && (
              <span className="bg-emerald-50 text-emerald-900 font-semibold px-2 py-0.5 rounded border border-emerald-200">
                🏷️ Sticker: {customisationDetails.stickerType || 'Custom'} (+₹{Number(customisationDetails.stickerPrice || 0).toFixed(2)})
              </span>
            )}
            {customisationDetails?.hasPacket && (
              <span className="bg-purple-50 text-purple-900 font-semibold px-2 py-0.5 rounded border border-purple-200">
                🛍️ Individual Packets (+₹{Number(customisationDetails.packetPrice || 0).toFixed(2)}/item)
              </span>
            )}
          </div>
          {customisationDetails?.boxImageUrl && (
            <div className="pt-1 flex items-center gap-2 text-[9.5px] text-amber-900">
              <img
                src={customisationDetails.boxImageUrl}
                alt="Custom Box Reference"
                className="w-10 h-10 object-contain rounded border border-amber-300 bg-white p-0.5"
                crossOrigin="anonymous"
              />
              <span className="font-semibold">Reference Box Image Attached</span>
            </div>
          )}
        </div>
      )}

      {/* ── Items Table (With Festival Box Compartments Grid & Notes) ── */}
      <div className="py-3 border-b border-slate-200">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b-2 border-slate-900 text-[10px] font-bold uppercase tracking-wider text-slate-800">
              <th className="py-2 pr-2 text-center w-8">#</th>
              <th className="py-2 px-2">Item Description</th>
              <th className="py-2 px-2 text-right w-16">Qty</th>
              <th className="py-2 px-2 text-center w-14">Unit</th>
              <th className="py-2 px-2 text-right w-20">Rate (₹)</th>
              <th className="py-2 pl-2 text-right w-24">Amount (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[11px]">
            {items.map((it: any, idx: number) => {
              const fbd = it.festivalBoxDetails;
              const isFest = it.isFestivalBox;

              // Grid rows and cols for festival box
              const boxRows = Math.max(1, Number(fbd?.rows || fbd?.boxRows || 2));
              const boxCols = Math.max(1, Number(fbd?.cols || fbd?.boxCols || 3));
              const totalSlots = boxRows * boxCols;
              const boxName = fbd?.boxName || it.festivalBoxName || it.name;
              const compartmentsList = isFest ? getBoxCompartmentList(fbd, boxRows, boxCols, it.manufacturingDescription || it.notes) : [];

              const totalPiecesPerBox = fbd?.totalPiecesPerBox || fbd?.totalPiecesCount || compartmentsList.filter((c) => !c.isEmpty).reduce((s, c) => s + (c.pieces || 0), 0);
              const totalPiecesAllBoxes = fbd?.totalPiecesAllBoxes || (totalPiecesPerBox ? totalPiecesPerBox * it.qty : 0);
              const itemsBreakdown = Array.isArray(fbd?.itemsBreakdown) ? fbd.itemsBreakdown : [];

              return (
                <React.Fragment key={idx}>
                  <tr className="hover:bg-slate-50/50 align-top">
                    <td className="py-2.5 pr-2 text-center text-slate-400 font-mono text-[10px]">{idx + 1}</td>
                    <td className="py-2.5 px-2">
                      {/* Item Main Name */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs">{it.name}</span>
                        {it.variationLabel && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {it.variationLabel}
                          </span>
                        )}
                        {it.category && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                            {it.category}
                          </span>
                        )}
                        {it.hasPacket && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Packet
                          </span>
                        )}
                        {it.code && <span className="text-[10px] text-slate-400 font-mono">[{it.code}]</span>}
                        {isFest && (
                          <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-2xs">
                            🎁 Festival Box
                          </span>
                        )}
                      </div>

                      {/* Per-Product Customisation Details */}
                      {it.isCustomised && it.itemCustomisation && (
                        <div className="mt-1.5 p-2 rounded-lg bg-purple-50/70 border border-purple-200/80 text-[9.5px] text-purple-950 space-y-0.5">
                          <div className="flex items-center justify-between font-bold">
                            <span>✨ Product Customisation</span>
                            <span className="font-mono">+₹{Number(it.itemCustomisation.totalCustomisationCost || 0).toFixed(2)}</span>
                          </div>
                          <p className="text-purple-800">
                            {Number(it.itemCustomisation.noOfBoxes || 0) > 0
                              ? `${it.itemCustomisation.noOfBoxes}× ${it.itemCustomisation.boxType || 'Custom Box'} (₹${Number(it.itemCustomisation.boxTotal || 0).toFixed(2)})`
                              : 'Custom Packaging'}
                            {Number(it.itemCustomisation.packingBoxesCount || 0) > 0
                              ? ` • ${it.itemCustomisation.packingBoxesCount} Packing Boxes (₹${Number(it.itemCustomisation.packingBoxesTotal || 0).toFixed(2)})`
                              : ''}
                            {it.itemCustomisation.shrinkType && it.itemCustomisation.shrinkType !== 'None'
                              ? ` • Shrink: ${it.itemCustomisation.shrinkType} (₹${Number(it.itemCustomisation.shrinkTotal || 0).toFixed(2)})`
                              : ''}
                            {it.itemCustomisation.stickerType && it.itemCustomisation.stickerType !== 'None'
                              ? ` • Sticker: ${it.itemCustomisation.stickerType} (₹${Number(it.itemCustomisation.stickerTotal || 0).toFixed(2)})`
                              : ''}
                            {it.itemCustomisation.hasPacket
                              ? ` • Packets (₹${Number(it.itemCustomisation.packetTotal || 0).toFixed(2)})`
                              : ''}
                          </p>
                          {it.itemCustomisation.customisationNote && (
                            <p className="italic text-purple-900">
                              Customisation Note: {it.itemCustomisation.customisationNote}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Standard Items: Manufacturing Description & Notes */}
                      {!isFest && (
                        <div className="space-y-0.5 mt-1">
                          {it.manufacturingDescription && (
                            <p className="text-[9.5px] text-slate-600">
                              <strong className="text-slate-700">Mfg Note:</strong> {it.manufacturingDescription}
                            </p>
                          )}
                          {it.packingDescription && (
                            <p className="text-[9.5px] text-slate-600">
                              <strong className="text-slate-700">Packing:</strong> {it.packingDescription}
                            </p>
                          )}
                          {it.notes && (
                            <p className="text-[9.5px] text-amber-800 italic">
                              <strong>Note:</strong> {it.notes}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900">{it.qty}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600 uppercase text-[10px]">{it.unit}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700">
                      {Number.isInteger(it.price)
                        ? it.price.toLocaleString('en-IN')
                        : it.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono font-black text-slate-900">
                      {it.total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>

                  {/* ═══════════════════════════════════════════════════════════════
                      FESTIVAL BOX COMPARTMENTS GRID (Spans Full Available Width of Table)
                      ═══════════════════════════════════════════════════════════════ */}
                  {isFest && (
                    <tr className="border-b border-slate-200">
                      <td colSpan={6} className="pb-3.5 pt-1 px-1">
                        <div
                          className="w-full p-3.5 rounded-xl bg-amber-50/60 border border-amber-300 shadow-2xs space-y-2.5 no-break"
                          style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}
                        >
                          {/* Grid Header Info */}
                          <div className="flex items-center justify-between border-b border-amber-200/80 pb-1.5 flex-wrap gap-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-black uppercase tracking-wider text-amber-950">
                                {boxName}
                              </span>
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-200">
                                {boxRows} Rows × {boxCols} Columns ({totalSlots} Cavities)
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[10.5px] font-bold text-amber-950 font-mono">
                              {totalPiecesPerBox > 0 && (
                                <span className="bg-white px-2.5 py-0.5 rounded border border-amber-200">
                                  {totalPiecesPerBox} pcs/box
                                </span>
                              )}
                              {it.qty > 1 && totalPiecesAllBoxes > 0 && (
                                <span className="bg-[#02626D] text-white px-2.5 py-0.5 rounded font-black">
                                  Total: {totalPiecesAllBoxes} pcs ({it.qty} Boxes)
                                </span>
                              )}
                              {fbd?.totalWeightKg && (
                                <span className="bg-white px-2.5 py-0.5 rounded border border-amber-200 text-slate-700">
                                  {Number(fbd.totalWeightKg).toFixed(2)} KG
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Full-Width Visual Compartment Grid of Rows and Columns */}
                          <div>
                            <div className="flex items-center justify-between text-[9.5px] font-extrabold uppercase tracking-wider text-amber-900 mb-1.5">
                              <span>Compartment Box Layout ({boxRows} Rows × {boxCols} Columns):</span>
                              <span className="text-slate-500 font-normal normal-case text-[9px]">
                                Each cavity displays sweet item name &amp; pieces count
                              </span>
                            </div>

                            <div
                              className="w-full bg-white rounded-xl p-2.5 border border-amber-300 shadow-2xs"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: `repeat(${boxCols}, minmax(0, 1fr))`,
                                gap: '8px',
                              }}
                            >
                              {compartmentsList.map((comp) => (
                                <div
                                  key={comp.index}
                                  className={`p-2.5 rounded-xl border flex flex-col justify-between text-left transition-all ${
                                    !comp.isEmpty
                                      ? 'bg-amber-50/70 border-amber-300 shadow-2xs'
                                      : 'bg-slate-50/50 border-dashed border-slate-200'
                                  }`}
                                  style={{ minHeight: '66px' }}
                                >
                                  <div className="flex items-center justify-between text-[8.5px] font-mono text-slate-400 pb-1 border-b border-amber-200/50">
                                    <span className="font-bold text-amber-900">R{comp.row} • C{comp.col}</span>
                                    <span className="text-[8px] bg-amber-100/90 text-amber-900 px-1.5 py-0.2 rounded font-bold">
                                      #{comp.index + 1}
                                    </span>
                                  </div>
                                  <div className="my-1.5">
                                    {!comp.isEmpty ? (
                                      <p className="text-[11px] font-black text-slate-900 leading-snug">
                                        {comp.itemName}
                                      </p>
                                    ) : (
                                      <p className="text-[9px] text-slate-400 italic">Empty Slot</p>
                                    )}
                                  </div>
                                  {!comp.isEmpty && (
                                    <div className="flex items-center justify-between pt-1 border-t border-amber-200/60 text-[9.5px]">
                                      <span className="font-extrabold text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded font-mono">
                                        {comp.pieces || 1} pcs/box
                                      </span>
                                      {it.qty > 1 && (
                                        <span className="text-[8.5px] text-slate-600 font-mono font-bold">
                                          ({(comp.pieces || 1) * it.qty} total)
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Packaging Specifications & Add-ons (No redundant checklist table below) */}
                          {(fbd?.hasBoxPrice || fbd?.hasSticker || fbd?.hasShrink || it.packingDescription) && (
                            <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[9.5px] border-t border-amber-200/70">
                              <span className="font-bold text-slate-500 uppercase">Packaging Add-ons:</span>
                              {fbd?.hasBoxPrice && (
                                <span className="bg-white text-amber-900 font-bold px-2.5 py-0.5 rounded border border-amber-300 shadow-2xs">
                                  🎁 Box Cost (+₹{Number(fbd.boxPrice || 0).toFixed(2)}/box)
                                </span>
                              )}
                              {fbd?.hasSticker && (
                                <span className="bg-white text-emerald-900 font-bold px-2.5 py-0.5 rounded border border-emerald-300 shadow-2xs">
                                  🏷️ Custom Sticker (+₹{Number(fbd.stickerPrice || 0).toFixed(2)}/box)
                                </span>
                              )}
                              {fbd?.hasShrink && (
                                <span className="bg-white text-cyan-900 font-bold px-2.5 py-0.5 rounded border border-cyan-300 shadow-2xs">
                                  📦 Shrink Wrap (+₹{Number(fbd.shrinkPrice || 0).toFixed(2)}/box)
                                </span>
                              )}
                              {!fbd?.hasBoxPrice && !fbd?.hasSticker && !fbd?.hasShrink && it.packingDescription && (
                                <span className="bg-white text-slate-700 font-medium px-2.5 py-0.5 rounded border border-slate-200">
                                  {it.packingDescription}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Calculations & Summary Grid ── */}
      <div className="grid grid-cols-2 gap-6 pt-3 no-break" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
        {/* Left: Amount In Words & Remarks */}
        <div className="space-y-2.5">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Amount In Words:
            </span>
            <p className="text-xs font-bold text-slate-800 leading-snug">
              {numberToIndianWords(grandTotal)}
            </p>
          </div>

          {(order.notes || order.remarks || order.specialInstructions) && (
            <div className="text-[10.5px] text-slate-600 bg-amber-50/50 border border-amber-200/50 rounded-lg p-2.5">
              <span className="font-bold text-amber-900 block text-[9.5px] uppercase">
                Order Notes &amp; Special Remarks:
              </span>
              <p className="pt-0.5">{order.notes || order.remarks || order.specialInstructions}</p>
            </div>
          )}

          {/* Payment Mode & Settlement Summary */}
          <div className="bg-slate-50 border border-slate-200/90 rounded-lg p-2.5 text-[10.5px] space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Status:</span>
              <strong className={paymentStatus === 'Paid' ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                {paymentStatus}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Mode:</span>
              <strong className="text-slate-800 uppercase">{paymentMode}</strong>
            </div>
            {hasSplitPayment && (
              <div className="flex justify-between font-mono text-[10px] pt-0.5 border-t border-slate-200 text-slate-600">
                <span>Cash: ₹{splitCash.toFixed(2)}</span>
                <span>UPI: ₹{splitUpi.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Detailed Price Calculations */}
        <div className="space-y-1 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal:</span>
            <span className="font-mono font-semibold">
              ₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          {discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Discount:</span>
              <span className="font-mono">
                -₹{discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}

          {boxCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Box / Sweet Box Charges:</span>
              <span className="font-mono">+₹{boxCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {packingCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Packing Charges:</span>
              <span className="font-mono">+₹{packingCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {stickerCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Custom Sticker Charges:</span>
              <span className="font-mono">+₹{stickerCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {shrinkCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Shrink Wrap Charges:</span>
              <span className="font-mono">+₹{shrinkCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {packetCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Packet / Pouch Charges:</span>
              <span className="font-mono">+₹{packetCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {transportCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Transport / Delivery:</span>
              <span className="font-mono">+₹{transportCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {additionalCharges > 0 && (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>Additional Charges:</span>
              <span className="font-mono">+₹{additionalCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {cgstAmount > 0 ? (
            <div className="flex justify-between text-slate-600 text-[11px] pt-0.5 border-t border-slate-100">
              <span>CGST ({cgstPercent}%):</span>
              <span className="font-mono font-semibold">
                +₹{cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          ) : null}

          {sgstAmount > 0 ? (
            <div className="flex justify-between text-slate-600 text-[11px]">
              <span>SGST ({sgstPercent}%):</span>
              <span className="font-mono font-semibold">
                +₹{sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          ) : null}

          {/* Grand Total */}
          <div className="flex justify-between items-center text-sm font-black border-t-2 border-slate-900 pt-2 text-slate-900">
            <span>GRAND TOTAL:</span>
            <span className="font-mono text-base text-[#02626D] font-extrabold">
              ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          {/* Payments & Balance */}
          <div className="flex justify-between text-xs font-semibold text-emerald-800 pt-0.5">
            <span>Total Received / Advance:</span>
            <span className="font-mono">
              ₹{receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between text-xs font-black text-rose-700">
            <span>Balance Due:</span>
            <span className="font-mono">
              ₹{balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* ── Installment Payment History Table (when installments are recorded) ── */}
      {paymentInstallments.length > 0 && (
        <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 no-break" style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
              Payment Installments &amp; Advance Receipts ({paymentInstallments.length})
            </span>
            <span className="text-[10px] font-mono font-bold text-emerald-800">
              Total Recorded: ₹{receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[9.5px] border-collapse">
              <thead>
                <tr className="text-slate-500 font-semibold border-b border-slate-200">
                  <th className="py-1 pr-2 w-8">#</th>
                  <th className="py-1 px-2">Payment Mode</th>
                  <th className="py-1 px-2">Date / Time</th>
                  <th className="py-1 px-2">Note / Reference</th>
                  <th className="py-1 pl-2 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentInstallments.map((p: any, pIdx: number) => (
                  <tr key={p.id || pIdx}>
                    <td className="py-1 pr-2 font-mono text-slate-400">#{pIdx + 1}</td>
                    <td className="py-1 px-2 font-bold text-slate-800 uppercase">{p.mode || 'Cash'}</td>
                    <td className="py-1 px-2 text-slate-600 font-mono">
                      {p.paidAt ? formatDate(p.paidAt) : '—'}
                    </td>
                    <td className="py-1 px-2 text-slate-500 italic">{p.note || '—'}</td>
                    <td className="py-1 pl-2 text-right font-mono font-bold text-emerald-800">
                      ₹{Number(p.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Footer: Terms & Conditions & Signatory ── */}
      <div
        className={`mt-8 pt-5 border-t border-slate-200 ${
          businessSettings.signatureUrl ? 'grid grid-cols-2 gap-8 items-end' : 'block'
        } no-break`}
        style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}
      >
        <div className="space-y-0.5 text-[9.5px] text-slate-500 leading-normal">
          <p className="font-bold text-slate-700 uppercase">Terms &amp; Conditions:</p>
          <p>1. Goods once sold will not be returned or exchanged.</p>
          <p>2. Keep sweets in cool and dry place / refrigeration as applicable.</p>
          <p>3. All disputes are subject to local jurisdiction.</p>
          <p className="italic text-slate-400 pt-0.5">
            {businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!'}
          </p>
        </div>

        {businessSettings.signatureUrl ? (
          <div className="text-right space-y-1.5">
            <p className="text-xs font-bold text-slate-800">
              For {businessSettings.businessName || 'PATTABIRAM SWEETS'}
            </p>
            <div className="flex flex-col items-end">
              <div className="h-12 flex items-end justify-end pb-0.5">
                <img
                  src={businessSettings.signatureUrl}
                  alt="Authorized Signature"
                  className="max-h-11 max-w-[150px] object-contain"
                  crossOrigin="anonymous"
                />
              </div>
              <span className="text-[10px] font-semibold text-slate-500 border-t border-slate-400 pt-0.5 px-3 inline-block">
                Authorized Signatory
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
});

export default A4InvoiceDocument;
