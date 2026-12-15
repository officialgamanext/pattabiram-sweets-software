'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Search,
  Download,
  Eye,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Loader2,
  Filter,
  AlertTriangle,
  ShoppingBag,
  Calendar,
  MoreVertical,
  Clock,
  CheckCircle2,
  PackageCheck,
  Truck,
  IndianRupee,
  UserCheck,
  Tag,
  Check,
  Building2,
  UserPlus,
  Printer,
  FileText,
  BarChart3,
  PieChart,
  Layers,
  Boxes,
  Package,
  Gift,
  Star,
  Minus,
  Sun,
  Moon,
  ArrowUp,
  ArrowDown,
  ArrowRight,
} from 'lucide-react';
import CustomSelect, { CustomSelectOption } from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import { useAllowedTuesdays } from '@/lib/tuesdayOverrides';
import Pagination from '@/components/Pagination';
import { compressImageTo60KB, uploadToImageKit } from '@/lib/imageCompressor';
import { usePrinter } from '@/context/PrinterContext';
import { useBusinessSettings, formatStoreAddress, formatStorePhone } from '@/lib/businessSettings';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/context/ToastContext';
import { OrderActionOtpModal } from '@/components/OrderActionOtpModal';
import A4InvoiceModal from '@/components/A4InvoiceModal';
import { db } from '@/lib/firebase';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
} from 'firebase/firestore';

export type SlotTime =
  | '9:00 AM - 12:00 PM'
  | '12:00 PM - 3:00 PM'
  | '3:00 PM - 6:00 PM'
  | '6:00 PM - 9:00 PM';

export type OrderStatus =
  | 'Order Created'
  | 'Moved to Manufacturing'
  | 'Manufacturing Started'
  | 'Manufacturing Completed'
  | 'Moved to Packing'
  | 'Packing Started'
  | 'Packing Completed'
  | 'Moved to Store'
  | 'Received at Store'
  | 'Awaiting for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected'
  | 'Confirmed'
  | 'Processing'
  | 'Pending';

export type PaymentStatus = 'Paid' | 'Partial' | 'Pending' | 'Completed';

export interface OrderItemLine {
  lineId?: string;
  itemId: string;
  itemCode?: string;
  itemName: string;
  category?: string;
  unit?: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  hasPacket?: boolean;
  packetCharge?: number;
  manufacturingDescription?: string;
  packingDescription?: string;
  needsManufacturing?: boolean;
  mfgStatus?: 'Pending' | 'Manufacturing Started' | 'Moved to Packing' | 'Not Required' | 'Skipped';
  pckStatus?: 'Pending' | 'Packing Started' | 'Moved to Store';
  isFestivalBox?: boolean;
  festivalBoxName?: string;
  festivalBoxDetails?: any;
  selectedVariations?: Array<{ variationName: string; value: string }>;
  variationLabel?: string;
  isCustomised?: boolean;
  itemCustomisation?: {
    noOfBoxes?: number;
    boxType?: string;
    boxPrice?: number;
    boxTotal?: number;
    packingBoxesCount?: number;
    packingBoxPrice?: number;
    packingBoxesTotal?: number;
    shrinkType?: string;
    shrinkPrice?: number;
    shrinkTotal?: number;
    stickerType?: string;
    stickerPrice?: number;
    stickerTotal?: number;
    hasPacket?: boolean;
    packetPrice?: number;
    packetTotal?: number;
    customisationNote?: string;
    totalCustomisationCost?: number;
  } | null;
}

export interface CustomisationData {
  noOfBoxes: number;
  boxType: string;
  boxPrice: number;
  boxImageUrl?: string;
  hasShrink: boolean;
  shrinkType: string;
  shrinkPrice: number;
  hasSticker: boolean;
  stickerType: string;
  stickerPrice: number;
  packingBoxesCount?: number;
  packingBoxPrice?: number;
  packingBoxesTotal?: number;
}

export interface OrderRecord {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerType?: 'Customer' | 'Wholesaler';
  customerAddress?: string;
  orderDate: string;
  orderTime: string;
  manufacturingDate?: string;
  expectedDeliveryDate?: string;
  slot: SlotTime;
  isCustomisation: boolean;
  customisationDetails?: CustomisationData | null;
  items: OrderItemLine[];
  totalItems?: number;
  subTotal: number;
  boxChargesTotal?: number;
  stickerChargesTotal?: number;
  shrinkChargesTotal?: number;
  packetChargesTotal?: number;
  packingCharges?: number;
  customPackingBoxesTotal?: number;
  globalPackingBoxPrice?: number;
  noOfBoxes?: number;
  additionalCharges?: number;
  isTransportRequired?: boolean;
  transportCharges?: number;
  deliveryAddress?: string;
  discountAmount?: number;
  taxableAmount?: number;
  tax?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  cgstPercent?: number;
  sgstPercent?: number;
  totalGstPercent?: number;
  taxType?: 'inclusive' | 'exclusive';
  totalAmount: number;
  receivedAmount: number;
  paymentMode: 'Cash' | 'Card' | 'UPI';
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  createdAt?: any;
}

interface CustomerOption {
  id: string;
  code: string;
  name: string;
  mobile: string;
  type: 'Customer' | 'Wholesaler';
  address?: string;
  priceListName?: string;
}

interface ItemMasterOption {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  imageUrl?: string;
  isFavorite?: boolean;
  slotAllowedWeights?: {
    '9:00 AM - 12:00 PM'?: number | string;
    '12:00 PM - 3:00 PM'?: number | string;
    '3:00 PM - 6:00 PM'?: number | string;
    '6:00 PM - 9:00 PM'?: number | string;
  };
}

export const SLOT_TIMES: SlotTime[] = [
  '9:00 AM - 12:00 PM',
  '12:00 PM - 3:00 PM',
  '3:00 PM - 6:00 PM',
  '6:00 PM - 9:00 PM',
];

export interface SlotCategory {
  id: string;
  name: string;
  description?: string;
  color?: string;
  assignedItemIds: string[];
  assignedItemNames: string[];
  slotLimits: Record<string, number>;
  status: 'active' | 'inactive';
}

export interface UtilityOption {
  id: string;
  type: 'box' | 'shrink' | 'sticker';
  name: string;
  price: number;
  status: 'Active' | 'Inactive';
}

const ALL_ORDER_STATUSES: OrderStatus[] = [
  'Order Created',
  'Moved to Manufacturing',
  'Manufacturing Started',
  'Manufacturing Completed',
  'Moved to Packing',
  'Packing Started',
  'Packing Completed',
  'Moved to Store',
  'Received at Store',
  'Awaiting for Delivery',
  'Delivered',
  'Confirmed',
  'Processing',
  'Pending',
];

