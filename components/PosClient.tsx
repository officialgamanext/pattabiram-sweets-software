'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Receipt,
  Search,
  Barcode,
  Printer,
  Bluetooth,
  Usb,
  Plus,
  Minus,
  Trash2,
  Bookmark,
  CheckCircle2,
  QrCode,
  CreditCard,
  Banknote,
  User,
  X,
  RefreshCw,
  ShoppingBag,
  Clock,
  Sparkles,
  ChevronRight,
  AlertCircle,
  FileText,
  SlidersHorizontal,
  ChevronDown,
  Check,
  Coins,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { usePrinter } from '@/context/PrinterContext';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/context/ToastContext';
import { useBusinessSettings, formatStoreAddress, formatStorePhone, calculateTax } from '@/lib/businessSettings';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import type { ItemRecord } from './ItemsClient';

export interface PosCartItem {
  id: string;
  itemId: string;
  code: string;
  name: string;
  price: number; // rate per unit/kg
  unit: string; // 'KG' | 'Piece' | 'Packet' | 'Litre'
  isWeight: boolean;
  quantity: number; // weight in kg OR pieces count
  totalAmount: number;
  weightGrams?: number; // e.g. 250, 500, 1000
  note?: string;
}

export interface SavedBill {
  id: string;
  billNo: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  items: PosCartItem[];
  paymentMode: 'Cash' | 'UPI' | 'Card' | 'Split' | string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  taxableAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  cgstPercent?: number;
  sgstPercent?: number;
  taxType?: 'inclusive' | 'exclusive';
  savedAt: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
}

export const PRESET_WEIGHTS = [
  { label: '250g', kg: 0.25 },
  { label: '500g', kg: 0.5 },
  { label: '1kg', kg: 1.0 },
  { label: '1.5kg', kg: 1.5 },
  { label: '2kg', kg: 2.0 },
  { label: '2.5kg', kg: 2.5 },
  { label: '3kg', kg: 3.0 },
  { label: '5kg', kg: 5.0 },
];

export function isWeightUnit(unitStr: string | undefined): boolean {
  if (!unitStr) return false;
  const u = unitStr.toLowerCase().trim();
  return (
    u === 'kg' ||
    u === 'kgs' ||
    u === 'kg.' ||
    u === 'g' ||
    u === 'gm' ||
    u === 'gms' ||
    u === 'gram' ||
    u === 'grams' ||
    u === 'litre' ||
    u === 'litres' ||
    u === 'liter' ||
    u === 'liters' ||
    u === 'l' ||
    u === 'lt' ||
    u.includes('kg') ||
    u.includes('gram') ||
    u.includes('gm') ||
    u.includes('litre') ||
    u.includes('liter')
  );
}

