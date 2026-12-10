'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Factory,
  CheckCircle2,
  Clock,
  Flame,
  Search,
  Play,
  Check,
  ChevronRight,
  Loader2,
  Package,
  Boxes,
  ListOrdered,
  ChefHat,
  Building2,
  Calendar,
  X,
  ShieldAlert,
  Lock
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, updateDoc, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { OrderRecord, OrderItemLine } from './OrdersClient';
import CustomSelect from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/context/ToastContext';

export interface DynamicUnit {
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface ItemMasterInfo {
  mfgUnitName: string;
  pckUnitName: string;
  category: string;
  intimateBeforeOneDay?: boolean;
}

export interface AggregatedItemSummary {
  itemId: string;
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  imageUrl?: string;
  manufacturingUnitName: string;
  packingUnitName: string;
  totalQuantity: number;
  variationBreakdown?: {
    variationLabel: string;
    totalQuantity: number;
  }[];
  orders: {
    orderId: string;
    orderCode: string;
    customerName: string;
    slot: string;
    quantity: number;
    variationLabel?: string;
    mfgStatus: 'Pending' | 'Manufacturing Started' | 'Moved to Packing' | 'Not Required' | 'Skipped';
    manufacturingDescription?: string;
  }[];
}

export interface SlotWiseItemSummary {
  itemId: string;
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  imageUrl?: string;
  manufacturingUnitName: string;
  packingUnitName: string;
  totalQuantity: number;
  variationBreakdown?: {
    variationLabel: string;
    totalQuantity: number;
  }[];
  orders: {
    orderId: string;
    orderCode: string;
    customerName: string;
    slot: string;
    quantity: number;
    variationLabel?: string;
    mfgStatus: 'Pending' | 'Manufacturing Started' | 'Moved to Packing' | 'Not Required' | 'Skipped';
    manufacturingDescription?: string;
  }[];
}

export interface SlotGroup {
  slotName: string;
  ordersCount: number;
  totalQuantity: number;
  items: SlotWiseItemSummary[];
}

export function getSlotOrderWeight(slotStr?: string): number {
  if (!slotStr) return 999999;
  const s = slotStr.trim();

  // Standard 4 slots
  if (s.startsWith('9:00 AM') || s.includes('9:00 AM')) return 9 * 60; // 540 min
  if (s.startsWith('12:00 PM') || s.includes('12:00 PM')) return 12 * 60; // 720 min
  if (s.startsWith('3:00 PM') || s.includes('3:00 PM')) return 15 * 60; // 900 min
  if (s.startsWith('6:00 PM') || s.includes('6:00 PM')) return 18 * 60; // 1080 min

  // Check any generic time like "10:30 AM", "02:15 PM"
  const match = s.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2] ? parseInt(match[2], 10) : 0;
    const meridian = match[3]?.toUpperCase();

    if (meridian === 'PM' && hours < 12) hours += 12;
    if (meridian === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }

  return 999999;
}

function isOrderEligibleForManufacturing(order: OrderRecord): boolean {
  // 1. Exclude POS / Walk-in bills completely
  const orderType = ((order as any).orderType || (order as any).source || '').toString().toLowerCase();
  if (orderType.includes('pos') || orderType.includes('walk-in')) {
    return false;
  }

  // 2. Ignore Delivered or Cancelled orders
  const status = (order.orderStatus || (order as any).status || '').toString();
  if (status === 'Delivered' || status === 'Cancelled') {
    return false;
  }

  // 3. Must have at least 1 item
  if (!order.items || order.items.length === 0) {
    return false;
  }

  return true;
}

function getOrderEffectiveMfgDate(order: OrderRecord): string {
  if (order.manufacturingDate && /^\d{4}-\d{2}-\d{2}$/.test(order.manufacturingDate)) {
    return order.manufacturingDate;
  }
  if (order.orderDate && /^\d{4}-\d{2}-\d{2}$/.test(order.orderDate)) {
    return order.orderDate;
  }
  if ((order as any).deliveryDate && /^\d{4}-\d{2}-\d{2}$/.test((order as any).deliveryDate)) {
    return (order as any).deliveryDate;
  }
  if ((order as any).expectedDeliveryDate && /^\d{4}-\d{2}-\d{2}$/.test((order as any).expectedDeliveryDate)) {
    return (order as any).expectedDeliveryDate;
  }
  const createdRaw = (order as any).createdAt;
  if (createdRaw?.toDate) {
    return createdRaw.toDate().toISOString().split('T')[0];
  }
  if (typeof createdRaw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(createdRaw)) {
    return createdRaw.split('T')[0];
  }
  return '';
}

export interface UnpackedSweet {
  itemId: string;
  itemCode: string;
  rawName: string;
  quantity: number; // in KG
  unit: string;
  imageUrl?: string;
  manufacturingUnitName: string;
  packingUnitName: string;
  category: string;
  manufacturingDescription: string;
  variationLabel?: string;
  isCompleted?: boolean;
  piecesCount?: number;
  boxName?: string;
}

export function isFestivalBoxItem(item: any): boolean {
  if (!item) return false;
  return Boolean(
    item.isFestivalBox ||
    item.category === 'Festival Boxes' ||
    (typeof item.itemId === 'string' && item.itemId.startsWith('fbox_')) ||
    (typeof item.itemName === 'string' && /🎁|Festival Box/i.test(item.itemName)) ||
    (typeof (item as any).name === 'string' && /🎁|Festival Box/i.test((item as any).name)) ||
    (typeof item.manufacturingDescription === 'string' && item.manufacturingDescription.includes('[Festival Box:')) ||
    (typeof item.packingDescription === 'string' && (item.packingDescription.includes('grid)') || item.packingDescription.includes('Pack in'))) ||
    (typeof (item as any).notes === 'string' && ((item as any).notes.includes('[Festival Box:') || (item as any).notes.includes('grid)'))) ||
    item.festivalBoxDetails ||
    item.festivalBoxName
  );
}

export function roundUpMfgQty(qty: number | string | undefined, unit?: string): number {
  const num = typeof qty === 'number' ? qty : (parseFloat(String(qty || 0)) || 0);
  if (num <= 0 || isNaN(num)) return 0;
  // In manufacturing, if any decimal points exist (e.g. 1.1), round off to next whole number (e.g. 1.1 -> 2)
  return Math.ceil(num);
}

