'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Printer,
  Search,
  Calendar,
  Filter,
  Eye,
  Download,
  CreditCard,
  Banknote,
  QrCode,
  TrendingUp,
  Receipt,
  FileText,
  X,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where, orderBy } from 'firebase/firestore';
import CustomDatePicker from '@/components/CustomDatePicker';
import { usePrinter } from '@/context/PrinterContext';
import { useBusinessSettings, formatStoreAddress, formatStorePhone, calculateTax } from '@/lib/businessSettings';

export interface WalkInOrder {
  id: string;
  orderId: string;
  customerName: string;
  customerMobile: string;
  items: Array<{
    itemId: string;
    name: string;
    unit: string;
    price: number;
    quantity: number;
    amount: number;
  }>;
  totalAmount: number;
  subtotal: number;
  tax: number;
  taxableAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  cgstPercent?: number;
  sgstPercent?: number;
  taxType?: 'inclusive' | 'exclusive';
  discount: number;
  paymentMode: 'Cash' | 'UPI' | 'Card';
  orderType: string;
  status: string;
  createdAt?: any;
}

export default function WalkInSalesClient() {
  const [sales, setSales] = useState<WalkInOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaymentFilter, setSelectedPaymentFilter] = useState<'All' | 'Cash' | 'UPI' | 'Card'>('All');
  const [selectedDate, setSelectedDate] = useState<string>('All');
  const [activeOrderModal, setActiveOrderModal] = useState<WalkInOrder | null>(null);

  // Business settings for receipt printing & modal
  const { settings: businessSettings } = useBusinessSettings();

  // Load POS orders from Firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        const docs: WalkInOrder[] = snapshot.docs
          .map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as WalkInOrder[];
        
        // Filter walk-in POS sales
        const walkInOnly = docs.filter((o) => o.orderType === 'Walk-in POS' || o.orderId?.startsWith('POS-'));
        setSales(walkInOnly);
        setLoading(false);
      },
      (error) => {
        console.error('Error fetching walk-in sales:', error);
        // Fallback sample data if empty
        setSales([
          {
            id: 'ws-1',
            orderId: 'POS-892101',
            customerName: 'Ramesh Singh',
            customerMobile: '+91 98765 43210',
            items: [
              { itemId: '1', name: 'Moti Choor Ladoo', unit: 'KG', price: 540, quantity: 1.5, amount: 810 },
              { itemId: '4', name: 'Special Mixture', unit: 'KG', price: 320, quantity: 0.5, amount: 160 },
            ],
            subtotal: 970,
            tax: 48,
            discount: 0,
            totalAmount: 1018,
            paymentMode: 'UPI',
            orderType: 'Walk-in POS',
            status: 'Delivered',
          },
          {
            id: 'ws-2',
            orderId: 'POS-892102',
            customerName: 'Priya Sharma',
            customerMobile: '+91 98401 12345',
            items: [
              { itemId: '2', name: 'Kaju Katli Premium', unit: 'KG', price: 960, quantity: 0.5, amount: 480 },
              { itemId: '6', name: 'Ghee Mysore Pak Box', unit: 'Piece', price: 180, quantity: 2, amount: 360 },
            ],
            subtotal: 840,
            tax: 42,
            discount: 0,
            totalAmount: 882,
            paymentMode: 'Cash',
            orderType: 'Walk-in POS',
            status: 'Delivered',
          },
          {
            id: 'ws-3',
            orderId: 'POS-892103',
            customerName: 'Walk-in Customer',
            customerMobile: '-',
            items: [
              { itemId: '3', name: 'Gulab Jamun', unit: 'KG', price: 420, quantity: 1, amount: 420 },
            ],
            subtotal: 420,
            tax: 21,
            discount: 0,
            totalAmount: 441,
            paymentMode: 'Card',
            orderType: 'Walk-in POS',
            status: 'Delivered',
          },
        ]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Filtered Sales List
  const filteredSales = useMemo(() => {
    return sales.filter((sale) => {
      const matchQuery =
        sale.orderId?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        sale.customerName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        sale.customerMobile?.includes(searchQuery);
      const matchPayment = selectedPaymentFilter === 'All' || sale.paymentMode === selectedPaymentFilter;
      let matchDate = true;
      if (selectedDate !== 'All' && sale.createdAt) {
        try {
          const saleDate = sale.createdAt.toDate
            ? sale.createdAt.toDate().toISOString().split('T')[0]
            : new Date(sale.createdAt).toISOString().split('T')[0];
          matchDate = saleDate === selectedDate;
        } catch (e) {
          matchDate = true;
        }
      }
      return matchQuery && matchPayment && matchDate;
    });
  }, [sales, searchQuery, selectedPaymentFilter, selectedDate]);

  // Financial KPI calculations
  const totalRevenue = useMemo(() => {
    return filteredSales.reduce((acc, s) => acc + (s.totalAmount || 0), 0);
  }, [filteredSales]);

  const cashRevenue = useMemo(() => {
    return filteredSales
      .filter((s) => s.paymentMode?.toLowerCase() === 'cash')
      .reduce((acc, s) => acc + (s.totalAmount || 0), 0);
  }, [filteredSales]);

  const upiRevenue = useMemo(() => {
    return filteredSales
      .filter((s) => s.paymentMode?.toLowerCase() === 'upi')
      .reduce((acc, s) => acc + (s.totalAmount || 0), 0);
  }, [filteredSales]);

  const cardRevenue = useMemo(() => {
    return filteredSales
      .filter((s) => s.paymentMode?.toLowerCase() === 'card')
      .reduce((acc, s) => acc + (s.totalAmount || 0), 0);
  }, [filteredSales]);

  const avgBillValue = useMemo(() => {
    return filteredSales.length > 0 ? Math.round(totalRevenue / filteredSales.length) : 0;
  }, [totalRevenue, filteredSales]);

  const { isConnected: isPrinterConnected, printerType, printReceipt, printWindow } = usePrinter();

  const printSaleReceipt = async (targetSale: WalkInOrder) => {
    if (!targetSale) return;
    if (isPrinterConnected && (printerType === 'USB' || printerType === 'Bluetooth')) {
      await printReceipt({
        storeName: businessSettings.businessName,
        storeTagline: businessSettings.tagline,
        storeAddress: formatStoreAddress(businessSettings),
        storePhone: formatStorePhone(businessSettings),
        storeEmail: businessSettings.email,
        storeGst: businessSettings.gstNumber,
        storeFssai: businessSettings.fssaiNumber,
        billNo: targetSale.orderId || targetSale.id,
        customerName: targetSale.customerName || 'Walk-in Customer',
        customerPhone: targetSale.customerMobile || '-',
        customerEmail: (targetSale as any).customerEmail || undefined,
        customerAddress: (targetSale as any).customerAddress || (targetSale as any).deliveryAddress || undefined,
        cashierName: (targetSale as any).cashierName || (targetSale as any).createdBy || undefined,
        paymentMode: targetSale.paymentMode,
        paymentStatus: (targetSale as any).paymentStatus || 'Paid',
        orderType: targetSale.orderType || 'Walk-in POS',
        receivedAmount: (targetSale as any).receivedAmount !== undefined ? (targetSale as any).receivedAmount : targetSale.totalAmount,
        creditAmount: (targetSale as any).creditAmount || undefined,
        slot: (targetSale as any).slot || undefined,
        deliveryDate: (targetSale as any).deliveryDate || (targetSale as any).expectedDeliveryDate || undefined,
        deliveryAddress: (targetSale as any).deliveryAddress || undefined,
        remarks: (targetSale as any).remarks || (targetSale as any).notes || undefined,
        items: (targetSale.items || []).map((it: any) => {
          const qty = parseFloat(it.quantity || it.qty || 1) || 1;
          let price = parseFloat(it.price || it.rate || it.itemPrice || it.unitPrice || 0) || 0;
          let total = parseFloat(it.amount || it.total || it.subTotal || it.itemTotal || 0) || 0;
          if (!total && price > 0) total = price * qty;
          if (!price && total > 0 && qty > 0) price = total / qty;
          return {
            name: it.name || it.itemName || it.item || 'Item',
            variationLabel:
              it.variationLabel ||
              (Array.isArray(it.selectedVariations)
                ? it.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
                : ''),
            qty: qty,
            unit: it.unit || 'kg',
            price: price,
            total: total || (price * qty),
          };
        }),
        subtotal: targetSale.subtotal || targetSale.totalAmount,
        discount: targetSale.discount || 0,
        tax: targetSale.tax || 0,
        taxableAmount: targetSale.taxableAmount,
        cgstAmount: targetSale.cgstAmount,
        sgstAmount: targetSale.sgstAmount,
        cgstPercent: targetSale.cgstPercent,
        sgstPercent: targetSale.sgstPercent,
        taxType: targetSale.taxType,
        grandTotal: targetSale.totalAmount,
        footerNote: businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!',
      });
    } else {
      setActiveOrderModal(targetSale);
      setTimeout(printWindow, 150);
    }
  };

  const triggerPrintReceipt = async () => {
    if (activeOrderModal) {
      await printSaleReceipt(activeOrderModal);
    } else {
      printWindow();
    }
  };

  return (
    <div className="w-full flex flex-col gap-4 text-slate-800 font-sans pb-12">
      {/* ── Page Header Title Bar ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <Printer size={22} className="text-slate-800 stroke-[1.75]" />
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Walk-In Sales &amp; Bills</h1>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/pos"
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Receipt size={14} />
            <span>Open POS Counter</span>
          </Link>
        </div>
      </div>

      {/* ── Analytics KPI Summary Banner Cards (4 Cards) ───────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
        {/* Card 1: Total Revenue */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Sales Revenue</p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="mt-2">
            <h3 className="text-xl font-bold text-slate-900 font-mono">₹{totalRevenue.toLocaleString('en-IN')}</h3>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">{filteredSales.length} Total Bills Settled</p>
          </div>
        </div>

        {/* Card 2: UPI Revenue */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">UPI / QR Payments</p>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <QrCode size={16} />
            </div>
          </div>
          <div className="mt-2">
            <h3 className="text-xl font-bold text-slate-900 font-mono">₹{upiRevenue.toLocaleString('en-IN')}</h3>
            <p className="text-[11px] text-purple-700 font-medium mt-0.5">
              {totalRevenue > 0 ? Math.round((upiRevenue / totalRevenue) * 100) : 0}% of Total Volume
            </p>
          </div>
        </div>

        {/* Card 3: Cash Revenue */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Cash Counter Sales</p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Banknote size={16} />
            </div>
          </div>
          <div className="mt-2">
            <h3 className="text-xl font-bold text-slate-900 font-mono">₹{cashRevenue.toLocaleString('en-IN')}</h3>
            <p className="text-[11px] text-emerald-800 font-medium mt-0.5">
              {totalRevenue > 0 ? Math.round((cashRevenue / totalRevenue) * 100) : 0}% of Total Volume
            </p>
          </div>
        </div>

        {/* Card 4: Average Bill Value */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Avg Bill Value</p>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Receipt size={16} />
            </div>
          </div>
          <div className="mt-2">
            <h3 className="text-xl font-bold text-slate-900 font-mono">₹{avgBillValue.toLocaleString('en-IN')}</h3>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">Card Sales: ₹{cardRevenue.toLocaleString('en-IN')}</p>
          </div>
        </div>
      </div>

      {/* ── Search & Filter Controls Toolbar ───────────────────────────────────── */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Bill #, customer or mobile..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-500 transition-all"
          />
        </div>

        {/* Payment Filter Pills */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-xs text-slate-500 font-semibold">Payment Mode:</span>
          <div className="flex bg-[#f1f2f4] p-0.5 rounded-lg border border-slate-200">
            {(['All', 'UPI', 'Cash', 'Card'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setSelectedPaymentFilter(mode)}
                className={`h-7 px-3 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  selectedPaymentFilter === mode
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Walk-In Sales History Data Table ────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-slate-500" />
            Loading Walk-In Sales History...
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No walk-in sales found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-[#f7f7f8] border-b border-slate-200">
                  <th className="py-3 px-4">Bill No</th>
                  <th className="py-3 px-4">Customer Info</th>
                  <th className="py-3 px-4">Item Count</th>
                  <th className="py-3 px-4">Payment Method</th>
                  <th className="py-3 px-4">Total Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-slate-900">{sale.orderId}</span>
                    </td>

                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{sale.customerName || 'Walk-in Customer'}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{sale.customerMobile || '-'}</p>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {sale.items?.length || 0} Items
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          sale.paymentMode === 'UPI'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : sale.paymentMode === 'Cash'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {sale.paymentMode}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      ₹{sale.totalAmount}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setActiveOrderModal(sale)}
                          className="h-7 px-2.5 text-xs font-semibold rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 shadow-2xs transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <Eye size={13} /> View
                        </button>
                        <button
                          onClick={() => printSaleReceipt(sale)}
                          className="h-7 px-2.5 text-xs font-semibold rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 shadow-2xs transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <Printer size={13} /> Print
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── MODAL: Order Detail & Thermal Receipt View ────────────────────────────── */}
      {activeOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            {/* Thermal Receipt Content */}
            <div id="receipt-print-area" className="p-4 bg-white font-mono text-slate-900 text-xs space-y-2 border border-slate-200 rounded-lg">
              {/* 1. Company Details (All Center Aligned) */}
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wide truncate">{businessSettings.businessName || 'Pattabiram Sweets'}</h2>
                {businessSettings.tagline && <p className="text-[10px] text-slate-500 italic">{businessSettings.tagline}</p>}
                <p className="text-[10px] text-slate-500">{formatStoreAddress(businessSettings)}</p>
                <p className="text-[10px] text-slate-500">Ph: {formatStorePhone(businessSettings)}</p>
                {businessSettings.gstNumber && <p className="text-[10px] font-semibold text-slate-700">GSTIN: {businessSettings.gstNumber}</p>}
                {businessSettings.fssaiNumber && <p className="text-[9px] text-slate-500">FSSAI: {businessSettings.fssaiNumber}</p>}
                <div className="mt-1 pt-1 border-t border-dashed border-slate-300 text-[10px] text-slate-600">
                  Bill No: {activeOrderModal.orderId} &bull; {new Date().toLocaleDateString('en-IN')}
                </div>
              </div>

              {/* 1.5. Customer Details */}
              {(activeOrderModal.customerName || (activeOrderModal.customerMobile && activeOrderModal.customerMobile !== '-') || (activeOrderModal as any).customerAddress || (activeOrderModal as any).deliveryAddress || (activeOrderModal as any).customerEmail) && (
                <div className="text-[10px] text-slate-700 pb-1.5 border-b border-dashed border-slate-300 space-y-0.5">
                  {activeOrderModal.customerName && (
                    <p><span className="font-bold">Customer:</span> {activeOrderModal.customerName}</p>
                  )}
                  {activeOrderModal.customerMobile && activeOrderModal.customerMobile !== '-' && (
                    <p><span className="font-bold">Phone:</span> {activeOrderModal.customerMobile}</p>
                  )}
                  {(activeOrderModal as any).customerEmail && (
                    <p><span className="font-bold">Email:</span> {(activeOrderModal as any).customerEmail}</p>
                  )}
                  {((activeOrderModal as any).customerAddress || (activeOrderModal as any).deliveryAddress) && (
                    <p><span className="font-bold">Address:</span> {(activeOrderModal as any).customerAddress || (activeOrderModal as any).deliveryAddress}</p>
                  )}
                </div>
              )}

              {/* 2. Selected Items */}
              <div className="divide-y divide-slate-100 text-[10px] py-1 border-b border-dashed border-slate-300">
                <div className="flex justify-between font-bold pb-1 text-slate-600">
                  <span className="w-1/2">Item</span>
                  <span className="w-1/4 text-center">Qty</span>
                  <span className="w-1/4 text-right">Total</span>
                </div>
                {activeOrderModal.items?.map((item: any, idx) => {
                  const varLabel =
                    item.variationLabel ||
                    (Array.isArray(item.selectedVariations)
                      ? item.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
                      : '');
                  return (
                    <div key={idx} className="py-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {item.name}
                          {varLabel ? <span className="text-slate-600 font-normal"> ({varLabel})</span> : null}
                        </span>
                        <span className="font-bold shrink-0">₹{item.amount}</span>
                      </div>
                      <div className="text-[9px] text-slate-500">
                        {item.quantity} {item.unit} x ₹{item.price ? Number(item.price).toFixed(2).replace(/\.00$/, '') : '0'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 3. Sub Total, Discount, Grand Total, Received Amount, Payment Status */}
              {(() => {
                const totalAmt = parseFloat(String(activeOrderModal.totalAmount || 0));
                const subtotalVal = activeOrderModal.taxableAmount ?? (activeOrderModal.subtotal || totalAmt);
                const discountVal = parseFloat(String(activeOrderModal.discount || 0));

                return (
                  <div className="py-1.5 text-[11px] font-bold space-y-1 border-b border-dashed border-slate-300">
                    <div className="flex justify-between font-normal text-slate-700">
                      <span>Sub Total:</span>
                      <span>₹{Number(subtotalVal).toFixed(2)}</span>
                    </div>
                    {discountVal > 0 && (
                      <div className="flex justify-between text-emerald-700 font-normal">
                        <span>Discount:</span>
                        <span>-₹{discountVal.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs border-t border-slate-200 pt-1 text-slate-900 font-black">
                      <span>GRAND TOTAL:</span>
                      <span>₹{totalAmt.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-800">
                      <span>Received Amount:</span>
                      <span>₹{totalAmt.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700 font-semibold text-[10px]">
                      <span>Payment Status:</span>
                      <span>Paid{activeOrderModal.paymentMode ? ` (${activeOrderModal.paymentMode})` : ''}</span>
                    </div>
                  </div>
                );
              })()}

              {/* 4. Tax Breakdown: Inclusive of all taxes CGST & SGST, and Total Tax in Grand Total */}
              {(() => {
                const totalAmt = parseFloat(String(activeOrderModal.totalAmount || 0));
                const cgstPct = activeOrderModal.cgstPercent ?? 2.5;
                const sgstPct = activeOrderModal.sgstPercent ?? 2.5;
                let cgstVal = activeOrderModal.cgstAmount ?? 0;
                let sgstVal = activeOrderModal.sgstAmount ?? 0;
                let totalTax = (activeOrderModal.tax && activeOrderModal.tax > 0) ? activeOrderModal.tax : (cgstVal + sgstVal);

                if (cgstVal === 0 && sgstVal === 0 && totalTax > 0) {
                  cgstVal = totalTax / 2;
                  sgstVal = totalTax / 2;
                }
                if (totalTax === 0 && totalAmt > 0) {
                  const base = totalAmt / (1 + (cgstPct + sgstPct) / 100);
                  totalTax = totalAmt - base;
                  cgstVal = totalTax / 2;
                  sgstVal = totalTax / 2;
                }

                return (
                  <div className="pt-1 space-y-0.5 text-center">
                    <p className="text-[10px] font-bold text-slate-600 uppercase">Inclusive of all taxes</p>
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>CGST ({cgstPct}%):</span>
                      <span className="font-bold">₹{cgstVal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>SGST ({sgstPct}%):</span>
                      <span className="font-bold">₹{sgstVal.toFixed(2)}</span>
                    </div>
                    <p className="text-[10px] font-bold text-slate-800 pt-1 border-t border-dashed border-slate-200">
                      Total Tax in Grand Total: ₹{totalTax.toFixed(2)}
                    </p>
                  </div>
                );
              })()}

              <div className="text-center text-[9px] text-slate-500 pt-2 border-t border-slate-200">
                <p>{businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets!'}</p>
                <p>Visit Again!</p>
              </div>
            </div>

            {/* Receipt Modal Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => setActiveOrderModal(null)}
                className="h-8 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Close
              </button>

              <button
                onClick={() => activeOrderModal && printSaleReceipt(activeOrderModal)}
                className="h-8 text-xs font-semibold rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Printer size={14} /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