export function getOrderStatusBadgeStyle(status?: string) {
  switch (status || '') {
    case 'Order Created':
      return { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' };
    case 'Moved to Manufacturing':
      return { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' };
    case 'Manufacturing Started':
      return { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200' };
    case 'Manufacturing Completed':
      return { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' };
    case 'Moved to Packing':
      return { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' };
    case 'Packing Started':
      return { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' };
    case 'Packing Completed':
      return { bg: 'bg-fuchsia-50', text: 'text-fuchsia-700', border: 'border-fuchsia-200' };
    case 'Moved to Store':
      return { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' };
    case 'Received at Store':
      return { bg: 'bg-yellow-50', text: 'text-yellow-800', border: 'border-yellow-200' };
    case 'Awaiting for Delivery':
      return { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' };
    case 'Delivered':
      return { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200' };
    case 'Confirmed':
      return { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' };
    case 'Processing':
      return { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' };
    case 'Pending':
      return { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' };
    default:
      return { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200' };
  }
}

export function getSlotHeaderConfig(slotTime: string) {
  switch (slotTime) {
    case '9:00 AM - 12:00 PM':
      return {
        bg: 'bg-[#f0f9fa]/70 border-[#d5eff1]',
        icon: <Sun size={17} className="text-[#02626D]" />,
      };
    case '12:00 PM - 3:00 PM':
      return {
        bg: 'bg-[#f3f7fd]/70 border-[#dce8fa]',
        icon: <Sun size={17} className="text-blue-500" />,
      };
    case '3:00 PM - 6:00 PM':
      return {
        bg: 'bg-[#fef8f0]/70 border-[#fae9d3]',
        icon: <Sun size={17} className="text-amber-500" />,
      };
    case '6:00 PM - 9:00 PM':
      return {
        bg: 'bg-[#f7f4fd]/70 border-[#ebe2fa]',
        icon: <Moon size={17} className="text-purple-600" />,
      };
    default:
      return {
        bg: 'bg-slate-50/70 border-slate-200/80',
        icon: <Clock size={17} className="text-slate-500" />,
      };
  }
}

export default function OrdersClient() {
  const router = useRouter();
  const { allowedDates: allowedTuesdays } = useAllowedTuesdays();
  const [activeTab, setActiveTab] = useState<'slot' | 'list'>('slot');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customersMaster, setCustomersMaster] = useState<CustomerOption[]>([]);
  const [itemsMaster, setItemsMaster] = useState<ItemMasterOption[]>([]);
  const [utilitiesMaster, setUtilitiesMaster] = useState<UtilityOption[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);

  const getTodayDateStr = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const handlePrevDay = () => {
    if (!selectedDate || selectedDate === 'All') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      setSelectedDate(d.toISOString().split('T')[0]);
    } else {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      dateObj.setDate(dateObj.getDate() - 1);
      const yr = dateObj.getFullYear();
      const mo = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dy = String(dateObj.getDate()).padStart(2, '0');
      setSelectedDate(`${yr}-${mo}-${dy}`);
    }
    setDateFilterMode('single');
  };

  const handleNextDay = () => {
    if (!selectedDate || selectedDate === 'All') {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      setSelectedDate(d.toISOString().split('T')[0]);
    } else {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      dateObj.setDate(dateObj.getDate() + 1);
      const yr = dateObj.getFullYear();
      const mo = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dy = String(dateObj.getDate()).padStart(2, '0');
      setSelectedDate(`${yr}-${mo}-${dy}`);
    }
    setDateFilterMode('single');
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All');
  const [orderTypeFilter, setOrderTypeFilter] = useState('All');
  const [selectedItemFilter, setSelectedItemFilter] = useState<string>('All');
  const [isItemFilterDropdownOpen, setIsItemFilterDropdownOpen] = useState(false);
  const [itemFilterSearchQuery, setItemFilterSearchQuery] = useState('');
  const itemFilterDropdownRef = useRef<HTMLDivElement>(null);

  // Close item filter dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (itemFilterDropdownRef.current && !itemFilterDropdownRef.current.contains(e.target as Node)) {
        setIsItemFilterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const [itemsPerPage, setItemsPerPage] = useState('10');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateStr());
  const [dateFilterMode, setDateFilterMode] = useState<'single' | 'range' | 'all'>('single');
  const [fromDate, setFromDate] = useState<string>(getTodayDateStr());
  const [toDate, setToDate] = useState<string>(getTodayDateStr());

  const handleSetLast7Days = () => {
    const today = new Date();
    const past = new Date();
    past.setDate(today.getDate() - 6);
    const yr = today.getFullYear();
    const mo = String(today.getMonth() + 1).padStart(2, '0');
    const dy = String(today.getDate()).padStart(2, '0');
    const pYr = past.getFullYear();
    const pMo = String(past.getMonth() + 1).padStart(2, '0');
    const pDy = String(past.getDate()).padStart(2, '0');
    setFromDate(`${pYr}-${pMo}-${pDy}`);
    setToDate(`${yr}-${mo}-${dy}`);
    setDateFilterMode('range');
  };

  const handleSetThisMonth = () => {
    const today = new Date();
    const yr = today.getFullYear();
    const mo = String(today.getMonth() + 1).padStart(2, '0');
    const dy = String(today.getDate()).padStart(2, '0');
    setFromDate(`${yr}-${mo}-01`);
    setToDate(`${yr}-${mo}-${dy}`);
    setDateFilterMode('range');
  };
  const [slotCategories, setSlotCategories] = useState<SlotCategory[]>([]);
  const { user, employeeProfile } = useAuth();
  const { isConnected: isPrinterConnected, printerType, printReceipt } = usePrinter();
  const { settings: businessSettings } = useBusinessSettings();

  // Admin security check: SuperAdmin or Management/Admin department
  const isAdmin = Boolean(
    employeeProfile?.isSuperAdmin ||
    (user?.email && !employeeProfile) ||
    employeeProfile?.department === 'Management' ||
    employeeProfile?.department === 'Admin'
  );

  // OTP authorization modal state for non-admin edit/delete actions
  const [authModalState, setAuthModalState] = useState<{
    isOpen: boolean;
    order: OrderRecord | null;
    action: 'edit' | 'delete';
  }>({
    isOpen: false,
    order: null,
    action: 'edit',
  });

  // Slot Analytics Modal State
  const [selectedSlotForAnalytics, setSelectedSlotForAnalytics] = useState<string | null>(null);
  const [isSlotAnalyticsModalOpen, setIsSlotAnalyticsModalOpen] = useState(false);
  const [slotAnalyticsSearchTerm, setSlotAnalyticsSearchTerm] = useState('');

  // Helper to remove any undefined fields before writing to Firestore
  const sanitizeForFirestore = (obj: any): any => {
    if (obj === undefined) return null;
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      return obj.map(sanitizeForFirestore);
    }
    const clean: any = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== undefined) {
        clean[key] = sanitizeForFirestore(val);
      }
    }
    return clean;
  };

  const handlePrintOrderSlip = async (order: OrderRecord) => {
    if (!order) return;
    const orderItems = (order.items || []).map((it: any) => {
      const qty = parseFloat(it.quantity || it.qty || 1) || 1;
      let price = parseFloat(it.price || it.rate || it.itemPrice || it.unitPrice || 0) || 0;
      let total = parseFloat(it.amount || it.total || it.subTotal || it.itemTotal || 0) || 0;
      if (!total && price > 0) total = price * qty;
      if (!price && total > 0 && qty > 0) price = total / qty;
      const mfgNote = (it.manufacturingDescription || it.mfgDesc || it.notes || it.note || '').trim();
      const pckNote = (it.packingDescription || it.pckDesc || '').trim();
      return {
        name: it.itemName || it.name || it.item || 'Item',
        variationLabel:
          it.variationLabel ||
          (Array.isArray(it.selectedVariations)
            ? it.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
            : ''),
        qty: qty,
        unit: it.unit || 'kg',
        price: price,
        total: total || (price * qty),
        note: mfgNote,
        manufacturingDescription: mfgNote,
        packingDescription: pckNote,
        isFestivalBox: it.isFestivalBox,
        festivalBoxDetails: it.festivalBoxDetails,
      };
    });

    if (isPrinterConnected && (printerType === 'USB' || printerType === 'Bluetooth')) {
      await printReceipt({
        storeName: businessSettings.businessName,
        storeTagline: businessSettings.tagline,
        storeAddress: formatStoreAddress(businessSettings),
        storePhone: formatStorePhone(businessSettings),
        storeEmail: businessSettings.email,
        storeGst: businessSettings.gstNumber,
        storeFssai: businessSettings.fssaiNumber,
        storeWebsite: businessSettings.website,
        billNo: order.code || (order as any).orderId || order.id,
        customerName: order.customerName,
        customerPhone: order.customerMobile,
        customerEmail: (order as any).customerEmail || undefined,
        customerAddress: order.customerAddress || order.deliveryAddress || undefined,
        cashierName: (order as any).createdByName || (order as any).createdBy || undefined,
        dateStr: order.orderDate,
        timeStr: order.orderTime,
        slot: order.slot,
        deliveryDate: order.expectedDeliveryDate || order.manufacturingDate,
        deliveryTime: (order as any).deliveryTime || undefined,
        deliveryAddress: order.deliveryAddress || undefined,
        orderType: order.isCustomisation ? 'Custom Box Order' : 'Standard Order',
        orderStatus: order.orderStatus,
        paymentMode: order.paymentMode,
        paymentStatus: order.paymentStatus,
        items: orderItems,
        subtotal: order.subTotal || order.totalAmount,
        discount: order.discountAmount || 0,
        tax: order.tax !== undefined ? order.tax : 0,
        taxableAmount: order.taxableAmount,
        cgstAmount: order.cgstAmount,
        sgstAmount: order.sgstAmount,
        cgstPercent: order.cgstPercent,
        sgstPercent: order.sgstPercent,
        taxType: order.taxType,
        boxCharges: order.boxChargesTotal || 0,
        boxDetails: order.isCustomisation && order.customisationDetails?.noOfBoxes ? `${order.customisationDetails.noOfBoxes}xRs.${order.customisationDetails.boxPrice || 0}` : undefined,
        stickerCharges: order.stickerChargesTotal || 0,
        shrinkCharges: order.shrinkChargesTotal || 0,
        packetCharges: order.packetChargesTotal || 0,
        packingCharges: order.packingCharges || 0,
        additionalCharges: order.additionalCharges || 0,
        transportCharges: order.transportCharges || 0,
        grandTotal: order.totalAmount,
        receivedAmount: order.receivedAmount,
        advanceAmount: (order as any).advanceAmount !== undefined ? (order as any).advanceAmount : order.receivedAmount,
        balanceAmount: (order as any).balanceAmount !== undefined ? (order as any).balanceAmount : Math.max(0, order.totalAmount - (order.receivedAmount || 0)),
        isCustomisation: order.isCustomisation,
        customisationDetails: order.isCustomisation && order.customisationDetails
          ? {
              ...order.customisationDetails,
              selectedSweets: (order.items || []).map((it: any) => ({
                itemName: it.itemName || it.name || 'Sweet',
                count: it.count,
                weight: parseFloat(it.quantity || it.qty || 1) || 1,
                unit: it.unit || 'kg',
                manufacturingDescription: (it.manufacturingDescription || it.mfgDesc || it.notes || it.note || '').trim(),
                packingDescription: (it.packingDescription || it.pckDesc || '').trim(),
              })),
            }
          : (order.customisationDetails as any),
        remarks: (order as any).remarks || (order as any).notes || undefined,
        footerNote: businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!',
      });
    } else {
      toast.warning('Printer Not Connected', `Please connect USB/Bluetooth printer in the top Header to print ${order.code || 'Order'}.`);
    }
  };

  const getOrderDateStr = (order: OrderRecord): string => {
    if (order.orderDate && /^\d{4}-\d{2}-\d{2}$/.test(order.orderDate)) {
      return order.orderDate;
    }

    if (order.createdAt) {
      let d: Date | null = null;
      if (typeof order.createdAt.toDate === 'function') {
        d = order.createdAt.toDate();
      } else if (order.createdAt.seconds) {
        d = new Date(order.createdAt.seconds * 1000);
      } else if (typeof order.createdAt === 'string' || typeof order.createdAt === 'number') {
        d = new Date(order.createdAt);
      }
      if (d && !isNaN(d.getTime())) {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
    }

    if (order.orderDate) {
      const parsed = new Date(order.orderDate);
      if (!isNaN(parsed.getTime())) {
        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
    }

    if (order.code && order.code.startsWith('#ORD-')) {
      const parts = order.code.split('-');
      if (parts.length >= 2 && parts[1].length === 6) {
        const yy = parts[1].slice(0, 2);
        const mm = parts[1].slice(2, 4);
        const dd = parts[1].slice(4, 6);
        return `20${yy}-${mm}-${dd}`;
      }
    }

    return getTodayDateStr();
  };

  const isDateBetween = (dateStr?: string, minDate?: string, maxDate?: string) => {
    if (!dateStr) return false;
    const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false;
    if (minDate && maxDate) {
      return cleanDate >= minDate && cleanDate <= maxDate;
    }
    if (minDate) return cleanDate >= minDate;
    if (maxDate) return cleanDate <= maxDate;
    return true;
  };

  const matchesDateFilter = useCallback((order: OrderRecord) => {
    if (dateFilterMode === 'all' || selectedDate === 'All') {
      return true;
    }

    const orderDate = getOrderDateStr(order);
    const mfgDate = order.manufacturingDate || '';
    const delivDate = order.expectedDeliveryDate || '';

    if (dateFilterMode === 'range') {
      if (!fromDate && !toDate) return true;
      const minDate = fromDate && toDate ? (fromDate <= toDate ? fromDate : toDate) : (fromDate || toDate);
      const maxDate = fromDate && toDate ? (fromDate <= toDate ? toDate : fromDate) : (fromDate || toDate);

      return (
        isDateBetween(orderDate, minDate, maxDate) ||
        isDateBetween(mfgDate, minDate, maxDate) ||
        isDateBetween(delivDate, minDate, maxDate)
      );
    }

    // Single Date mode
    if (selectedDate && selectedDate !== 'All') {
      return orderDate === selectedDate || mfgDate === selectedDate || delivDate === selectedDate;
    }

    return true;
  }, [dateFilterMode, selectedDate, fromDate, toDate]);

  const formatCreatedDateTime = (
    createdAt: any,
    fallbackDate?: string,
    fallbackTime?: string
  ): { dateStr: string; timeStr: string; fullStr: string } => {
    let d: Date | null = null;
    if (createdAt) {
      if (typeof createdAt.toDate === 'function') {
        d = createdAt.toDate();
      } else if (createdAt.seconds) {
        d = new Date(createdAt.seconds * 1000);
      } else if (typeof createdAt === 'string' || typeof createdAt === 'number') {
        const parsed = new Date(createdAt);
        if (!isNaN(parsed.getTime())) d = parsed;
      }
    }

    if (d && !isNaN(d.getTime())) {
      const datePart = d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const timePart = d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return {
        dateStr: datePart,
        timeStr: timePart,
        fullStr: `${datePart}, ${timePart}`,
      };
    }

    if (fallbackDate) {
      let datePart = fallbackDate;
      const parsed = new Date(fallbackDate.includes('T') ? fallbackDate : `${fallbackDate}T00:00:00`);
      if (!isNaN(parsed.getTime())) {
        datePart = parsed.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      }
      const timePart = fallbackTime || '';
      return {
        dateStr: datePart,
        timeStr: timePart,
        fullStr: timePart ? `${datePart}, ${timePart}` : datePart,
      };
    }

    return {
      dateStr: '—',
      timeStr: '',
      fullStr: '—',
    };
  };

  const handlePrevDate = () => {
    const baseDate = selectedDate && selectedDate !== 'All' ? new Date(selectedDate + 'T00:00:00') : new Date();
    if (isNaN(baseDate.getTime())) return;
    baseDate.setDate(baseDate.getDate() - 1);
    const y = baseDate.getFullYear();
    const m = String(baseDate.getMonth() + 1).padStart(2, '0');
    const d = String(baseDate.getDate()).padStart(2, '0');
    setSelectedDate(`${y}-${m}-${d}`);
  };

  const handleNextDate = () => {
    const baseDate = selectedDate && selectedDate !== 'All' ? new Date(selectedDate + 'T00:00:00') : new Date();
    if (isNaN(baseDate.getTime())) return;
    baseDate.setDate(baseDate.getDate() + 1);
    const y = baseDate.getFullYear();
    const m = String(baseDate.getMonth() + 1).padStart(2, '0');
    const d = String(baseDate.getDate()).padStart(2, '0');
    setSelectedDate(`${y}-${m}-${d}`);
  };

  const formatDisplayDate = (dateStr: string) => {
    if (!dateStr || dateStr === 'All') return 'All Dates';
    const todayStr = getTodayDateStr();
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    const formatted = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (dateStr === todayStr) {
      return `Today (${formatted})`;
    }
    return formatted;
  };

  // Modals state
  const [isAddOrderModalOpen, setIsAddOrderModalOpen] = useState(false);
  const [isAddItemSelectorOpen, setIsAddItemSelectorOpen] = useState(false);
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  // Navigation to order detail page
  const navigateToOrder = (orderId: string) => router.push(`/orders/${orderId}`);
  const [deletingOrder, setDeletingOrder] = useState<OrderRecord | null>(null);
  const [updatingStatusOrder, setUpdatingStatusOrder] = useState<OrderRecord | null>(null);
  const [a4InvoiceOrder, setA4InvoiceOrder] = useState<OrderRecord | null>(null);

  // New Order Form State
  const [orderSlot, setOrderSlot] = useState<SlotTime>('9:00 AM - 12:00 PM');
  const [mfgDate, setMfgDate] = useState<string>('');
  const [expDeliveryDate, setExpDeliveryDate] = useState<string>('');
  const [isCustomisation, setIsCustomisation] = useState<boolean>(false);
  const [noOfBoxes, setNoOfBoxes] = useState<number | string>('');
  const [boxType, setBoxType] = useState<string>('HandleBox');
  const [boxImageUrl, setBoxImageUrl] = useState<string>('');
  const [shrinkType, setShrinkType] = useState<string>('None');
  const [stickerType, setStickerType] = useState<string>('None');
  const [packingCharges, setPackingCharges] = useState<string>('');
  const [additionalCharges, setAdditionalCharges] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<string>('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(null);
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [orderItems, setOrderItems] = useState<OrderItemLine[]>([]);
  const [receivedAmount, setReceivedAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'Card' | 'UPI'>('UPI');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Pending');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Order Created');

  // Add Customer Modal Inline Form State
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    mobileNumber: '',
    email: '',
    address: '',
    status: 'Active' as 'Active' | 'Inactive',
  });

  // Product Selector Modal States
  const [targetRowIdForModal, setTargetRowIdForModal] = useState<string | null>(null);
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [isUploadingBoxImage, setIsUploadingBoxImage] = useState<boolean>(false);

  // Open Product Selector Modal (targetRowId null means adding new item row)
  const handleOpenProductModal = (targetRowId: string | null = null) => {
    setTargetRowIdForModal(targetRowId);
    setProductSearchQuery('');
    setIsAddItemSelectorOpen(true);
  };

  // Confirm Product Selection from Modal
  const handleSelectProductFromModal = (prod: ItemMasterOption) => {
    if (targetRowIdForModal) {
      // Swapping / editing existing row
      setOrderItems((prev) =>
        prev.map((item, idx) => {
          const currentKey = item.lineId || `${item.itemId}-${idx}`;
          if (currentKey !== targetRowIdForModal) return item;
          return {
            ...item,
            itemId: prod.id,
            itemCode: prod.code,
            itemName: prod.name,
            category: prod.category,
            unit: prod.unit,
            imageUrl: prod.imageUrl || '',
            unitPrice: prod.price,
            quantity: item.quantity || 1,
            lineTotal: Math.round((item.quantity || 1) * prod.price * 100) / 100,
          };
        })
      );
    } else {
      // Adding new row to item table (always generate unique lineId)
      const uniqueLineId = `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const newLine: OrderItemLine = {
        lineId: uniqueLineId,
        itemId: prod.id,
        itemCode: prod.code,
        itemName: prod.name,
        category: prod.category,
        unit: prod.unit,
        imageUrl: prod.imageUrl || '',
        unitPrice: prod.price,
        quantity: 0,
        lineTotal: 0,
        hasPacket: false,
        packetCharge: 0,
        manufacturingDescription: '',
        packingDescription: '',
      };
      setOrderItems((prev) => [...prev, newLine]);
    }

    setIsAddItemSelectorOpen(false);
  };

  // Product Catalog Grid States in Create Order Modal
  const [productGridSearch, setProductGridSearch] = useState('');
  const [productGridCategory, setProductGridCategory] = useState('All');
  const [productGridOnlyFavorites, setProductGridOnlyFavorites] = useState(false);

  // Unique categories for filtering tiles
  const productCategories = useMemo(() => {
    const cats = Array.from(new Set(itemsMaster.map((i) => i.category).filter(Boolean)));
    return ['All', ...cats];
  }, [itemsMaster]);

  // Filtered and Sorted products for the in-modal Product Tile Grid (Favourites FIRST)
  const filteredProductTiles = useMemo(() => {
    let list = [...itemsMaster];

    if (productGridSearch.trim()) {
      const q = productGridSearch.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
    }

    if (productGridCategory !== 'All') {
      list = list.filter((p) => p.category === productGridCategory);
    }

    if (productGridOnlyFavorites) {
      list = list.filter((p) => p.isFavorite);
    }

    // Sort: Favourites ALWAYS first, then by product name
    list.sort((a, b) => {
      if (a.isFavorite && !b.isFavorite) return -1;
      if (!a.isFavorite && b.isFavorite) return 1;
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [itemsMaster, productGridSearch, productGridCategory, productGridOnlyFavorites]);

  // Toggle product addition from tile click (useCallback for instant click performance)
  const handleToggleTileProduct = useCallback((prod: ItemMasterOption) => {
    setOrderItems((prev) => {
      const existingIndex = prev.findIndex((it) => it.itemId === prod.id);
      if (existingIndex >= 0) {
        return prev.filter((it) => it.itemId !== prod.id);
      } else {
        const uniqueLineId = `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const newLine: OrderItemLine = {
          lineId: uniqueLineId,
          itemId: prod.id,
          itemCode: prod.code,
          itemName: prod.name,
          category: prod.category,
          unit: prod.unit || 'KG',
          imageUrl: prod.imageUrl || '',
          unitPrice: prod.price,
          quantity: 1,
          lineTotal: prod.price * 1,
          hasPacket: false,
          packetCharge: 0,
          manufacturingDescription: '',
          packingDescription: '',
        };
        return [...prev, newLine];
      }
    });
  }, []);

  // Quick increment/decrement quantity on product tile (useCallback for instant click performance)
  const handleTileQuantityChange = useCallback((prodId: string, delta: number) => {
    setOrderItems((prev) => {
      const existing = prev.find((it) => it.itemId === prodId);
      if (!existing) {
        const prod = itemsMaster.find((p) => p.id === prodId);
        if (!prod) return prev;
        const uniqueLineId = `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        return [
          ...prev,
          {
            lineId: uniqueLineId,
            itemId: prod.id,
            itemCode: prod.code,
            itemName: prod.name,
            category: prod.category,
            unit: prod.unit || 'KG',
            imageUrl: prod.imageUrl || '',
            unitPrice: prod.price,
            quantity: 1,
            lineTotal: prod.price * 1,
            hasPacket: false,
            packetCharge: 0,
            manufacturingDescription: '',
            packingDescription: '',
          },
        ];
      }

      const nextQty = Math.max(0, Math.round(((existing.quantity || 0) + delta) * 10) / 10);
      if (nextQty === 0) {
        return prev.filter((it) => it.itemId !== prodId);
      }

      return prev.map((it) => {
        if (it.itemId === prodId) {
          return {
            ...it,
            quantity: nextQty,
            lineTotal: Math.round(nextQty * it.unitPrice * 100) / 100,
          };
        }
        return it;
      });
    });
  }, [itemsMaster]);

  // Update line field directly from tile (useCallback for instant keystroke performance)
  const handleTileFieldChange = useCallback((
    prodId: string,
    field: 'quantity' | 'unitPrice' | 'mfgDesc' | 'pckDesc' | 'hasPacket',
    val: any
  ) => {
    setOrderItems((prev) =>
      prev.map((item) => {
        if (item.itemId !== prodId) return item;

        let qty = item.quantity;
        let price = item.unitPrice;
        let mfgDesc = item.manufacturingDescription;
        let pckDesc = item.packingDescription;
        let packet = item.hasPacket;

        if (field === 'quantity') qty = val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
        if (field === 'unitPrice') price = Math.max(0, parseFloat(val) || 0);
        if (field === 'mfgDesc') mfgDesc = val;
        if (field === 'pckDesc') pckDesc = val;
        if (field === 'hasPacket') packet = Boolean(val);

        return {
          ...item,
          quantity: qty,
          unitPrice: price,
          lineTotal: Math.round(qty * price * 100) / 100,
          manufacturingDescription: mfgDesc,
          packingDescription: pckDesc,
          hasPacket: packet,
          packetCharge: packet ? 5 : 0,
        };
      })
    );
  }, []);

  // Filter products for Product Modal (Favourites sorted first)
  const filteredProductMasterForModal = useMemo(() => {
    let list = [...itemsMaster];
    if (productSearchQuery.trim()) {
      const q = productSearchQuery.toLowerCase().trim();
      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      if (a.isFavorite && !b.isFavorite) return -1;
      if (!a.isFavorite && b.isFavorite) return 1;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [itemsMaster, productSearchQuery]);

  const [boxImageFile, setBoxImageFile] = useState<File | null>(null);

  // Handle local image file selection for Customisation Box (preview only, upload on order creation)
  const handleBoxImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBoxImageFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setBoxImageUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  // 1. Subscribe to Orders collection from Firebase Firestore
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'orders')),
      (snapshot) => {
        const fetched: OrderRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));

        // Sort orders so the newest created orders always appear first at the top
        fetched.sort((a, b) => {
          const timeA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : new Date(a.orderDate || 0).getTime() || 0);
          const timeB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : new Date(b.orderDate || 0).getTime() || 0);
          if (timeB !== timeA) return timeB - timeA;
          return (b.code || '').localeCompare(a.code || '');
        });

        setOrders(fetched);
        setIsLoading(false);
        setFirebaseError(null);
      },
      (err) => {
        console.error('Error fetching orders:', err);
        setFirebaseError(err.message || 'Failed to fetch orders');
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, []);

  // 2. Subscribe to Customers & Wholesalers collections to populate customer search
  useEffect(() => {
    const unsubCust = onSnapshot(query(collection(db, 'customers')), (snap) => {
      const custs: CustomerOption[] = snap.docs.map((d) => ({
        id: d.id,
        code: d.data().code || 'CUST-000',
        name: d.data().name || 'Unnamed Customer',
        mobile: d.data().mobileNumber || '',
        type: 'Customer',
        address: d.data().address || '',
      }));

      onSnapshot(query(collection(db, 'wholesalers')), (wSnap) => {
        const wholes: CustomerOption[] = wSnap.docs.map((d) => ({
          id: d.id,
          code: d.data().code || 'WHL-000',
          name: d.data().name || d.data().businessName || 'Wholesaler',
          mobile: d.data().personalMobile || d.data().businessMobile || '',
          type: 'Wholesaler',
          address: d.data().address || '',
          priceListName: d.data().priceListName || '',
        }));

        setCustomersMaster([...custs, ...wholes]);
      });
    });

    return () => unsubCust();
  }, []);

  // 3. Subscribe to Items collection to populate product items selector
  useEffect(() => {
    const unsubItems = onSnapshot(query(collection(db, 'items')), (snap) => {
      const items: ItemMasterOption[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          code: data.code || 'ITM-000',
          name: data.name || 'Unnamed Item',
          category: data.category || 'General',
          unit: data.unit || 'KG',
          price: parseFloat(data.price || 0),
          imageUrl: data.imageUrl || '',
          isFavorite: Boolean(data.isFavorite),
          slotAllowedWeights: data.slotAllowedWeights || undefined,
        };
      });
      items.sort((a, b) => {
        if (a.isFavorite && !b.isFavorite) return -1;
        if (!a.isFavorite && b.isFavorite) return 1;
        return a.name.localeCompare(b.name);
      });
      setItemsMaster(items);
    });

    return () => unsubItems();
  }, []);

  // 4. Subscribe to Utilities collection (Boxes, Shrink, Stickers)
  useEffect(() => {
    const unsubUtils = onSnapshot(query(collection(db, 'utilities')), (snap) => {
      const list: UtilityOption[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<UtilityOption, 'id'>),
      }));
      setUtilitiesMaster(list);
    });

    return () => unsubUtils();
  }, []);

  // Global utilities settings
  const [globalSettings, setGlobalSettings] = useState<{ individualItemPackingCost: number; globalPackingBoxPrice: number }>({
    individualItemPackingCost: 5,
    globalPackingBoxPrice: 0,
  });

  useEffect(() => {
    const unsubGlobal = onSnapshot(doc(db, 'utilities', 'global_settings'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setGlobalSettings({
          individualItemPackingCost: typeof data.individualItemPackingCost === 'number' ? data.individualItemPackingCost : (parseFloat(data.individualItemPackingCost) || 5),
          globalPackingBoxPrice: typeof data.globalPackingBoxPrice === 'number' ? data.globalPackingBoxPrice : (parseFloat(data.globalPackingBoxPrice) || 0),
        });
      }
    });

    const unsubSlotCats = onSnapshot(collection(db, 'slot_categories'), (snap) => {
      const list: SlotCategory[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: data.name || 'Unnamed Category',
          description: data.description || '',
          color: data.color || '#02626D',
          assignedItemIds: Array.isArray(data.assignedItemIds) ? data.assignedItemIds : [],
          assignedItemNames: Array.isArray(data.assignedItemNames) ? data.assignedItemNames : [],
          slotLimits: data.slotLimits || {},
          status: data.status || 'active',
        };
      });
      setSlotCategories(list.filter((c) => c.status === 'active'));
    });

    return () => {
      unsubGlobal();
      unsubSlotCats();
    };
  }, []);

  // Compute active utilities lists (strictly manually created in Utilities setup)
  const activeBoxes = useMemo(() => {
    return utilitiesMaster.filter((u) => u.type === 'box' && u.status === 'Active');
  }, [utilitiesMaster]);

  const activeShrinks = useMemo(() => {
    return utilitiesMaster.filter((u) => u.type === 'shrink' && u.status === 'Active');
  }, [utilitiesMaster]);

  const activeStickers = useMemo(() => {
    return utilitiesMaster.filter((u) => u.type === 'sticker' && u.status === 'Active');
  }, [utilitiesMaster]);

  // Unique items list for the Item Filter (from itemsMaster + all items in orders)
  const uniqueItemsList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code?: string; category?: string }>();

    (itemsMaster || []).forEach((it) => {
      if (it.name && it.name.trim()) {
        const key = it.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            id: it.id,
            name: it.name.trim(),
            code: it.code,
            category: it.category,
          });
        }
      }
    });

    (orders || []).forEach((ord) => {
      (ord.items || []).forEach((it: any) => {
        const name = (it.itemName || it.name || '').toString().trim();
        if (name) {
          const key = name.toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              id: it.itemId || it.id || key,
              name: name,
              code: it.itemCode || it.code,
              category: it.category,
            });
          }
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [itemsMaster, orders]);

  // Filtered unique items for the search dropdown
  const filteredUniqueItemsForDropdown = useMemo(() => {
    if (!itemFilterSearchQuery.trim()) return uniqueItemsList;
    const q = itemFilterSearchQuery.toLowerCase().trim();
    return uniqueItemsList.filter((it) =>
      it.name.toLowerCase().includes(q) || (it.code && it.code.toLowerCase().includes(q))
    );
  }, [uniqueItemsList, itemFilterSearchQuery]);

  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);

  // Open Full Screen Add Order Modal for a specific Slot
  const handleOpenAddOrderModal = (slot: SlotTime = '9:00 AM - 12:00 PM') => {
    setEditingOrder(null);
    setOrderSlot(slot);
    setMfgDate('');
    setExpDeliveryDate('');
    setIsCustomisation(false);
    setNoOfBoxes('');
    setBoxType(activeBoxes[0]?.name || 'HandleBox');
    setBoxImageFile(null);
    setBoxImageUrl('');
    setShrinkType('None');
    setStickerType('None');
    setPackingCharges('');
    setAdditionalCharges('');
    setDiscountAmount('');
    setSelectedCustomer(null);
    setCustomerSearchTerm('');
    setOrderItems([]);
    setReceivedAmount('');
    setPaymentMode('UPI');
    setPaymentStatus('Pending');
    setOrderStatus('Order Created');
    setIsAddOrderModalOpen(true);
  };

  // Open Edit Order Page (checks Admin role or opens OTP modal)
  const handleOpenEditOrderModal = (order: OrderRecord) => {
    if (isAdmin) {
      router.push(`/orders/create?editId=${order.id}`);
    } else {
      setAuthModalState({
        isOpen: true,
        order,
        action: 'edit',
      });
    }
  };

  // Trigger Delete Order (checks Admin role or opens OTP modal)
  const handleDeleteOrderClick = (order: OrderRecord) => {
    if (isAdmin) {
      setDeletingOrder(order);
    } else {
      setAuthModalState({
        isOpen: true,
        order,
        action: 'delete',
      });
    }
  };

  // Callback once non-admin successfully verifies OTP with Admin
  const handleAuthOtpSuccess = async (verifiedToken: string) => {
    const targetOrder = authModalState.order;
    if (!targetOrder) return;

    if (authModalState.action === 'edit') {
      try {
        sessionStorage.setItem(`order_auth_${targetOrder.id}`, verifiedToken);
      } catch {}
      router.push(`/orders/create?editId=${targetOrder.id}&auth=${verifiedToken}`);
    } else if (authModalState.action === 'delete') {
      try {
        setIsDeleting(true);
        await deleteDoc(doc(db, 'orders', targetOrder.id));
        toast.success('Order Deleted', `Order #${targetOrder.code} was deleted successfully.`);
        setDeletingOrder(null);
      } catch (err: any) {
        console.error('Failed to delete order:', err);
        toast.error('Delete Failed', err?.message || 'Could not delete order.');
      } finally {
        setIsDeleting(false);
      }
    }
  };

  // Inline Quick Add New Customer
  const handleSaveQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerForm.name || !newCustomerForm.mobileNumber) return;

    try {
      setIsSubmitting(true);
      const nextCode = `CUST-${String(customersMaster.length + 1).padStart(3, '0')}`;

      const docRef = await addDoc(collection(db, 'customers'), {
        code: nextCode,
        name: newCustomerForm.name,
        mobileNumber: newCustomerForm.mobileNumber,
        email: newCustomerForm.email,
        address: newCustomerForm.address,
        status: newCustomerForm.status,
        createdAt: serverTimestamp(),
      });

      const newlyCreatedCustomer: CustomerOption = {
        id: docRef.id,
        code: nextCode,
        name: newCustomerForm.name,
        mobile: newCustomerForm.mobileNumber,
        type: 'Customer',
        address: newCustomerForm.address,
      };

      // Automatically select newly created customer
      setSelectedCustomer(newlyCreatedCustomer);
      setCustomerSearchTerm(`${newlyCreatedCustomer.name} (${newlyCreatedCustomer.mobile})`);
      setIsAddCustomerModalOpen(false);
      setNewCustomerForm({
        name: '',
        mobileNumber: '',
        email: '',
        address: '',
        status: 'Active',
      });
      toast.success('Customer Created', `Customer "${newlyCreatedCustomer.name}" added successfully.`);
    } catch (err: any) {
      console.error('Failed to quick add customer:', err);
      toast.error('Customer Creation Failed', 'Failed to save customer. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Item Quantity & Price Changes in Order Table
  const handleItemLineChange = (
    targetLineKey: string,
    field: 'quantity' | 'unitPrice' | 'mfgDesc' | 'pckDesc' | 'hasPacket',
    val: any
  ) => {
    setOrderItems((prev) =>
      prev.map((item, idx) => {
        const currentKey = item.lineId || `${item.itemId}-${idx}`;
        if (currentKey !== targetLineKey) return item;

        let qty = item.quantity;
        let price = item.unitPrice;
        let mfgDesc = item.manufacturingDescription;
        let pckDesc = item.packingDescription;
        let packet = item.hasPacket;

        if (field === 'quantity') qty = val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
        if (field === 'unitPrice') price = Math.max(0, parseFloat(val) || 0);
        if (field === 'mfgDesc') mfgDesc = val;
        if (field === 'pckDesc') pckDesc = val;
        if (field === 'hasPacket') packet = Boolean(val);

        return {
          ...item,
          quantity: qty,
          unitPrice: price,
          lineTotal: Math.round(qty * price * 100) / 100,
          manufacturingDescription: mfgDesc,
          packingDescription: pckDesc,
          hasPacket: packet,
          packetCharge: packet ? 5 : 0,
        };
      })
    );
  };

  // Remove Item line
  const handleRemoveItemLine = (targetLineKey: string) => {
    setOrderItems((prev) =>
      prev.filter((i, idx) => {
        const currentKey = i.lineId || `${i.itemId}-${idx}`;
        return currentKey !== targetLineKey;
      })
    );
  };

  // Order Dynamic Calculations based on Utilities Setup
  const selectedBoxObj = activeBoxes.find((b) => b.name.toLowerCase() === (boxType || '').toLowerCase()) || activeBoxes[0];
  const selectedBoxPrice = selectedBoxObj ? selectedBoxObj.price : 0;

  const selectedShrinkObj = activeShrinks.find((s) => s.name.toLowerCase() === (shrinkType || '').toLowerCase());
  const selectedShrinkPrice = selectedShrinkObj ? selectedShrinkObj.price : 0;

  const selectedStickerObj = activeStickers.find((st) => st.name.toLowerCase() === (stickerType || '').toLowerCase());
  const selectedStickerPrice = selectedStickerObj ? selectedStickerObj.price : 0;

  const numericNoOfBoxes = typeof noOfBoxes === 'number' ? noOfBoxes : (parseInt(String(noOfBoxes)) || 0);

  const subTotal = orderItems.reduce((acc, curr) => acc + curr.lineTotal, 0);

  // Packet charges: ₹ per box for each item line where packet is selected (ONLY when Customisation is enabled!)
  const packetCostPerBox = globalSettings.individualItemPackingCost;
  const packetChargesTotal = isCustomisation
    ? orderItems.reduce((acc, curr) => acc + (curr.hasPacket ? Math.max(0, numericNoOfBoxes) * packetCostPerBox : 0), 0)
    : 0;

  const boxChargesTotal = isCustomisation ? Math.max(0, numericNoOfBoxes) * selectedBoxPrice : 0;
  const stickerChargesTotal = isCustomisation && stickerType !== 'None' ? Math.max(0, numericNoOfBoxes) * selectedStickerPrice : 0;
  const shrinkChargesTotal = isCustomisation && shrinkType !== 'None' ? Math.max(0, numericNoOfBoxes) * selectedShrinkPrice : 0;

  const pCharges = !isCustomisation ? Math.max(0, numericNoOfBoxes) * globalSettings.globalPackingBoxPrice : 0;
  const addCharges = parseFloat(additionalCharges) || 0;
  const discountVal = parseFloat(discountAmount) || 0;

  const grandTotal = isCustomisation
    ? Math.max(0, subTotal + boxChargesTotal + stickerChargesTotal + shrinkChargesTotal + packetChargesTotal + addCharges - discountVal)
    : Math.max(0, subTotal + pCharges + addCharges - discountVal);

  // Automatically compute Payment Status based on received amount vs grand total
  useEffect(() => {
    const recv = parseFloat(receivedAmount) || 0;
    if (recv <= 0) {
      setPaymentStatus('Pending');
    } else if (recv >= grandTotal && grandTotal > 0) {
      setPaymentStatus('Completed');
    } else {
      setPaymentStatus('Partial');
    }
  }, [receivedAmount, grandTotal]);

  // Submit & Save Order to Firebase Firestore
  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      toast.warning('Customer Required', 'Please search and select a customer or wholesaler.');
      return;
    }
    if (orderItems.length === 0) {
      toast.warning('Items Required', 'Please add at least one item to the order.');
      return;
    }

    const validItems = orderItems.filter((i) => i.itemName.trim().length > 0);
    if (validItems.length === 0) {
      toast.warning('Invalid Items', 'Please select a valid product for at least one item row.');
      return;
    }

    const missingQtyItem = validItems.find((i) => !i.quantity || i.quantity <= 0);
    if (missingQtyItem) {
      toast.warning('Quantity Required', `Please enter a valid quantity for "${missingQtyItem.itemName}".`);
      return;
    }

    const recv = parseFloat(receivedAmount) || 0;
    if (recv > grandTotal) {
      toast.error('Invalid Payment Amount', `Received amount (₹${recv}) cannot exceed the order total of ₹${grandTotal.toFixed(2)}.`);
      return;
    }

    if (!mfgDate) {
      toast.warning('Date Required', 'Please select a Manufacturing Date.');
      return;
    }
    if (!expDeliveryDate) {
      toast.warning('Date Required', 'Please select an Expected Delivery Date.');
      return;
    }

    const isBlockedTuesdayDate = (dateStr: string) => {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
      const [y, m, d] = dateStr.split('-').map(Number);
      const isTue = new Date(y, m - 1, d).getDay() === 2;
      if (!isTue) return false;
      return !allowedTuesdays.includes(dateStr);
    };

    if (isBlockedTuesdayDate(mfgDate)) {
      toast.warning('Tuesday Blocked', 'Manufacturing Date cannot fall on Tuesday (Factory Closed). To allow this date, enable it in Tuesday Overrides.');
      return;
    }
    if (isBlockedTuesdayDate(expDeliveryDate)) {
      toast.warning('Tuesday Blocked', 'Expected Delivery Date cannot fall on Tuesday (Store Closed). To allow this date, enable it in Tuesday Overrides.');
      return;
    }

    try {
      setIsSubmitting(true);
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      // Generate Order Code e.g. #ORD-250529-001
      const orderCount = orders.length + 1;
      const orderCode = `#ORD-${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(orderCount).padStart(3, '0')}`;

      // Upload Box Image to ImageKit ONLY on Order Creation if image is present
      let finalBoxImageUrl = boxImageUrl;
      if (isCustomisation && boxImageFile) {
        try {
          const base64 = await compressImageTo60KB(boxImageFile);
          const fileName = `box_pkg_${Date.now()}_${boxImageFile.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
          finalBoxImageUrl = await uploadToImageKit(base64, fileName);
        } catch (imgErr) {
          console.warn('Failed box image upload to ImageKit on submit, using preview URL fallback:', imgErr);
        }
      } else if (isCustomisation && boxImageUrl && boxImageUrl.startsWith('data:')) {
        try {
          finalBoxImageUrl = await uploadToImageKit(boxImageUrl, `box_pkg_${Date.now()}.png`);
        } catch (imgErr) {
          console.warn('Fallback saving box image URL:', imgErr);
        }
      }

      const creatorName = employeeProfile?.name || (user?.email ? user.email.split('@')[0] : 'Staff');
      const creatorId = employeeProfile?.id || employeeProfile?.empId || user?.uid || 'staff';
      const creatorRole = employeeProfile?.isSuperAdmin || (user?.email && !employeeProfile) ? 'SuperAdmin' : 'Employee';
      const savedNoOfBoxes = numericNoOfBoxes;

      if (editingOrder) {
        // Update existing order
        await updateDoc(doc(db, 'orders', editingOrder.id), sanitizeForFirestore({
          code: editingOrder.code,
          customerName: selectedCustomer.name,
          customerMobile: selectedCustomer.mobile,
          customerId: selectedCustomer.id,
          customerType: selectedCustomer.type,
          slot: orderSlot,
          orderTime: editingOrder.orderTime || timeStr,
          orderDate: editingOrder.orderDate || (selectedDate && selectedDate !== 'All' ? selectedDate : getTodayDateStr()),
          manufacturingDate: mfgDate,
          expectedDeliveryDate: expDeliveryDate,
          isCustomisation: isCustomisation,
          customisationDetails: isCustomisation
            ? {
                noOfBoxes: savedNoOfBoxes,
                boxType: selectedBoxObj?.name || boxType,
                boxPrice: selectedBoxPrice,
                boxImageUrl: finalBoxImageUrl,
                shrinkType: shrinkType,
                shrinkPrice: selectedShrinkPrice,
                hasShrink: shrinkType !== 'None' && selectedShrinkPrice > 0,
                stickerType: stickerType,
                stickerPrice: selectedStickerPrice,
                hasSticker: stickerType !== 'None' && selectedStickerPrice > 0,
              }
            : null,
          items: validItems,
          totalItems: validItems.length,
          subTotal: subTotal,
          noOfBoxes: savedNoOfBoxes,
          boxChargesTotal: isCustomisation ? boxChargesTotal : 0,
          stickerChargesTotal: isCustomisation ? stickerChargesTotal : 0,
          shrinkChargesTotal: isCustomisation ? shrinkChargesTotal : 0,
          packetChargesTotal: packetChargesTotal,
          packingCharges: !isCustomisation ? pCharges : 0,
          additionalCharges: addCharges,
          discountAmount: discountVal,
          totalAmount: grandTotal,
          receivedAmount: parseFloat(receivedAmount) || 0,
          paymentMode: paymentMode,
          paymentStatus: paymentStatus,
          orderStatus: orderStatus,
          updatedAt: serverTimestamp(),
        }));
      } else {
        // Create new order
        const targetOrderDate = selectedDate && selectedDate !== 'All' ? selectedDate : getTodayDateStr();
        await addDoc(collection(db, 'orders'), sanitizeForFirestore({
          code: orderCode,
          customerName: selectedCustomer.name,
          customerMobile: selectedCustomer.mobile,
          customerId: selectedCustomer.id,
          customerType: selectedCustomer.type,
          slot: orderSlot,
          orderTime: timeStr,
          orderDate: targetOrderDate,
          manufacturingDate: mfgDate,
          expectedDeliveryDate: expDeliveryDate,
          isCustomisation: isCustomisation,
          customisationDetails: isCustomisation
            ? {
                noOfBoxes: savedNoOfBoxes,
                boxType: selectedBoxObj?.name || boxType,
                boxPrice: selectedBoxPrice,
                boxImageUrl: finalBoxImageUrl,
                shrinkType: shrinkType,
                shrinkPrice: selectedShrinkPrice,
                hasShrink: shrinkType !== 'None' && selectedShrinkPrice > 0,
                stickerType: stickerType,
                stickerPrice: selectedStickerPrice,
                hasSticker: stickerType !== 'None' && selectedStickerPrice > 0,
              }
            : null,
          items: validItems,
          totalItems: validItems.length,
          subTotal: subTotal,
          noOfBoxes: savedNoOfBoxes,
          boxChargesTotal: isCustomisation ? boxChargesTotal : 0,
          stickerChargesTotal: isCustomisation ? stickerChargesTotal : 0,
          shrinkChargesTotal: isCustomisation ? shrinkChargesTotal : 0,
          packetChargesTotal: packetChargesTotal,
          packingCharges: !isCustomisation ? pCharges : 0,
          additionalCharges: addCharges,
          discountAmount: discountVal,
          totalAmount: grandTotal,
          receivedAmount: parseFloat(receivedAmount) || 0,
          paymentMode: paymentMode,
          paymentStatus: paymentStatus,
          orderStatus: orderStatus,
          createdBy: creatorName,
          createdById: creatorId,
          creatorRole: creatorRole,
          createdAt: serverTimestamp(),
        }));

        // Reset date filter to 'All' or current order date so newly created order is immediately visible
        if (selectedDate !== 'All' && selectedDate !== targetOrderDate) {
          setSelectedDate('All');
        }
      }

      toast.success(
        editingOrder ? 'Order Updated' : 'Order Created',
        editingOrder ? `Order #${editingOrder.code} updated successfully.` : 'New order recorded in system.'
      );

      setEditingOrder(null);
      setIsAddOrderModalOpen(false);
    } catch (err: any) {
      console.error('Failed to save order:', err);
      setFirebaseError(err?.message || 'Failed to save order');
      toast.error('Order Save Failed', err?.message || 'Failed to save order to Firebase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Fast Quick Status Update on Order Card
  const handleUpdateOrderStatus = async (orderId: string, newStatus: OrderStatus) => {
    try {
      const docRef = doc(db, 'orders', orderId);
      await updateDoc(docRef, {
        orderStatus: newStatus,
        updatedAt: serverTimestamp(),
      });
      toast.success('Status Updated', `Order status changed to ${newStatus}`);
      setUpdatingStatusOrder(null);
    } catch (err: any) {
      console.error('Failed to update status:', err);
      toast.error('Update Failed', err?.message || 'Could not update order status.');
    }
  };

  // Delete Order
  const handleConfirmDeleteOrder = async () => {
    if (!deletingOrder) return;
    if (!isAdmin) {
      const ord = deletingOrder;
      setDeletingOrder(null);
      setAuthModalState({
        isOpen: true,
        order: ord,
        action: 'delete',
      });
      return;
    }
    try {
      setIsDeleting(true);
      await deleteDoc(doc(db, 'orders', deletingOrder.id));
      toast.success('Order Deleted', `Order #${deletingOrder.code} was deleted successfully.`);
      setDeletingOrder(null);
    } catch (err: any) {
      console.error('Failed to delete order:', err);
      toast.error('Delete Failed', err?.message || 'Could not delete order.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Customer Search Filtered Results
  const filteredCustomersSearch = customerSearchTerm.trim()
    ? customersMaster.filter((c) => {
      const term = customerSearchTerm.toLowerCase();
      return (
        c.name.toLowerCase().includes(term) ||
        c.mobile.toLowerCase().includes(term) ||
        c.code.toLowerCase().includes(term)
      );
    })
    : [];

  // Filter orders by date, orderStatusFilter, paymentStatusFilter, and searchTerm
  const filteredOrders = orders.filter((order) => {
    // 1. Date Filter (Single date or Custom Range)
    if (!matchesDateFilter(order)) {
      return false;
    }

    // 2. Order Status Filter (default 'All')
    if (orderStatusFilter !== 'All') {
      if (order.orderStatus !== orderStatusFilter) {
        return false;
      }
    }

    // 3. Payment Status Filter (default 'All')
    if (paymentStatusFilter !== 'All') {
      if (order.paymentStatus !== paymentStatusFilter) {
        return false;
      }
    }

    // 4. Order Type Filter (Customisation & Transport & Festival)
    if (orderTypeFilter === 'Customisation') {
      if (!order.isCustomisation) {
        return false;
      }
    } else if (orderTypeFilter === 'Transport') {
      if (!order.isTransportRequired) {
        return false;
      }
    } else if (orderTypeFilter === 'Festival') {
      const isFestival = Boolean(
        (order as any).isFestivalOrder ||
        (order.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)
      );
      if (!isFestival) {
        return false;
      }
    } else if (orderTypeFilter === 'Both') {
      if (!order.isCustomisation || !order.isTransportRequired) {
        return false;
      }
    } else if (orderTypeFilter === 'Standard') {
      if (order.isCustomisation || order.isTransportRequired) {
        return false;
      }
    }

    // 5. Item Filter
    if (selectedItemFilter && selectedItemFilter !== 'All') {
      const targetLower = selectedItemFilter.trim().toLowerCase();
      const hasItem = (order.items || []).some((it: any) => {
        const name = (it.itemName || it.name || it.item || '').toString().trim().toLowerCase();
        const id = (it.itemId || it.id || '').toString().trim().toLowerCase();
        const code = (it.itemCode || it.code || '').toString().trim().toLowerCase();
        return name === targetLower || id === targetLower || code === targetLower;
      });
      if (!hasItem) {
        return false;
      }
    }

    // 6. Search Filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const codeMatch = (order.code || '').toLowerCase().includes(term);
      const custMatch = (order.customerName || '').toLowerCase().includes(term);
      const mobMatch = (order.customerMobile || '').toLowerCase().includes(term);
      const customMatch = (term === 'custom' || term === 'customisation') && Boolean(order.isCustomisation);
      const transportMatch = (term === 'transport' || term === 'delivery') && Boolean(order.isTransportRequired);
      if (!codeMatch && !custMatch && !mobMatch && !customMatch && !transportMatch) {
        return false;
      }
    }

    return true;
  });

  // Pagination states (24 items per page)
  const [currentPage, setCurrentPage] = useState(1);
  const [slotPages, setSlotPages] = useState<Record<string, number>>({});

  // Reset pagination to page 1 on filter changes
  useEffect(() => {
    setCurrentPage(1);
    setSlotPages({});
  }, [selectedDate, dateFilterMode, fromDate, toDate, orderStatusFilter, paymentStatusFilter, orderTypeFilter, selectedItemFilter, searchTerm]);

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * 24;
    return filteredOrders.slice(start, start + 24);
  }, [filteredOrders, currentPage]);

  // Calculate Aggregated Item Breakdown for Selected Slot Analytics Modal
  const slotAnalyticsData = useMemo(() => {
    if (!selectedSlotForAnalytics) return { items: [], totalOrders: 0, totalRevenue: 0, totalUnitsCount: 0 };
    const slotOrders = filteredOrders.filter((o) => o.slot === selectedSlotForAnalytics);

    const map = new Map<string, {
      itemId: string;
      itemCode?: string;
      itemName: string;
      category?: string;
      unit: string;
      totalQuantity: number;
      totalAmount: number;
      orders: {
        orderId: string;
        orderCode: string;
        customerName: string;
        quantity: number;
        notes?: string;
      }[];
    }>();

    let revenue = 0;

    slotOrders.forEach((order) => {
      revenue += (order.totalAmount || 0);
      (order.items || []).forEach((it: any) => {
        const name = (it.itemName || it.name || 'Unnamed Item').trim();
        const unit = (it.unit || 'KG').toUpperCase();
        const key = `${name.toLowerCase()}__${unit.toLowerCase()}`;
        const qty = parseFloat(it.quantity || it.qty || 0) || 0;
        const price = parseFloat(it.unitPrice || it.price || it.rate || 0) || 0;
        const lineTotal = parseFloat(it.lineTotal || it.amount || 0) || (qty * price);

        if (!map.has(key)) {
          map.set(key, {
            itemId: it.itemId || key,
            itemCode: it.itemCode || '',
            itemName: name,
            category: it.category || 'General',
            unit: unit,
            totalQuantity: 0,
            totalAmount: 0,
            orders: [],
          });
        }

        const entry = map.get(key)!;
        entry.totalQuantity = Math.round((entry.totalQuantity + qty) * 100) / 100;
        entry.totalAmount = Math.round((entry.totalAmount + lineTotal) * 100) / 100;
        entry.orders.push({
          orderId: order.id,
          orderCode: order.code || '#ORD',
          customerName: order.customerName || 'Customer',
          quantity: qty,
          notes: it.manufacturingDescription || it.packingDescription || '',
        });
      });
    });

    const items = Array.from(map.values()).sort((a, b) => b.totalQuantity - a.totalQuantity);
    const totalUnitsCount = items.reduce((sum, it) => sum + it.totalQuantity, 0);

    return {
      items,
      totalOrders: slotOrders.length,
      totalRevenue: revenue,
      totalUnitsCount: Math.round(totalUnitsCount * 100) / 100,
    };
  }, [selectedSlotForAnalytics, filteredOrders]);

  const filteredSlotAnalyticsItems = slotAnalyticsData.items.filter((item) => {
    if (!slotAnalyticsSearchTerm.trim()) return true;
    const q = slotAnalyticsSearchTerm.toLowerCase().trim();
    return (
      item.itemName.toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      (item.itemCode || '').toLowerCase().includes(q)
    );
  });

  // Calculate Date-filtered counts for Customisation and Transport
  const customOrdersCount = useMemo(() => {
    return orders.filter((o) => {
      if (!matchesDateFilter(o)) return false;
      return Boolean(o.isCustomisation);
    }).length;
  }, [orders, matchesDateFilter]);

  const transportOrdersCount = useMemo(() => {
    return orders.filter((o) => {
      if (!matchesDateFilter(o)) return false;
      return Boolean(o.isTransportRequired);
    }).length;
  }, [orders, matchesDateFilter]);

  const festivalOrdersCount = useMemo(() => {
    return orders.filter((o) => {
      if (!matchesDateFilter(o)) return false;
      return Boolean(
        (o as any).isFestivalOrder ||
        (o.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)
      );
    }).length;
  }, [orders, matchesDateFilter]);

  // Calculate Order Statistics for Summary Bar from filtered orders
  const totalOrdersCount = filteredOrders.length;
  const totalAmountSum = filteredOrders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);
  const confirmedCount = filteredOrders.filter((o) => {
    const s = o.orderStatus || (o as any).status || '';
    return s === 'Confirmed' || s === 'Order Created';
  }).length;
  const pendingCount = filteredOrders.filter((o) => {
    const s = o.orderStatus || (o as any).status || '';
    return s === 'Pending' || o.paymentStatus === 'Pending';
  }).length;
  const processingCount = filteredOrders.filter((o) => {
    const s = (o.orderStatus || (o as any).status || '').toString();
    return s === 'Processing' || s.includes('Started');
  }).length;
  const deliveredCount = filteredOrders.filter((o) => {
    const s = o.orderStatus || (o as any).status || '';
    return s === 'Delivered';
  }).length;

  const orderTypeOptions: CustomSelectOption[] = [
    { value: 'All', label: 'All Order Types' },
    { value: 'Customisation', label: '📦 Customisation Orders' },
    { value: 'Transport', label: '🚚 Transport Orders' },
    { value: 'Festival', label: '🎁 Festival Orders' },
    { value: 'Both', label: '📦+🚚 Custom & Transport' },
    { value: 'Standard', label: 'Standard Orders' },
  ];

  const orderStatusOptions: CustomSelectOption[] = [
    { value: 'All', label: 'All Order Statuses' },
    ...ALL_ORDER_STATUSES.map((s) => ({ value: s, label: s })),
  ];

  const paymentStatusOptions: CustomSelectOption[] = [
    { value: 'All', label: 'All Payment Statuses' },
    { value: 'Pending', label: 'Pending' },
    { value: 'Partial', label: 'Partial' },
    { value: 'Completed', label: 'Completed' },
  ];

  return (
    <div className="w-full flex flex-col gap-4 font-sans pb-10">

      {/* ── 1. PAGE HEADER & ACTION BAR ─────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#e6f4f5] border border-[#cce8eb] text-[#02626D] flex items-center justify-center flex-shrink-0 shadow-2xs">
            <ShoppingBag size={20} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Orders</h1>
            <p className="text-xs text-slate-500 font-normal">Manage, filter, and track manufacturing and delivery time slots</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => toast.info('Exporting Orders', 'Generating orders CSV / Excel export...')}
            className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-4 py-2 h-9 rounded-xl border border-slate-200/90 shadow-2xs transition-all cursor-pointer flex items-center gap-2"
          >
            <Download size={14} className="text-slate-500" />
            <span>Export</span>
          </button>
          <Link
            href="/orders/create"
            className="bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold px-4 py-2 h-9 rounded-xl shadow-2xs transition-all cursor-pointer flex items-center gap-1.5"
          >
            <Plus size={15} />
            <span>Create order</span>
          </Link>
        </div>
      </div>

      {/* ── 2. DATE NAVIGATION & FILTER TOOLBAR ───────────────────────────── */}
      <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/80 shadow-2xs flex flex-col gap-3.5">
        {/* Top Sub-row: Date Navigation Capsule & Quick Presets */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {dateFilterMode === 'range' ? (
            /* Custom Range Capsule (From & To) */
            <div className="flex items-center bg-white border border-[#02626D]/40 rounded-xl px-2.5 py-1 shadow-2xs gap-1.5 animate-in fade-in duration-150">
              {/* From Date */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">From</span>
                <CustomDatePicker
                  value={fromDate}
                  onChange={(d) => {
                    setFromDate(d);
                    if (toDate && d > toDate) {
                      setToDate(d);
                    }
                  }}
                  allowAll={false}
                  size="md"
                  placeholder="From Date"
                  className="border-0 shadow-none bg-transparent p-0"
                  buttonClassName="border-0 shadow-none bg-transparent hover:bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800"
                />
              </div>

              <span className="text-slate-300 font-bold px-0.5 text-xs">—</span>

              {/* To Date */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">To</span>
                <CustomDatePicker
                  value={toDate}
                  onChange={(d) => {
                    setToDate(d);
                    if (fromDate && d < fromDate) {
                      setFromDate(d);
                    }
                  }}
                  allowAll={false}
                  size="md"
                  placeholder="To Date"
                  className="border-0 shadow-none bg-transparent p-0"
                  buttonClassName="border-0 shadow-none bg-transparent hover:bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800"
                />
              </div>
            </div>
          ) : (
            /* Single Date Capsule with Prev/Next buttons */
            <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2 py-1 shadow-2xs">
              <CustomDatePicker
                value={selectedDate}
                onChange={(d) => {
                  setSelectedDate(d);
                  if (d === 'All') {
                    setDateFilterMode('all');
                  } else {
                    setDateFilterMode('single');
                  }
                }}
                allowAll={true}
                size="md"
                className="border-0 shadow-none bg-transparent p-0"
                buttonClassName="border-0 shadow-none bg-transparent hover:bg-slate-50 px-2 py-1 text-xs font-bold"
              />
              <div className="flex items-center border-l border-slate-200 pl-1.5 ml-1.5 gap-0.5">
                <button
                  type="button"
                  onClick={handlePrevDay}
                  className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                  title="Previous Day"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleNextDay}
                  className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                  title="Next Day"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          )}

          {/* Today Button */}
          <button
            type="button"
            onClick={() => {
              setDateFilterMode('single');
              setSelectedDate(getTodayDateStr());
            }}
            className={`px-3.5 py-1.5 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dateFilterMode === 'single' && selectedDate === getTodayDateStr()
                ? 'bg-[#d9eff1] text-[#02626D] border border-[#b2e0e4] shadow-2xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Today
          </button>

          {/* Custom Range Button */}
          <button
            type="button"
            onClick={() => {
              if (dateFilterMode === 'range') {
                setDateFilterMode('single');
              } else {
                setDateFilterMode('range');
                if (!fromDate) setFromDate(selectedDate !== 'All' ? selectedDate : getTodayDateStr());
                if (!toDate) setToDate(getTodayDateStr());
              }
            }}
            className={`px-3.5 py-1.5 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              dateFilterMode === 'range'
                ? 'bg-[#d9eff1] text-[#02626D] border border-[#b2e0e4] shadow-2xs font-extrabold'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
            title="Filter orders by Custom From & To Date Range"
          >
            <Calendar size={13} className={dateFilterMode === 'range' ? 'text-[#02626D]' : 'text-slate-500'} />
            <span>Custom Range (From - To)</span>
          </button>

          {/* Quick presets when in Range Mode */}
          {dateFilterMode === 'range' && (
            <div className="flex items-center gap-1.5 animate-in fade-in duration-150">
              <button
                type="button"
                onClick={handleSetLast7Days}
                className="px-2.5 py-1 h-9 rounded-xl text-[11px] font-semibold bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                title="Filter Last 7 Days"
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={handleSetThisMonth}
                className="px-2.5 py-1 h-9 rounded-xl text-[11px] font-semibold bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                title="Filter This Month"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => setDateFilterMode('single')}
                className="px-2.5 py-1 h-9 rounded-xl text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors cursor-pointer flex items-center gap-1"
                title="Switch back to Single Day view"
              >
                <X size={12} className="text-slate-400" />
                <span>Single Day</span>
              </button>
            </div>
          )}

          {/* All Dates Button */}
          <button
            type="button"
            onClick={() => {
              setDateFilterMode('all');
              setSelectedDate('All');
            }}
            className={`px-3.5 py-1.5 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dateFilterMode === 'all' || selectedDate === 'All'
                ? 'bg-[#d9eff1] text-[#02626D] border border-[#b2e0e4] shadow-2xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            All Dates
          </button>
        </div>

        {/* Bottom Sub-row: Dropdown Filters & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-3 flex-wrap">
            {/* TYPE Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">TYPE</span>
              <CustomSelect
                options={orderTypeOptions}
                value={orderTypeFilter}
                onChange={setOrderTypeFilter}
                icon={<Boxes size={13} className="text-slate-500" />}
                size="sm"
                buttonClassName="h-9 text-xs font-semibold border-slate-200 rounded-xl bg-white shadow-2xs px-3"
              />
            </div>

            {/* STATUS Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">STATUS</span>
              <CustomSelect
                options={orderStatusOptions}
                value={orderStatusFilter}
                onChange={setOrderStatusFilter}
                icon={<Filter size={13} className="text-slate-500" />}
                size="sm"
                buttonClassName="h-9 text-xs font-semibold border-slate-200 rounded-xl bg-white shadow-2xs px-3"
              />
            </div>

            {/* PAYMENT Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">PAYMENT</span>
              <CustomSelect
                options={paymentStatusOptions}
                value={paymentStatusFilter}
                onChange={setPaymentStatusFilter}
                icon={<Tag size={13} className="text-slate-500" />}
                size="sm"
                buttonClassName="h-9 text-xs font-semibold border-slate-200 rounded-xl bg-white shadow-2xs px-3"
              />
            </div>

            {/* ITEM Filter */}
            <div className="relative" ref={itemFilterDropdownRef}>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">ITEM</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsItemFilterDropdownOpen((prev) => !prev);
                    setItemFilterSearchQuery('');
                  }}
                  className={`h-9 px-3 text-xs font-semibold rounded-xl border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                    selectedItemFilter !== 'All'
                      ? 'bg-[#02626D] text-white border-[#02626D] font-bold shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                  title="Filter orders by specific item"
                >
                  <Package size={13} className={selectedItemFilter !== 'All' ? 'text-white' : 'text-slate-500'} />
                  <span className="max-w-[110px] sm:max-w-[140px] truncate">
                    {selectedItemFilter === 'All' ? 'All Items' : selectedItemFilter}
                  </span>
                  {selectedItemFilter !== 'All' ? (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItemFilter('All');
                      }}
                      className="ml-0.5 p-0.5 hover:bg-white/20 rounded-full transition-colors"
                      title="Clear item filter"
                    >
                      <X size={12} />
                    </span>
                  ) : (
                    <ChevronDown size={12} className="text-slate-400" />
                  )}
                </button>
              </div>

              {isItemFilterDropdownOpen && (
                <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1 w-64 sm:w-72 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden flex flex-col max-h-80 animate-in fade-in zoom-in-95 duration-100">
                  {/* Search Input inside Dropdown */}
                  <div className="p-2 border-b border-slate-100 bg-slate-50">
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search items..."
                        value={itemFilterSearchQuery}
                        onChange={(e) => setItemFilterSearchQuery(e.target.value)}
                        autoFocus
                        className="w-full pl-7 pr-7 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#02626D] text-slate-800"
                      />
                      {itemFilterSearchQuery && (
                        <button
                          onClick={() => setItemFilterSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Item List */}
                  <div className="overflow-y-auto flex-1 divide-y divide-slate-50 py-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItemFilter('All');
                        setIsItemFilterDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                        selectedItemFilter === 'All' ? 'bg-[#02626D]/10 text-[#02626D] font-bold' : 'text-slate-700'
                      }`}
                    >
                      <span>All Items</span>
                      {selectedItemFilter === 'All' && <Check size={13} className="text-[#02626D]" />}
                    </button>

                    {filteredUniqueItemsForDropdown.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400">No items match &quot;{itemFilterSearchQuery}&quot;</div>
                    ) : (
                      filteredUniqueItemsForDropdown.map((it, idx) => {
                        const isSelected = selectedItemFilter.toLowerCase() === it.name.toLowerCase();
                        return (
                          <button
                            key={`${it.id}__${it.name.toLowerCase()}__${idx}`}
                            type="button"
                            onClick={() => {
                              setSelectedItemFilter(it.name);
                              setIsItemFilterDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                              isSelected ? 'bg-[#02626D]/10 text-[#02626D] font-bold' : 'text-slate-700'
                            }`}
                          >
                            <div className="truncate mr-2">
                              <span className="block truncate">{it.name}</span>
                              {it.code && <span className="text-[10px] text-slate-400 font-mono">{it.code}</span>}
                            </div>
                            {isSelected && <Check size={13} className="text-[#02626D] flex-shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Reset Filters Button */}
            {(dateFilterMode === 'range' || (dateFilterMode === 'single' && selectedDate !== getTodayDateStr()) || dateFilterMode === 'all' || orderTypeFilter !== 'All' || orderStatusFilter !== 'All' || paymentStatusFilter !== 'All' || selectedItemFilter !== 'All' || searchTerm !== '') && (
              <button
                type="button"
                onClick={() => {
                  setDateFilterMode('single');
                  setSelectedDate(getTodayDateStr());
                  setFromDate(getTodayDateStr());
                  setToDate(getTodayDateStr());
                  setOrderTypeFilter('All');
                  setOrderStatusFilter('All');
                  setPaymentStatusFilter('All');
                  setSelectedItemFilter('All');
                  setItemFilterSearchQuery('');
                  setSearchTerm('');
                }}
                className="px-3 py-1 h-9 rounded-xl text-xs font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                title="Reset all filters to defaults"
              >
                Reset
              </button>
            )}
          </div>

          {/* Search Input on Right */}
          <div className="relative w-full sm:w-64">
            <input
              type="text"
              placeholder="Search orders..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-3.5 pr-8 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#02626D] bg-white h-9 shadow-2xs transition-colors"
            />
            <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* Active Custom Range Banner */}
        {dateFilterMode === 'range' && (
          <div className="bg-[#02626D]/5 border border-[#02626D]/20 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 shadow-2xs animate-in fade-in duration-150">
            <div className="flex items-center gap-2 flex-wrap">
              <Calendar size={13} className="text-[#02626D]" />
              <span className="text-xs text-slate-600">
                Filtered from <strong className="text-[#02626D] font-bold">{formatDisplayDate(fromDate)}</strong> to <strong className="text-[#02626D] font-bold">{formatDisplayDate(toDate)}</strong>
              </span>
              <span className="text-[11px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'} found
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDateFilterMode('single');
                setSelectedDate(getTodayDateStr());
              }}
              className="text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white hover:bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
              title="Reset back to Today"
            >
              <X size={12} />
              <span>Back to Today</span>
            </button>
          </div>
        )}

        {/* Active Item Filter Banner */}
        {selectedItemFilter !== 'All' && (
          <div className="bg-[#02626D]/5 border border-[#02626D]/20 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-[#02626D] animate-pulse" />
              <span className="text-xs text-slate-600">
                Filtered by item: <strong className="text-[#02626D] font-bold">{selectedItemFilter}</strong>
              </span>
              <span className="text-[11px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'} found
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedItemFilter('All')}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-rose-200 transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
            >
              <X size={12} />
              <span>Clear Item Filter</span>
            </button>
          </div>
        )}
      </div>

      {/* ── 3. FIVE KPI / METRICS CARDS ROW ─────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* 1. Total Orders Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#e6f4f5] text-[#02626D] flex items-center justify-center flex-shrink-0">
            <ShoppingBag size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium truncate">Total Orders</p>
            <div className="flex items-center gap-1.5 my-0.5">
              <h3 className="text-2xl font-black text-slate-900 leading-tight">{totalOrdersCount}</h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 flex items-center gap-0.5">
                <ArrowUp size={10} /> +12%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Filtered count</p>
          </div>
        </div>

        {/* 2. Confirmed Orders */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium truncate">Confirmed</p>
            <div className="flex items-center gap-1.5 my-0.5">
              <h3 className="text-2xl font-black text-slate-900 leading-tight">{confirmedCount}</h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 flex items-center gap-0.5">
                <ArrowUp size={10} /> +8%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Created/Confirmed</p>
          </div>
        </div>

        {/* 3. Pending Orders */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium truncate">Pending</p>
            <div className="flex items-center gap-1.5 my-0.5">
              <h3 className="text-2xl font-black text-slate-900 leading-tight">{pendingCount}</h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 flex items-center gap-0.5">
                <ArrowDown size={10} /> -3%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Status/Payment</p>
          </div>
        </div>

        {/* 4. Processing Orders */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
            <PackageCheck size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium truncate">Processing</p>
            <div className="flex items-center gap-1.5 my-0.5">
              <h3 className="text-2xl font-black text-slate-900 leading-tight">{processingCount}</h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 flex items-center gap-0.5">
                <ArrowDown size={10} /> 0%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">In workflow</p>
          </div>
        </div>

        {/* 5. Delivered Orders */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
            <Truck size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium truncate">Delivered</p>
            <div className="flex items-center gap-1.5 my-0.5">
              <h3 className="text-2xl font-black text-slate-900 leading-tight">{deliveredCount}</h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 flex items-center gap-0.5">
                <ArrowUp size={10} /> +15%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Completed</p>
          </div>
        </div>
      </div>

      {/* ── 4. NAVIGATION SUB-TABS & QUICK FILTER PILLS ──────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('slot')}
            className={`px-4 py-2 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'slot'
                ? 'bg-[#02626D] text-white shadow-2xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Orders by Slot ({filteredOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('list')}
            className={`px-4 py-2 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'list'
                ? 'bg-[#02626D] text-white shadow-2xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Orders List ({filteredOrders.length})
          </button>
        </div>

        {/* Quick Filter Pills for Customisation & Transport Orders */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">FILTER:</span>
          <button
            type="button"
            onClick={() => setOrderTypeFilter('All')}
            className={`px-3.5 py-1.5 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              orderTypeFilter === 'All'
                ? 'bg-white text-slate-900 shadow-2xs border border-slate-300'
                : 'text-slate-600 hover:bg-slate-100 border border-transparent'
            }`}
          >
            All Orders
          </button>
          <button
            type="button"
            onClick={() => setOrderTypeFilter(orderTypeFilter === 'Customisation' ? 'All' : 'Customisation')}
            className={`px-3.5 py-1.5 h-8 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
              orderTypeFilter === 'Customisation'
                ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                : 'bg-[#fbf7ff] text-purple-700 border-purple-200 hover:bg-purple-100/70'
            }`}
            title="Filter only Customisation orders"
          >
            <Boxes size={13} className={orderTypeFilter === 'Customisation' ? 'text-white' : 'text-purple-600'} />
            <span>Customisation ({customOrdersCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setOrderTypeFilter(orderTypeFilter === 'Transport' ? 'All' : 'Transport')}
            className={`px-3.5 py-1.5 h-8 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
              orderTypeFilter === 'Transport'
                ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                : 'bg-[#f0fbf9] text-teal-800 border-teal-200 hover:bg-teal-100/70'
            }`}
            title="Filter only Transport orders"
          >
            <Truck size={13} className={orderTypeFilter === 'Transport' ? 'text-white' : 'text-teal-700'} />
            <span>Transport ({transportOrdersCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setOrderTypeFilter(orderTypeFilter === 'Festival' ? 'All' : 'Festival')}
            className={`px-3.5 py-1.5 h-8 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
              orderTypeFilter === 'Festival'
                ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100/70'
            }`}
            title="Filter only Festival Box orders"
          >
            <Gift size={13} className={orderTypeFilter === 'Festival' ? 'text-white' : 'text-amber-700'} />
            <span>Festival Orders ({festivalOrdersCount})</span>
          </button>
        </div>
      </div>

      {/* ── 5. SLOT VIEW (Grid of 4 Time Slots) ──────────────────────────── */}
      {activeTab === 'slot' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {SLOT_TIMES.map((slotTime) => {
            const slotOrders = filteredOrders.filter((o) => o.slot === slotTime);
            const slotConfig = getSlotHeaderConfig(slotTime);

            return (
              <div
                key={slotTime}
                className={`${slotConfig.bg} rounded-2xl border p-3 flex flex-col space-y-3 shadow-2xs`}
              >
                {/* Slot Column Header */}
                <div className="flex items-center justify-between pb-0.5">
                  <div className="flex items-center gap-2">
                    {slotConfig.icon}
                    <span className="font-bold text-xs sm:text-sm text-slate-900">{slotTime}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-slate-200/70 text-slate-700">
                      {slotOrders.length}
                    </span>
                    {/* Analytics Button */}
                    <button
                      onClick={() => {
                        setSelectedSlotForAnalytics(slotTime);
                        setIsSlotAnalyticsModalOpen(true);
                        setSlotAnalyticsSearchTerm('');
                      }}
                      className="flex items-center justify-center h-7 w-7 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 shadow-2xs transition-colors cursor-pointer"
                      title={`View Item Quantity Analytics for ${slotTime}`}
                    >
                      <BarChart3 size={13} />
                    </button>
                    {/* Plus Button */}
                    <Link
                      href={`/orders/create?slot=${encodeURIComponent(slotTime)}&date=${encodeURIComponent(dateFilterMode === 'range' ? fromDate : (selectedDate !== 'All' ? selectedDate : ''))}`}
                      className="flex items-center justify-center h-7 w-7 rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs transition-colors cursor-pointer"
                      title={`Add Order for ${slotTime}`}
                    >
                      <Plus size={13} />
                    </Link>
                  </div>
                </div>

                {/* Order Cards List inside Slot (24 Items Per Page) */}
                <div className="space-y-2.5 flex-1">
                  {slotOrders.length === 0 ? (
                    <div className="py-12 text-center text-slate-400 text-xs font-medium bg-white/60 rounded-xl border border-dashed border-slate-200">
                      No orders in this slot
                    </div>
                  ) : (
                    (() => {
                      const currentSlotPage = slotPages[slotTime] || 1;
                      const slotPageSize = 24;
                      const paginatedSlotOrders = slotOrders.slice((currentSlotPage - 1) * slotPageSize, currentSlotPage * slotPageSize);
                      const totalSlotPages = Math.ceil(slotOrders.length / slotPageSize) || 1;

                      return (
                        <>
                          {paginatedSlotOrders.map((order) => (
                            <div
                              key={order.id}
                              onClick={() => navigateToOrder(order.id)}
                              className="bg-white border border-slate-200/80 hover:border-[#02626D]/50 rounded-xl p-3.5 shadow-2xs hover:shadow-xs transition-all space-y-2.5 relative group cursor-pointer"
                            >
                              {/* Top Row: Order Code & Total Amount */}
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-[#02626D] font-mono tracking-tight">{order.code}</span>
                                <span className="font-extrabold text-xs sm:text-sm text-slate-900">
                                  ₹ {(order.totalAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                </span>
                              </div>

                              {/* Created Date & Time Badge */}
                              {(() => {
                                const createdInfo = formatCreatedDateTime(order.createdAt, order.orderDate, order.orderTime);
                                return (
                                  <div className="flex items-center justify-between text-[10.5px] bg-slate-50/90 border border-slate-100 rounded-lg px-2.5 py-1 text-slate-600">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Calendar size={11} className="text-[#02626D] flex-shrink-0" />
                                      <span className="text-slate-400 text-[9.5px] font-medium uppercase tracking-wider">Created:</span>
                                      <span className="font-semibold text-slate-700 truncate">{createdInfo.dateStr}</span>
                                    </div>
                                    {createdInfo.timeStr && (
                                      <div className="flex items-center gap-1 text-slate-600 font-medium text-[10px] flex-shrink-0">
                                        <Clock size={10} className="text-slate-400" />
                                        <span>{createdInfo.timeStr}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Second Row: Customer Name & Status Badges */}
                              <div className="flex items-center justify-between gap-1.5">
                                <h4 className="text-xs font-bold text-slate-900 truncate max-w-[130px]" title={order.customerName}>
                                  {order.customerName}
                                </h4>
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {/* Payment Status Badge */}
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                      order.paymentStatus === 'Completed' || order.paymentStatus === 'Paid'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : order.paymentStatus === 'Partial'
                                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                                          : 'bg-amber-50 text-amber-700 border-amber-200'
                                    }`}
                                  >
                                    {order.paymentStatus === 'Paid' ? 'Completed' : order.paymentStatus}
                                  </span>

                                  {/* Order Status Badge */}
                                  {(() => {
                                    const osStyle = getOrderStatusBadgeStyle(order.orderStatus);
                                    return (
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${osStyle.bg} ${osStyle.text} ${osStyle.border}`}
                                      >
                                        {order.orderStatus}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>

                              {/* Third Row: Customisation, Transport and Festival badges if applicable */}
                              {(order.isCustomisation || order.isTransportRequired || (order as any).isFestivalOrder || (order.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)) && (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {Boolean((order as any).isFestivalOrder || (order.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)) && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                                      <Gift size={11} className="text-amber-600" />
                                      <span>Festival Box</span>
                                    </span>
                                  )}
                                  {order.isCustomisation && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                                      <Boxes size={11} className="text-purple-600" />
                                      <span>Customisation</span>
                                      {order.customisationDetails?.noOfBoxes ? (
                                        <span className="text-purple-900 font-extrabold">({order.customisationDetails.noOfBoxes}B)</span>
                                      ) : null}
                                    </span>
                                  )}
                                  {order.isTransportRequired && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 flex items-center gap-1">
                                      <Truck size={11} className="text-teal-600" />
                                      <span>Transport</span>
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Fourth Row: Product Item Tags */}
                              {order.items && order.items.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {order.items.slice(0, 3).map((it: any, iIdx: number) => {
                                    const itName = (it.itemName || it.name || 'Item').trim();
                                    const isSelected = selectedItemFilter.toLowerCase() === itName.toLowerCase();
                                    return (
                                      <button
                                        key={iIdx}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedItemFilter(isSelected ? 'All' : itName);
                                        }}
                                        className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors cursor-pointer max-w-[120px] truncate ${
                                          isSelected
                                            ? 'bg-[#02626D] text-white border-[#02626D] font-bold'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#02626D]/10 hover:text-[#02626D]'
                                        }`}
                                        title={`Filter orders with "${itName}"`}
                                      >
                                        {itName}
                                      </button>
                                    );
                                  })}
                                  {order.items.length > 3 && (
                                    <span className="text-[10px] text-slate-400 self-center font-medium">
                                      +{order.items.length - 3} more
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Fifth Row / Info: Items Count & Delivery Date / Time */}
                              <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                                <div className="flex items-center gap-1 font-medium text-slate-500">
                                  <Package size={13} className="text-slate-400" />
                                  <span>{order.totalItems || order.items?.length || 0} Items</span>
                                </div>
                                  <div className="flex items-center gap-1.5 font-medium text-slate-500">
                                  {(order.expectedDeliveryDate || ((selectedDate === 'All' || dateFilterMode === 'range') && order.orderDate)) && (
                                    <span className="text-[11px] text-slate-400 font-normal">
                                      {(() => {
                                        const dStr = order.expectedDeliveryDate || order.orderDate;
                                        if (!dStr) return '';
                                        const d = new Date(dStr + 'T00:00:00');
                                        if (isNaN(d.getTime())) return dStr;
                                        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
                                      })()}
                                    </span>
                                  )}
                                  <div className="flex items-center gap-1 font-medium text-slate-500">
                                    <Clock size={13} className="text-slate-400" />
                                    <span>{(order as any).deliveryTime || order.orderTime || '10:00 AM'}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Sixth Row: Action Buttons (View, Edit, Print, A4) */}
                              <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-slate-100/80">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigateToOrder(order.id);
                                  }}
                                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 hover:text-blue-800 border border-blue-200 transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-[0.98]"
                                  title="View Order Details"
                                >
                                  <Eye size={12} className="text-blue-600" />
                                  <span>View</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEditOrderModal(order);
                                  }}
                                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 hover:text-amber-900 border border-amber-200 transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-[0.98]"
                                  title="Edit Order"
                                >
                                  <Pencil size={12} className="text-amber-600" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePrintOrderSlip(order);
                                  }}
                                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800 border border-emerald-200 transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-[0.98]"
                                  title="Print Thermal Receipt (80mm)"
                                >
                                  <Printer size={12} className="text-emerald-600" />
                                  <span>Print</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setA4InvoiceOrder(order);
                                  }}
                                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 hover:text-indigo-800 border border-indigo-200 transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-[0.98]"
                                  title="Print A4 Tax Invoice"
                                >
                                  <FileText size={12} className="text-indigo-600" />
                                  <span>A4</span>
                                </button>
                              </div>
                            </div>
                          ))}

                          {totalSlotPages > 1 && (
                            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs gap-1">
                              <button
                                type="button"
                                disabled={currentSlotPage <= 1}
                                onClick={() => setSlotPages((prev) => ({ ...prev, [slotTime]: Math.max(1, currentSlotPage - 1) }))}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold cursor-pointer text-[11px] flex items-center gap-0.5 shadow-2xs"
                              >
                                <ChevronLeft size={12} /> Prev
                              </button>
                              <span className="text-[10px] font-bold text-slate-600">
                                Page {currentSlotPage} / {totalSlotPages} ({slotOrders.length})
                              </span>
                              <button
                                type="button"
                                disabled={currentSlotPage >= totalSlotPages}
                                onClick={() => setSlotPages((prev) => ({ ...prev, [slotTime]: Math.min(totalSlotPages, currentSlotPage + 1) }))}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold cursor-pointer text-[11px] flex items-center gap-0.5 shadow-2xs"
                              >
                                Next <ChevronRight size={12} />
                              </button>
                            </div>
                          )}
                        </>
                      );
                    })()
                  )}
                </div>

                {/* Footer Link */}
                <div className="pt-1 text-center">
                  <button
                    onClick={() => setActiveTab('list')}
                    className="text-xs font-bold text-[#02626D] hover:text-[#014d56] transition-colors cursor-pointer"
                  >
                    View all {slotOrders.length} orders →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── 5. LIST VIEW TAB ────────────────────────────────────────── */}
      {activeTab === 'list' && (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Showing {filteredOrders.length} of {orders.length} total orders
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1020px]">
              <thead>
                <tr className="bg-[#f7f7f8] border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4 sm:px-6">Order Code</th>
                  <th className="py-2.5 px-4">Created Date & Time</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Slot Time</th>
                  <th className="py-2.5 px-4">Items Count</th>
                  <th className="py-2.5 px-4">Total Amount</th>
                  <th className="py-2.5 px-4">Payment Status</th>
                  <th className="py-2.5 px-4">Order Status</th>
                  <th className="py-2.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400 font-medium">
                      No orders found matching the selected date and status filters.
                    </td>
                  </tr>
                ) : (
                  paginatedOrders.map((order) => {
                    const createdInfo = formatCreatedDateTime(order.createdAt, order.orderDate, order.orderTime);
                    return (
                      <tr
                        key={order.id}
                        onClick={() => navigateToOrder(order.id)}
                        className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 sm:px-6 font-bold text-[#02626D] font-mono">{order.code}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-slate-800 font-semibold text-xs">
                            <Calendar size={12} className="text-[#02626D] flex-shrink-0" />
                            <span>{createdInfo.dateStr}</span>
                          </div>
                          {createdInfo.timeStr && (
                            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] mt-0.5">
                              <Clock size={11} className="text-slate-400 flex-shrink-0" />
                              <span>{createdInfo.timeStr}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{order.customerName}</div>
                        {(order.isCustomisation || order.isTransportRequired || (order as any).isFestivalOrder || (order.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)) && (
                          <div className="flex items-center gap-1 flex-wrap mt-1">
                            {Boolean((order as any).isFestivalOrder || (order.items || []).some((it: any) => it.isFestivalBox || it.festivalBoxDetails)) && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                                <Gift size={10} className="text-amber-600" />
                                <span>Festival</span>
                              </span>
                            )}
                            {order.isCustomisation && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                                <Boxes size={10} />
                                <span>Customisation</span>
                                {order.customisationDetails?.noOfBoxes ? (
                                  <span className="text-purple-900 font-extrabold">({order.customisationDetails.noOfBoxes} {order.customisationDetails.noOfBoxes === 1 ? 'Box' : 'Boxes'})</span>
                                ) : null}
                              </span>
                            )}
                            {order.isTransportRequired && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 flex items-center gap-1">
                                <Truck size={10} />
                                <span>Transport</span>
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{order.slot}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <div className="font-medium text-slate-700">{order.totalItems || order.items?.length || 0} Items</div>
                        {order.items && order.items.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1 max-w-[200px]">
                            {order.items.slice(0, 3).map((it: any, iIdx: number) => {
                              const itName = (it.itemName || it.name || 'Item').trim();
                              const isSelected = selectedItemFilter.toLowerCase() === itName.toLowerCase();
                              return (
                                <button
                                  key={iIdx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedItemFilter(isSelected ? 'All' : itName);
                                  }}
                                  className={`text-[9.5px] px-1.5 py-0.5 rounded border transition-colors cursor-pointer max-w-[100px] truncate ${
                                    isSelected
                                      ? 'bg-[#02626D] text-white border-[#02626D] font-bold'
                                      : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-[#02626D]/10 hover:text-[#02626D]'
                                  }`}
                                  title={`Filter by "${itName}"`}
                                >
                                  {itName}
                                </button>
                              );
                            })}
                            {order.items.length > 3 && (
                              <span className="text-[9.5px] text-slate-400 self-center">
                                +{order.items.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">₹ {order.totalAmount}</td>
                      <td className="py-3 px-4">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          order.paymentStatus === 'Completed'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : order.paymentStatus === 'Partial'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {(() => {
                          const osStyle = getOrderStatusBadgeStyle(order.orderStatus);
                          return (
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${osStyle.bg} ${osStyle.text} ${osStyle.border}`}>
                              {order.orderStatus}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={(e) => { e.stopPropagation(); navigateToOrder(order.id); }}
                            className="flex items-center justify-center h-7 w-7 rounded-lg text-slate-600 bg-white hover:bg-slate-50 transition-colors cursor-pointer border border-slate-300 shadow-2xs"
                            title="View Order Details"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handlePrintOrderSlip(order); }}
                            className="flex items-center justify-center h-7 w-7 rounded-lg text-[#02626D] bg-[#02626D]/10 hover:bg-[#02626D]/20 transition-colors cursor-pointer border border-[#02626D]/30 shadow-2xs"
                            title="Print Thermal Receipt (80mm)"
                          >
                            <Printer size={13} />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); setA4InvoiceOrder(order); }}
                            className="flex items-center justify-center h-7 w-7 rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors cursor-pointer border border-indigo-200 shadow-2xs font-bold text-[10px]"
                            title="Print A4 Tax Invoice"
                          >
                            <FileText size={13} />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleOpenEditOrderModal(order); }}
                            className="flex items-center justify-center h-7 w-7 rounded-lg text-slate-600 bg-white hover:bg-slate-50 transition-colors cursor-pointer border border-slate-300 shadow-2xs"
                            title="Edit Order"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDeleteOrderClick(order); }}
                            className="flex items-center justify-center h-7 w-7 rounded-lg text-rose-600 bg-white hover:bg-rose-50 transition-colors cursor-pointer border border-rose-200 shadow-2xs"
                            title="Delete Order"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          {/* 24 Items Per Page Pagination */}
          <Pagination
            currentPage={currentPage}
            totalItems={filteredOrders.length}
            pageSize={24}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* ── 8. INLINE ADD CUSTOMER MODAL ────────────────────────────── */}
      {isAddCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 font-sans">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 shadow-xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#02626D]/10 text-[#02626D] flex items-center justify-center">
                  <UserPlus size={15} />
                </div>
                <h3 className="text-sm font-bold text-slate-900">Add New Customer</h3>
              </div>
              <button onClick={() => setIsAddCustomerModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickCustomer} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Traders"
                  value={newCustomerForm.name}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })}
                  className="w-full px-3 py-1.5 h-8 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98765 43210"
                    value={newCustomerForm.mobileNumber}
                    onChange={(e) => setNewCustomerForm({ ...newCustomerForm, mobileNumber: e.target.value })}
                    className="w-full px-3 py-1.5 h-8 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#02626D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    placeholder="email@example.com"
                    value={newCustomerForm.email}
                    onChange={(e) => setNewCustomerForm({ ...newCustomerForm, email: e.target.value })}
                    className="w-full px-3 py-1.5 h-8 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#02626D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Full customer address..."
                  value={newCustomerForm.address}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, address: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddCustomerModalOpen(false)}
                  className="px-3 h-8 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-3.5 h-8 rounded-lg text-xs font-semibold bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs"
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Save Customer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 8.5. SELECT PRODUCT MODAL ────────────────────────────── */}
      {isAddItemSelectorOpen && (
        <div className="fixed inset-0 z-[200] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-5 shadow-xl border border-slate-200 space-y-3.5 animate-in fade-in zoom-in-95 duration-150 font-sans">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Select Product</h3>
                <p className="text-xs text-slate-500 mt-0.5">Search and select a product for the order</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddItemSelectorOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <input
                type="text"
                autoFocus
                placeholder="Search products by name, code, or category..."
                value={productSearchQuery}
                onChange={(e) => setProductSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 h-8.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#02626D] font-medium bg-[#f7f7f8] focus:bg-white"
              />
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            {/* Product List Responsive Grid (4 items in a row, Favourites first) */}
            <div className="max-h-96 overflow-y-auto border border-slate-200/90 rounded-lg p-2 bg-slate-50/30 no-scrollbar">
              {filteredProductMasterForModal.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 font-medium">
                  No matching products found. Try a different search query.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {filteredProductMasterForModal.map((prod) => (
                    <div
                      key={prod.id}
                      onClick={() => handleSelectProductFromModal(prod)}
                      className="p-2.5 rounded-xl border border-slate-200 hover:border-[#02626D] hover:bg-white bg-white/80 shadow-2xs hover:shadow-xs transition-all cursor-pointer flex flex-col justify-between group select-none"
                    >
                      <div className="flex items-start justify-between gap-1.5 mb-1.5">
                        <div className="relative w-11 h-11 rounded-lg bg-slate-50 border border-slate-100 overflow-hidden flex-shrink-0 group-hover:border-[#02626D]/30">
                          <Image src={prod.imageUrl || '/prd-img.jpeg'} alt={prod.name} fill className="object-contain p-1" />
                        </div>
                        {prod.isFavorite && (
                          <span className="p-0.5 rounded-md bg-amber-50 text-amber-500 shadow-2xs" title="Favourite">
                            <Star size={12} className="fill-amber-400 text-amber-400" />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 group-hover:text-[#02626D] transition-colors truncate">
                          {prod.name}
                        </p>
                        <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                          <span className="font-mono">{prod.code}</span>
                          <span>•</span>
                          <span className="truncate">{prod.category}</span>
                        </div>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-[#02626D]">
                          ₹ {prod.price} <span className="text-[10px] text-slate-400 font-normal">/{prod.unit}</span>
                        </span>
                        <button
                          type="button"
                          className="px-2 h-5.5 rounded-md text-[10.5px] font-bold bg-[#02626D] text-white hover:bg-[#014d56] shadow-2xs transition-colors cursor-pointer"
                        >
                          Select
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs font-medium text-slate-500">
                Found {filteredProductMasterForModal.length} products
              </span>
              <button
                type="button"
                onClick={() => setIsAddItemSelectorOpen(false)}
                className="px-3 h-8 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer shadow-2xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. ORDER DETAILS → redirected to /orders/[id] page ────── */}

      {/* ── 10. CUSTOM DELETE CONFIRMATION MODAL ────────────────────── */}
      {deletingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete Order</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete order <strong className="text-slate-800">{deletingOrder.code}</strong> for {deletingOrder.customerName}?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setDeletingOrder(null)} className="px-3 h-8 rounded-lg text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-2xs">
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteOrder}
                disabled={isDeleting}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-2xs disabled:opacity-50"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── OTP Authorization Modal for Non-Admin Edit / Delete ───── */}
      <OrderActionOtpModal
        isOpen={authModalState.isOpen}
        onClose={() => setAuthModalState((prev) => ({ ...prev, isOpen: false }))}
        order={
          authModalState.order
            ? {
                id: authModalState.order.id,
                code: authModalState.order.code || authModalState.order.id,
                customerName: authModalState.order.customerName,
                totalAmount: authModalState.order.totalAmount,
                orderDate: authModalState.order.orderDate,
              }
            : null
        }
        action={authModalState.action}
        requestedBy={employeeProfile?.name || user?.email?.split('@')[0] || 'Staff'}
        onAuthorized={handleAuthOtpSuccess}
      />

      {/* ── 11. SLOT ITEM QUANTITY ANALYTICS MODAL ────────────────── */}
      {isSlotAnalyticsModalOpen && selectedSlotForAnalytics && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150 font-sans">
          <div className="bg-white rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            
            {/* Modal Header Bar */}
            <div className="p-3.5 sm:p-4 border-b border-slate-200 flex items-center justify-between bg-[#f7f7f8]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#02626D] text-white flex items-center justify-center shadow-2xs">
                  <BarChart3 size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                      Slot Analytics & Item Breakdown
                    </h2>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-200 text-slate-800">
                      {selectedSlotForAnalytics}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Aggregated product quantities required for all orders in this delivery time slot
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsSlotAnalyticsModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Metric Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-white border-b border-slate-100">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Slot Orders</span>
                <p className="text-base font-extrabold text-slate-900 mt-0.5">{slotAnalyticsData.totalOrders}</p>
                <span className="text-[10px] text-slate-400 font-medium">Orders in slot</span>
              </div>
              <div className="p-3 rounded-lg bg-teal-50/60 border border-teal-100">
                <span className="text-[10px] font-bold uppercase text-teal-700 tracking-wider">Unique Items</span>
                <p className="text-base font-extrabold text-teal-800 mt-0.5">{slotAnalyticsData.items.length}</p>
                <span className="text-[10px] text-teal-600 font-medium">Product varieties</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold uppercase text-slate-600 tracking-wider">Total Quantity</span>
                <p className="text-base font-extrabold text-slate-900 mt-0.5">{slotAnalyticsData.totalUnitsCount}</p>
                <span className="text-[10px] text-slate-500 font-medium">Aggregated units</span>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-100">
                <span className="text-[10px] font-bold uppercase text-emerald-700 tracking-wider">Total Revenue</span>
                <p className="text-base font-extrabold text-emerald-800 mt-0.5">
                  ₹ {slotAnalyticsData.totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-emerald-600 font-medium">Slot order value</span>
              </div>
            </div>

            {/* Slot Category Capacity Breakdown Section */}
            {slotCategories.length > 0 && (() => {
              const slotOrders = filteredOrders.filter((o) => o.slot === selectedSlotForAnalytics);
              const catAnalytics = slotCategories.map((cat) => {
                const maxLimit = cat.slotLimits?.[selectedSlotForAnalytics as SlotTime] || 0;
                const assignedIds = new Set(cat.assignedItemIds || []);
                const assignedNames = new Set((cat.assignedItemNames || []).map((n) => n.toLowerCase()));

                let bookedQty = 0;
                slotOrders.forEach((order) => {
                  if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Rejected') return;
                  (order.items || []).forEach((it) => {
                    const itId = it.itemId || (it as any).id || '';
                    const itName = (it.itemName || (it as any).name || '').toLowerCase();
                    if (assignedIds.has(itId) || assignedNames.has(itName)) {
                      bookedQty += parseFloat(String(it.quantity || 0)) || 0;
                    }
                  });
                });

                const remaining = maxLimit > 0 ? maxLimit - bookedQty : Infinity;
                const percent = maxLimit > 0 ? Math.min(100, Math.round((bookedQty / maxLimit) * 100)) : 0;
                const isExceeded = maxLimit > 0 && bookedQty > maxLimit;

                return {
                  id: cat.id,
                  name: cat.name,
                  color: cat.color || '#02626D',
                  maxLimit,
                  bookedQty: Math.round(bookedQty * 10) / 10,
                  remaining: remaining !== Infinity ? Math.round(remaining * 10) / 10 : Infinity,
                  percent,
                  isExceeded,
                  hasLimit: maxLimit > 0,
                };
              });

              return (
                <div className="p-3.5 bg-slate-50/80 border-b border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Layers size={13} className="text-indigo-600" />
                      <span>Slot Category Capacity Breakdown</span>
                    </span>
                    <Link
                      href="/slot-categories"
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      Manage Limits →
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                    {catAnalytics.map((cat) => (
                      <div
                        key={cat.id}
                        className={`p-2.5 bg-white rounded-xl border transition-all ${
                          cat.isExceeded
                            ? 'border-rose-300 bg-rose-50/40 ring-1 ring-rose-300'
                            : 'border-slate-200 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-xs">
                          <span className="font-bold truncate max-w-[120px]" style={{ color: cat.color }}>
                            {cat.name}
                          </span>
                          {cat.hasLimit ? (
                            <span
                              className={`text-[9.5px] font-black px-1.5 py-0.2 rounded-md ${
                                cat.isExceeded
                                  ? 'bg-rose-100 text-rose-800'
                                  : cat.remaining <= cat.maxLimit * 0.2
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {cat.isExceeded ? `${Math.abs(cat.remaining)} KG Over!` : `${cat.remaining} KG Left`}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-medium">No Limit</span>
                          )}
                        </div>

                        {cat.hasLimit && (
                          <div className="space-y-1 mt-1.5">
                            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  cat.isExceeded
                                    ? 'bg-rose-500'
                                    : cat.percent >= 80
                                    ? 'bg-amber-500'
                                    : 'bg-[#02626D]'
                                }`}
                                style={{ width: `${Math.min(100, cat.percent)}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                              <span>Booked: {cat.bookedQty} KG</span>
                              <span>Max: {cat.maxLimit} KG</span>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Search Filter Bar */}
            <div className="p-3 sm:px-4 bg-slate-50/50 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={slotAnalyticsSearchTerm}
                  onChange={(e) => setSlotAnalyticsSearchTerm(e.target.value)}
                  placeholder="Search item name or category..."
                  className="w-full pl-8 pr-3 h-8 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#02626D]"
                />
              </div>
              <span className="text-xs font-semibold text-slate-500">
                Showing {filteredSlotAnalyticsItems.length} of {slotAnalyticsData.items.length} items
              </span>
            </div>

            {/* Item Aggregation Table */}
            <div className="flex-1 overflow-y-auto p-4">
              {filteredSlotAnalyticsItems.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-medium space-y-1">
                  <p className="text-sm font-bold text-slate-600">No items found</p>
                  <p>There are no products in this slot matching your query.</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#f7f7f8] border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                        <th className="py-2.5 px-3">Item Name</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3 text-center">Unit</th>
                        <th className="py-2.5 px-3 text-right">Total Quantity</th>
                        <th className="py-2.5 px-3 text-right">Total Amount</th>
                        <th className="py-2.5 px-3">Contributing Orders</th>
                        <th className="py-2.5 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredSlotAnalyticsItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItemFilter(item.itemName);
                                setIsSlotAnalyticsModalOpen(false);
                                setActiveTab('list');
                              }}
                              className="text-left font-bold text-[#02626D] hover:underline flex items-center gap-1 cursor-pointer"
                              title={`Click to filter orders containing "${item.itemName}"`}
                            >
                              <span>{item.itemName}</span>
                              {item.itemCode && (
                                <span className="text-[10px] text-slate-400 font-mono">({item.itemCode})</span>
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {item.category || 'General'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold text-slate-700">{item.unit}</td>
                          <td className="py-2.5 px-3 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-[#02626D]/10 text-[#02626D]">
                              {item.totalQuantity} {item.unit}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                            ₹ {item.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {item.orders.map((ord, oIdx) => (
                                <span
                                  key={oIdx}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsSlotAnalyticsModalOpen(false);
                                    navigateToOrder(ord.orderId);
                                  }}
                                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 hover:bg-[#02626D]/10 hover:border-[#02626D]/30 transition-colors cursor-pointer"
                                  title={`Click to view order: ${ord.customerName} - ${ord.quantity} ${item.unit}${ord.notes ? ` (${ord.notes})` : ''}`}
                                >
                                  <strong className="text-[#02626D] font-mono">{ord.orderCode}</strong> ({ord.quantity} {item.unit})
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItemFilter(item.itemName);
                                setIsSlotAnalyticsModalOpen(false);
                                setActiveTab('list');
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold text-white bg-[#02626D] hover:bg-[#014d56] rounded-lg transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                              title={`Filter all orders containing ${item.itemName}`}
                            >
                              View Orders ({item.orders.length})
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 px-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">
                Tip: Quantities represent total production requirement for <strong className="text-slate-800">{selectedSlotForAnalytics}</strong>.
              </span>
              <button
                onClick={() => setIsSlotAnalyticsModalOpen(false)}
                className="px-3 h-8 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white transition-colors cursor-pointer shadow-2xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ── 12. A4 TAX INVOICE PRINT PREVIEW MODAL ── */}
      <A4InvoiceModal
        isOpen={Boolean(a4InvoiceOrder)}
        onClose={() => setA4InvoiceOrder(null)}
        order={a4InvoiceOrder}
      />

    </div>
  );
}