export function unpackFestivalBoxSweets(
  item: any,
  order: any,
  itemInfoMap: Map<string, ItemMasterInfo>
): UnpackedSweet[] {
  const isBox = isFestivalBoxItem(item);
  const boxQty = parseFloat(item.quantity) || 1;
  const boxName = item.festivalBoxName || item.itemName || 'Festival Box';
  const completedSweets: string[] = Array.isArray(item.festivalBoxDetails?.completedSweets)
    ? item.festivalBoxDetails.completedSweets.map((s: string) => (s || '').toLowerCase().trim())
    : [];

  if (isBox) {
    // 1. Check if itemsBreakdown exists and has items
    const breakdown = item.festivalBoxDetails?.itemsBreakdown;
    if (Array.isArray(breakdown) && breakdown.length > 0) {
      return breakdown.map((sb: any) => {
        const sweetName = (sb.itemName || '').trim();
        const key = sweetName.toLowerCase().trim();
        const masterInfo = itemInfoMap.get(key);
        // Master catalog kitchen assignment MUST take precedence over hardcoded/stale breakdown kitchen unit!
        const mfgUnitName = masterInfo?.mfgUnitName || sb.manufacturingUnitName || 'General Kitchen';
        const pckUnitName = masterInfo?.pckUnitName || sb.packingUnitName || 'General Packing';
        const category = sb.category || masterInfo?.category || 'Sweets';
        const weightKg = parseFloat(sb.weightKg) || 0;
        const piecesCount = sb.totalPieces || (sb.piecesCount ? sb.piecesCount * boxQty : 0);
        const isCompleted = completedSweets.includes(key);

        return {
          itemId: sb.itemId || sweetName,
          itemCode: sb.itemCode || 'BOX-SWT',
          rawName: sweetName,
          quantity: weightKg,
          unit: 'KG',
          imageUrl: sb.imageUrl,
          manufacturingUnitName: mfgUnitName,
          packingUnitName: pckUnitName,
          category: category,
          manufacturingDescription: `For ${boxName} (${piecesCount || sb.piecesCount || 0} pcs, ${roundUpMfgQty(weightKg, 'KG')} KG)${item.manufacturingDescription ? ' | ' + item.manufacturingDescription : ''}`,
          isCompleted,
          piecesCount,
          boxName,
        };
      });
    }

    // 2. Fallback: Check if compartments exist
    const compartments = item.festivalBoxDetails?.compartments;
    if (compartments && typeof compartments === 'object') {
      const compValues = Object.values(compartments) as any[];
      if (compValues.length > 0) {
        const grouped = new Map<string, {
          fill: any;
          totalPieces: number;
          weightKg: number;
        }>();

        compValues.forEach((fill: any) => {
          if (!fill || !fill.itemName) return;
          const sName = (fill.itemName || '').trim();
          const pKg = fill.piecesPerKg || 20;
          const piecesInSlot = fill.pieces || 0;
          const totalSlotPieces = piecesInSlot * boxQty;
          const slotWeight = totalSlotPieces / pKg;

          if (!grouped.has(sName)) {
            grouped.set(sName, {
              fill,
              totalPieces: totalSlotPieces,
              weightKg: slotWeight,
            });
          } else {
            const cur = grouped.get(sName)!;
            cur.totalPieces += totalSlotPieces;
            cur.weightKg += slotWeight;
          }
        });

        if (grouped.size > 0) {
          return Array.from(grouped.entries()).map(([sweetName, { fill, totalPieces, weightKg }]) => {
            const key = sweetName.toLowerCase().trim();
            const masterInfo = itemInfoMap.get(key);
            const mfgUnitName = masterInfo?.mfgUnitName || fill.manufacturingUnitName || 'General Kitchen';
            const pckUnitName = masterInfo?.pckUnitName || fill.packingUnitName || 'General Packing';
            const category = fill.category || masterInfo?.category || 'Sweets';
            const isCompleted = completedSweets.includes(key);

            return {
              itemId: fill.itemId || sweetName,
              itemCode: fill.itemCode || 'BOX-SWT',
              rawName: sweetName,
              quantity: Math.round(weightKg * 1000) / 1000,
              unit: 'KG',
              imageUrl: fill.imageUrl,
              manufacturingUnitName: mfgUnitName,
              packingUnitName: pckUnitName,
              category: category,
              manufacturingDescription: `For ${boxName} (${totalPieces} pcs, ${roundUpMfgQty(weightKg, 'KG')} KG)${item.manufacturingDescription ? ' | ' + item.manufacturingDescription : ''}`,
              isCompleted,
              piecesCount: totalPieces,
              boxName,
            };
          });
        }
      }
    }

    // 3. Fallback: Parse notes or manufacturingDescription e.g. "[Festival Box: Box Name] Sweet A: 120 pcs (6.000 KG), Sweet B: 60 pcs (3.000 KG)"
    const descText = `${item.manufacturingDescription || ''} ${(item as any).notes || ''}`;
    const sweetMatchRegex = /([A-Za-z0-9\s&'-]+):\s*(\d+)\s*pcs\s*\(([\d.]+)\s*KG\)/gi;
    const matches = Array.from(descText.matchAll(sweetMatchRegex));
    if (matches.length > 0) {
      return matches.map((m) => {
        const sweetName = m[1].replace(/\[.*?\]/g, '').trim();
        const pieces = parseInt(m[2], 10) || 0;
        const weightKg = parseFloat(m[3]) || 0;
        const key = sweetName.toLowerCase().trim();
        const masterInfo = itemInfoMap.get(key);
        const mfgUnitName = masterInfo?.mfgUnitName || 'General Kitchen';
        const isCompleted = completedSweets.includes(key);

        return {
          itemId: sweetName,
          itemCode: 'BOX-SWT',
          rawName: sweetName,
          quantity: weightKg,
          unit: 'KG',
          manufacturingUnitName: mfgUnitName,
          packingUnitName: masterInfo?.pckUnitName || 'General Packing',
          category: masterInfo?.category || 'Sweets',
          manufacturingDescription: `For ${boxName} (${pieces} pcs, ${roundUpMfgQty(weightKg, 'KG')} KG)`,
          isCompleted,
          piecesCount: pieces,
          boxName,
        };
      });
    }
  }

  // Regular non-box item fallback
  const rawName = item.itemName || (item as any).name || 'Unknown Item';
  const key = rawName.toLowerCase().trim();
  const masterInfo = itemInfoMap.get(key);
  const mfgUnitName = masterInfo?.mfgUnitName || (item as any).manufacturingUnitName || 'General Kitchen';
  const pckUnitName = masterInfo?.pckUnitName || (item as any).packingUnitName || 'General Packing';
  const category = item.category || masterInfo?.category || 'General';

  return [{
    itemId: item.itemId || item.id || rawName,
    itemCode: item.itemCode || item.code || 'ITEM',
    rawName: rawName,
    quantity: parseFloat(item.quantity) || 0,
    unit: item.unit || 'kg',
    imageUrl: item.imageUrl,
    manufacturingUnitName: mfgUnitName,
    packingUnitName: pckUnitName,
    category: category,
    manufacturingDescription: item.manufacturingDescription,
    variationLabel: (item as any).variationLabel || '',
    isCompleted: (item.mfgStatus === 'Moved to Packing'),
    piecesCount: undefined,
    boxName: undefined,
  }];
}

export default function ManufacturingPortalClient() {
  const { employeeProfile } = useAuth();
  const isSuperAdmin = Boolean(employeeProfile?.isSuperAdmin);
  const assignedMfgUnits = Array.isArray(employeeProfile?.assignedMfgUnits) ? employeeProfile.assignedMfgUnits : [];
  const isAllUnitsAllowed = isSuperAdmin || assignedMfgUnits.includes('All');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [mfgUnits, setMfgUnits] = useState<DynamicUnit[]>([]);
  const [itemInfoMap, setItemInfoMap] = useState<Map<string, ItemMasterInfo>>(new Map());
  
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUnit, setSelectedUnit] = useState('all');
  const [selectedMfgDate, setSelectedMfgDate] = useState<string>(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  const [isAlertDismissed, setIsAlertDismissed] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'item_wise' | 'slot_wise' | 'order_wise'>('item_wise');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Accessible manufacturing units for the logged-in employee
  const accessibleMfgUnits = useMemo(() => {
    if (isAllUnitsAllowed) return mfgUnits;
    return mfgUnits.filter((u) =>
      assignedMfgUnits.some((assigned) => assigned.toLowerCase() === u.name.toLowerCase())
    );
  }, [mfgUnits, isAllUnitsAllowed, assignedMfgUnits]);

  // Extract all manufacturing dates from active orders
  const availableMfgDates = useMemo(() => {
    const dateSet = new Set<string>();
    orders.forEach((o) => {
      if (!isOrderEligibleForManufacturing(o)) return;
      const d = getOrderEffectiveMfgDate(o);
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        dateSet.add(d);
      }
    });
    return Array.from(dateSet).sort().reverse();
  }, [orders]);

  // Filter orders by selected manufacturing date & manufacturing eligibility
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (!isOrderEligibleForManufacturing(o)) return false;
      if (!selectedMfgDate || selectedMfgDate === 'all') return true;
      const d = getOrderEffectiveMfgDate(o);
      return d === selectedMfgDate;
    });
  }, [orders, selectedMfgDate]);

  // 1. Subscribe to real-time manufacturing units
  useEffect(() => {
    const unsubUnits = onSnapshot(
      collection(db, 'manufacturing_units'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DynamicUnit, 'id'>)
        }));
        setMfgUnits(list.filter((u) => u.status !== 'Inactive'));
      },
      (err) => console.error('Error fetching manufacturing units:', err)
    );
    return () => unsubUnits();
  }, []);

  // 2. Subscribe to Item Master to retrieve assigned Manufacturing & Packing units
  useEffect(() => {
    const unsubItems = onSnapshot(
      collection(db, 'items'),
      (snap) => {
        const map = new Map<string, ItemMasterInfo>();
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const nameKey = (data.name || '').toLowerCase().trim();
          map.set(nameKey, {
            mfgUnitName: data.manufacturingUnitName || 'General Kitchen',
            pckUnitName: data.packingUnitName || 'General Packing',
            category: data.category || 'General',
            intimateBeforeOneDay: Boolean(data.intimateBeforeOneDay),
          });
        });
        setItemInfoMap(map);
      },
      (err) => console.error('Error fetching items master info:', err)
    );
    return () => unsubItems();
  }, []);

  // 3. Subscribe to real-time orders
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'orders'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        setOrders(list);
        setIsLoading(false);
      },
      (err) => {
        console.error('Error fetching orders for manufacturing:', err);
        setIsLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // Unit Options based on accessible units
  const unitOptions = useMemo(() => {
    if (!isAllUnitsAllowed && accessibleMfgUnits.length === 0) {
      return [{ value: 'none', label: 'No Units Assigned' }];
    }
    const opts = [];
    if (isAllUnitsAllowed || accessibleMfgUnits.length > 1) {
      opts.push({
        value: 'all',
        label: isAllUnitsAllowed ? 'All Manufacturing Units' : `All Assigned Units (${accessibleMfgUnits.length})`
      });
    }
    accessibleMfgUnits.forEach((u) => {
      opts.push({
        value: u.name,
        label: `${u.name} (${u.code})`
      });
    });
    return opts;
  }, [accessibleMfgUnits, isAllUnitsAllowed]);

  // Ensure selectedUnit is set to a valid accessible unit for employees
  useEffect(() => {
    if (!isAllUnitsAllowed && accessibleMfgUnits.length > 0) {
      const isCurrentValid = accessibleMfgUnits.some(
        (u) => u.name.toLowerCase() === selectedUnit.toLowerCase()
      );
      if (!isCurrentValid && selectedUnit !== 'all') {
        setSelectedUnit(accessibleMfgUnits[0].name);
      } else if (selectedUnit === 'all' && accessibleMfgUnits.length === 1) {
        setSelectedUnit(accessibleMfgUnits[0].name);
      }
    }
  }, [accessibleMfgUnits, isAllUnitsAllowed, selectedUnit]);

  // The date currently being viewed in the Manufacturing Portal
  const activeViewingDateStr = useMemo(() => {
    if (selectedMfgDate && selectedMfgDate !== 'all' && /^\d{4}-\d{2}-\d{2}$/.test(selectedMfgDate)) {
      return selectedMfgDate;
    }
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, [selectedMfgDate]);

  // Target Next Day relative to the active viewing date (1 day in advance)
  const nextDayDateStr = useMemo(() => {
    const [y, m, d] = activeViewingDateStr.split('-').map(Number);
    const nextD = new Date(y, m - 1, d);
    nextD.setDate(nextD.getDate() + 1);
    const ny = nextD.getFullYear();
    const nm = String(nextD.getMonth() + 1).padStart(2, '0');
    const nd = String(nextD.getDate()).padStart(2, '0');
    return `${ny}-${nm}-${nd}`;
  }, [activeViewingDateStr]);

  // Reset dismissed state when viewed date changes
  useEffect(() => {
    setIsAlertDismissed(false);
  }, [activeViewingDateStr]);

  // Helper to check if a specific unit is authorized for the logged-in employee
  const isItemUnitAllowed = (unitName: string) => {
    if (isAllUnitsAllowed) return true;
    return assignedMfgUnits.some((u) => u.toLowerCase() === (unitName || '').toLowerCase());
  };

  // Compute items that require 1-day advance intimation for the next day relative to current view
  const tomorrowIntimationAlerts = useMemo(() => {
    // Find all active orders scheduled specifically for NEXT DAY's manufacturing date
    const nextDayOrders = orders.filter((o) => {
      if (!isOrderEligibleForManufacturing(o)) return false;
      const d = getOrderEffectiveMfgDate(o);
      return d === nextDayDateStr;
    });

    const map = new Map<string, {
      itemName: string;
      category: string;
      unit: string;
      mfgUnitName: string;
      totalQuantity: number;
      ordersCount: number;
      slots: string[];
      orderCodes: string[];
    }>();

    nextDayOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        // Expand festival box into constituent sweets or use single item
        const subItems = unpackFestivalBoxSweets(item, order, itemInfoMap).map((sb) => ({
          name: sb.rawName,
          qty: sb.quantity,
          unit: sb.unit,
          category: sb.category,
          mfgUnit: sb.manufacturingUnitName,
        }));

        subItems.forEach((subItem: any) => {
          const name = subItem.name;
          if (!name) return;
          const nameKey = name.toLowerCase();
          const itemMaster = itemInfoMap.get(nameKey);

          // Check if item has 1-Day Advance Intimation enabled
          const isIntimateEnabled = Boolean(
            itemMaster?.intimateBeforeOneDay || (item as any).intimateBeforeOneDay
          );

          if (!isIntimateEnabled) return;

          const mfgUnit = subItem.mfgUnit || itemMaster?.mfgUnitName || 'Main Factory';

          // Check employee unit authorization
          if (!isItemUnitAllowed(mfgUnit)) return;

          // Filter by selectedUnit if a specific unit is filtered
          if (selectedUnit !== 'all' && mfgUnit.toLowerCase() !== selectedUnit.toLowerCase()) return;

          const qty = subItem.qty || 0;
          const unit = subItem.unit || 'KG';
          const category = itemMaster?.category || subItem.category || 'Sweets';
          const slot = order.slot || 'All Slots';
          const ordCode = order.code || `#ORD-${order.id.slice(0, 4)}`;

          if (!map.has(nameKey)) {
            map.set(nameKey, {
              itemName: name,
              category: category,
              unit: unit,
              mfgUnitName: mfgUnit,
              totalQuantity: 0,
              ordersCount: 0,
              slots: [],
              orderCodes: [],
            });
          }

          const entry = map.get(nameKey)!;
          entry.totalQuantity += qty;
          entry.ordersCount += 1;
          if (!entry.slots.includes(slot)) entry.slots.push(slot);
          if (!entry.orderCodes.includes(ordCode)) entry.orderCodes.push(ordCode);
        });
      });
    });

    return Array.from(map.values()).map((alert) => ({
      ...alert,
      totalQuantity: roundUpMfgQty(alert.totalQuantity, alert.unit),
    }));
  }, [orders, itemInfoMap, nextDayDateStr, selectedUnit, isAllUnitsAllowed, assignedMfgUnits]);

  // Aggregate items across active orders that are still pending cooking in Manufacturing (mfgStatus !== 'Moved to Packing')
  const aggregatedItems = useMemo(() => {
    const map = new Map<string, AggregatedItemSummary>();

    filteredOrders.forEach((order) => {
      // Ignore delivered or cancelled orders
      const st = order.orderStatus as string;
      if (st === 'Delivered' || st === 'Cancelled') return;

      (order.items || []).forEach((item) => {
        // Skip items that don't need manufacturing or are not required (festival boxes always need manufacturing)
        if (!isFestivalBoxItem(item) && (item.needsManufacturing === false || (item as any).mfgStatus === 'Not Required' || (item as any).mfgStatus === 'Skipped')) {
          return;
        }

        const itemMfgStatus = item.mfgStatus || (
          order.orderStatus === 'Moved to Packing' || order.orderStatus === 'Packing Started' || order.orderStatus === 'Packing Completed' || order.orderStatus === 'Moved to Store'
            ? 'Moved to Packing'
            : order.orderStatus === 'Manufacturing Started'
            ? 'Manufacturing Started'
            : 'Pending'
        );

        // If item has already moved to packing, omit it from manufacturing queue!
        if (itemMfgStatus === 'Moved to Packing') return;

        const unitsToProduce = unpackFestivalBoxSweets(item, order, itemInfoMap)
          .filter((u) => !u.isCompleted);

        unitsToProduce.forEach((uItem: any) => {
          const rawName = uItem.rawName;
          const key = rawName.toLowerCase().trim();
          const masterInfo = itemInfoMap.get(key);

          const mfgUnitName = masterInfo?.mfgUnitName || uItem.manufacturingUnitName || 'General Kitchen';
          const pckUnitName = masterInfo?.pckUnitName || uItem.packingUnitName || 'General Packing';
          const category = uItem.category || masterInfo?.category || 'General';

          // Check employee unit authorization
          if (!isItemUnitAllowed(mfgUnitName)) return;

          // Filter by selected Manufacturing Unit
          if (selectedUnit !== 'all' && mfgUnitName.toLowerCase() !== selectedUnit.toLowerCase()) {
            return;
          }

          const orderCodeDisplay = order.code || (order as any).orderId || order.id || 'ORD';

          // Apply Search Term
          if (
            searchTerm &&
            !rawName.toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(uItem.variationLabel || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(category || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
            !orderCodeDisplay.toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(order.customerName || '').toLowerCase().includes(searchTerm.toLowerCase())
          ) {
            return;
          }

          const existing = map.get(key);
          const varLabel = (uItem.variationLabel || '').trim();

          if (existing) {
            existing.totalQuantity += uItem.quantity || 0;
            if (varLabel) {
              const vList = existing.variationBreakdown || [];
              const foundV = vList.find((v) => v.variationLabel.toLowerCase() === varLabel.toLowerCase());
              if (foundV) {
                foundV.totalQuantity += uItem.quantity || 0;
              } else {
                vList.push({ variationLabel: varLabel, totalQuantity: uItem.quantity || 0 });
              }
              existing.variationBreakdown = vList;
            }
            existing.orders.push({
              orderId: order.id,
              orderCode: orderCodeDisplay,
              customerName: order.customerName || 'Customer',
              slot: order.slot || 'Regular',
              quantity: uItem.quantity || 0,
              variationLabel: varLabel || undefined,
              mfgStatus: itemMfgStatus,
              manufacturingDescription: uItem.manufacturingDescription,
            });
          } else {
            map.set(key, {
              itemId: uItem.itemId || key,
              itemCode: uItem.itemCode,
              itemName: rawName,
              category: category,
              unit: uItem.unit,
              imageUrl: uItem.imageUrl,
              manufacturingUnitName: mfgUnitName,
              packingUnitName: pckUnitName,
              totalQuantity: uItem.quantity || 0,
              variationBreakdown: varLabel ? [{ variationLabel: varLabel, totalQuantity: uItem.quantity || 0 }] : [],
              orders: [
                {
                  orderId: order.id,
                  orderCode: orderCodeDisplay,
                  customerName: order.customerName || 'Customer',
                  slot: order.slot || 'Regular',
                  quantity: uItem.quantity || 0,
                  variationLabel: varLabel || undefined,
                  mfgStatus: itemMfgStatus,
                  manufacturingDescription: uItem.manufacturingDescription,
                },
              ],
            });
          }
        });
      });
    });

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        totalQuantity: roundUpMfgQty(item.totalQuantity, item.unit),
        variationBreakdown: (item.variationBreakdown || [])
          .map((v) => ({
            ...v,
            totalQuantity: roundUpMfgQty(v.totalQuantity, item.unit),
          }))
          .sort((a, b) => a.variationLabel.localeCompare(b.variationLabel)),
        orders: item.orders
          .map((o) => ({
            ...o,
            quantity: roundUpMfgQty(o.quantity, item.unit),
          }))
          .sort((a, b) => getSlotOrderWeight(a.slot) - getSlotOrderWeight(b.slot)),
      }))
      .sort((a, b) => {
        const aMin = Math.min(...a.orders.map((o) => getSlotOrderWeight(o.slot)));
        const bMin = Math.min(...b.orders.map((o) => getSlotOrderWeight(o.slot)));
        if (aMin !== bMin) return aMin - bMin;
        return b.totalQuantity - a.totalQuantity;
      });
  }, [filteredOrders, itemInfoMap, selectedUnit, searchTerm, isAllUnitsAllowed, assignedMfgUnits]);

  // Order-wise active manufacturing list - sorted with earliest slot time at top
  const filteredOrderWiseList = useMemo(() => {
    const list = filteredOrders.filter((order) => {
      const st = order.orderStatus as string;
      if (st === 'Delivered' || st === 'Cancelled') return false;

      // Order must have at least 1 item that is accessible for this employee and pending manufacturing
      const hasPendingAccessibleItem = order.items?.some((item) => {
        const isBox = isFestivalBoxItem(item);
        if (!isBox) {
          if (item.needsManufacturing === false || (item as any).mfgStatus === 'Not Required' || (item as any).mfgStatus === 'Skipped') {
            return false;
          }
          const key = (item.itemName || (item as any).name || '').toLowerCase().trim();
          const masterInfo = itemInfoMap.get(key);
          const unit = masterInfo?.mfgUnitName || (item as any).manufacturingUnitName || 'General Kitchen';

          if (!isItemUnitAllowed(unit)) return false;
          if (selectedUnit !== 'all' && unit.toLowerCase() !== selectedUnit.toLowerCase()) return false;

          const status = item.mfgStatus || (
            order.orderStatus === 'Moved to Packing' || order.orderStatus === 'Packing Started' || order.orderStatus === 'Moved to Store'
              ? 'Moved to Packing'
              : order.orderStatus === 'Manufacturing Started'
              ? 'Manufacturing Started'
              : 'Pending'
          );
          return status !== 'Moved to Packing';
        } else {
          const status = item.mfgStatus || (
            order.orderStatus === 'Moved to Packing' || order.orderStatus === 'Packing Started' || order.orderStatus === 'Moved to Store'
              ? 'Moved to Packing'
              : 'Pending'
          );
          if (status === 'Moved to Packing') return false;

          const sweets = unpackFestivalBoxSweets(item, order, itemInfoMap);
          const hasPendingSub = sweets.some((sw) => {
            if (sw.isCompleted) return false;
            if (!isItemUnitAllowed(sw.manufacturingUnitName)) return false;
            if (selectedUnit !== 'all' && sw.manufacturingUnitName.toLowerCase() !== selectedUnit.toLowerCase()) return false;
            return true;
          });
          return hasPendingSub;
        }
      });

      if (!hasPendingAccessibleItem) return false;

      if (searchTerm) {
        const ordCode = order.code || (order as any).orderId || order.id || '';
        return (
          ordCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (order.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          order.items?.some((i) => (i.itemName || (i as any).name || '').toLowerCase().includes(searchTerm.toLowerCase()))
        );
      }

      return true;
    });

    return list.sort((a, b) => {
      const aWeight = getSlotOrderWeight(a.slot);
      const bWeight = getSlotOrderWeight(b.slot);
      if (aWeight !== bWeight) return aWeight - bWeight;
      return (a.code || '').localeCompare(b.code || '');
    });
  }, [filteredOrders, selectedUnit, searchTerm, itemInfoMap, isAllUnitsAllowed, assignedMfgUnits]);

  // ── Slot-Wise Grouped Manufacturing Queue ──
  const slotWiseGroups = useMemo(() => {
    const slotMap = new Map<string, Map<string, SlotWiseItemSummary>>();
    const slotOrdersSet = new Map<string, Set<string>>();

    filteredOrders.forEach((order) => {
      const st = order.orderStatus as string;
      if (st === 'Delivered' || st === 'Cancelled') return;

      const slot = (order.slot || 'Regular / General Slot').trim();

      (order.items || []).forEach((item) => {
        // Skip items that don't need manufacturing (festival boxes always need manufacturing)
        if (!isFestivalBoxItem(item) && (item.needsManufacturing === false || (item as any).mfgStatus === 'Not Required' || (item as any).mfgStatus === 'Skipped')) {
          return;
        }

        const itemMfgStatus = item.mfgStatus || (
          order.orderStatus === 'Moved to Packing' || order.orderStatus === 'Packing Started' || order.orderStatus === 'Packing Completed' || order.orderStatus === 'Moved to Store'
            ? 'Moved to Packing'
            : order.orderStatus === 'Manufacturing Started'
            ? 'Manufacturing Started'
            : 'Pending'
        );

        if (itemMfgStatus === 'Moved to Packing') return;

        const unitsToProduce = unpackFestivalBoxSweets(item, order, itemInfoMap)
          .filter((u) => !u.isCompleted);

        unitsToProduce.forEach((uItem: any) => {
          const rawName = uItem.rawName;
          const key = rawName.toLowerCase().trim();
          const masterInfo = itemInfoMap.get(key);

          const mfgUnitName = masterInfo?.mfgUnitName || uItem.manufacturingUnitName || 'General Kitchen';
          const pckUnitName = masterInfo?.pckUnitName || uItem.packingUnitName || 'General Packing';
          const category = uItem.category || masterInfo?.category || 'General';

          if (!isItemUnitAllowed(mfgUnitName)) return;
          if (selectedUnit !== 'all' && mfgUnitName.toLowerCase() !== selectedUnit.toLowerCase()) return;

          const orderCodeDisplay = order.code || (order as any).orderId || order.id || 'ORD';

          if (
            searchTerm &&
            !rawName.toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(uItem.variationLabel || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(category || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
            !orderCodeDisplay.toLowerCase().includes(searchTerm.toLowerCase()) &&
            !(order.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
            !slot.toLowerCase().includes(searchTerm.toLowerCase())
          ) {
            return;
          }

          if (!slotMap.has(slot)) {
            slotMap.set(slot, new Map());
            slotOrdersSet.set(slot, new Set());
          }

          slotOrdersSet.get(slot)!.add(order.id);
          const itemMap = slotMap.get(slot)!;
          const existing = itemMap.get(key);
          const varLabel = (uItem.variationLabel || '').trim();

          if (existing) {
            existing.totalQuantity += uItem.quantity || 0;
            if (varLabel) {
              const vList = existing.variationBreakdown || [];
              const foundV = vList.find((v) => v.variationLabel.toLowerCase() === varLabel.toLowerCase());
              if (foundV) {
                foundV.totalQuantity += uItem.quantity || 0;
              } else {
                vList.push({ variationLabel: varLabel, totalQuantity: uItem.quantity || 0 });
              }
              existing.variationBreakdown = vList;
            }
            existing.orders.push({
              orderId: order.id,
              orderCode: orderCodeDisplay,
              customerName: order.customerName || 'Customer',
              slot: slot,
              quantity: uItem.quantity || 0,
              variationLabel: varLabel || undefined,
              mfgStatus: itemMfgStatus,
              manufacturingDescription: uItem.manufacturingDescription,
            });
          } else {
            itemMap.set(key, {
              itemId: uItem.itemId || key,
              itemCode: uItem.itemCode,
              itemName: rawName,
              category: category,
              unit: uItem.unit,
              imageUrl: uItem.imageUrl,
              manufacturingUnitName: mfgUnitName,
              packingUnitName: pckUnitName,
              totalQuantity: uItem.quantity || 0,
              variationBreakdown: varLabel ? [{ variationLabel: varLabel, totalQuantity: uItem.quantity || 0 }] : [],
              orders: [
                {
                  orderId: order.id,
                  orderCode: orderCodeDisplay,
                  customerName: order.customerName || 'Customer',
                  slot: slot,
                  quantity: uItem.quantity || 0,
                  variationLabel: varLabel || undefined,
                  mfgStatus: itemMfgStatus,
                  manufacturingDescription: uItem.manufacturingDescription,
                },
              ],
            });
          }
        });
      });
    });

    const extraSlots = Array.from(slotMap.keys())
      .filter(
        (s) => !['9:00 AM - 12:00 PM', '12:00 PM - 3:00 PM', '3:00 PM - 6:00 PM', '6:00 PM - 9:00 PM'].includes(s)
      )
      .sort((a, b) => getSlotOrderWeight(a) - getSlotOrderWeight(b));
    const allSlotNames = [
      '9:00 AM - 12:00 PM',
      '12:00 PM - 3:00 PM',
      '3:00 PM - 6:00 PM',
      '6:00 PM - 9:00 PM',
      ...extraSlots,
    ].sort((a, b) => getSlotOrderWeight(a) - getSlotOrderWeight(b));

    const groups: SlotGroup[] = allSlotNames.map((slotName) => {
      const itemMap = slotMap.get(slotName);
      const itemsList = itemMap
        ? Array.from(itemMap.values())
            .map((it) => ({
              ...it,
              totalQuantity: roundUpMfgQty(it.totalQuantity, it.unit),
              variationBreakdown: (it.variationBreakdown || [])
                .map((v) => ({
                  ...v,
                  totalQuantity: roundUpMfgQty(v.totalQuantity, it.unit),
                }))
                .sort((a, b) => a.variationLabel.localeCompare(b.variationLabel)),
              orders: it.orders.map((o) => ({
                ...o,
                quantity: roundUpMfgQty(o.quantity, it.unit),
              })),
            }))
            .sort((a, b) => b.totalQuantity - a.totalQuantity)
        : [];
      const totalQty = itemsList.reduce((sum, it) => sum + it.totalQuantity, 0);
      return {
        slotName,
        ordersCount: slotOrdersSet.get(slotName)?.size || 0,
        totalQuantity: roundUpMfgQty(totalQty),
        items: itemsList,
      };
    });

    return groups;
  }, [filteredOrders, itemInfoMap, selectedUnit, searchTerm, isAllUnitsAllowed, assignedMfgUnits]);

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

  // ── Move Entire Slot to Packing ──
  const handleMoveEntireSlotToPacking = async (slotGroup: SlotGroup) => {
    try {
      setUpdatingId(`slot_all_${slotGroup.slotName}`);
      const batch = writeBatch(db);

      const orderIdsInSlot = new Set<string>();
      slotGroup.items.forEach((item) => {
        item.orders.forEach((ord) => orderIdsInSlot.add(ord.orderId));
      });

      orderIdsInSlot.forEach((ordId) => {
        const fullOrder = orders.find((o) => o.id === ordId);
        if (!fullOrder || !fullOrder.items) return;

        const updatedItems = fullOrder.items.map((it) => {
          if (isFestivalBoxItem(it)) {
            const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
            const completedSweets = Array.isArray((it as any).festivalBoxDetails?.completedSweets)
              ? [...(it as any).festivalBoxDetails.completedSweets]
              : [];

            let anyModified = false;
            sweets.forEach((sw) => {
              const isItemInUnit =
                isItemUnitAllowed(sw.manufacturingUnitName) &&
                (selectedUnit === 'all' || sw.manufacturingUnitName.toLowerCase() === selectedUnit.toLowerCase());

              if (isItemInUnit) {
                const sKey = sw.rawName.toLowerCase().trim();
                if (!completedSweets.includes(sKey)) {
                  completedSweets.push(sKey);
                  anyModified = true;
                }
              }
            });

            if (anyModified) {
              const allDistinctSweets = Array.from(new Set(sweets.map((s) => s.rawName.toLowerCase().trim())));
              const allDone = allDistinctSweets.length > 0 && allDistinctSweets.every((s) => completedSweets.includes(s));
              return sanitizeForFirestore({
                ...it,
                mfgStatus: allDone ? 'Moved to Packing' : 'Manufacturing Started',
                pckStatus: allDone ? (it.pckStatus || 'Pending') : it.pckStatus,
                festivalBoxDetails: {
                  ...(it as any).festivalBoxDetails,
                  completedSweets,
                },
              });
            }
            return sanitizeForFirestore(it);
          }

          const rawName = (it.itemName || (it as any).name || '').toLowerCase().trim();
          const masterInfo = itemInfoMap.get(rawName);
          const mfgUnit = masterInfo?.mfgUnitName || (it as any).manufacturingUnitName || 'General Kitchen';

          const isItemInUnit =
            isItemUnitAllowed(mfgUnit) &&
            (selectedUnit === 'all' || mfgUnit.toLowerCase() === selectedUnit.toLowerCase());

          if (isItemInUnit) {
            return sanitizeForFirestore({
              ...it,
              mfgStatus: 'Moved to Packing',
              pckStatus: it.pckStatus || 'Pending',
            });
          }
          return sanitizeForFirestore(it);
        });

        const allItemsMovedToPacking = updatedItems.every(
          (it: any) => it.mfgStatus === 'Moved to Packing'
        );

        let newOrderStatus = fullOrder.orderStatus || 'Order Created';
        if (allItemsMovedToPacking) {
          newOrderStatus = 'Moved to Packing';
        }

        const orderRef = doc(db, 'orders', ordId);
        batch.update(orderRef, sanitizeForFirestore({
          items: updatedItems,
          orderStatus: newOrderStatus,
          updatedAt: serverTimestamp(),
        }));
      });

      await batch.commit();
      toast.success(
        'Moved to Packing',
        `All items in Slot "${slotGroup.slotName}" successfully moved to Packing Portal!`
      );
    } catch (err: any) {
      console.error('Failed to move entire slot to packing:', err);
      toast.error('Update Failed', err?.message || 'Could not move slot items.');
    } finally {
      setUpdatingId(null);
    }
  };

  // ── Move Individual Item in a Slot to Packing ──
  const handleMoveSlotItemToPacking = async (slotName: string, itemSummary: SlotWiseItemSummary) => {
    try {
      setUpdatingId(`slot_${slotName}_${itemSummary.itemId}`);
      const batch = writeBatch(db);

      const targetOrderIds = Array.from(new Set(itemSummary.orders.map((o) => o.orderId)));

      targetOrderIds.forEach((ordId) => {
        const fullOrder = orders.find((o) => o.id === ordId);
        if (!fullOrder || !fullOrder.items) return;

        const updatedItems = fullOrder.items.map((it) => {
          const name = (it.itemName || (it as any).name || '').toLowerCase().trim();
          const targetName = (itemSummary.itemName || '').toLowerCase().trim();
          const isTarget = name && targetName && name === targetName;

          if (isTarget) {
            return sanitizeForFirestore({
              ...it,
              mfgStatus: 'Moved to Packing',
              pckStatus: it.pckStatus || 'Pending',
            });
          }

          if (isFestivalBoxItem(it)) {
            const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
            const hasSub = sweets.some(
              (sb) => sb.rawName.toLowerCase().trim() === targetName
            );
            if (hasSub) {
              const completedSweets = Array.isArray((it as any).festivalBoxDetails?.completedSweets)
                ? [...(it as any).festivalBoxDetails.completedSweets]
                : [];
              if (!completedSweets.includes(targetName)) {
                completedSweets.push(targetName);
              }
              const distinctBreakdownSweets = Array.from(
                new Set(sweets.map((sb) => sb.rawName.toLowerCase().trim()))
              );
              const allDone = distinctBreakdownSweets.length > 0 && distinctBreakdownSweets.every((s) => completedSweets.includes(s));
              return sanitizeForFirestore({
                ...it,
                mfgStatus: allDone ? 'Moved to Packing' : 'Manufacturing Started',
                pckStatus: allDone ? (it.pckStatus || 'Pending') : it.pckStatus,
                festivalBoxDetails: {
                  ...(it as any).festivalBoxDetails,
                  completedSweets,
                },
              });
            }
          }

          return sanitizeForFirestore(it);
        });

        const allItemsMovedToPacking = updatedItems.every(
          (it: any) => it.mfgStatus === 'Moved to Packing'
        );

        let newOrderStatus = fullOrder.orderStatus || 'Order Created';
        if (allItemsMovedToPacking) {
          newOrderStatus = 'Moved to Packing';
        }

        const orderRef = doc(db, 'orders', ordId);
        batch.update(orderRef, sanitizeForFirestore({
          items: updatedItems,
          orderStatus: newOrderStatus,
          updatedAt: serverTimestamp(),
        }));
      });

      await batch.commit();
      toast.success(
        'Moved to Packing',
        `${itemSummary.itemName} in Slot "${slotName}" moved to Packing Portal!`
      );
    } catch (err: any) {
      console.error('Failed to move item in slot to packing:', err);
      toast.error('Update Failed', err?.message);
    } finally {
      setUpdatingId(null);
    }
  };

  // Update item-level mfgStatus for an entire batch or single item
  const handleBatchUpdateItemMfgStatus = async (itemSummary: AggregatedItemSummary, targetMfgStatus: 'Manufacturing Started' | 'Moved to Packing') => {
    try {
      setUpdatingId(itemSummary.itemId);
      const batch = writeBatch(db);

      // Collect unique order IDs
      const targetOrderIds = Array.from(new Set(itemSummary.orders.map((o) => o.orderId)));

      targetOrderIds.forEach((ordId) => {
        const fullOrder = orders.find((o) => o.id === ordId);
        if (!fullOrder || !fullOrder.items) return;

        const updatedItems = fullOrder.items.map((it) => {
          const name = (it.itemName || (it as any).name || '').toLowerCase().trim();
          const targetName = (itemSummary.itemName || '').toLowerCase().trim();
          const isTarget = name && targetName && name === targetName;

          if (isTarget) {
            const newMfgStatus = targetMfgStatus;
            const newPckStatus = targetMfgStatus === 'Moved to Packing'
              ? (it.pckStatus || 'Pending')
              : (it.pckStatus || 'Pending');

            // If user moved the whole festival box to packing, mark all sub-sweets as completed
            let fbd = (it as any).festivalBoxDetails;
            if (isFestivalBoxItem(it) && targetMfgStatus === 'Moved to Packing') {
              const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
              fbd = {
                ...(fbd || {}),
                completedSweets: sweets.map((s) => s.rawName.toLowerCase().trim()),
              };
            }

            const updated: any = {
              ...it,
              mfgStatus: newMfgStatus,
              pckStatus: newPckStatus,
              festivalBoxDetails: fbd,
            };
            return sanitizeForFirestore(updated);
          }

          if (isFestivalBoxItem(it)) {
            const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
            const hasSub = sweets.some(
              (sb) => sb.rawName.toLowerCase().trim() === targetName
            );
            if (hasSub) {
              const completedSweets = Array.isArray((it as any).festivalBoxDetails?.completedSweets)
                ? [...(it as any).festivalBoxDetails.completedSweets]
                : [];
              if (targetMfgStatus === 'Moved to Packing' && !completedSweets.includes(targetName)) {
                completedSweets.push(targetName);
              }
              const distinctBreakdownSweets = Array.from(
                new Set(sweets.map((sb) => sb.rawName.toLowerCase().trim()))
              );
              const allDone = distinctBreakdownSweets.length > 0 && distinctBreakdownSweets.every((s) => completedSweets.includes(s));
              return sanitizeForFirestore({
                ...it,
                mfgStatus: allDone ? 'Moved to Packing' : 'Manufacturing Started',
                pckStatus: allDone ? (it.pckStatus || 'Pending') : it.pckStatus,
                festivalBoxDetails: {
                  ...(it as any).festivalBoxDetails,
                  completedSweets,
                },
              });
            }
          }

          const updated: any = {
            ...it,
            mfgStatus: it.mfgStatus || 'Pending',
            pckStatus: it.pckStatus || 'Pending',
          };
          return sanitizeForFirestore(updated);
        });

        // Determine overall order status
        const allItemsMovedToPacking = updatedItems.every(
          (it: any) => it.mfgStatus === 'Moved to Packing'
        );

        const anyItemStarted = updatedItems.some(
          (it: any) => it.mfgStatus === 'Manufacturing Started' || it.mfgStatus === 'Moved to Packing'
        );

        let newOrderStatus = fullOrder.orderStatus || 'Order Created';
        if (allItemsMovedToPacking) {
          newOrderStatus = 'Moved to Packing';
        } else if (anyItemStarted && fullOrder.orderStatus !== 'Moved to Packing') {
          newOrderStatus = 'Manufacturing Started';
        }

        const orderRef = doc(db, 'orders', ordId);
        batch.update(orderRef, sanitizeForFirestore({
          items: updatedItems,
          orderStatus: newOrderStatus,
          updatedAt: serverTimestamp()
        }));
      });

      await batch.commit();
    } catch (err) {
      console.error('Failed batch item mfg status update:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Single Item status update inside order-wise view
  const handleSingleItemMfgStatusUpdate = async (orderId: string, itemNameToUpdate: string, targetMfgStatus: 'Manufacturing Started' | 'Moved to Packing') => {
    try {
      setUpdatingId(`${orderId}_${itemNameToUpdate}`);
      const fullOrder = orders.find((o) => o.id === orderId);
      if (!fullOrder || !fullOrder.items) return;

      const updatedItems = fullOrder.items.map((it) => {
        const name = (it.itemName || (it as any).name || '').toLowerCase().trim();
        const targetName = (itemNameToUpdate || '').toLowerCase().trim();
        const isTarget = name && targetName && name === targetName;

        const newMfgStatus = isTarget ? targetMfgStatus : (it.mfgStatus || 'Pending');
        const newPckStatus = isTarget && targetMfgStatus === 'Moved to Packing'
          ? (it.pckStatus || 'Pending')
          : (it.pckStatus || 'Pending');

        if (isTarget) {
          let fbd = (it as any).festivalBoxDetails;
          if (isFestivalBoxItem(it) && targetMfgStatus === 'Moved to Packing') {
            const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
            fbd = {
              ...(fbd || {}),
              completedSweets: sweets.map((s) => s.rawName.toLowerCase().trim()),
            };
          }

          const updated: any = {
            ...it,
            mfgStatus: newMfgStatus,
            pckStatus: newPckStatus,
            festivalBoxDetails: fbd,
          };
          return sanitizeForFirestore(updated);
        }

        if (isFestivalBoxItem(it)) {
          const sweets = unpackFestivalBoxSweets(it, fullOrder, itemInfoMap);
          const hasSub = sweets.some(
            (sb) => sb.rawName.toLowerCase().trim() === targetName
          );
          if (hasSub) {
            const completedSweets = Array.isArray((it as any).festivalBoxDetails?.completedSweets)
              ? [...(it as any).festivalBoxDetails.completedSweets]
              : [];
            if (targetMfgStatus === 'Moved to Packing' && !completedSweets.includes(targetName)) {
              completedSweets.push(targetName);
            }
            const distinctSweets = Array.from(
              new Set(sweets.map((sb) => sb.rawName.toLowerCase().trim()))
            );
            const allDone = distinctSweets.length > 0 && distinctSweets.every((s) => completedSweets.includes(s));
            return sanitizeForFirestore({
              ...it,
              mfgStatus: allDone ? 'Moved to Packing' : 'Manufacturing Started',
              pckStatus: allDone ? (it.pckStatus || 'Pending') : it.pckStatus,
              festivalBoxDetails: {
                ...(it as any).festivalBoxDetails,
                completedSweets,
              },
            });
          }
        }

        const updated: any = {
          ...it,
          mfgStatus: newMfgStatus,
          pckStatus: newPckStatus,
        };
        return sanitizeForFirestore(updated);
      });

      const allItemsMovedToPacking = updatedItems.every(
        (it: any) => it.mfgStatus === 'Moved to Packing'
      );

      const anyItemStarted = updatedItems.some(
        (it: any) => it.mfgStatus === 'Manufacturing Started' || it.mfgStatus === 'Moved to Packing'
      );

      let newOrderStatus = fullOrder.orderStatus || 'Order Created';
      if (allItemsMovedToPacking) {
        newOrderStatus = 'Moved to Packing';
      } else if (anyItemStarted && fullOrder.orderStatus !== 'Moved to Packing') {
        newOrderStatus = 'Manufacturing Started';
      }

      await updateDoc(doc(db, 'orders', orderId), sanitizeForFirestore({
        items: updatedItems,
        orderStatus: newOrderStatus,
        updatedAt: serverTimestamp()
      }));
    } catch (err) {
      console.error('Failed single item status update:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Metrics counts based on items status
  const queuedCount = aggregatedItems.filter((i) => i.orders.some((o) => o.mfgStatus === 'Pending')).length;
  const activeCount = aggregatedItems.filter((i) => i.orders.some((o) => o.mfgStatus === 'Manufacturing Started')).length;

  return (
    <div className="w-full flex flex-col gap-4 text-slate-800 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Factory size={22} className="text-slate-800 stroke-[1.75]" />
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Manufacturing Portal</h1>
        </div>

        {/* Manufacturing Date & Dynamic Unit Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-lg border border-slate-300 shadow-2xs">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Calendar size={13} className="text-slate-500" /> Mfg Date:
            </span>
            <CustomDatePicker
              value={selectedMfgDate}
              onChange={(val) => setSelectedMfgDate(val)}
              allowAll={true}
              size="sm"
            />
          </div>

          <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
            <span className="text-xs font-bold text-slate-700 pl-1 flex items-center gap-1.5">
              <Building2 size={14} className="text-teal-600" /> Unit:
            </span>
            <CustomSelect
              options={unitOptions}
              value={selectedUnit}
              onChange={(val) => setSelectedUnit(val)}
              size="sm"
              className="min-w-[200px]"
            />
          </div>
        </div>
      </div>

      {/* Unassigned Units Notice */}
      {!isAllUnitsAllowed && accessibleMfgUnits.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 p-6 rounded-2xl text-center space-y-2">
          <ShieldAlert size={36} className="text-amber-600 mx-auto" />
          <h3 className="text-sm font-bold text-amber-900">No Manufacturing Units Assigned</h3>
          <p className="text-xs text-amber-700 max-w-md mx-auto">
            You are logged in as <strong>{employeeProfile?.name || 'Staff'}</strong>, but no manufacturing kitchen units have been assigned to your account. Please contact your SuperAdmin to assign units in the Employees section.
          </p>
        </div>
      )}

      {/* Advance Preparation Alert Banner for Tomorrow's Manufacturing */}
      {tomorrowIntimationAlerts.length > 0 && !isAlertDismissed && (
        <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border-2 border-amber-400/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5 relative overflow-hidden animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-xs flex-shrink-0">
                <Flame size={22} className="animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black text-amber-950 tracking-tight">
                    ⚡ Advance Preparation Alert — Tomorrow&apos;s Production ({new Date(nextDayDateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})
                  </h3>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs uppercase tracking-wider">
                    {tomorrowIntimationAlerts.length} {tomorrowIntimationAlerts.length === 1 ? 'Item' : 'Items'}
                  </span>
                </div>
                <p className="text-xs text-amber-900/80 font-semibold mt-0.5">
                  The following item(s) have <strong>1-Day Advance Intimation</strong> enabled and are scheduled for manufacturing tomorrow. Please prepare ingredients, mixes, and raw materials today!
                </p>
              </div>
            </div>

            {/* <button
              onClick={() => setIsAlertDismissed(true)}
              className="self-end sm:self-center p-1.5 rounded-lg text-amber-700 hover:text-amber-950 hover:bg-amber-100 transition-colors cursor-pointer"
              title="Dismiss Alert"
            >
              <X size={18} />
            </button> */}
          </div>

          {/* Cards Grid: Mobile 2 in a row, Tablet 3 in a row, Desktop 4 in a row */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
            {tomorrowIntimationAlerts.map((alertItem) => (
              <div
                key={alertItem.itemName}
                className="bg-white/95 rounded-xl p-3 sm:p-3.5 border border-amber-300 shadow-2xs flex flex-col justify-center hover:border-amber-500 transition-all hover:shadow-xs"
              >
                <h4 className="text-xs sm:text-sm font-black text-slate-900 leading-tight truncate mb-1" title={alertItem.itemName}>
                  {alertItem.itemName}
                </h4>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl sm:text-2xl font-black text-amber-600 tracking-tight">
                    {alertItem.totalQuantity.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs font-bold text-slate-600 uppercase">
                    {alertItem.unit}
                  </span>
                </div>
                {alertItem.slots && alertItem.slots.length > 0 && (
                  <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                    {alertItem.slots
                      .slice()
                      .sort((a, b) => getSlotOrderWeight(a) - getSlotOrderWeight(b))
                      .map((sl, slIdx) => (
                        <span key={slIdx} className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                          <Clock size={10} className="text-amber-700 shrink-0" />
                          <span>{sl}</span>
                        </span>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold">Queued Items to Cook</p>
            <h3 className="text-xl font-bold text-slate-900">{queuedCount} Unique Items</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center flex-shrink-0">
            <Flame size={20} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold">Items Currently Cooking</p>
            <h3 className="text-xl font-bold text-slate-900">{activeCount} Batches Active</h3>
          </div>
        </div>
      </div>

      {/* TABS & SEARCH CONTAINER */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Controls header */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* TAB SWITCHER */}
          <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200 overflow-x-auto">
            <button
              onClick={() => setActiveTab('item_wise')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'item_wise'
                  ? 'bg-white text-teal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Boxes size={15} /> Item-Wise (Summed Qty)
            </button>
            <button
              onClick={() => setActiveTab('slot_wise')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'slot_wise'
                  ? 'bg-white text-teal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock size={15} /> Slot-Wise View
              {slotWiseGroups.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-teal-100 text-teal-800 text-[10px] font-extrabold">
                  {slotWiseGroups.length} Slots
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('order_wise')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'order_wise'
                  ? 'bg-white text-teal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListOrdered size={15} /> Order-Wise List
            </button>
          </div>

          {/* SEARCH INPUT */}
          <div className="relative w-full md:w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={
                activeTab === 'item_wise'
                  ? 'Search item name...'
                  : activeTab === 'slot_wise'
                  ? 'Search item or slot...'
                  : 'Search order code or customer...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-4 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-500 bg-white"
            />
          </div>
        </div>

        {/* LOADING STATE */}
        {isLoading ? (
          <div className="py-16 text-center text-slate-400 flex flex-col items-center gap-2">
            <Loader2 size={24} className="animate-spin text-teal-600" />
            <p className="text-xs font-semibold">Loading manufacturing queue…</p>
          </div>
        ) : activeTab === 'item_wise' ? (
          /* ============================================================ */
          /* TAB 1: ITEM-WISE SUMMED TOTALS VIEW                          */
          /* ============================================================ */
          aggregatedItems.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Boxes size={32} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-600">No active items pending cooking for this Manufacturing Unit</p>
              <p className="text-xs text-slate-400 mt-1">
                {selectedUnit === 'all'
                  ? 'Items requiring kitchen cooking will appear here.'
                  : `No items assigned to "${selectedUnit}" are currently pending cooking.`}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {aggregatedItems.map((item) => {
                const isUpdating = updatingId === item.itemId;

                return (
                  <div key={item.itemId} className="p-5 hover:bg-slate-50/50 transition-colors space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      
                      {/* Left: Item Info & Badges */}
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-lg border border-teal-100 flex-shrink-0 overflow-hidden">
                          <img src={item.imageUrl || '/prd-img.jpeg'} alt={item.itemName} className="w-full h-full object-cover rounded-xl" />
                        </div>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-900">{item.itemName}</h3>
                            
                            {/* Assigned Manufacturing Unit Badge */}
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 flex items-center gap-1">
                              <Building2 size={11} /> {item.manufacturingUnitName}
                            </span>

                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 uppercase border border-slate-200">
                              {item.category}
                            </span>

                            {/* Slot Delivery Time Badge */}
                            {(() => {
                              const sortedSlots = Array.from(new Set(item.orders.map((o) => o.slot || 'Regular'))).sort(
                                (a, b) => getSlotOrderWeight(a) - getSlotOrderWeight(b)
                              );
                              return (
                                <div className="flex items-center gap-1 flex-wrap">
                                  {sortedSlots.map((s, sIdx) => (
                                    <span
                                      key={sIdx}
                                      className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 flex items-center gap-1 shadow-2xs"
                                    >
                                      <Clock size={11} className="text-amber-600 shrink-0" />
                                      <span>{s}</span>
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                          
                          <p className="text-xs text-slate-500 mt-1">
                            Pending Cooking in <span className="font-bold text-slate-800">{item.orders.length} Active Orders</span>
                          </p>
                        </div>
                      </div>

                      {/* Middle: SUMMED TOTAL WEIGHT / QUANTITY HIGHLIGHT */}
                      <div className="bg-teal-50/80 px-4 py-2 rounded-xl border border-teal-100 flex items-center gap-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800">Summed Cooking Quantity</span>
                          <p className="text-lg font-extrabold text-teal-900 font-mono">
                            {item.totalQuantity} {item.unit}
                          </p>
                        </div>
                      </div>

                      {/* Right: ONLY MOVE TO PACKING BUTTON */}
                      <div className="flex items-center gap-2">
                        <button
                          disabled={isUpdating}
                          onClick={() => handleBatchUpdateItemMfgStatus(item, 'Moved to Packing')}
                          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isUpdating ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <>
                              <Package size={14} /> Move to Packing
                            </>
                          )}
                        </button>
                      </div>

                    </div>

                    {/* Variation-Wise KG / Quantity Breakdown */}
                    {item.variationBreakdown && item.variationBreakdown.length > 0 && (
                      <div className="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200/80 space-y-2">
                        <p className="text-[10.5px] font-extrabold text-indigo-900 uppercase tracking-wider">
                          Variation-Wise Cooking Quantity ({item.unit}):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {item.variationBreakdown.map((vb, vIdx) => (
                            <div
                              key={vIdx}
                              className="bg-white px-3 py-1.5 rounded-lg border border-indigo-200 shadow-2xs flex items-center gap-2 text-xs"
                            >
                              <span className="font-bold text-slate-800">{vb.variationLabel}</span>
                              <span className="text-slate-300">&bull;</span>
                              <span className="font-mono font-black text-[#02626D]">
                                {vb.totalQuantity} {item.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Breakdown of Orders requesting this item */}
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                        Orders Breakdown requesting {item.itemName}:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {item.orders.map((ord, idx) => (
                          <div key={idx} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-slate-800">{ord.orderCode}</span>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                                    <Clock size={10} className="text-amber-600" />
                                    {ord.slot}
                                  </span>
                                  {ord.variationLabel && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                      {ord.variationLabel}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">{ord.customerName}</p>
                              </div>
                              <span className="font-mono font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-100">
                                {ord.quantity} {item.unit}
                              </span>
                            </div>

                            {/* Manufacturing Description / Notes */}
                            {ord.manufacturingDescription && (
                              <p className="text-[11px] font-medium text-orange-900 bg-orange-50/90 px-2 py-1 rounded-md border border-orange-200 flex items-start gap-1">
                                <span>🏭</span>
                                <span><strong>Mfg Note:</strong> {ord.manufacturingDescription}</span>
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )
        ) : activeTab === 'slot_wise' ? (
          /* ============================================================ */
          /* TAB 2: SLOT-WISE 4-COLUMNS VIEW                              */
          /* ============================================================ */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start p-4 sm:p-5">
            {slotWiseGroups.map((slotGroup) => {
              const isSlotUpdating = updatingId === `slot_all_${slotGroup.slotName}`;
              const hasItems = slotGroup.items.length > 0;

              return (
                <div
                  key={slotGroup.slotName}
                  className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col"
                >
                  {/* Slot Column Header */}
                  <div className="p-3.5 border-b border-slate-100 bg-[#f7f7f8] flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={14} className="text-teal-700" />
                        <h3 className="font-bold text-xs sm:text-sm text-slate-800 tracking-tight">
                          {slotGroup.slotName}
                        </h3>
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                        {slotGroup.items.length} {slotGroup.items.length === 1 ? 'Product' : 'Products'} • {slotGroup.ordersCount} Orders
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!hasItems || isSlotUpdating}
                        onClick={() => handleMoveEntireSlotToPacking(slotGroup)}
                        className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title={`Move all ${slotGroup.items.length} items in ${slotGroup.slotName} to Packing`}
                      >
                        {isSlotUpdating ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Package size={12} />
                        )}
                        <span>Move All</span>
                      </button>
                    </div>
                  </div>

                  {/* Slot Column Body */}
                  <div className="p-3 space-y-3 flex-1">
                    {!hasItems ? (
                      <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-1.5">
                        <ChefHat size={26} className="text-slate-300" />
                        <p className="font-semibold text-slate-500">No Cooking Items</p>
                        <p className="text-[11px] text-slate-400">All items moved or no orders in this slot.</p>
                      </div>
                    ) : (
                      slotGroup.items.map((item) => {
                        const isItemUpdating = updatingId === `slot_${slotGroup.slotName}_${item.itemId}`;

                        return (
                          <div
                            key={item.itemId}
                            className="bg-white border border-slate-200/90 hover:border-teal-500/50 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all space-y-2.5"
                          >
                            {/* Item Header */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-xs border border-teal-100 shrink-0 overflow-hidden">
                                  <img
                                    src={item.imageUrl || '/prd-img.jpeg'}
                                    alt={item.itemName}
                                    className="w-full h-full object-cover rounded-lg"
                                  />
                                </div>
                                <div>
                                  <h4 className="text-xs font-bold text-slate-900 line-clamp-2 leading-tight">
                                    {item.itemName}
                                  </h4>
                                  <div className="flex items-center gap-1 mt-1 flex-wrap">
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                      {item.manufacturingUnitName}
                                    </span>
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 uppercase">
                                      {item.category}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Quantity & Move Button */}
                            <div className="bg-teal-50/80 p-2 rounded-lg border border-teal-100 flex items-center justify-between">
                              <div>
                                <span className="text-[9px] font-bold uppercase tracking-wider text-teal-700 block">
                                  Cooking Qty
                                </span>
                                <span className="text-sm font-black text-teal-900 font-mono">
                                  {item.totalQuantity} {item.unit}
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={isItemUpdating || isSlotUpdating}
                                onClick={() => handleMoveSlotItemToPacking(slotGroup.slotName, item)}
                                className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isItemUpdating ? (
                                  <Loader2 size={11} className="animate-spin" />
                                ) : (
                                  <Package size={11} />
                                )}
                                <span>Move to Packing</span>
                              </button>
                            </div>

                            {/* Variation-Wise Quantity Breakdown in Slot */}
                            {item.variationBreakdown && item.variationBreakdown.length > 0 && (
                              <div className="bg-indigo-50/70 p-2 rounded-lg border border-indigo-200/80 space-y-1.5">
                                <p className="text-[9px] font-extrabold text-indigo-900 uppercase tracking-wider">
                                  Variation-Wise Cooking Qty ({item.unit}):
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {item.variationBreakdown.map((vb, vIdx) => (
                                    <div
                                      key={vIdx}
                                      className="bg-white px-2 py-1 rounded-md border border-indigo-200 shadow-2xs flex items-center gap-1.5 text-[10.5px]"
                                    >
                                      <span className="font-bold text-slate-800">{vb.variationLabel}</span>
                                      <span className="text-slate-300">&bull;</span>
                                      <span className="font-mono font-black text-[#02626D]">
                                        {vb.totalQuantity} {item.unit}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Orders Breakdown */}
                            <div className="space-y-1 pt-1 border-t border-slate-100">
                              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                Orders ({item.orders.length}):
                              </p>
                              <div className="space-y-1">
                                {item.orders.map((ord, ordIdx) => (
                                  <div
                                    key={ordIdx}
                                    className="bg-slate-50 p-1.5 rounded-lg border border-slate-200/80 text-[11px] space-y-0.5"
                                  >
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <span className="font-mono font-bold text-slate-800 text-[11px]">
                                          {ord.orderCode}
                                        </span>
                                        {ord.variationLabel && (
                                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                            {ord.variationLabel}
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-mono font-bold text-teal-700 bg-white px-1.5 py-0.2 rounded border border-teal-100 text-[10px]">
                                        {ord.quantity} {item.unit}
                                      </span>
                                    </div>
                                    <p className="text-slate-500 text-[10px] truncate">{ord.customerName}</p>
                                    {ord.manufacturingDescription && (
                                      <p className="text-orange-900 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-200 text-[10px]">
                                        <strong>Note:</strong> {ord.manufacturingDescription}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* ============================================================ */
          /* TAB 3: ORDER-WISE LIST VIEW                                  */
          /* ============================================================ */
          filteredOrderWiseList.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Factory size={32} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-600">No orders found for this Manufacturing Unit</p>
              <p className="text-xs text-slate-400 mt-1">Orders assigned to this unit will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredOrderWiseList.map((order) => {
                const orderCodeDisplay = order.code || (order as any).orderId || order.id || 'ORD';
                return (
                  <div key={order.id} className="p-5 hover:bg-slate-50/50 transition-colors space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono font-bold text-xs text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-100">
                          {orderCodeDisplay}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">{order.customerName || 'Customer'}</h3>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 flex items-center gap-1.5 shadow-2xs">
                          <Clock size={13} className="text-amber-600 shrink-0" />
                          <span>Slot: {order.slot || 'Regular Slot'}</span>
                        </span>
                      </div>

                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                        Overall Order Status: {order.orderStatus || (order as any).status || 'Pending'}
                      </span>
                    </div>

                    {/* Items List for this order with ONLY Move to Packing button */}
                    <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-200/80">
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-2">Order Items to Produce</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {order.items?.filter((item) => {
                          const isBox = isFestivalBoxItem(item);
                          if (!isBox) {
                            if (item.needsManufacturing === false || (item as any).mfgStatus === 'Not Required' || (item as any).mfgStatus === 'Skipped') return false;
                            const rawItemName = item.itemName || (item as any).name || 'Unknown Item';
                            const key = rawItemName.toLowerCase().trim();
                            const masterInfo = itemInfoMap.get(key);
                            const mfgUnit = masterInfo?.mfgUnitName || (item as any).manufacturingUnitName || 'General Kitchen';
                            if (!isItemUnitAllowed(mfgUnit)) return false;
                            if (selectedUnit !== 'all' && mfgUnit.toLowerCase() !== selectedUnit.toLowerCase()) return false;
                            return true;
                          } else {
                            const sweets = unpackFestivalBoxSweets(item, order, itemInfoMap);
                            const hasAllowedSweet = sweets.some((s) => {
                              if (!isItemUnitAllowed(s.manufacturingUnitName)) return false;
                              if (selectedUnit !== 'all' && s.manufacturingUnitName.toLowerCase() !== selectedUnit.toLowerCase()) return false;
                              return true;
                            });
                            return hasAllowedSweet;
                          }
                        }).map((item, idx) => {
                          const isBox = isFestivalBoxItem(item);
                          const boxSweets = isBox ? unpackFestivalBoxSweets(item, order, itemInfoMap) : [];
                          const rawItemName = item.itemName || (item as any).name || 'Unknown Item';
                          const key = rawItemName.toLowerCase().trim();
                          const masterInfo = itemInfoMap.get(key);
                          const mfgUnit = isBox
                            ? (Array.from(new Set(boxSweets.map((s) => s.manufacturingUnitName))).join(', ') || 'Kitchen')
                            : (masterInfo?.mfgUnitName || (item as any).manufacturingUnitName || 'General Kitchen');

                          const itemMfgStatus = item.mfgStatus || (
                            order.orderStatus === 'Moved to Packing' || order.orderStatus === 'Packing Started' || order.orderStatus === 'Moved to Store'
                              ? 'Moved to Packing'
                              : order.orderStatus === 'Manufacturing Started'
                              ? 'Manufacturing Started'
                              : 'Pending'
                          );

                          const isUpdatingSingle = updatingId === `${order.id}_${rawItemName}`;
                          const isMovedToPacking = itemMfgStatus === 'Moved to Packing';

                          return (
                            <div key={idx} className="bg-white rounded-lg p-3 border border-slate-200 text-xs space-y-2 flex flex-col justify-between">
                              <div className="space-y-1">
                                <div className="flex justify-between items-center font-bold text-slate-800">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span>{rawItemName}</span>
                                    {(item as any).variationLabel && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        {(item as any).variationLabel}
                                      </span>
                                    )}
                                    {isBox && (
                                      <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-2xs">
                                        🎁 Festival Box
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-teal-600">{roundUpMfgQty(item.quantity, item.unit)} {item.unit || (isBox ? 'Boxes' : 'kg')}</span>
                                </div>

                                {isBox && boxSweets.length > 0 && (
                                  <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200/80 space-y-1">
                                    <div className="flex items-center justify-between">
                                      <p className="text-[10px] font-bold text-amber-900 uppercase tracking-wide">
                                        Box Contents to Cook:
                                      </p>
                                      <span className="text-[10px] font-bold text-amber-800">
                                        {boxSweets.filter((s) => s.isCompleted).length}/{boxSweets.length} Done
                                      </span>
                                    </div>
                                    <div className="space-y-0.5">
                                      {boxSweets.map((sb, sbIdx) => {
                                        const isSubDone = sb.isCompleted;
                                        const isUpdatingSub = updatingId === `${order.id}_${sb.rawName}`;
                                        return (
                                          <div
                                            key={sbIdx}
                                            className={`text-[10px] px-2 py-1 rounded border flex items-center justify-between gap-1.5 ${
                                              isSubDone
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 line-through'
                                                : 'bg-white text-slate-700 border-amber-100 shadow-2xs'
                                            }`}
                                          >
                                            <div className="flex items-center gap-1 min-w-0">
                                              <span className="font-semibold truncate">{sb.rawName}</span>
                                              <span className="text-[8px] px-1 py-0.2 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0">
                                                {sb.manufacturingUnitName}
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <span className="font-mono font-bold text-amber-900">
                                                {sb.piecesCount ? `${sb.piecesCount} pcs • ` : ''}{roundUpMfgQty(sb.quantity, 'KG')} KG
                                              </span>
                                              {!isSubDone && !isMovedToPacking && (
                                                <button
                                                  type="button"
                                                  disabled={isUpdatingSub}
                                                  onClick={() => handleSingleItemMfgStatusUpdate(order.id, sb.rawName, 'Moved to Packing')}
                                                  className="px-1.5 py-0.2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-bold transition-all flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                                                  title={`Mark ${sb.rawName} cooked`}
                                                >
                                                  {isUpdatingSub ? <Loader2 size={9} className="animate-spin" /> : <Check size={9} />}
                                                  <span>Done</span>
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                                
                                <div className="flex items-center justify-between pt-1">
                                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                                    <Building2 size={10} className="text-teal-600" /> {mfgUnit}
                                  </p>
                                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                    isMovedToPacking
                                      ? 'bg-purple-100 text-purple-700'
                                      : itemMfgStatus === 'Manufacturing Started'
                                      ? 'bg-teal-100 text-teal-700'
                                      : 'bg-amber-100 text-amber-700'
                                  }`}>
                                    {itemMfgStatus}
                                  </span>
                                </div>

                                {/* Manufacturing Description / Notes */}
                                {item.manufacturingDescription && (
                                  <p className="text-[11px] font-medium text-orange-900 bg-orange-50/90 px-2 py-1 rounded-md border border-orange-200 flex items-start gap-1">
                                    <span>🏭</span>
                                    <span><strong>Mfg Note:</strong> {item.manufacturingDescription}</span>
                                  </p>
                                )}
                              </div>

                              {/* Single Item Action: ONLY Move to Packing */}
                              {!isMovedToPacking ? (
                                <div className="pt-2 border-t border-slate-100">
                                  <button
                                    disabled={isUpdatingSingle}
                                    onClick={() => handleSingleItemMfgStatusUpdate(order.id, item.itemName, 'Moved to Packing')}
                                    className="w-full py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold transition-all shadow-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    {isUpdatingSingle ? <Loader2 size={11} className="animate-spin" /> : <Package size={11} />} {isBox ? 'Move Box to Packing' : 'Move to Packing'}
                                  </button>
                                </div>
                              ) : (
                                <div className="pt-1 text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                                  <CheckCircle2 size={12} /> Moved to Packing
                                </div>
                              )}

                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