export default function PosClient() {
  // Products & Categories state from Firestore
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Business settings for dynamic bill header & footer
  const { settings: businessSettings } = useBusinessSettings();

  // Auth profile for cashier tracking
  const { user, employeeProfile } = useAuth();

  // Global Thermal Printer Subsystem Context
  const {
    isConnected: isPrinterConnected,
    printerType,
    printReceipt,
    printWindow,
  } = usePrinter();

  // Barcode State
  const [isBarcodeActive, setIsBarcodeActive] = useState<boolean>(true);
  const [barcodeInput, setBarcodeInput] = useState<string>('');

  // Cart State
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<'Cash' | 'UPI' | 'Card' | 'Split'>('UPI');
  const [posSplitCash, setPosSplitCash] = useState<string>('');
  const [posSplitUPI, setPosSplitUPI] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);

  // Customer Selection State
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState<boolean>(false);
  const [customCustomerName, setCustomCustomerName] = useState<string>('');
  const [customCustomerPhone, setCustomCustomerPhone] = useState<string>('');

  // Modal State: Weight & Amount Calculator
  const [activeWeightItem, setActiveWeightItem] = useState<ItemRecord | null>(null);
  const [editingCartItemIndex, setEditingCartItemIndex] = useState<number | null>(null);
  const [inputWeightKg, setInputWeightKg] = useState<string>('1.0');
  const [inputAmount, setInputAmount] = useState<string>('');

  // Saved Draft Bills State
  const [savedBills, setSavedBills] = useState<SavedBill[]>([]);
  const [showSavedBillsDrawer, setShowSavedBillsDrawer] = useState<boolean>(false);
  const [activeBillNo, setActiveBillNo] = useState<string>(`POS-${Date.now().toString().slice(-6)}`);

  // Receipt Modal State
  const [lastSettledBill, setLastSettledBill] = useState<SavedBill | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState<boolean>(false);

  // Mobile Flyout & Checkout Modal State
  const [isMobileCheckoutOpen, setIsMobileCheckoutOpen] = useState<boolean>(false);

  // Load Products from Firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'items'),
      (snapshot) => {
        const docs: ItemRecord[] = snapshot.docs.map((doc) => {
          const data = doc.data();
          const masterPrice = parseFloat(data.price || 0) || 0;
          const posPrice =
            data.posPrice !== undefined && data.posPrice !== null && !isNaN(parseFloat(data.posPrice))
              ? parseFloat(data.posPrice)
              : masterPrice;

          return {
            id: doc.id,
            ...data,
            price: posPrice, // Active POS counter price!
            posPrice: posPrice,
            posAvailable: data.posAvailable !== false,
          } as ItemRecord;
        });
        setItems(docs.filter((i) => i.status !== 'Inactive' && i.posAvailable !== false));
        setLoadingItems(false);
      },
      (error) => {
        console.error('Error fetching items for POS:', error);
        // Default fallback sample items if Firestore is empty
        setItems([
          { id: '1', code: 'SW-101', name: 'Moti Choor Ladoo', price: 540, category: 'Sweets', unit: 'KG', status: 'Active' },
          { id: '2', code: 'SW-102', name: 'Kaju Katli Premium', price: 960, category: 'Sweets', unit: 'KG', status: 'Active' },
          { id: '3', code: 'SW-103', name: 'Gulab Jamun', price: 420, category: 'Sweets', unit: 'KG', status: 'Active' },
          { id: '4', code: 'SN-201', name: 'Special Mixture', price: 320, category: 'Savouries', unit: 'KG', status: 'Active' },
          { id: '5', code: 'SN-202', name: 'Murukku (Crispy)', price: 280, category: 'Savouries', unit: 'KG', status: 'Active' },
          { id: '6', code: 'PK-301', name: 'Ghee Mysore Pak Box (250g)', price: 180, category: 'Packets', unit: 'Piece', status: 'Active' },
          { id: '7', code: 'PK-302', name: 'Milk Peda Gift Box', price: 350, category: 'Packets', unit: 'Piece', status: 'Active' },
        ]);
        setLoadingItems(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load Customers from Firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'customers'),
      (snapshot) => {
        const docs: CustomerRecord[] = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as CustomerRecord[];
        setCustomers(docs);
      },
      () => {}
    );
    return () => unsubscribe();
  }, []);

  // Load Saved Draft Bills from Firestore or LocalStorage
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'pos_saved_bills'),
      (snapshot) => {
        const docs: SavedBill[] = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as SavedBill[];
        setSavedBills(docs);
      },
      () => {
        // Local storage fallback
        const local = localStorage.getItem('pos_saved_bills');
        if (local) {
          try {
            setSavedBills(JSON.parse(local));
          } catch {}
        }
      }
    );
    return () => unsubscribe();
  }, []);

  // Barcode Listener for USB Barcode Reader
  useEffect(() => {
    let barcodeBuffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing inside an input text field
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      const currentTime = Date.now();
      if (currentTime - lastKeyTime > 100) {
        barcodeBuffer = '';
      }
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        if (barcodeBuffer.length >= 2) {
          handleBarcodeScanned(barcodeBuffer.trim());
          barcodeBuffer = '';
        }
      } else if (e.key.length === 1) {
        barcodeBuffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items]);

  // Barcode Match Handler
  const handleBarcodeScanned = (code: string) => {
    const matched = items.find(
      (i) =>
        i.code.toLowerCase() === code.toLowerCase() ||
        i.id.toLowerCase() === code.toLowerCase() ||
        i.name.toLowerCase().includes(code.toLowerCase())
    );
    if (matched) {
      handleSelectProduct(matched);
    } else {
      toast.warning('Product Not Found', `No product found matching barcode: ${code}`);
    }
  };

  // Categories list derived from items
  const categories = useMemo(() => {
    const set = new Set<string>();
    set.add('All');
    items.forEach((i) => {
      if (i.category) set.add(i.category);
    });
    return Array.from(set);
  }, [items]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return items.filter((item) => {
      const matchCat = selectedCategory === 'All' || item.category === selectedCategory;
      const matchQuery =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.code.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [items, selectedCategory, searchQuery]);

  // Cart Item Map for Instant Active UI Highlight on Product Cards
  const cartItemMap = useMemo(() => {
    const map = new Map<string, PosCartItem>();
    cart.forEach((c) => {
      map.set(c.itemId, c);
    });
    return map;
  }, [cart]);

  // Cart Calculations
  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.totalAmount, 0);
  }, [cart]);

  const cartTaxCalculation = useMemo(() => {
    const net = Math.max(0, cartSubtotal - discountAmount);
    return calculateTax(net, businessSettings);
  }, [cartSubtotal, discountAmount, businessSettings]);

  const cartGrandTotal = cartTaxCalculation.finalAmount;
  const cartTax = cartTaxCalculation.totalTax;

  const totalItemCount = useMemo(() => {
    return cart.reduce((sum, i) => sum + (i.isWeight ? 1 : i.quantity), 0);
  }, [cart]);

  // Product Selection Handler (Weight Modal vs Direct Add)
  const handleSelectProduct = (item: ItemRecord) => {
    const isWeightType = isWeightUnit(item.unit);

    if (isWeightType) {
      setActiveWeightItem(item);
      setEditingCartItemIndex(null);
      const defaultKg = 1.0;
      setInputWeightKg('1.0');
      setInputAmount((item.price * defaultKg).toString());
    } else {
      // Piece item: direct add or increment count in cart
      setCart((prev) => {
        const existingIdx = prev.findIndex((ci) => ci.itemId === item.id);
        if (existingIdx >= 0) {
          const updated = [...prev];
          const newQty = updated[existingIdx].quantity + 1;
          updated[existingIdx] = {
            ...updated[existingIdx],
            quantity: newQty,
            totalAmount: updated[existingIdx].price * newQty,
          };
          return updated;
        } else {
          return [
            ...prev,
            {
              id: `cart-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
              itemId: item.id,
              code: item.code,
              name: item.name,
              price: item.price,
              unit: item.unit,
              isWeight: false,
              quantity: 1,
              totalAmount: item.price,
            },
          ];
        }
      });
    }
  };

  // Weight Modal Recalculation Handlers
  const handleWeightChange = (val: string) => {
    setInputWeightKg(val);
    const numericKg = parseFloat(val) || 0;
    const rate = activeWeightItem
      ? activeWeightItem.price
      : editingCartItemIndex !== null
      ? cart[editingCartItemIndex].price
      : 0;
    setInputAmount((numericKg * rate).toFixed(2));
  };

  const handleAmountChange = (val: string) => {
    setInputAmount(val);
    const numericAmount = parseFloat(val) || 0;
    const rate = activeWeightItem
      ? activeWeightItem.price
      : editingCartItemIndex !== null
      ? cart[editingCartItemIndex].price
      : 0;
    if (rate > 0) {
      setInputWeightKg((numericAmount / rate).toFixed(3));
    }
  };

  const handleApplyPresetWeight = (kg: number) => {
    setInputWeightKg(kg.toString());
    const rate = activeWeightItem
      ? activeWeightItem.price
      : editingCartItemIndex !== null
      ? cart[editingCartItemIndex].price
      : 0;
    setInputAmount((kg * rate).toFixed(2));
  };

  // Confirm Weight Item Modal Add/Update
  const handleConfirmWeightItem = () => {
    const numericKg = parseFloat(inputWeightKg) || 0;
    const numericAmount = parseFloat(inputAmount) || 0;

    if (numericKg <= 0 || numericAmount <= 0) {
      toast.warning('Invalid Weight/Amount', 'Please enter a valid weight or amount.');
      return;
    }

    if (editingCartItemIndex !== null) {
      // Updating existing item in cart
      setCart((prev) => {
        const updated = [...prev];
        updated[editingCartItemIndex] = {
          ...updated[editingCartItemIndex],
          quantity: numericKg,
          totalAmount: Math.round(numericAmount),
          weightGrams: Math.round(numericKg * 1000),
        };
        return updated;
      });
    } else if (activeWeightItem) {
      // Adding new weight item to cart
      setCart((prev) => [
        ...prev,
        {
          id: `cart-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          itemId: activeWeightItem.id,
          code: activeWeightItem.code,
          name: activeWeightItem.name,
          price: activeWeightItem.price,
          unit: activeWeightItem.unit,
          isWeight: true,
          quantity: numericKg,
          totalAmount: Math.round(numericAmount),
          weightGrams: Math.round(numericKg * 1000),
        },
      ]);
    }

    setActiveWeightItem(null);
    setEditingCartItemIndex(null);
  };

  // Edit Existing Cart Item
  const handleEditCartItem = (index: number) => {
    const cartItem = cart[index];
    if (cartItem.isWeight) {
      setEditingCartItemIndex(index);
      setActiveWeightItem({
        id: cartItem.itemId,
        code: cartItem.code,
        name: cartItem.name,
        price: cartItem.price,
        category: '',
        unit: cartItem.unit as any,
        status: 'Active',
      });
      setInputWeightKg(cartItem.quantity.toString());
      setInputAmount(cartItem.totalAmount.toString());
    }
  };

  // Remove Item from Cart
  const handleRemoveCartItem = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  // Change Piece Quantity
  const handleUpdatePieceQuantity = (index: number, delta: number) => {
    setCart((prev) => {
      const updated = [...prev];
      const newQty = Math.max(1, updated[index].quantity + delta);
      updated[index] = {
        ...updated[index],
        quantity: newQty,
        totalAmount: updated[index].price * newQty,
      };
      return updated;
    });
  };

  // Save Bill (Hold Draft Bill)
  const handleSaveBill = async () => {
    if (cart.length === 0) {
      toast.warning('Cart Empty', 'Add items to cart before holding a draft bill.');
      return;
    }

    const draftBill: SavedBill = {
      id: `draft-${Date.now()}`,
      billNo: activeBillNo,
      customerName: selectedCustomer ? selectedCustomer.name : customCustomerName || 'Walk-in Customer',
      customerPhone: selectedCustomer ? selectedCustomer.phone : customCustomerPhone || '-',
      items: cart,
      paymentMode: selectedPayment,
      subtotal: cartTaxCalculation.taxType === 'inclusive' ? cartTaxCalculation.taxableAmount : cartSubtotal,
      tax: cartTax,
      taxableAmount: cartTaxCalculation.taxableAmount,
      cgstAmount: cartTaxCalculation.cgstAmount,
      sgstAmount: cartTaxCalculation.sgstAmount,
      cgstPercent: cartTaxCalculation.cgstPercent,
      sgstPercent: cartTaxCalculation.sgstPercent,
      taxType: cartTaxCalculation.taxType,
      discount: discountAmount,
      total: cartGrandTotal,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    try {
      await addDoc(collection(db, 'pos_saved_bills'), {
        ...draftBill,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      // Local fallback
      const updatedSaved = [draftBill, ...savedBills];
      setSavedBills(updatedSaved);
      localStorage.setItem('pos_saved_bills', JSON.stringify(updatedSaved));
    }

    // Reset Cart
    setCart([]);
    setSelectedCustomer(null);
    setCustomCustomerName('');
    setCustomCustomerPhone('');
    setDiscountAmount(0);
    setActiveBillNo(`POS-${Date.now().toString().slice(-6)}`);
    setIsMobileCheckoutOpen(false);
    toast.success('Bill Held', `Bill ${draftBill.billNo} saved to Held Draft Bills!`);
  };

  // Continue Saved Bill
  const handleContinueSavedBill = async (bill: SavedBill) => {
    setCart(bill.items);
    const validModes = ['Cash', 'UPI', 'Card', 'Split'] as const;
    setSelectedPayment(validModes.includes(bill.paymentMode as any) ? (bill.paymentMode as any) : 'UPI');
    setDiscountAmount(bill.discount);
    setActiveBillNo(bill.billNo);
    if (bill.customerName !== 'Walk-in Customer') {
      setCustomCustomerName(bill.customerName);
      setCustomCustomerPhone(bill.customerPhone);
    }

    // Remove from saved list
    try {
      if (bill.id && !bill.id.startsWith('draft-')) {
        await deleteDoc(doc(db, 'pos_saved_bills', bill.id));
      }
    } catch {}

    setSavedBills((prev) => prev.filter((b) => b.id !== bill.id));
    setShowSavedBillsDrawer(false);
  };

  // Settle Bill (Complete Sale & Print Receipt)
  const handleSettleBill = async () => {
    if (cart.length === 0) {
      toast.warning('Cart Empty', 'Cart is empty. Select items to settle bill.');
      return;
    }

    const finalPaymentMode = selectedPayment === 'Split'
      ? `Split (Cash: ₹${parseFloat(posSplitCash) || 0}, UPI: ₹${parseFloat(posSplitUPI) || 0})`
      : selectedPayment;

    const settledBill: SavedBill = {
      id: `bill-${Date.now()}`,
      billNo: activeBillNo,
      customerName: selectedCustomer ? selectedCustomer.name : customCustomerName || 'Walk-in Customer',
      customerPhone: selectedCustomer ? selectedCustomer.phone : customCustomerPhone || '-',
      customerEmail: selectedCustomer?.email || undefined,
      customerAddress: selectedCustomer?.address || undefined,
      items: cart,
      paymentMode: finalPaymentMode,
      subtotal: cartTaxCalculation.taxType === 'inclusive' ? cartTaxCalculation.taxableAmount : cartSubtotal,
      tax: cartTax,
      taxableAmount: cartTaxCalculation.taxableAmount,
      cgstAmount: cartTaxCalculation.cgstAmount,
      sgstAmount: cartTaxCalculation.sgstAmount,
      cgstPercent: cartTaxCalculation.cgstPercent,
      sgstPercent: cartTaxCalculation.sgstPercent,
      taxType: cartTaxCalculation.taxType,
      discount: discountAmount,
      total: cartGrandTotal,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Save to Firestore Orders / Walk-In Sales
    try {
      await addDoc(collection(db, 'orders'), {
        orderId: settledBill.billNo,
        customerName: settledBill.customerName,
        customerMobile: settledBill.customerPhone,
        items: settledBill.items.map((i) => ({
          itemId: i.itemId,
          name: i.name,
          unit: i.unit,
          price: i.price,
          quantity: i.quantity,
          amount: i.totalAmount,
        })),
        totalAmount: settledBill.total,
        receivedAmount: settledBill.total,
        subtotal: settledBill.subtotal,
        tax: settledBill.tax,
        taxableAmount: settledBill.taxableAmount,
        cgstAmount: settledBill.cgstAmount,
        sgstAmount: settledBill.sgstAmount,
        cgstPercent: settledBill.cgstPercent,
        sgstPercent: settledBill.sgstPercent,
        taxType: settledBill.taxType,
        discount: settledBill.discount,
        paymentMode: settledBill.paymentMode,
        paymentStatus: 'Completed',
        orderType: 'Walk-in POS',
        status: 'Delivered',
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Firestore save order error:', e);
    }

    setLastSettledBill(settledBill);
    setShowReceiptModal(true);
    setIsMobileCheckoutOpen(false);

    // Auto-trigger ESC/POS print if thermal printer is connected
    if (isPrinterConnected && (printerType === 'USB' || printerType === 'Bluetooth')) {
      const cashier = employeeProfile?.name || user?.displayName || 'Counter Staff';
      printReceipt({
        storeName: businessSettings.businessName,
        storeTagline: businessSettings.tagline,
        storeAddress: formatStoreAddress(businessSettings),
        storePhone: formatStorePhone(businessSettings),
        storeEmail: businessSettings.email,
        storeGst: businessSettings.gstNumber,
        storeFssai: businessSettings.fssaiNumber,
        billNo: settledBill.billNo,
        customerName: settledBill.customerName,
        customerPhone: settledBill.customerPhone,
        customerEmail: settledBill.customerEmail || undefined,
        customerAddress: settledBill.customerAddress || undefined,
        cashierName: cashier,
        paymentMode: selectedPayment,
        paymentStatus: 'Paid',
        splitCash: selectedPayment === 'Split' ? parseFloat(posSplitCash) || 0 : undefined,
        splitUpi: selectedPayment === 'Split' ? parseFloat(posSplitUPI) || 0 : undefined,
        receivedAmount: settledBill.total,
        orderType: 'Walk-in POS',
        items: settledBill.items.map((it: any) => ({
          name: it.name,
          variationLabel:
            it.variationLabel ||
            (Array.isArray(it.selectedVariations)
              ? it.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
              : ''),
          qty: it.quantity,
          unit: it.unit,
          price: it.price,
          total: it.totalAmount,
        })),
        subtotal: settledBill.subtotal,
        tax: settledBill.tax,
        taxableAmount: settledBill.taxableAmount,
        cgstAmount: settledBill.cgstAmount,
        sgstAmount: settledBill.sgstAmount,
        cgstPercent: settledBill.cgstPercent,
        sgstPercent: settledBill.sgstPercent,
        taxType: settledBill.taxType,
        discount: settledBill.discount,
        grandTotal: settledBill.total,
        footerNote: businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!',
      }).catch((err) => console.error('Auto thermal print error:', err));
    }

    // Reset Cart & States
    setCart([]);
    setSelectedCustomer(null);
    setCustomCustomerName('');
    setCustomCustomerPhone('');
    setDiscountAmount(0);
    setActiveBillNo(`POS-${Date.now().toString().slice(-6)}`);
  };

  // Thermal Receipt Print Execution
  const triggerPrintReceipt = async () => {
    if (lastSettledBill && isPrinterConnected && (printerType === 'USB' || printerType === 'Bluetooth')) {
      const cashier = employeeProfile?.name || user?.displayName || 'Counter Staff';
      await printReceipt({
        storeName: businessSettings.businessName,
        storeTagline: businessSettings.tagline,
        storeAddress: formatStoreAddress(businessSettings),
        storePhone: formatStorePhone(businessSettings),
        storeEmail: businessSettings.email,
        storeGst: businessSettings.gstNumber,
        storeFssai: businessSettings.fssaiNumber,
        billNo: lastSettledBill.billNo,
        customerName: lastSettledBill.customerName,
        customerPhone: lastSettledBill.customerPhone,
        customerEmail: lastSettledBill.customerEmail || undefined,
        customerAddress: lastSettledBill.customerAddress || undefined,
        cashierName: cashier,
        paymentMode: lastSettledBill.paymentMode,
        paymentStatus: 'Paid',
        receivedAmount: lastSettledBill.total,
        orderType: 'Walk-in POS',
        items: lastSettledBill.items.map((it: any) => ({
          name: it.name,
          variationLabel:
            it.variationLabel ||
            (Array.isArray(it.selectedVariations)
              ? it.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
              : ''),
          qty: it.quantity,
          unit: it.unit,
          price: it.price,
          total: it.totalAmount,
        })),
        subtotal: lastSettledBill.subtotal,
        tax: lastSettledBill.tax,
        taxableAmount: lastSettledBill.taxableAmount,
        cgstAmount: lastSettledBill.cgstAmount,
        sgstAmount: lastSettledBill.sgstAmount,
        cgstPercent: lastSettledBill.cgstPercent,
        sgstPercent: lastSettledBill.sgstPercent,
        taxType: lastSettledBill.taxType,
        discount: lastSettledBill.discount,
        grandTotal: lastSettledBill.total,
        footerNote: businessSettings.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!',
      });
    } else {
      printWindow();
    }
  };

  return (
    <div className="w-full flex flex-col gap-4 text-slate-800 font-sans pb-12">
      {/* ── Top POS Control Header Bar ────────────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <Receipt size={22} className="text-slate-800 stroke-[1.75]" />
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Billing &amp; Store POS</h1>
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
              {activeBillNo}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">Quick sweet counter billing, thermal printer &amp; barcode integration</p>
        </div>

        {/* Hardware Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Configure POS Prices Link */}
          <Link
            href="/pos-prices"
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Configure Billing & POS Product Prices"
          >
            <Coins size={14} className="text-emerald-700" />
            <span>POS Prices</span>
          </Link>

          {/* Saved Bills Drawer Trigger Button */}
          <button
            onClick={() => setShowSavedBillsDrawer(true)}
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/90 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Bookmark size={14} className="text-amber-700" />
            <span>Saved Draft Bills</span>
            {savedBills.length > 0 && (
              <span className="bg-amber-700 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                {savedBills.length}
              </span>
            )}
          </button>

          {/* Barcode Scanner Reader Active Indicator */}
          <div
            onClick={() => setIsBarcodeActive(!isBarcodeActive)}
            className={`h-8 px-3 text-xs font-semibold rounded-lg border shadow-2xs inline-flex items-center gap-1.5 cursor-pointer select-none transition-colors ${
              isBarcodeActive
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
            title="Click to toggle USB Barcode Keystroke Listener"
          >
            <Barcode size={14} className={isBarcodeActive ? 'text-emerald-600' : 'text-slate-400'} />
            <span>Barcode Reader: {isBarcodeActive ? 'Active' : 'Off'}</span>
          </div>
        </div>
      </div>

      {/* ── Main POS Workspace Split Layout (Products Left, Cart Summary Right) ──────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Side: Product Search, Barcode Input & Items Grid (7 Columns) */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Search & Barcode Quick Input Row */}
          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-center gap-3">
            {/* Search Box */}
            <div className="relative flex-1 w-full">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search sweets, savouries, packets or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-500 transition-all"
              />
            </div>

            {/* Manual Barcode Input Scanner Trigger */}
            <div className="relative w-full sm:w-56">
              <Barcode size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Scan or enter barcode..."
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleBarcodeScanned(barcodeInput);
                    setBarcodeInput('');
                  }
                }}
                className="w-full pl-9 pr-3 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 font-mono placeholder-slate-400 focus:outline-none focus:border-slate-500 transition-all"
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`h-7 px-3 text-xs font-semibold rounded-lg transition-all flex-shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#02626D] text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/90'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product Cards Grid */}
          {loadingItems ? (
            <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
              <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-slate-500" />
              Loading Product Catalog...
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-400 text-xs">
              No products found.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredProducts.map((item) => {
                const isWeightType = isWeightUnit(item.unit);
                const inCartItem = cartItemMap.get(item.id);
                const isInCart = Boolean(inCartItem);

                return (
                  <div
                    key={item.id}
                    onClick={() => handleSelectProduct(item)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between group relative overflow-hidden ${
                      isInCart
                        ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-slate-900/10'
                        : 'bg-white text-slate-900 border-slate-200/90 shadow-2xs hover:border-slate-400 hover:shadow-xs'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1 mb-1.5">
                        <span
                          className={`text-[10px] font-bold font-mono px-1.5 py-0.2 rounded border ${
                            isInCart
                              ? 'bg-slate-800 text-slate-200 border-slate-700'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {item.code}
                        </span>

                        {isInCart ? (
                          <span className="text-[10px] font-bold text-white bg-emerald-600 px-1.5 py-0.2 rounded flex items-center gap-0.5 shadow-2xs">
                            <CheckCircle2 size={10} />
                            {inCartItem?.isWeight ? `${inCartItem.quantity}kg` : `x${inCartItem?.quantity}`}
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                              isWeightType
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {item.unit}
                          </span>
                        )}
                      </div>

                      <h3
                        className={`text-xs font-bold line-clamp-2 leading-tight ${
                          isInCart ? 'text-white' : 'text-slate-900 group-hover:text-black'
                        }`}
                      >
                        {item.name}
                      </h3>
                    </div>

                    <div
                      className={`mt-3 flex items-center justify-between border-t pt-2 ${
                        isInCart ? 'border-slate-800' : 'border-slate-100'
                      }`}
                    >
                      <div>
                        <p className={`text-sm font-bold ${isInCart ? 'text-emerald-400' : 'text-slate-900'}`}>
                          ₹{item.price}
                        </p>
                        <p className={`text-[10px] font-medium ${isInCart ? 'text-slate-400' : 'text-slate-600'}`}>
                          per {item.unit.toLowerCase()}
                        </p>
                      </div>

                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors shadow-2xs ${
                          isInCart
                            ? 'bg-[#02626D] text-white'
                            : 'bg-[#02626D] text-white group-hover:bg-[#014d56]'
                        }`}
                      >
                        {isInCart ? <Check size={14} /> : <Plus size={14} />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side: Order Summary, Items List, Customer & Payment Settle (5 Columns on Desktop) */}
        <div className="hidden lg:flex lg:col-span-5 bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex-col justify-between min-h-[580px]">
          <div>
            {/* Header Title */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShoppingBag size={16} className="text-slate-700" />
                Current Order Cart ({totalItemCount} Items)
              </h2>
              {cart.length > 0 && (
                <button
                  onClick={() => setCart([])}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 transition-colors cursor-pointer"
                >
                  Clear Cart
                </button>
              )}
            </div>

            {/* Optional Customer Search / Selection */}
            <div className="mb-3 relative">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Customer (Optional):
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <User size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search or enter customer name..."
                    value={customCustomerName || customerSearch}
                    onChange={(e) => {
                      setCustomCustomerName(e.target.value);
                      setCustomerSearch(e.target.value);
                      setShowCustomerDropdown(true);
                    }}
                    className="w-full pl-8 pr-3 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-500 transition-all"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Mobile No..."
                  value={customCustomerPhone}
                  onChange={(e) => setCustomCustomerPhone(e.target.value)}
                  className="w-28 pl-2 pr-2 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 font-mono placeholder-slate-400 focus:outline-none focus:border-slate-500 transition-all"
                />
              </div>

              {/* Customer Autocomplete Dropdown */}
              {showCustomerDropdown && customerSearch.length > 0 && customers.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-40 overflow-y-auto">
                  {customers
                    .filter(
                      (c) =>
                        c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
                        c.phone.includes(customerSearch)
                    )
                    .map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          setSelectedCustomer(c);
                          setCustomCustomerName(c.name);
                          setCustomCustomerPhone(c.phone);
                          setShowCustomerDropdown(false);
                        }}
                        className="px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer border-b border-slate-100 flex items-center justify-between"
                      >
                        <span className="font-semibold text-slate-800">{c.name}</span>
                        <span className="font-mono text-slate-500">{c.phone}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Added Items List */}
            {cart.length === 0 ? (
              <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl my-4">
                <Receipt size={32} className="mx-auto mb-2 text-slate-300" />
                <p className="text-xs font-semibold text-slate-500">POS Cart is Empty</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Click any product or scan barcode to add items</p>
              </div>
            ) : (
              <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100 pr-1 my-2">
                {cart.map((cartItem, idx) => (
                  <div key={cartItem.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-slate-900 truncate">{cartItem.name}</p>
                        {cartItem.isWeight && (
                          <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.2 rounded">
                            {cartItem.quantity} kg
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 font-mono">
                        ₹{cartItem.price} / {cartItem.unit.toLowerCase()}
                      </p>
                    </div>

                    {/* Quantity Edit Controls */}
                    <div className="flex items-center gap-2">
                      {cartItem.isWeight ? (
                        <button
                          onClick={() => handleEditCartItem(idx)}
                          className="h-7 px-2 text-[11px] font-semibold rounded bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 cursor-pointer"
                        >
                          Edit Weight
                        </button>
                      ) : (
                        <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden h-7">
                          <button
                            onClick={() => handleUpdatePieceQuantity(idx, -1)}
                            className="w-6 h-full bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="px-2 text-xs font-bold text-slate-900">{cartItem.quantity}</span>
                          <button
                            onClick={() => handleUpdatePieceQuantity(idx, 1)}
                            className="w-6 h-full bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      )}

                      <p className="text-xs font-bold text-slate-900 w-16 text-right font-mono">
                        ₹{cartItem.totalAmount}
                      </p>

                      <button
                        onClick={() => handleRemoveCartItem(idx)}
                        className="text-slate-400 hover:text-rose-600 transition-colors p-1 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Payment & Action Footer Section */}
          <div className="border-t border-slate-200 pt-3 space-y-3 mt-4">
            {/* Calculation Totals */}
            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>{cartTaxCalculation.taxType === 'inclusive' ? 'Subtotal (Base Price):' : 'Subtotal:'}</span>
                <span className="font-semibold text-slate-800 font-mono">
                  ₹{cartTaxCalculation.taxType === 'inclusive' ? cartTaxCalculation.taxableAmount.toFixed(2) : cartSubtotal}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-600">
                  <span>Discount:</span>
                  <span className="font-semibold font-mono">-₹{discountAmount}</span>
                </div>
              )}
              {cartTaxCalculation.totalGstPercent > 0 && (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>CGST ({cartTaxCalculation.cgstPercent}%):</span>
                    <span className="font-semibold font-mono text-slate-800">
                      {cartTaxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹{cartTaxCalculation.cgstAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>SGST ({cartTaxCalculation.sgstPercent}%):</span>
                    <span className="font-semibold font-mono text-slate-800">
                      {cartTaxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹{cartTaxCalculation.sgstAmount.toFixed(2)}
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
                <span>Net Payable:</span>
                <span className="text-[#02626D] font-mono">₹{cartGrandTotal}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Payment Method:</label>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedPayment('UPI')}
                  className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    selectedPayment === 'UPI'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <QrCode size={12} /> UPI
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPayment('Cash')}
                  className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    selectedPayment === 'Cash'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Banknote size={12} /> Cash
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPayment('Card')}
                  className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    selectedPayment === 'Card'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <CreditCard size={12} /> Card
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPayment('Split');
                    if (!posSplitCash && !posSplitUPI) {
                      setPosSplitCash(String(Math.round(cartGrandTotal / 2)));
                      setPosSplitUPI(String(cartGrandTotal - Math.round(cartGrandTotal / 2)));
                    }
                  }}
                  className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    selectedPayment === 'Split'
                      ? 'bg-[#02626D] text-white border-[#02626D] shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Split
                </button>
              </div>

              {selectedPayment === 'Split' && (
                <div className="mt-2 p-2 bg-slate-50 border border-teal-200 rounded-lg space-y-1.5 animate-in fade-in">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-slate-500">Cash Amount (₹)</label>
                      <input
                        type="number"
                        step="any"
                        placeholder="0.00"
                        value={posSplitCash}
                        onChange={(e) => {
                          const cash = parseFloat(e.target.value) || 0;
                          setPosSplitCash(e.target.value);
                          setPosSplitUPI(String(Math.max(0, cartGrandTotal - cash)));
                        }}
                        className="w-full h-7 px-2 text-xs font-bold border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-slate-500">UPI Amount (₹)</label>
                      <input
                        type="number"
                        step="any"
                        placeholder="0.00"
                        value={posSplitUPI}
                        onChange={(e) => setPosSplitUPI(e.target.value)}
                        className="w-full h-7 px-2 text-xs font-bold border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 flex justify-between font-semibold">
                    <span>Split Sum: ₹{((parseFloat(posSplitCash) || 0) + (parseFloat(posSplitUPI) || 0)).toFixed(2)}</span>
                    <span className={((parseFloat(posSplitCash) || 0) + (parseFloat(posSplitUPI) || 0)) === cartGrandTotal ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                      {((parseFloat(posSplitCash) || 0) + (parseFloat(posSplitUPI) || 0)) === cartGrandTotal ? 'Exact Total' : `Diff: ₹${(cartGrandTotal - ((parseFloat(posSplitCash) || 0) + (parseFloat(posSplitUPI) || 0))).toFixed(2)}`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Save Bill & Settle Bill Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={handleSaveBill}
                disabled={cart.length === 0}
                className="h-9 px-3 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 disabled:bg-amber-200 text-white shadow-2xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Bookmark size={15} /> Save Bill (Hold)
              </button>

              <button
                onClick={handleSettleBill}
                disabled={cart.length === 0}
                className="h-9 px-3 text-xs font-semibold rounded-lg bg-[#02626D] hover:bg-[#014d56] disabled:bg-slate-400 text-white shadow-2xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckCircle2 size={15} /> Settle &amp; Print
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── MOBILE STICKY BOTTOM FLYOUT (Visible on mobile/tablet when cart has items) ── */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-14 left-0 right-0 z-40 p-3 bg-gradient-to-t from-slate-950/40 via-slate-950/20 to-transparent pointer-events-none animate-in slide-in-from-bottom-3 duration-200">
          <div className="max-w-md mx-auto bg-[#02626D] text-white rounded-2xl p-3 shadow-2xl border border-teal-500/40 flex items-center justify-between pointer-events-auto backdrop-blur-md">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0 text-white shadow-inner">
                <ShoppingBag size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-teal-100 font-semibold truncate">
                  {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} in cart
                </p>
                <p className="text-base font-extrabold text-white tracking-tight font-mono leading-none">
                  ₹{cartGrandTotal}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileCheckoutOpen(true)}
              className="h-10 px-4 bg-white text-[#02626D] hover:bg-teal-50 font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all flex-shrink-0"
            >
              <span>Checkout</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── MOBILE CHECKOUT MODAL / BOTTOM SHEET (Full Order Summary & Checkout) ── */}
      {isMobileCheckoutOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end justify-center p-0 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          {/* Backdrop click to close */}
          <div className="fixed inset-0" onClick={() => setIsMobileCheckoutOpen(false)} />

          <div className="relative w-full max-w-lg bg-white rounded-t-3xl shadow-2xl border-t border-slate-200/90 z-10 max-h-[90vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 duration-200">
            {/* Top Drag handle */}
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 flex-shrink-0" />

            {/* Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-50 text-[#02626D] flex items-center justify-center">
                  <ShoppingBag size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Current Order Cart ({totalItemCount})</h3>
                  <span className="text-[10px] font-mono text-slate-400">{activeBillNo}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button
                    onClick={() => {
                      setCart([]);
                      setIsMobileCheckoutOpen(false);
                    }}
                    className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  onClick={() => setIsMobileCheckoutOpen(false)}
                  className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Scrollable Body: Customer, Items, Calculations & Payment */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
              {/* Customer Selection */}
              <div className="relative">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Customer (Optional):
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <User size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Customer name..."
                      value={customCustomerName || customerSearch}
                      onChange={(e) => {
                        setCustomCustomerName(e.target.value);
                        setCustomerSearch(e.target.value);
                        setShowCustomerDropdown(true);
                      }}
                      className="w-full pl-8 pr-3 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-500"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Mobile..."
                    value={customCustomerPhone}
                    onChange={(e) => setCustomCustomerPhone(e.target.value)}
                    className="w-28 pl-2 pr-2 h-8 bg-[#f7f7f8] focus:bg-white text-xs rounded-lg border border-slate-300 text-slate-800 font-mono placeholder-slate-400 focus:outline-none focus:border-slate-500"
                  />
                </div>

                {showCustomerDropdown && customerSearch.length > 0 && customers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-40 overflow-y-auto">
                    {customers
                      .filter(
                        (c) =>
                          c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
                          c.phone.includes(customerSearch)
                      )
                      .map((c) => (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedCustomer(c);
                            setCustomCustomerName(c.name);
                            setCustomCustomerPhone(c.phone);
                            setShowCustomerDropdown(false);
                          }}
                          className="px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer border-b border-slate-100 flex items-center justify-between"
                        >
                          <span className="font-semibold text-slate-800">{c.name}</span>
                          <span className="font-mono text-slate-500">{c.phone}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Items List */}
              <div className="space-y-2 border-t border-b border-slate-100 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Selected Items ({cart.length})</p>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto pr-1">
                  {cart.map((cartItem, idx) => (
                    <div key={cartItem.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{cartItem.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono">
                          ₹{cartItem.price}/{cartItem.unit.toLowerCase()}
                          {cartItem.isWeight && ` • ${cartItem.quantity} kg`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {cartItem.isWeight ? (
                          <button
                            onClick={() => handleEditCartItem(idx)}
                            className="h-7 px-2 text-[10.5px] font-semibold rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 cursor-pointer"
                          >
                            Edit Weight
                          </button>
                        ) : (
                          <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden h-7">
                            <button
                              onClick={() => handleUpdatePieceQuantity(idx, -1)}
                              className="w-6 h-full bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Minus size={11} />
                            </button>
                            <span className="px-2 text-xs font-bold text-slate-900">{cartItem.quantity}</span>
                            <button
                              onClick={() => handleUpdatePieceQuantity(idx, 1)}
                              className="w-6 h-full bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Plus size={11} />
                            </button>
                          </div>
                        )}

                        <p className="text-xs font-bold text-slate-900 w-14 text-right font-mono">
                          ₹{cartItem.totalAmount}
                        </p>

                        <button
                          onClick={() => handleRemoveCartItem(idx)}
                          className="text-slate-400 hover:text-rose-600 transition-colors p-1 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pricing Summary */}
              <div className="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <div className="flex items-center justify-between">
                  <span>{cartTaxCalculation.taxType === 'inclusive' ? 'Subtotal (Base Price):' : 'Subtotal:'}</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    ₹{cartTaxCalculation.taxType === 'inclusive' ? cartTaxCalculation.taxableAmount.toFixed(2) : cartSubtotal}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex items-center justify-between text-emerald-600">
                    <span>Discount:</span>
                    <span className="font-semibold font-mono">-₹{discountAmount}</span>
                  </div>
                )}
                {cartTaxCalculation.totalGstPercent > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>CGST ({cartTaxCalculation.cgstPercent}%):</span>
                      <span className="font-semibold font-mono text-slate-800">
                        {cartTaxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹{cartTaxCalculation.cgstAmount.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>SGST ({cartTaxCalculation.sgstPercent}%):</span>
                      <span className="font-semibold font-mono text-slate-800">
                        {cartTaxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹{cartTaxCalculation.sgstAmount.toFixed(2)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                  <span>Net Payable:</span>
                  <span className="text-[#02626D] font-mono text-base">₹{cartGrandTotal}</span>
                </div>
              </div>

              {/* Payment Mode Selector */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Payment Method:</label>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPayment('UPI')}
                    className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      selectedPayment === 'UPI'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <QrCode size={12} /> UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPayment('Cash')}
                    className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      selectedPayment === 'Cash'
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote size={12} /> Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPayment('Card')}
                    className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      selectedPayment === 'Card'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard size={12} /> Card
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPayment('Split');
                      if (!posSplitCash && !posSplitUPI) {
                        setPosSplitCash(String(Math.round(cartGrandTotal / 2)));
                        setPosSplitUPI(String(cartGrandTotal - Math.round(cartGrandTotal / 2)));
                      }
                    }}
                    className={`h-8 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      selectedPayment === 'Split'
                        ? 'bg-[#02626D] text-white border-[#02626D] shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Split
                  </button>
                </div>

                {selectedPayment === 'Split' && (
                  <div className="mt-2 p-2 bg-slate-50 border border-teal-200 rounded-lg space-y-1.5 animate-in fade-in">
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-500">Cash Amount (₹)</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          value={posSplitCash}
                          onChange={(e) => {
                            const cash = parseFloat(e.target.value) || 0;
                            setPosSplitCash(e.target.value);
                            setPosSplitUPI(String(Math.max(0, cartGrandTotal - cash)));
                          }}
                          className="w-full h-7 px-2 text-xs font-bold border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-500">UPI Amount (₹)</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          value={posSplitUPI}
                          onChange={(e) => setPosSplitUPI(e.target.value)}
                          className="w-full h-7 px-2 text-xs font-bold border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Action Footer */}
            <div className="p-4 bg-white border-t border-slate-200 flex-shrink-0 grid grid-cols-2 gap-2">
              <button
                onClick={handleSaveBill}
                disabled={cart.length === 0}
                className="h-10 px-3 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-amber-200 text-white shadow-2xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Bookmark size={15} /> Save (Hold)
              </button>

              <button
                onClick={handleSettleBill}
                disabled={cart.length === 0}
                className="h-10 px-3 text-xs font-bold rounded-xl bg-[#02626D] hover:bg-[#014d56] disabled:bg-slate-400 text-white shadow-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckCircle2 size={15} /> Settle &amp; Print
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1: Weight & Amount Calculation Entry Modal ───────────────────────── */}
      {(activeWeightItem || editingCartItemIndex !== null) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {activeWeightItem ? activeWeightItem.name : cart[editingCartItemIndex!].name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Rate: ₹
                  {activeWeightItem ? activeWeightItem.price : cart[editingCartItemIndex!].price} /{' '}
                  {activeWeightItem ? activeWeightItem.unit : cart[editingCartItemIndex!].unit}
                </p>
              </div>
              <button
                onClick={() => {
                  setActiveWeightItem(null);
                  setEditingCartItemIndex(null);
                }}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Quick Preset Weight Pills */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Quick Weight Suggestions:</label>
              <div className="grid grid-cols-4 gap-1.5">
                {PRESET_WEIGHTS.map((preset) => {
                  const currentKg = parseFloat(inputWeightKg) || 0;
                  const isSelected = Math.abs(currentKg - preset.kg) < 0.001;

                  return (
                    <button
                      key={preset.label}
                      onClick={() => handleApplyPresetWeight(preset.kg)}
                      className={`h-8 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#02626D] text-white border-[#02626D] shadow-2xs font-bold ring-2 ring-[#02626D]/20'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200/80'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Two-Way Weight vs Amount Inputs */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Weight (in Kg):</label>
                <input
                  type="number"
                  step="0.05"
                  value={inputWeightKg}
                  onChange={(e) => handleWeightChange(e.target.value)}
                  placeholder="e.g. 0.5"
                  className="w-full px-3 h-9 bg-[#f7f7f8] focus:bg-white text-sm font-bold font-mono rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Total Amount (₹):</label>
                <input
                  type="number"
                  step="1"
                  value={inputAmount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="e.g. 250"
                  className="w-full px-3 h-9 bg-[#f7f7f8] focus:bg-white text-sm font-bold font-mono rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:border-slate-500 text-indigo-700"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                onClick={() => {
                  setActiveWeightItem(null);
                  setEditingCartItemIndex(null);
                }}
                className="h-8 px-3 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmWeightItem}
                className="h-8 px-4 text-xs font-semibold rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs cursor-pointer"
              >
                {editingCartItemIndex !== null ? 'Update Weight' : 'Add to Cart'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DRAWER 2: Saved Draft Bills List ───────────────────────────────────────── */}
      {showSavedBillsDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white h-full w-full max-w-md shadow-2xl p-5 flex flex-col justify-between animate-in slide-in-from-right duration-200">
            <div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Bookmark size={18} className="text-amber-600" />
                  <h3 className="text-base font-bold text-slate-900">Held Draft Bills ({savedBills.length})</h3>
                </div>
                <button
                  onClick={() => setShowSavedBillsDrawer(false)}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {savedBills.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">No held draft bills found.</div>
              ) : (
                <div className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
                  {savedBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3 hover:bg-white transition-all shadow-2xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold font-mono text-slate-900">{bill.billNo}</span>
                          <span className="text-[10px] text-slate-500">{bill.savedAt}</span>
                        </div>
                        <p className="text-xs font-semibold text-slate-700 mt-0.5">{bill.customerName}</p>
                        <p className="text-[11px] text-slate-600 font-mono">
                          {bill.items.length} Items • Total: ₹{bill.total}
                        </p>
                      </div>

                      <button
                        onClick={() => handleContinueSavedBill(bill)}
                        className="h-8 px-3 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs cursor-pointer flex-shrink-0"
                      >
                        Continue
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => setShowSavedBillsDrawer(false)}
              className="w-full h-8 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              Close Drawer
            </button>
          </div>
        </div>
      )}

      {/* ── MODAL 3: Settled Thermal Printable Receipt Preview ────────────────────── */}
      {showReceiptModal && lastSettledBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            {/* Thermal Receipt Print Area */}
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
                  Bill No: {lastSettledBill.billNo} &bull; {lastSettledBill.savedAt}
                </div>
              </div>

              {/* 1.5. Customer Details */}
              {(lastSettledBill.customerName || (lastSettledBill.customerPhone && lastSettledBill.customerPhone !== '-') || lastSettledBill.customerAddress || lastSettledBill.customerEmail) && (
                <div className="text-[10px] text-slate-700 pb-1.5 border-b border-dashed border-slate-300 space-y-0.5">
                  {lastSettledBill.customerName && (
                    <p><span className="font-bold">Customer:</span> {lastSettledBill.customerName}</p>
                  )}
                  {lastSettledBill.customerPhone && lastSettledBill.customerPhone !== '-' && (
                    <p><span className="font-bold">Phone:</span> {lastSettledBill.customerPhone}</p>
                  )}
                  {lastSettledBill.customerEmail && (
                    <p><span className="font-bold">Email:</span> {lastSettledBill.customerEmail}</p>
                  )}
                  {lastSettledBill.customerAddress && (
                    <p><span className="font-bold">Address:</span> {lastSettledBill.customerAddress}</p>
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
                {lastSettledBill.items.map((item: any) => {
                  const varLabel =
                    item.variationLabel ||
                    (Array.isArray(item.selectedVariations)
                      ? item.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
                      : '');
                  return (
                    <div key={item.id} className="py-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {item.name}
                          {varLabel ? <span className="text-slate-600 font-normal"> ({varLabel})</span> : null}
                        </span>
                        <span className="font-bold shrink-0">₹{item.totalAmount}</span>
                      </div>
                      <div className="text-[9px] text-slate-500">
                        {item.quantity} {item.unit} x ₹{Number(item.price || 0).toFixed(2).replace(/\.00$/, '')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 3. Sub Total, Discount, Grand Total, Received Amount, Payment Status */}
              <div className="py-1.5 text-[11px] font-bold space-y-1 border-b border-dashed border-slate-300">
                <div className="flex justify-between font-normal text-slate-700">
                  <span>Sub Total:</span>
                  <span>₹{lastSettledBill.taxableAmount ?? lastSettledBill.subtotal}</span>
                </div>
                {lastSettledBill.discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-normal">
                    <span>Discount:</span>
                    <span>-₹{lastSettledBill.discount}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs border-t border-slate-200 pt-1 text-slate-900 font-black">
                  <span>GRAND TOTAL:</span>
                  <span>₹{lastSettledBill.total}</span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span>Received Amount:</span>
                  <span>₹{lastSettledBill.total}</span>
                </div>
                <div className="flex justify-between text-slate-700 font-semibold text-[10px]">
                  <span>Payment Status:</span>
                  <span>Paid{lastSettledBill.paymentMode ? ` (${lastSettledBill.paymentMode})` : ''}</span>
                </div>
              </div>

              {/* 4. Tax Breakdown: Inclusive of all taxes CGST & SGST, and Total Tax in Grand Total */}
              {(() => {
                const cgstPct = lastSettledBill.cgstPercent ?? 2.5;
                const sgstPct = lastSettledBill.sgstPercent ?? 2.5;
                let cgstVal = lastSettledBill.cgstAmount ?? 0;
                let sgstVal = lastSettledBill.sgstAmount ?? 0;
                let totalTax = (lastSettledBill.tax && lastSettledBill.tax > 0) ? lastSettledBill.tax : (cgstVal + sgstVal);

                if (cgstVal === 0 && sgstVal === 0 && totalTax > 0) {
                  cgstVal = totalTax / 2;
                  sgstVal = totalTax / 2;
                }
                const totalNum = parseFloat(String(lastSettledBill.total || 0));
                if (totalTax === 0 && totalNum > 0) {
                  const base = totalNum / (1 + (cgstPct + sgstPct) / 100);
                  totalTax = totalNum - base;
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
                onClick={() => setShowReceiptModal(false)}
                className="h-8 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Close
              </button>

              <button
                onClick={triggerPrintReceipt}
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
