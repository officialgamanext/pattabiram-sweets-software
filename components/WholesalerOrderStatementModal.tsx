'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Calendar, Package, Building2, User } from 'lucide-react';
import {
  BusinessSettings,
  formatStoreAddress,
  formatStorePhone,
} from '@/lib/businessSettings';
import type {
  WholesalerItem,
  WholesalerOrderRecord,
} from '@/components/WholesalerDetailClient';

interface WholesalerOrderStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  wholesaler: WholesalerItem;
  orders: WholesalerOrderRecord[];
  fromDate: string;
  toDate: string;
  periodLabel: string;
  businessSettings: BusinessSettings;
  getOrderDateKey: (ord: WholesalerOrderRecord) => string;
}

const formatFriendlyDate = (dateStr?: string): string => {
  if (!dateStr || dateStr === 'All') return 'All Dates';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (match) {
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return dt.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return dateStr;
};

const formatCurrency = (val: number): string =>
  val.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export default function WholesalerOrderStatementModal({
  isOpen,
  onClose,
  wholesaler,
  orders,
  fromDate,
  toDate,
  periodLabel,
  businessSettings,
  getOrderDateKey,
}: WholesalerOrderStatementModalProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    document.body.classList.add('a4-modal-open');
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('a4-modal-open');
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const summary = useMemo(() => {
    let totalItemsCount = 0;
    let totalBilled = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let paidOrdersCount = 0;
    let pendingOrdersCount = 0;

    orders.forEach((ord) => {
      const itemsCount = Array.isArray(ord.items) ? ord.items.length : 0;
      const tot = Number(ord.totalAmount) || 0;
      const rec = Number(ord.receivedAmount) || 0;
      const due = Math.max(0, Math.round((tot - rec) * 100) / 100);
      totalItemsCount += itemsCount;
      totalBilled += tot;
      totalPaid += rec;
      totalPending += due;
      if (due <= 0.01) {
        paidOrdersCount += 1;
      } else {
        pendingOrdersCount += 1;
      }
    });

    return {
      totalOrders: orders.length,
      totalItemsCount,
      totalBilled: Math.round(totalBilled * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      totalPending: Math.round(totalPending * 100) / 100,
      paidOrdersCount,
      pendingOrdersCount,
    };
  }, [orders]);

  if (!isOpen || !mounted) return null;

  const generatedAtStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const handlePrint = () => {
    document.body.classList.add('a4-modal-open');
    window.print();
  };

  return createPortal(
    <div
      id="a4-modal-portal"
      ref={scrollContainerRef}
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex flex-col items-center p-3 sm:p-6 overflow-y-auto print:p-0 print:m-0 print:bg-white print:static print:inset-auto print:overflow-visible"
    >
      {/* Top Action Bar (hidden when printing) */}
      <div className="w-full max-w-[800px] flex flex-wrap items-center justify-between gap-3 mb-3 py-1 print:hidden shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white bg-slate-800/90 px-3 py-1.5 rounded-lg border border-slate-700/60 shadow-xs">
            A4 Order Statement Preview
          </span>
          <span className="text-[11px] text-slate-200 font-mono">
            {wholesaler.name} ({orders.length} Orders)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-all active:scale-95"
          >
            <Printer size={15} />
            <span>Print A4 Statement</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-white/90 hover:bg-white text-slate-700 rounded-xl cursor-pointer shadow-md transition-colors"
            title="Close Preview (Esc)"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* A4 Printable Sheet */}
      <div
        id="a4-invoice-printable"
        className="w-full max-w-[800px] bg-white rounded-xl shadow-2xl border border-slate-200 p-7 sm:p-9 mb-8 print:mb-0 print:p-0 print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none text-slate-800 font-sans text-xs space-y-5"
        style={{ boxSizing: 'border-box' }}
      >
        {/* Header: Business Branding + Statement Title */}
        <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 no-break">
          <div className="space-y-1 max-w-[460px]">
            <h1 className="text-xl font-black uppercase tracking-tight text-slate-900">
              {businessSettings.businessName || 'Pattabiram Sweets'}
            </h1>
            {businessSettings.tagline && (
              <p className="text-[11px] text-slate-500 italic">{businessSettings.tagline}</p>
            )}
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {formatStoreAddress(businessSettings)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-600 pt-0.5">
              <span>Ph: <strong className="text-slate-800">{formatStorePhone(businessSettings)}</strong></span>
              {businessSettings.gstNumber && (
                <span>GSTIN: <strong className="font-mono text-slate-900">{businessSettings.gstNumber}</strong></span>
              )}
              {businessSettings.fssaiNumber && (
                <span>FSSAI: <strong className="font-mono text-slate-800">{businessSettings.fssaiNumber}</strong></span>
              )}
            </div>
          </div>

          <div className="sm:text-right space-y-1.5 shrink-0">
            <span className="inline-block px-3 py-1 rounded-md bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest">
              Wholesaler Order Statement
            </span>
            <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
              <p>
                Period: <strong className="text-slate-900">{periodLabel}</strong>
              </p>
              <p>
                From: <strong className="font-mono text-slate-900">{formatFriendlyDate(fromDate)}</strong>
                {' '}•{' '}
                To: <strong className="font-mono text-slate-900">{formatFriendlyDate(toDate)}</strong>
              </p>
              <p className="text-[10px] text-slate-400">Generated: {generatedAtStr}</p>
            </div>
          </div>
        </div>

        {/* From & To Details Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 no-break">
          {/* FROM: Business / Supplier Details + Statement Period */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 border-b border-slate-200 pb-1.5">
              <Building2 size={13} className="text-[#02626D]" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                From (Supplier &amp; Date Period)
              </span>
            </div>
            <p className="text-xs font-black text-slate-900">
              {businessSettings.businessName || 'Pattabiram Sweets'}
            </p>
            <p className="text-[11px] text-slate-600 leading-snug">
              {formatStoreAddress(businessSettings)}
            </p>
            <p className="text-[10.5px] text-slate-600">
              Contact: <strong className="font-mono text-slate-800">{formatStorePhone(businessSettings)}</strong>
            </p>
            <div className="pt-1.5 mt-1 border-t border-slate-200/80 flex items-center gap-2 text-[10.5px] text-slate-700">
              <Calendar size={12} className="text-[#02626D] shrink-0" />
              <span>
                From <strong>{formatFriendlyDate(fromDate)}</strong> to{' '}
                <strong>{formatFriendlyDate(toDate)}</strong>
              </span>
            </div>
          </div>

          {/* TO: Wholesaler Details */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <div className="flex items-center gap-1.5">
                <User size={13} className="text-[#02626D]" />
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  To (Wholesaler Details)
                </span>
              </div>
              {wholesaler.code && (
                <span className="text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 rounded">
                  {wholesaler.code}
                </span>
              )}
            </div>
            <p className="text-xs font-black text-slate-900">
              {wholesaler.name}
              {wholesaler.businessName && wholesaler.businessName !== wholesaler.name
                ? ` — ${wholesaler.businessName}`
                : ''}
            </p>
            {wholesaler.address && (
              <p className="text-[11px] text-slate-600 leading-snug">
                {wholesaler.address}
                {wholesaler.city && !wholesaler.address.toLowerCase().includes(wholesaler.city.toLowerCase())
                  ? `, ${wholesaler.city}`
                  : ''}
              </p>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-slate-600">
              {(wholesaler.personalMobile || wholesaler.businessMobile) && (
                <span>
                  Ph:{' '}
                  <strong className="font-mono text-slate-800">
                    {[wholesaler.personalMobile, wholesaler.businessMobile].filter(Boolean).join(' / ')}
                  </strong>
                </span>
              )}
              {wholesaler.gstin && (
                <span>
                  GSTIN: <strong className="font-mono text-slate-900">{wholesaler.gstin}</strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 no-break">
          <div className="rounded-lg border border-slate-200 p-2.5 bg-white">
            <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Orders</span>
            <span className="text-sm font-black text-slate-900 font-mono">{summary.totalOrders}</span>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 bg-white">
            <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Total Items</span>
            <span className="text-sm font-black text-slate-900 font-mono">{summary.totalItemsCount}</span>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 bg-white">
            <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Billed Total</span>
            <span className="text-sm font-black text-slate-900 font-mono">₹{formatCurrency(summary.totalBilled)}</span>
          </div>
          <div className="rounded-lg border border-emerald-200 p-2.5 bg-emerald-50/40">
            <span className="text-[9.5px] font-bold uppercase text-emerald-700 block">Total Paid</span>
            <span className="text-sm font-black text-emerald-700 font-mono">₹{formatCurrency(summary.totalPaid)}</span>
          </div>
          <div className="rounded-lg border border-rose-200 p-2.5 bg-rose-50/50 col-span-2 sm:col-span-1">
            <span className="text-[9.5px] font-bold uppercase text-rose-700 block">Total Pending</span>
            <span className="text-sm font-black text-rose-700 font-mono">₹{formatCurrency(summary.totalPending)}</span>
          </div>
        </div>

        {/* Orders List Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-2.5 text-center w-9">#</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Order ID</th>
                <th className="py-2.5 px-3 text-center">No. of Items</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-right">Order Total</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
                <th className="py-2.5 px-3 text-right">Pending Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    <Package size={24} className="mx-auto mb-1 text-slate-300" />
                    <p className="font-semibold text-slate-600">No orders in selected range</p>
                  </td>
                </tr>
              ) : (
                orders.map((ord, idx) => {
                  const tot = Number(ord.totalAmount) || 0;
                  const rec = Number(ord.receivedAmount) || 0;
                  const due = Math.max(0, Math.round((tot - rec) * 100) / 100);
                  const isPaid = due <= 0.01;
                  const isPartial = !isPaid && rec > 0;
                  const itemCount = Array.isArray(ord.items) ? ord.items.length : 0;
                  const dateVal = ord.orderDate || getOrderDateKey(ord) || '—';

                  return (
                    <tr
                      key={ord.id || idx}
                      className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}
                    >
                      <td className="py-2.5 px-2.5 text-center font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {formatFriendlyDate(dateVal)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                        {ord.orderId || ord.id}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-slate-700">
                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isPaid ? (
                          <span className="inline-block text-[9.5px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase tracking-wide">
                            Paid
                          </span>
                        ) : isPartial ? (
                          <span className="inline-block text-[9.5px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wide">
                            Pending (Partial)
                          </span>
                        ) : (
                          <span className="inline-block text-[9.5px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 uppercase tracking-wide">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        ₹{formatCurrency(tot)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                        ₹{formatCurrency(rec)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black">
                        {due > 0.01 ? (
                          <span className="text-rose-700">₹{formatCurrency(due)}</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">₹0</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {orders.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-900 font-bold text-slate-900">
                  <td colSpan={3} className="py-2.5 px-3 text-right uppercase text-[10px] tracking-wider">
                    Total ({summary.totalOrders} Orders)
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    {summary.totalItemsCount} items
                  </td>
                  <td className="py-2.5 px-3 text-center text-[10px] text-slate-600">
                    {summary.paidOrdersCount} Paid / {summary.pendingOrdersCount} Pending
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black">
                    ₹{formatCurrency(summary.totalBilled)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                    ₹{formatCurrency(summary.totalPaid)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black text-rose-700">
                    ₹{formatCurrency(summary.totalPending)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-200 flex items-end justify-between text-[10.5px] text-slate-500 no-break">
          <div>
            <p className="font-semibold text-slate-700">
              {businessSettings.footerNote || 'Thank you for your continued business partnership!'}
            </p>
            <p className="text-[9.5px] text-slate-400 mt-0.5">
              This is a computer-generated order statement covering inclusive dates {formatFriendlyDate(fromDate)} to {formatFriendlyDate(toDate)}.
            </p>
          </div>
          <div className="text-right">
            <div className="w-40 border-b border-slate-400 mb-1" />
            <p className="font-bold text-slate-700 text-[10px] uppercase tracking-wider">
              Authorised Signatory
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
