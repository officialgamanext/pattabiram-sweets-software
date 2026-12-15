'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Plus,
  Search,
  Trash2,
  Clock,
  Check,
  X,
  Calendar,
  UserCheck,
  Package,
  PackageCheck,
  AlertCircle,
  Loader2,
  Upload,
  IndianRupee,
  CreditCard,
  Tag,
  Boxes,
  Gift,
  Grid3X3,
  FileText,
  Sparkles,
  Star,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  Truck,
  MapPin,
  Minus,
  Pencil,
  Layers,
  Printer,
  ExternalLink,
  Eye,
  ArrowRight,
} from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import A4InvoiceDocument from '@/components/A4InvoiceDocument';
import { sendWhatsAppInvoiceFlow, generateDirectWhatsAppLink, SendWhatsAppInvoiceResult } from '@/lib/whatsappInvoice';
import { db } from '@/lib/firebase';
import { collection, addDoc, doc, getDoc, updateDoc, serverTimestamp, onSnapshot, query } from 'firebase/firestore';
import { toast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { usePrinter } from '@/context/PrinterContext';
import CustomDatePicker from '@/components/CustomDatePicker';
import { useAllowedTuesdays } from '@/lib/tuesdayOverrides';
import { compressImageTo60KB, uploadToImageKit } from '@/lib/imageCompressor';
import SlotLimitOverrideModal, { SlotLimitOverrideData } from '@/components/SlotLimitOverrideModal';
import { OrderActionOtpModal } from '@/components/OrderActionOtpModal';
import { useBusinessSettings, calculateTax, formatStoreAddress, formatStorePhone } from '@/lib/businessSettings';

export type SlotTime =
  | '9:00 AM - 12:00 PM'
  | '12:00 PM - 3:00 PM'
  | '3:00 PM - 6:00 PM'
  | '6:00 PM - 9:00 PM';

export const ALL_SLOTS: SlotTime[] = [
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

export const DELIVERY_TIME_OPTIONS = [
  '07:00 AM',
  '08:00 AM',
  '09:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '01:00 PM',
  '02:00 PM',
  '03:00 PM',
  '04:00 PM',
  '05:00 PM',
  '06:00 PM',
  '07:00 PM',
  '08:00 PM',
  '09:00 PM',
  '10:00 PM',
];

export interface ProductCustomisationDetails {
  noOfBoxes: number;
  boxType: string;
  boxPrice: number;
  boxTotal: number;
  packingBoxesCount: number;
  packingBoxPrice: number;
  packingBoxesTotal: number;
  shrinkType: string;
  shrinkPrice: number;
  shrinkTotal: number;
  stickerType: string;
  stickerPrice: number;
  stickerTotal: number;
  hasPacket: boolean;
  packetPrice: number;
  packetTotal: number;
  customisationNote?: string;
  totalCustomisationCost: number;
}

export interface OrderItemLine {
  lineId?: string;
  itemId: string;
  itemCode?: string;
  itemName: string;
  category?: string;
  unit: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  hasPacket?: boolean;
  packetCharge?: number;
  manufacturingDescription?: string;
  packingDescription?: string;
  needsManufacturing?: boolean;
  mfgStatus?: string;
  pckStatus?: string;
  isFestivalBox?: boolean;
  festivalBoxName?: string;
  festivalBoxDetails?: any;
  selectedVariations?: Array<{ variationName: string; value: string }>;
  variationLabel?: string;
  isCustomised?: boolean;
  itemCustomisation?: ProductCustomisationDetails | null;
}

export function isFestivalBoxItem(item: OrderItemLine | any): boolean {
  if (!item) return false;
  return Boolean(
    item.isFestivalBox ||
    item.category === 'Festival Boxes' ||
    (typeof item.itemId === 'string' && item.itemId.startsWith('fbox_')) ||
    (typeof item.itemName === 'string' && /🎁|Festival Box/i.test(item.itemName)) ||
    (typeof item.manufacturingDescription === 'string' && item.manufacturingDescription.includes('[Festival Box:')) ||
    (typeof item.packingDescription === 'string' && (item.packingDescription.includes('grid)') || item.packingDescription.includes('Pack in'))) ||
    (typeof item.notes === 'string' && (item.notes.includes('[Festival Box:') || item.notes.includes('grid)')))
  );
}

export interface ItemMasterOption {
  id: string;
  code: string;
  name: string;
  category: string;
  price: number;
  piecePrice?: number;
  piecesPerKg?: number;
  manufacturingUnitName?: string;
  packingUnitName?: string;
  unit: string;
  imageUrl?: string;
  isFavorite?: boolean;
  variations?: Array<{
    variationId: string;
    variationName: string;
    values: string[];
  }>;
  slotAllowedWeights?: {
    '9:00 AM - 12:00 PM'?: number;
    '12:00 PM - 3:00 PM'?: number;
    '3:00 PM - 6:00 PM'?: number;
    '6:00 PM - 9:00 PM'?: number;
  };
}

export interface FestivalBoxRecord {
  id: string;
  code: string;
  name: string;
  rows: number;
  cols: number;
  compartmentsCount?: number;
  basePrice?: number;
  price?: number;
  description?: string;
  status: 'Active' | 'Inactive';
}

export interface CustomerOption {
  id: string;
  code: string;
  name: string;
  mobile: string;
  type: 'Customer' | 'Wholesaler';
  address?: string;
  priceListName?: string;
}

export interface UtilityOption {
  id: string;
  type: 'box' | 'shrink' | 'sticker';
  name: string;
  price: number;
  status: 'Active' | 'Inactive';
}

// ── MEMOIZED HIGH-PERFORMANCE PRODUCT TILE COMPONENT (E-COMMERCE STYLE) ──────
interface ProductCatalogTileProps {
  prod: ItemMasterOption;
  addedItem?: OrderItemLine;
  addedLines?: OrderItemLine[];
  isCustomisation: boolean;
  numericNoOfBoxes: number;
  packetCostPerBox: number;
  onOpenQtyModal: (prod: ItemMasterOption, isEdit: boolean, targetLineId?: string) => void;
  onRemoveItem: (lineKey: string) => void;
  onTogglePacket: (lineKey: string) => void;
}

const ProductCatalogTile = React.memo(function ProductCatalogTile({
  prod,
  addedItem,
  addedLines = [],
  isCustomisation,
  numericNoOfBoxes,
  packetCostPerBox,
  onOpenQtyModal,
  onRemoveItem,
  onTogglePacket,
}: ProductCatalogTileProps) {
  const linesToRender = addedLines.length > 0 ? addedLines : (addedItem ? [addedItem] : []);
  const isAdded = linesToRender.length > 0;
  const activeVariations = (prod.variations || []).filter((v) => v.variationName && Array.isArray(v.values) && v.values.length > 0);
  const hasVariations = activeVariations.length > 0;

  return (
    <div
      onClick={() => onOpenQtyModal(prod, false)}
      className={`group relative rounded-xl p-2 flex flex-col justify-between transition-all duration-150 select-none cursor-pointer hover:scale-[1.01] active:scale-[0.99] ${
        isAdded
          ? 'bg-[#02626D]/[0.03] border-2 border-[#02626D] shadow-sm ring-1 ring-[#02626D]/20'
          : 'bg-white border border-slate-200/90 hover:border-[#02626D]/50 hover:shadow-md'
      }`}
    >
      <div>
        {/* Top Product Image Container */}
        <div className="relative w-full aspect-square rounded-lg bg-slate-50 border border-slate-100/90 overflow-hidden flex items-center justify-center group-hover:scale-[1.02] transition-transform shadow-2xs">
          <Image
            src={prod.imageUrl || '/prd-img.jpeg'}
            alt={prod.name}
            fill
            className="object-contain p-1"
          />

          {prod.isFavorite && (
            <span
              onClick={(e) => e.stopPropagation()}
              className="absolute top-1 right-1 p-0.5 rounded-md bg-white/95 backdrop-blur-xs text-amber-500 shadow-2xs"
              title="Favourite Product"
            >
              <Star size={11} className="fill-amber-400 text-amber-400" />
            </span>
          )}

          {hasVariations && (
            <span
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-indigo-600/90 text-white text-[9px] font-bold shadow-2xs"
              title={activeVariations.map((v) => v.variationName).join(', ')}
            >
              {activeVariations.map((v) => v.variationName).join(' / ')}
            </span>
          )}
        </div>

        {/* Product Name Below Image */}
        <div className="mt-1.5 min-w-0">
          <h4
            className={`text-xs font-bold leading-tight line-clamp-1 ${
              isAdded ? 'text-[#02626D]' : 'text-slate-800 group-hover:text-[#02626D]'
            }`}
            title={prod.name}
          >
            {prod.name}
          </h4>
          <p className="text-[9.5px] text-slate-400 font-mono truncate mt-0.5">
            {prod.code} • {prod.category}
          </p>
        </div>

        {/* Product Price Below Name */}
        <div className="mt-0.5 flex items-baseline gap-1">
          <span className="text-xs sm:text-sm font-extrabold text-[#02626D]">₹{prod.price}</span>
          <span className="text-[9.5px] text-slate-400 font-normal">/{prod.unit}</span>
        </div>
      </div>

      {/* SAVED STATE: Edit (Left), Quantity Display (Middle), Delete (Right) & Packet Toggle */}
      {isAdded && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-1.5 pt-1 border-t border-slate-200/80 space-y-1.5"
        >
          {linesToRender.map((line) => {
            const lineKey = line.lineId || line.itemId;
            return (
              <div key={lineKey} className="space-y-1">
                {line.variationLabel && (
                  <div className="text-[9.5px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-1.5 py-0.5 truncate text-center">
                    {line.variationLabel}
                  </div>
                )}
                <div className="flex items-center justify-between gap-1 bg-white p-1 rounded-lg border border-slate-300 shadow-2xs">
                  {/* Left: Edit Icon Button */}
                  <button
                    type="button"
                    onClick={() => onOpenQtyModal(prod, true, lineKey)}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-100 hover:bg-[#02626D] hover:text-white text-slate-700 transition-colors cursor-pointer active:scale-90"
                    title="Edit Quantity / Variation"
                  >
                    <Pencil size={11} />
                  </button>

                  {/* Middle: Quantity Display */}
                  <div
                    onClick={() => onOpenQtyModal(prod, true, lineKey)}
                    className="flex flex-col items-center justify-center cursor-pointer hover:opacity-80 px-1"
                    title="Click to edit quantity"
                  >
                    <span className="text-xs font-black text-[#02626D] leading-tight">
                      {line.quantity} <span className="text-[9px] font-bold text-slate-500">{line.unit}</span>
                    </span>
                    <span className="text-[9px] text-slate-400 font-bold leading-none">
                      ₹{line.lineTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>

                  {/* Right: Delete Icon Button */}
                  <button
                    type="button"
                    onClick={() => onRemoveItem(lineKey)}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-red-50 hover:bg-red-600 text-red-600 hover:text-white transition-colors cursor-pointer active:scale-90"
                    title="Delete Item"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>

                {/* Packet Toggle on Tile */}
                <button
                  type="button"
                  onClick={() => onTogglePacket(lineKey)}
                  className={`w-full py-0.5 px-1.5 rounded-lg text-[9px] font-bold flex items-center justify-between transition-all cursor-pointer ${
                    line.hasPacket
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                  title={line.hasPacket ? 'Packet packing enabled' : 'Packet packing disabled'}
                >
                  <span className="truncate">
                    {isCustomisation && numericNoOfBoxes > 0 && packetCostPerBox > 0
                      ? `Packet (+₹${numericNoOfBoxes * packetCostPerBox})`
                      : `Packet: ${line.hasPacket ? 'Yes' : 'No'}`}
                  </span>
                  {line.hasPacket ? (
                    <Check size={9} className="shrink-0 text-emerald-700" />
                  ) : (
                    <X size={9} className="shrink-0 text-slate-400" />
                  )}
                </button>

                {/* Notes & Per-Item Customisation display on tile */}
                {(line.isCustomised && line.itemCustomisation) && (
                  <div
                    onClick={() => onOpenQtyModal(prod, true, lineKey)}
                    className="text-[8.5px] font-bold text-purple-800 bg-purple-50 border border-purple-200 rounded px-1.5 py-0.5 truncate cursor-pointer"
                    title="Click to edit product customisation"
                  >
                    ✨ Customised (+₹{line.itemCustomisation.totalCustomisationCost.toFixed(0)})
                  </div>
                )}
                {(line.manufacturingDescription || line.packingDescription) && (
                  <div
                    onClick={() => onOpenQtyModal(prod, true, lineKey)}
                    className="pt-0.5 space-y-0.5 cursor-pointer"
                    title="Click to edit notes & quantity"
                  >
                    {line.manufacturingDescription && (
                      <div className="text-[8.5px] font-medium text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded px-1 py-0.2 truncate">
                        <span className="font-bold">Mfg:</span> {line.manufacturingDescription}
                      </div>
                    )}
                    {line.packingDescription && (
                      <div className="text-[8.5px] font-medium text-blue-800 bg-blue-50/80 border border-blue-200/70 rounded px-1 py-0.2 truncate">
                        <span className="font-bold">Pck:</span> {line.packingDescription}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => onOpenQtyModal(prod, false)}
            className="w-full py-1 px-2 rounded-lg text-[10px] font-bold text-[#02626D] bg-[#02626D]/10 hover:bg-[#02626D]/20 border border-[#02626D]/25 flex items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            <Plus size={11} />
            <span>{hasVariations ? 'Add Another Variation' : 'Add Another'}</span>
          </button>
        </div>
      )}
    </div>
  );
});

export default function CreateOrderClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, employeeProfile } = useAuth();
  const { isConnected: isPrinterConnected, printerType, printReceipt, printWindow } = usePrinter();
  const { settings: businessSettings } = useBusinessSettings();
  const [createdOrderForPrint, setCreatedOrderForPrint] = useState<any | null>(null);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState<boolean>(false);
  const [whatsAppSendResult, setWhatsAppSendResult] = useState<SendWhatsAppInvoiceResult | null>(null);
  const a4InvoiceRef = useRef<HTMLDivElement>(null);

  const editId = searchParams.get('editId') || searchParams.get('id') || '';
  const isEditMode = Boolean(editId);

  // Admin security check
  const isAdmin = Boolean(
    employeeProfile?.isSuperAdmin ||
    (user?.email && !employeeProfile) ||
    employeeProfile?.department === 'Management' ||
    employeeProfile?.department === 'Admin'
  );

  const [isEditAuthorized, setIsEditAuthorized] = useState<boolean>(() => {
    if (!editId) return true;
    return false;
  });
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  const { allowedDates: allowedTuesdays } = useAllowedTuesdays();

  const initialSlot = (searchParams.get('slot') as SlotTime) || '9:00 AM - 12:00 PM';
  const initialDate = searchParams.get('date') || '';

  const getTodayDateStr = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Order Core State
  const [orderSlot, setOrderSlot] = useState<SlotTime>(initialSlot);
  const [deliveryTime, setDeliveryTime] = useState<string>('10:00 AM');
  const [mfgDate, setMfgDate] = useState<string>(initialDate || getTodayDateStr());
  const [expDeliveryDate, setExpDeliveryDate] = useState<string>(initialDate || getTodayDateStr());
  const [isSlotCapacityOpen, setIsSlotCapacityOpen] = useState<boolean>(false);

  const handleSelectSlot = (slot: SlotTime) => {
    setOrderSlot(slot);
    if (slot === '9:00 AM - 12:00 PM') setDeliveryTime('10:00 AM');
    else if (slot === '12:00 PM - 3:00 PM') setDeliveryTime('01:00 PM');
    else if (slot === '3:00 PM - 6:00 PM') setDeliveryTime('04:00 PM');
    else if (slot === '6:00 PM - 9:00 PM') setDeliveryTime('07:00 PM');
  };

  // Edit Mode Specific State
  const [isLoadingOrder, setIsLoadingOrder] = useState<boolean>(Boolean(editId));
  const [existingOrderCode, setExistingOrderCode] = useState<string>('');
  const [existingOrderTime, setExistingOrderTime] = useState<string>('');
  const [existingMfgDate, setExistingMfgDate] = useState<string>('');
  const [existingExpDeliveryDate, setExistingExpDeliveryDate] = useState<string>('');
  const [existingCreatedAt, setExistingCreatedAt] = useState<any>(null);
  const [existingPayments, setExistingPayments] = useState<any[]>([]);
  const [originalCategoryQuantities, setOriginalCategoryQuantities] = useState<Record<string, number>>({});
  const [loadedCustomisationPrices, setLoadedCustomisationPrices] = useState<{
    boxPrice?: number;
    shrinkPrice?: number;
    stickerPrice?: number;
  }>({});

  // Verify if non-admin has a valid session token for this edit session
  useEffect(() => {
    if (!editId) {
      setIsEditAuthorized(true);
      return;
    }
    if (isAdmin) {
      setIsEditAuthorized(true);
      return;
    }
    const tokenInQuery = searchParams.get('auth');
    const tokenInSession = typeof window !== 'undefined' ? sessionStorage.getItem(`order_auth_${editId}`) : null;
    if (tokenInQuery || tokenInSession) {
      setIsEditAuthorized(true);
    }
  }, [editId, isAdmin, searchParams]);

  // Customer State
  const [customersMaster, setCustomersMaster] = useState<CustomerOption[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(null);
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);

  // New Customer Quick Modal State
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    mobileNumber: '',
    email: '',
    address: '',
    status: 'Active',
  });

  // Customisation & Utilities
  const [isCustomisation, setIsCustomisation] = useState(false);
  const [noOfBoxes, setNoOfBoxes] = useState<string | number>('');
  const numericNoOfBoxes = noOfBoxes === '' ? 0 : Math.max(0, parseInt(String(noOfBoxes), 10) || 0);

  // Packing Boxes Count in Customisation (multiplies by globalPackingBoxPrice)
  const [packingBoxesCount, setPackingBoxesCount] = useState<string | number>('');
  const numericPackingBoxesCount = packingBoxesCount === '' ? 0 : Math.max(0, parseInt(String(packingBoxesCount), 10) || 0);

  const [boxType, setBoxType] = useState('HandleBox');
  const [boxImageUrl, setBoxImageUrl] = useState('');
  const [boxImageFile, setBoxImageFile] = useState<File | null>(null);
  const [shrinkType, setShrinkType] = useState('None');
  const [stickerType, setStickerType] = useState('None');

  // Transport State
  const [isTransportRequired, setIsTransportRequired] = useState(false);
  const [transportCharges, setTransportCharges] = useState<string | number>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');

  // Global Settings from Firestore utilities/global_settings
  const [globalSettings, setGlobalSettings] = useState<{ globalPackingBoxPrice: number; individualItemPackingCost: number }>({
    globalPackingBoxPrice: 0,
    individualItemPackingCost: 0,
  });

  // Items State
  const [itemsMaster, setItemsMaster] = useState<ItemMasterOption[]>([]);
  const [variationMaster, setVariationMaster] = useState<{ id: string; name: string }[]>([]);
  const [utilitiesMaster, setUtilitiesMaster] = useState<UtilityOption[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItemLine[]>([]);

  // Festival Boxes State
  const [festivalBoxes, setFestivalBoxes] = useState<FestivalBoxRecord[]>([]);
  const [isFestivalAccordionOpen, setIsFestivalAccordionOpen] = useState(false);
  const [selectedBoxForConfig, setSelectedBoxForConfig] = useState<FestivalBoxRecord | null>(null);
  const [boxCompartmentFills, setBoxCompartmentFills] = useState<Record<number, {
    itemId: string;
    itemCode: string;
    itemName: string;
    imageUrl?: string;
    category?: string;
    unit: string;
    piecePrice: number;
    piecesPerKg: number;
    pieces: number;
    manufacturingUnitName?: string;
    packingUnitName?: string;
  }>>({});
  const [configuringSlotIndex, setConfiguringSlotIndex] = useState<number | null>(null);
  const [boxOrderCount, setBoxOrderCount] = useState<string | number>('');
  const [boxHasBoxPrice, setBoxHasBoxPrice] = useState<boolean>(false);
  const [boxBoxPrice, setBoxBoxPrice] = useState<string | number>(20);
  const [boxHasSticker, setBoxHasSticker] = useState<boolean>(false);
  const [boxStickerPrice, setBoxStickerPrice] = useState<string | number>(10);
  const [boxHasShrink, setBoxHasShrink] = useState<boolean>(false);
  const [boxShrinkPrice, setBoxShrinkPrice] = useState<string | number>(10);
  const [sweetSearchInBox, setSweetSearchInBox] = useState('');
  const [sweetCategoryInBox, setSweetCategoryInBox] = useState('All');
  const [piecesForSlot, setPiecesForSlot] = useState<number>(1);
  const [viewingBoxPreviewItem, setViewingBoxPreviewItem] = useState<OrderItemLine | null>(null);
  const [editingBoxLineId, setEditingBoxLineId] = useState<string | null>(null);
  const [showAddBoxTemplates, setShowAddBoxTemplates] = useState<boolean>(false);

  // Product Catalog Grid Search & Category Filters
  const [productGridSearch, setProductGridSearch] = useState('');
  const [productGridCategory, setProductGridCategory] = useState('All');
  const [productGridOnlyFavorites, setProductGridOnlyFavorites] = useState(false);

  // Item Quantity Modal State
  const [qtyModalProduct, setQtyModalProduct] = useState<{
    prod: ItemMasterOption;
    existingQty?: number;
    isEdit?: boolean;
    targetLineId?: string;
  } | null>(null);
  const [modalQuantityInput, setModalQuantityInput] = useState<string>('');
  const [modalMfgNote, setModalMfgNote] = useState<string>('');
  const [modalPckNote, setModalPckNote] = useState<string>('');
  const [modalSelectedVariations, setModalSelectedVariations] = useState<Record<string, string>>({});
  const [modalExtraVariations, setModalExtraVariations] = useState<Array<{ variationName: string; value: string }>>([]);
  const [showModalAddVariation, setShowModalAddVariation] = useState<boolean>(false);
  const [newModalVarName, setNewModalVarName] = useState<string>('');
  const [newModalVarValue, setNewModalVarValue] = useState<string>('');
  // Per-product customisation modal state
  const [modalIsCustomised, setModalIsCustomised] = useState<boolean>(false);
  const [modalCustNoOfBoxes, setModalCustNoOfBoxes] = useState<string>('');
  const [modalCustBoxType, setModalCustBoxType] = useState<string>('');
  const [modalCustPackingBoxesCount, setModalCustPackingBoxesCount] = useState<string>('');
  const [modalCustShrinkType, setModalCustShrinkType] = useState<string>('None');
  const [modalCustStickerType, setModalCustStickerType] = useState<string>('None');
  const [modalCustHasPacket, setModalCustHasPacket] = useState<boolean>(false);
  const [modalCustNote, setModalCustNote] = useState<string>('');

  // Slot Categories & Live Capacity Tracking
  const [slotCategories, setSlotCategories] = useState<SlotCategory[]>([]);
  const [allOrdersForCapacity, setAllOrdersForCapacity] = useState<any[]>([]);

  // Payment & Order Meta
  const [discountAmount, setDiscountAmount] = useState<string | number>('');
  const [additionalCharges, setAdditionalCharges] = useState<string | number>('');
  const [receivedAmount, setReceivedAmount] = useState<string | number>('');
  const [paymentMode, setPaymentMode] = useState<string>('UPI');
  const [isSplitPayment, setIsSplitPayment] = useState<boolean>(false);
  const [splitPayments, setSplitPayments] = useState<
    { id: string; mode: string; amount: string | number; note?: string; paidAt?: string }[]
  >([{ id: 'split-1', mode: 'UPI', amount: '', note: '' }]);
  const [paymentStatus, setPaymentStatus] = useState<string>('Pending');
  const [orderStatus, setOrderStatus] = useState<string>('Order Created');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const customerSearchRef = useRef<HTMLDivElement>(null);

  // Load existing order when in edit mode
  useEffect(() => {
    if (!editId) return;
    let isMounted = true;
    setIsLoadingOrder(true);
    const loadOrderForEditing = async () => {
      try {
        const snap = await getDoc(doc(db, 'orders', editId));
        if (!snap.exists()) {
          toast.error('Order Not Found', 'The order you are trying to edit does not exist.');
          if (isMounted) setIsLoadingOrder(false);
          return;
        }
        const data = snap.data();
        if (!isMounted) return;

        setExistingOrderCode(data.code || data.orderId || '');
        setExistingOrderTime(data.orderTime || '');
        setExistingCreatedAt(data.createdAt || null);
        setExistingPayments(data.payments || []);

        const mfg = data.manufacturingDate || data.orderDate || '';
        const deliv = data.expectedDeliveryDate || data.orderDate || '';
        setExistingMfgDate(mfg);
        setExistingExpDeliveryDate(deliv);

        if (data.slot) setOrderSlot(data.slot as SlotTime);
        if (data.deliveryTime) setDeliveryTime(data.deliveryTime);
        else if (data.orderTime) setDeliveryTime(data.orderTime);
        if (mfg) setMfgDate(mfg);
        if (deliv) setExpDeliveryDate(deliv);

        const custName = data.customerName || data.wholesalerName || data.customer || '';
        const custMobile = data.customerMobile || data.customerPhone || data.wholesalerMobile || '';
        if (custName || custMobile || data.customerId) {
          setSelectedCustomer({
            id: data.customerId || data.wholesalerId || '',
            code: data.customerCode || 'CUST-000',
            name: custName || 'Customer',
            mobile: custMobile || '',
            type: (data.customerType as 'Customer' | 'Wholesaler') || (data.wholesalerId || data.wholesalerName ? 'Wholesaler' : 'Customer'),
            address: data.customerAddress || data.deliveryAddress || data.address || '',
            priceListName: data.priceListName || '',
          });
          setCustomerSearchTerm(custName ? `${custName}${custMobile ? ` (${custMobile})` : ''}` : custMobile);
        }

        setIsCustomisation(Boolean(data.isCustomisation));
        if (data.customisationDetails) {
          setNoOfBoxes(
            data.customisationDetails.noOfBoxes !== undefined
              ? data.customisationDetails.noOfBoxes
              : (data.noOfBoxes !== undefined ? data.noOfBoxes : '')
          );
          if (data.customisationDetails.packingBoxesCount !== undefined) {
            setPackingBoxesCount(data.customisationDetails.packingBoxesCount);
          } else if (data.packingBoxesCount !== undefined) {
            setPackingBoxesCount(data.packingBoxesCount);
          }
          if (data.customisationDetails.boxType) setBoxType(data.customisationDetails.boxType);
          if (data.customisationDetails.boxImageUrl) setBoxImageUrl(data.customisationDetails.boxImageUrl);
          if (data.customisationDetails.shrinkType) setShrinkType(data.customisationDetails.shrinkType);
          else if (data.customisationDetails.hasShrink) setShrinkType('Standard Shrink Wrap');
          if (data.customisationDetails.stickerType) setStickerType(data.customisationDetails.stickerType);
          else if (data.customisationDetails.hasSticker) setStickerType('Custom Brand Sticker');

          setLoadedCustomisationPrices({
            boxPrice: data.customisationDetails.boxPrice,
            shrinkPrice: data.customisationDetails.shrinkPrice,
            stickerPrice: data.customisationDetails.stickerPrice,
          });
        } else {
          setNoOfBoxes(data.noOfBoxes !== undefined ? data.noOfBoxes : '');
          if (data.packingBoxesCount !== undefined) {
            setPackingBoxesCount(data.packingBoxesCount);
          }
          if (data.boxType) setBoxType(data.boxType);
          if (data.boxImageUrl) setBoxImageUrl(data.boxImageUrl);
          setShrinkType('None');
          setStickerType('None');
        }

        if (data.isTransportRequired !== undefined) {
          setIsTransportRequired(Boolean(data.isTransportRequired));
        }
        if (data.transportCharges !== undefined) {
          setTransportCharges(data.transportCharges ? String(data.transportCharges) : '');
        }
        if (data.deliveryAddress) {
          setDeliveryAddress(data.deliveryAddress);
        } else if (data.customerAddress) {
          setDeliveryAddress(data.customerAddress);
        }

        if (Array.isArray(data.items)) {
          const loadedOrderItems = data.items.map((it: any, index: number) => {
            const qty = typeof it.quantity === 'number' ? it.quantity : (parseFloat(it.quantity || it.qty) || 1);
            const price = typeof it.unitPrice === 'number' ? it.unitPrice : (parseFloat(it.price || it.unitPrice || it.rate) || 0);
            const total = typeof it.lineTotal === 'number' ? it.lineTotal : (parseFloat(it.totalPrice || it.lineTotal || it.amount || it.total) || (qty * price));
            
            const isFest = isFestivalBoxItem(it);
            let fbd = it.festivalBoxDetails ? { ...it.festivalBoxDetails } : null;
            let fBoxName = it.festivalBoxName || '';

            if (isFest) {
              if (!fBoxName) {
                const cleanedName = (it.itemName || '').replace(/^🎁\s*/, '').replace(/\s*\(\d+.*Boxes?\)$/i, '').trim();
                fBoxName = cleanedName || 'Festival Box';
              }

              let extractedRows = 2;
              let extractedCols = 3;
              if (it.packingDescription) {
                const matchGrid = it.packingDescription.match(/(\d+)\s*x\s*(\d+)\s*grid/i);
                if (matchGrid) {
                  extractedRows = parseInt(matchGrid[1], 10) || 2;
                  extractedCols = parseInt(matchGrid[2], 10) || 3;
                }
              }

              if (!fbd) {
                fbd = {
                  boxName: fBoxName,
                  boxCode: it.itemCode || 'FBX',
                  rows: extractedRows,
                  cols: extractedCols,
                  boxCount: qty,
                  compartments: {},
                  itemsBreakdown: [],
                };
              } else {
                if (!fbd.rows) fbd.rows = extractedRows;
                if (!fbd.cols) fbd.cols = extractedCols;
                if (!fbd.boxName) fbd.boxName = fBoxName;
                if (!fbd.compartments) fbd.compartments = {};
              }

              if (Object.keys(fbd.compartments || {}).length === 0) {
                if (Array.isArray(fbd.itemsBreakdown) && fbd.itemsBreakdown.length > 0) {
                  fbd.itemsBreakdown.forEach((sb: any, idx: number) => {
                    fbd.compartments[idx] = {
                      itemId: sb.itemId || `sweet-${idx}`,
                      itemCode: sb.itemCode || '',
                      itemName: sb.itemName || '',
                      imageUrl: sb.imageUrl || '',
                      category: sb.category || 'Sweets',
                      unit: sb.unit || 'Piece',
                      piecePrice: sb.piecePrice || 0,
                      piecesPerKg: sb.piecesPerKg || 20,
                      pieces: sb.piecesPerBox || sb.piecesCount || 1,
                      manufacturingUnitName: sb.manufacturingUnitName || '',
                      packingUnitName: sb.packingUnitName || '',
                    };
                  });
                } else if (
                  (it.manufacturingDescription && it.manufacturingDescription.includes('[Festival Box:')) ||
                  (it.notes && it.notes.includes('[Festival Box:'))
                ) {
                  const rawDesc = (it.manufacturingDescription || it.notes || '').replace(/^\[Festival Box:[^\]]*\]\s*/i, '').trim();
                  const parts = rawDesc.split(',').map((s: string) => s.trim()).filter(Boolean);
                  const itemsBrk: any[] = [];
                  parts.forEach((part: string, idx: number) => {
                    let sweetName = part.replace(/:\s*\d+.*$/, '').trim();
                    let pieceCount = 1;
                    const digitMatch = sweetName.match(/^(\d+)\s*(.*)$/);
                    if (digitMatch) {
                      pieceCount = parseInt(digitMatch[1], 10) || 1;
                      sweetName = digitMatch[2].trim();
                    }
                    itemsBrk.push({
                      itemId: `sweet-${idx}`,
                      itemCode: '',
                      itemName: sweetName,
                      piecesPerBox: pieceCount,
                      totalPieces: pieceCount * qty,
                      weightKg: Math.round((pieceCount / 20) * qty * 1000) / 1000,
                    });

                    // If single sweet with multiple pieces (e.g. 3 pieces in a 6-compartment box), fill the first N slots
                    if (parts.length === 1 && pieceCount > 1 && pieceCount <= extractedRows * extractedCols) {
                      for (let sIdx = 0; sIdx < pieceCount; sIdx++) {
                        fbd.compartments[sIdx] = {
                          itemId: `sweet-${sIdx}`,
                          itemCode: '',
                          itemName: sweetName,
                          unit: 'Piece',
                          piecePrice: 0,
                          piecesPerKg: 20,
                          pieces: 1,
                        };
                      }
                    } else {
                      fbd.compartments[idx] = {
                        itemId: `sweet-${idx}`,
                        itemCode: '',
                        itemName: sweetName,
                        unit: 'Piece',
                        piecePrice: 0,
                        piecesPerKg: 20,
                        pieces: pieceCount,
                      };
                    }
                  });
                  if (!fbd.itemsBreakdown || fbd.itemsBreakdown.length === 0) {
                    fbd.itemsBreakdown = itemsBrk;
                  }
                  if (!fbd.totalPiecesPerBox) {
                    fbd.totalPiecesPerBox = itemsBrk.reduce((acc, itm) => acc + (itm.piecesPerBox || 1), 0);
                  }
                }
              }
            }

            return {
              lineId: it.lineId || `line-${index}-${Date.now()}`,
              itemId: it.itemId || it.id || '',
              itemCode: it.itemCode || it.code || '',
              itemName: it.itemName || it.name || '',
              category: isFest ? 'Festival Boxes' : (it.category || 'General'),
              unit: it.unit || (isFest ? 'Box' : 'KG'),
              imageUrl: it.imageUrl || '',
              quantity: qty,
              unitPrice: price,
              lineTotal: total,
              hasPacket: Boolean(it.hasPacket),
              packetCharge: it.hasPacket ? 5 : (it.packetCharge || 0),
              manufacturingDescription: it.manufacturingDescription || it.mfgDesc || it.notes || '',
              packingDescription: it.packingDescription || it.pckDesc || it.packingInstructions || '',
              needsManufacturing: isFest ? true : (it.needsManufacturing !== undefined ? it.needsManufacturing : true),
              mfgStatus: isFest ? (it.mfgStatus && it.mfgStatus !== 'Not Required' ? it.mfgStatus : 'Pending') : (it.mfgStatus || (it.needsManufacturing === false ? 'Not Required' : 'Pending')),
              pckStatus: it.pckStatus || 'Pending',
              isFestivalBox: isFest,
              festivalBoxName: fBoxName,
              festivalBoxDetails: fbd,
              selectedVariations: Array.isArray(it.selectedVariations) ? it.selectedVariations : undefined,
              variationLabel: it.variationLabel || '',
              isCustomised: Boolean(it.isCustomised),
              itemCustomisation: it.itemCustomisation || null,
            };
          });
          setOrderItems(loadedOrderItems);
          if (loadedOrderItems.some((it) => isFestivalBoxItem(it))) {
            setIsFestivalAccordionOpen(true);
          }
        }

        setDiscountAmount(data.discountAmount !== undefined ? String(data.discountAmount) : '');
        setAdditionalCharges(data.additionalCharges !== undefined ? String(data.additionalCharges) : '');
        
        if (data.payments && Array.isArray(data.payments) && data.payments.length > 0) {
          setExistingPayments(data.payments);
          if (data.payments.length > 1) {
            setIsSplitPayment(true);
            setSplitPayments(
              data.payments.map((p: any, idx: number) => ({
                id: p.id || `split-${idx + 1}`,
                mode: p.mode || 'UPI',
                amount: p.amount !== undefined ? String(p.amount) : '',
                note: p.note || '',
                paidAt: p.paidAt || undefined,
              }))
            );
            const totalRecv = data.payments.reduce((s: number, p: any) => s + (parseFloat(String(p.amount)) || 0), 0);
            setReceivedAmount(String(totalRecv));
          } else {
            setIsSplitPayment(false);
            setReceivedAmount(data.payments[0].amount !== undefined ? String(data.payments[0].amount) : '');
            setPaymentMode(data.payments[0].mode || data.paymentMode || 'UPI');
            setSplitPayments([
              {
                id: data.payments[0].id || 'split-1',
                mode: data.payments[0].mode || data.paymentMode || 'UPI',
                amount: data.payments[0].amount !== undefined ? String(data.payments[0].amount) : '',
                note: data.payments[0].note || '',
                paidAt: data.payments[0].paidAt || undefined,
              },
            ]);
          }
        } else {
          setReceivedAmount(data.receivedAmount !== undefined ? String(data.receivedAmount) : '');
          if (data.paymentMode) setPaymentMode(data.paymentMode);
          if (data.receivedAmount) {
            setSplitPayments([
              {
                id: 'split-1',
                mode: data.paymentMode || 'UPI',
                amount: String(data.receivedAmount),
                note: '',
              },
            ]);
          }
        }
        if (data.paymentStatus) setPaymentStatus(data.paymentStatus);
        if (data.orderStatus) setOrderStatus(data.orderStatus);
      } catch (err: any) {
        console.error('Failed to fetch order for editing:', err);
        toast.error('Load Failed', err?.message || 'Could not fetch order data.');
      } finally {
        if (isMounted) setIsLoadingOrder(false);
      }
    };
    loadOrderForEditing();
    return () => {
      isMounted = false;
    };
  }, [editId]);

  // Track original category quantities of this order in edit mode
  useEffect(() => {
    if (!editId || slotCategories.length === 0 || orderItems.length === 0) return;
    setOriginalCategoryQuantities((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const map: Record<string, number> = {};
      slotCategories.forEach((cat) => {
        const assignedIds = new Set(cat.assignedItemIds || []);
        const assignedNames = new Set((cat.assignedItemNames || []).map((n) => n.toLowerCase().trim()));
        let sum = 0;
        orderItems.forEach((it) => {
          const itId = it.itemId || '';
          const itName = (it.itemName || '').toLowerCase().trim();
          if (assignedIds.has(itId) || assignedNames.has(itName)) {
            sum += it.quantity || 0;
          }
        });
        map[cat.id] = sum;
      });
      return map;
    });
  }, [editId, slotCategories, orderItems]);

  // Click outside customer dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerSearchRef.current && !customerSearchRef.current.contains(e.target as Node)) {
        setIsCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 1. Subscribe to Customers & Wholesalers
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

  // 2. Subscribe to Items
  useEffect(() => {
    const unsubItems = onSnapshot(query(collection(db, 'items')), (snap) => {
      const items: ItemMasterOption[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          code: data.code || 'ITM-000',
          name: data.name || 'Unnamed Item',
          category: data.category || 'General',
          price: data.price || 0,
          piecePrice: Number(data.piecePrice) || 0,
          piecesPerKg: Number(data.piecesPerKg) || 0,
          manufacturingUnitName: data.manufacturingUnitName || '',
          packingUnitName: data.packingUnitName || '',
          unit: data.unit || 'KG',
          imageUrl: data.imageUrl || '',
          isFavorite: Boolean(data.isFavorite),
          variations: Array.isArray(data.variations) ? data.variations : [],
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

  // 2.0.5 Subscribe to Variations Master
  useEffect(() => {
    const unsubVars = onSnapshot(query(collection(db, 'variations')), (snap) => {
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          name: (d.data().name || '').trim(),
        }))
        .filter((v) => Boolean(v.name));
      list.sort((a, b) => a.name.localeCompare(b.name));
      setVariationMaster(list);
    });
    return () => unsubVars();
  }, []);

  // 2.1 Subscribe to Festival Boxes
  useEffect(() => {
    const unsub = onSnapshot(query(collection(db, 'festival_boxes')), (snap) => {
      const boxes: FestivalBoxRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          code: data.code || 'FBX-001',
          name: data.name || 'Festival Box',
          rows: Number(data.rows) || 3,
          cols: Number(data.cols) || 3,
          compartmentsCount: Number(data.compartmentsCount) || (Number(data.rows) || 3) * (Number(data.cols) || 3),
          basePrice: Number(data.basePrice) || 0,
          description: data.description || '',
          status: data.status || 'Active',
        };
      });
      boxes.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
      setFestivalBoxes(boxes);
    });

    return () => unsub();
  }, []);

  // 3. Subscribe to Utilities
  useEffect(() => {
    const unsubUtil = onSnapshot(query(collection(db, 'utilities')), (snap) => {
      const utils: UtilityOption[] = snap.docs.map((d) => ({
        id: d.id,
        type: d.data().type,
        name: d.data().name || '',
        price: d.data().price || 0,
        status: d.data().status || 'Active',
      }));
      setUtilitiesMaster(utils);
    });

    return () => unsubUtil();
  }, []);

  // 4. Subscribe to Firestore `utilities/global_settings`
  useEffect(() => {
    const unsubGlobal = onSnapshot(doc(db, 'utilities', 'global_settings'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setGlobalSettings({
          globalPackingBoxPrice: typeof data.globalPackingBoxPrice === 'number' ? data.globalPackingBoxPrice : (parseFloat(data.globalPackingBoxPrice) || 0),
          individualItemPackingCost: typeof data.individualItemPackingCost === 'number' ? data.individualItemPackingCost : (parseFloat(data.individualItemPackingCost) || 0),
        });
      }
    });
    return () => unsubGlobal();
  }, []);

  // 5. Subscribe to Slot Categories & Orders for Live Slot Capacity
  useEffect(() => {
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

    const unsubOrders = onSnapshot(collection(db, 'orders'), (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        slot: d.data().slot || '',
        orderDate: d.data().orderDate || d.data().manufacturingDate || '',
        expectedDeliveryDate: d.data().expectedDeliveryDate || '',
        manufacturingDate: d.data().manufacturingDate || '',
        orderStatus: d.data().orderStatus || d.data().status || '',
        items: Array.isArray(d.data().items) ? d.data().items : [],
      }));
      setAllOrdersForCapacity(list);
    });

    return () => {
      unsubSlotCats();
      unsubOrders();
    };
  }, []);

  // Target date for slot capacity
  const effectiveTargetDate = expDeliveryDate || mfgDate;

  // Real-time Slot Category Capacity Calculations
  const slotCategoryCapacities = useMemo(() => {
    if (!orderSlot || slotCategories.length === 0) return [];

    // Filter active orders on this date & slot, excluding current edit order
    const relevantOrders = allOrdersForCapacity.filter((o) => {
      if (editId && o.id === editId) return false;
      if (o.orderStatus === 'Cancelled' || o.orderStatus === 'Rejected') return false;
      if (o.slot !== orderSlot) return false;

      const oDate = o.expectedDeliveryDate || o.manufacturingDate || o.orderDate;
      return oDate === effectiveTargetDate;
    });

    return slotCategories.map((cat) => {
      const maxLimit = cat.slotLimits?.[orderSlot] || 0;
      const assignedIds = new Set(cat.assignedItemIds || []);
      const assignedNames = new Set((cat.assignedItemNames || []).map((n) => n.toLowerCase()));

      // 1. Calculate booked qty across all other orders
      let bookedQty = 0;
      relevantOrders.forEach((o) => {
        (o.items || []).forEach((it: any) => {
          const itId = it.itemId || it.id || '';
          const itName = (it.itemName || it.name || '').toLowerCase();
          if (assignedIds.has(itId) || assignedNames.has(itName)) {
            const q = parseFloat(String(it.quantity || it.qty || 0)) || 0;
            bookedQty += q;
          }
        });
      });

      // 2. Calculate current order qty in progress
      let currentOrderQty = 0;
      orderItems.forEach((it) => {
        const itId = it.itemId || '';
        const itName = (it.itemName || '').toLowerCase();
        if (assignedIds.has(itId) || assignedNames.has(itName)) {
          currentOrderQty += it.quantity || 0;
        }
      });

      const totalProjected = bookedQty + currentOrderQty;
      const remainingBeforeCurrent = maxLimit > 0 ? Math.max(0, maxLimit - bookedQty) : Infinity;
      const remainingAfterCurrent = maxLimit > 0 ? maxLimit - totalProjected : Infinity;
      const isExceeded = maxLimit > 0 && totalProjected > maxLimit;
      const percentUsed = maxLimit > 0 ? Math.min(100, Math.round((totalProjected / maxLimit) * 100)) : 0;

      return {
        id: cat.id,
        name: cat.name,
        color: cat.color || '#02626D',
        maxLimit,
        bookedQty: Math.round(bookedQty * 100) / 100,
        currentOrderQty: Math.round(currentOrderQty * 100) / 100,
        totalProjected: Math.round(totalProjected * 100) / 100,
        remainingBeforeCurrent: remainingBeforeCurrent !== Infinity ? Math.round(remainingBeforeCurrent * 100) / 100 : Infinity,
        remainingAfterCurrent: remainingAfterCurrent !== Infinity ? Math.round(remainingAfterCurrent * 100) / 100 : Infinity,
        isExceeded,
        percentUsed,
        hasLimit: maxLimit > 0,
      };
    });
  }, [slotCategories, allOrdersForCapacity, orderSlot, effectiveTargetDate, orderItems, editId]);

  // Active Utilities
  const activeBoxes = useMemo(() => utilitiesMaster.filter((u) => u.type === 'box' && u.status === 'Active'), [utilitiesMaster]);
  const activeShrinks = useMemo(() => utilitiesMaster.filter((u) => u.type === 'shrink' && u.status === 'Active'), [utilitiesMaster]);
  const activeStickers = useMemo(() => utilitiesMaster.filter((u) => u.type === 'sticker' && u.status === 'Active'), [utilitiesMaster]);

  const selectedBoxObj = activeBoxes.find((b) => b.name === boxType);
  const selectedBoxPrice = selectedBoxObj?.price ?? loadedCustomisationPrices.boxPrice ?? 0;
  const selectedShrinkObj = activeShrinks.find((s) => s.name === shrinkType);
  const selectedShrinkPrice = shrinkType === 'None' ? 0 : (selectedShrinkObj?.price ?? loadedCustomisationPrices.shrinkPrice ?? 0);
  const selectedStickerObj = activeStickers.find((st) => st.name === stickerType);
  const selectedStickerPrice = stickerType === 'None' ? 0 : (selectedStickerObj?.price ?? loadedCustomisationPrices.stickerPrice ?? 0);

  // Filter Customers
  const filteredCustomers = useMemo(() => {
    if (!customerSearchTerm.trim()) return customersMaster.slice(0, 15);
    const q = customerSearchTerm.toLowerCase().trim();
    return customersMaster.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [customersMaster, customerSearchTerm]);

  // Product categories
  const productCategories = useMemo(() => {
    const cats = Array.from(
      new Set(
        itemsMaster
          .map((i) => (i.category || '').trim())
          .filter((c) => Boolean(c) && c.toLowerCase() !== 'all')
      )
    );
    return ['All', ...cats];
  }, [itemsMaster]);

  // Filtered Product Tiles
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

    list.sort((a, b) => {
      if (a.isFavorite && !b.isFavorite) return -1;
      if (!a.isFavorite && b.isFavorite) return 1;
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [itemsMaster, productGridSearch, productGridCategory, productGridOnlyFavorites]);

  // Product Catalog Pagination (24 items per batch)
  const [visibleProductCount, setVisibleProductCount] = useState(24);

  // Reset pagination count when search or filters change
  useEffect(() => {
    setVisibleProductCount(24);
  }, [productGridSearch, productGridCategory, productGridOnlyFavorites]);

  const paginatedProductTiles = useMemo(() => {
    return filteredProductTiles.slice(0, visibleProductCount);
  }, [filteredProductTiles, visibleProductCount]);

  // Track authorized slot category overrides for this session
  const [authorizedSlotCategoryIds, setAuthorizedSlotCategoryIds] = useState<Set<string>>(new Set());
  const [slotOverrideModalData, setSlotOverrideModalData] = useState<SlotLimitOverrideData | null>(null);

  // Helper to check if adding/increasing quantity for an item exceeds its slot category capacity
  const checkSlotExceeded = useCallback(
    (
      prodId: string,
      prodName: string,
      proposedQty: number
    ): {
      isExceeded: boolean;
      cat?: SlotCategory;
      maxLimit: number;
      bookedQty: number;
      currentOtherQty: number;
    } => {
      if (!orderSlot || slotCategories.length === 0) {
        return { isExceeded: false, maxLimit: 0, bookedQty: 0, currentOtherQty: 0 };
      }

      const pNameLower = prodName.toLowerCase().trim();
      const cat = slotCategories.find((c) => {
        const ids = c.assignedItemIds || [];
        const names = (c.assignedItemNames || []).map((n) => n.toLowerCase().trim());
        return ids.includes(prodId) || names.includes(pNameLower);
      });

      if (!cat) return { isExceeded: false, maxLimit: 0, bookedQty: 0, currentOtherQty: 0 };

      const maxLimit = cat.slotLimits?.[orderSlot] || 0;
      if (maxLimit <= 0) return { isExceeded: false, maxLimit: 0, bookedQty: 0, currentOtherQty: 0 };

      // If already authorized in this session for this category, don't re-prompt
      if (authorizedSlotCategoryIds.has(cat.id)) {
        return { isExceeded: false, cat, maxLimit, bookedQty: 0, currentOtherQty: 0 };
      }

      // Calculate bookedQty in other orders for this slot & date
      const relevantOrders = allOrdersForCapacity.filter((o) => {
        if (editId && o.id === editId) return false;
        if (o.orderStatus === 'Cancelled' || o.orderStatus === 'Rejected') return false;
        if (o.slot !== orderSlot) return false;
        const oDate = o.expectedDeliveryDate || o.manufacturingDate || o.orderDate;
        return oDate === effectiveTargetDate;
      });

      const assignedIds = new Set(cat.assignedItemIds || []);
      const assignedNames = new Set((cat.assignedItemNames || []).map((n) => n.toLowerCase().trim()));

      let bookedQty = 0;
      relevantOrders.forEach((o) => {
        (o.items || []).forEach((it: any) => {
          const itId = it.itemId || it.id || '';
          const itName = (it.itemName || it.name || '').toLowerCase().trim();
          if (assignedIds.has(itId) || assignedNames.has(itName)) {
            const q = parseFloat(String(it.quantity || it.qty || 0)) || 0;
            bookedQty += q;
          }
        });
      });

      // Calculate quantity of other items in the CURRENT order belonging to this category
      let currentOtherQty = 0;
      orderItems.forEach((it) => {
        if (it.itemId === prodId) return; // exclude this item
        const itId = it.itemId || '';
        const itName = (it.itemName || '').toLowerCase().trim();
        if (assignedIds.has(itId) || assignedNames.has(itName)) {
          currentOtherQty += it.quantity || 0;
        }
      });

      const totalProjected = bookedQty + currentOtherQty + proposedQty;
      const isExceeded = totalProjected > maxLimit;

      return {
        isExceeded,
        cat,
        maxLimit,
        bookedQty: Math.round(bookedQty * 100) / 100,
        currentOtherQty: Math.round(currentOtherQty * 100) / 100,
      };
    },
    [orderSlot, slotCategories, allOrdersForCapacity, effectiveTargetDate, editId, orderItems, authorizedSlotCategoryIds]
  );

  // Callback when OTP authorization succeeds for a slot limit override
  const handleSlotOverrideAuthorized = (authData: SlotLimitOverrideData) => {
    setAuthorizedSlotCategoryIds((prev) => new Set([...prev, authData.categoryId]));

    if (!authData.itemId) {
      toast.success('Capacity Override Approved', `Slot limit override for "${authData.categoryName}" authorized.`);
      return;
    }

    setOrderItems((prev) => {
      const targetKey = authData.lineId;
      const existing = targetKey
        ? prev.find((it) => (it.lineId || it.itemId) === targetKey)
        : undefined;
      if (existing) {
        const existingKey = existing.lineId || existing.itemId;
        return prev.map((it) =>
          (it.lineId || it.itemId) === existingKey
            ? {
                ...it,
                quantity: authData.requestedQty,
                lineTotal: Math.round(authData.requestedQty * it.unitPrice * 100) / 100,
                manufacturingDescription: authData.manufacturingDescription !== undefined ? authData.manufacturingDescription : it.manufacturingDescription,
                packingDescription: authData.packingDescription !== undefined ? authData.packingDescription : it.packingDescription,
                selectedVariations: authData.selectedVariations ?? it.selectedVariations,
                variationLabel: authData.variationLabel !== undefined ? authData.variationLabel : it.variationLabel,
                isCustomised: authData.isCustomised !== undefined ? authData.isCustomised : it.isCustomised,
                itemCustomisation: authData.itemCustomisation !== undefined ? authData.itemCustomisation : it.itemCustomisation,
              }
            : it
        );
      } else {
        const uniqueLineId = `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        return [
          ...prev,
          {
            lineId: uniqueLineId,
            itemId: authData.itemId,
            itemCode: authData.itemCode || 'ITEM',
            itemName: authData.itemName,
            category: 'General',
            unit: authData.unit || 'KG',
            imageUrl: authData.imageUrl || '',
            unitPrice: authData.unitPrice,
            quantity: authData.requestedQty,
            lineTotal: Math.round(authData.requestedQty * authData.unitPrice * 100) / 100,
            hasPacket: false,
            packetCharge: 0,
            manufacturingDescription: authData.manufacturingDescription || '',
            packingDescription: authData.packingDescription || '',
            selectedVariations: authData.selectedVariations,
            variationLabel: authData.variationLabel || '',
            isCustomised: Boolean(authData.isCustomised),
            itemCustomisation: authData.itemCustomisation || null,
          },
        ];
      }
    });
  };

  const resetQtyModalState = useCallback(() => {
    setQtyModalProduct(null);
    setModalQuantityInput('');
    setModalMfgNote('');
    setModalPckNote('');
    setModalSelectedVariations({});
    setModalExtraVariations([]);
    setShowModalAddVariation(false);
    setNewModalVarName('');
    setNewModalVarValue('');
    setModalIsCustomised(false);
    setModalCustNoOfBoxes('');
    setModalCustBoxType('');
    setModalCustPackingBoxesCount('');
    setModalCustShrinkType('None');
    setModalCustStickerType('None');
    setModalCustHasPacket(false);
    setModalCustNote('');
  }, []);

  // Quantity Modal Open & Save Handlers
  const handleOpenQtyModal = useCallback((prod: ItemMasterOption, isEdit: boolean, targetLineId?: string) => {
    const existing = targetLineId
      ? orderItems.find((it) => (it.lineId || it.itemId) === targetLineId)
      : (isEdit ? orderItems.find((it) => it.itemId === prod.id) : undefined);

    setQtyModalProduct({
      prod,
      existingQty: existing?.quantity,
      isEdit,
      targetLineId: existing ? (existing.lineId || existing.itemId) : targetLineId,
    });

    const initialVars: Record<string, string> = {};
    const extraVars: Array<{ variationName: string; value: string }> = [];
    const prodVarNames = new Set(
      (prod.variations || [])
        .filter((v) => v.variationName && Array.isArray(v.values) && v.values.length > 0)
        .map((v) => v.variationName.toLowerCase())
    );
    if (isEdit && existing?.selectedVariations) {
      existing.selectedVariations.forEach((sv) => {
        if (sv.variationName && sv.value) {
          if (prodVarNames.has(sv.variationName.toLowerCase())) {
            initialVars[sv.variationName] = sv.value;
          } else {
            extraVars.push({ variationName: sv.variationName, value: sv.value });
          }
        }
      });
    }
    setModalSelectedVariations(initialVars);
    setModalExtraVariations(extraVars);
    setShowModalAddVariation(false);
    setNewModalVarName(variationMaster[0]?.name || '');
    setNewModalVarValue('');

    // By default for new items, do NOT pre-fill any number like 1!
    setModalQuantityInput(isEdit && existing?.quantity ? String(existing.quantity) : '');
    setModalMfgNote(existing?.manufacturingDescription || '');
    setModalPckNote(existing?.packingDescription || '');

    // Populate per-product customisation
    if (isEdit && existing?.isCustomised && existing.itemCustomisation) {
      const ic = existing.itemCustomisation;
      setModalIsCustomised(true);
      setModalCustNoOfBoxes(ic.noOfBoxes ? String(ic.noOfBoxes) : '');
      setModalCustBoxType(ic.boxType || activeBoxes[0]?.name || '');
      setModalCustPackingBoxesCount(ic.packingBoxesCount ? String(ic.packingBoxesCount) : '');
      setModalCustShrinkType(ic.shrinkType || 'None');
      setModalCustStickerType(ic.stickerType || 'None');
      setModalCustHasPacket(Boolean(ic.hasPacket));
      setModalCustNote(ic.customisationNote || '');
    } else {
      setModalIsCustomised(false);
      setModalCustNoOfBoxes('');
      setModalCustBoxType(activeBoxes[0]?.name || '');
      setModalCustPackingBoxesCount('');
      setModalCustShrinkType('None');
      setModalCustStickerType('None');
      setModalCustHasPacket(false);
      setModalCustNote('');
    }
  }, [orderItems, activeBoxes]);

  const computeModalItemCustomisation = useCallback((): ProductCustomisationDetails | null => {
    if (!modalIsCustomised) return null;
    const boxes = Math.max(0, parseInt(modalCustNoOfBoxes, 10) || 0);
    const pBoxes = Math.max(0, parseInt(modalCustPackingBoxesCount, 10) || 0);
    const boxObj = activeBoxes.find((b) => b.name === modalCustBoxType) || activeBoxes[0];
    const boxName = boxObj?.name || modalCustBoxType || 'Custom Box';
    const boxRate = boxObj?.price || 0;
    const boxTotal = boxes * boxRate;

    const pBoxRate = globalSettings.globalPackingBoxPrice || 0;
    const packingBoxesTotal = pBoxes * pBoxRate;

    const shrinkObj = activeShrinks.find((s) => s.name === modalCustShrinkType);
    const shrinkRate = modalCustShrinkType === 'None' ? 0 : (shrinkObj?.price || 0);
    const shrinkTotal = boxes * shrinkRate;

    const stickerObj = activeStickers.find((st) => st.name === modalCustStickerType);
    const stickerRate = modalCustStickerType === 'None' ? 0 : (stickerObj?.price || 0);
    const stickerTotal = boxes * stickerRate;

    const packetRate = globalSettings.individualItemPackingCost || 0;
    const packetTotal = modalCustHasPacket ? boxes * packetRate : 0;

    const totalCustomisationCost = Math.round((boxTotal + packingBoxesTotal + shrinkTotal + stickerTotal + packetTotal) * 100) / 100;

    return {
      noOfBoxes: boxes,
      boxType: boxName,
      boxPrice: boxRate,
      boxTotal,
      packingBoxesCount: pBoxes,
      packingBoxPrice: pBoxRate,
      packingBoxesTotal,
      shrinkType: modalCustShrinkType,
      shrinkPrice: shrinkRate,
      shrinkTotal,
      stickerType: modalCustStickerType,
      stickerPrice: stickerRate,
      stickerTotal,
      hasPacket: modalCustHasPacket,
      packetPrice: packetRate,
      packetTotal,
      customisationNote: modalCustNote.trim(),
      totalCustomisationCost,
    };
  }, [
    modalIsCustomised,
    modalCustNoOfBoxes,
    modalCustPackingBoxesCount,
    modalCustBoxType,
    modalCustShrinkType,
    modalCustStickerType,
    modalCustHasPacket,
    modalCustNote,
    activeBoxes,
    activeShrinks,
    activeStickers,
    globalSettings.globalPackingBoxPrice,
    globalSettings.individualItemPackingCost,
  ]);

  const handleSaveModalQuantity = useCallback(() => {
    if (!qtyModalProduct) return;
    const { prod, isEdit, targetLineId } = qtyModalProduct;

    // Validate variations if the product has variations configured
    const activeVariations = (prod.variations || []).filter(
      (v) => v.variationName && Array.isArray(v.values) && v.values.length > 0
    );
    const selectedVarsArr: Array<{ variationName: string; value: string }> = [];
    for (const v of activeVariations) {
      const chosen = modalSelectedVariations[v.variationName]?.trim();
      if (!chosen) {
        toast.warning('Select Variation', `Please select a ${v.variationName} for ${prod.name}.`);
        return;
      }
      selectedVarsArr.push({ variationName: v.variationName, value: chosen });
    }
    // Include any extra variation added on the fly
    for (const ev of modalExtraVariations) {
      if (ev.variationName.trim() && ev.value.trim()) {
        selectedVarsArr.push({ variationName: ev.variationName.trim(), value: ev.value.trim() });
      }
    }
    if (showModalAddVariation && newModalVarName.trim() && newModalVarValue.trim()) {
      selectedVarsArr.push({ variationName: newModalVarName.trim(), value: newModalVarValue.trim() });
    }
    const variationLabel = selectedVarsArr.map((sv) => `${sv.variationName}: ${sv.value}`).join(', ');

    const qtyVal = parseFloat(modalQuantityInput);
    if (!qtyVal || qtyVal <= 0 || isNaN(qtyVal)) {
      toast.error('Invalid Quantity', 'Please enter a valid quantity greater than 0.');
      return;
    }

    const itemCustomisationObj = computeModalItemCustomisation();

    // Check slot capacity limit
    const check = checkSlotExceeded(prod.id, prod.name, qtyVal);
    if (check.isExceeded && check.cat) {
      const mfgDesc = modalMfgNote.trim();
      const pckDesc = modalPckNote.trim();
      resetQtyModalState();
      setSlotOverrideModalData({
        categoryId: check.cat.id,
        categoryName: check.cat.name,
        itemId: prod.id,
        itemCode: prod.code,
        itemName: prod.name,
        unit: prod.unit || 'KG',
        unitPrice: prod.price,
        imageUrl: prod.imageUrl || '',
        requestedQty: qtyVal,
        slot: orderSlot,
        date: effectiveTargetDate || 'Selected Date',
        maxLimit: check.maxLimit,
        bookedQty: check.bookedQty,
        manufacturingDescription: mfgDesc,
        packingDescription: pckDesc,
        lineId: isEdit ? targetLineId : undefined,
        selectedVariations: selectedVarsArr.length > 0 ? selectedVarsArr : undefined,
        variationLabel: variationLabel || undefined,
        isCustomised: Boolean(itemCustomisationObj),
        itemCustomisation: itemCustomisationObj,
      });
      return;
    }

    // ONLY update existing line when explicitly editing; adding a new item ALWAYS creates a new line!
    const existing = isEdit && targetLineId
      ? orderItems.find((it) => (it.lineId || it.itemId) === targetLineId)
      : undefined;

    if (existing) {
      const existingKey = existing.lineId || existing.itemId;
      setOrderItems((prev) =>
        prev.map((it) => {
          if ((it.lineId || it.itemId) !== existingKey) return it;
          return {
            ...it,
            quantity: qtyVal,
            lineTotal: Math.round(qtyVal * it.unitPrice * 100) / 100,
            manufacturingDescription: modalMfgNote.trim(),
            packingDescription: modalPckNote.trim(),
            selectedVariations: selectedVarsArr.length > 0 ? selectedVarsArr : undefined,
            variationLabel: variationLabel || '',
            isCustomised: Boolean(itemCustomisationObj),
            itemCustomisation: itemCustomisationObj,
          };
        })
      );
      toast.success(
        'Item Updated',
        `Updated ${prod.name}${variationLabel ? ` (${variationLabel})` : ''} to ${qtyVal} ${prod.unit}.`
      );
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
        quantity: qtyVal,
        lineTotal: Math.round(qtyVal * prod.price * 100) / 100,
        hasPacket: false,
        packetCharge: 0,
        manufacturingDescription: modalMfgNote.trim(),
        packingDescription: modalPckNote.trim(),
        selectedVariations: selectedVarsArr.length > 0 ? selectedVarsArr : undefined,
        variationLabel: variationLabel || '',
        isCustomised: Boolean(itemCustomisationObj),
        itemCustomisation: itemCustomisationObj,
      };
      setOrderItems((prev) => [...prev, newLine]);
      toast.success(
        'Item Added',
        `Added ${qtyVal} ${prod.unit} of ${prod.name}${variationLabel ? ` (${variationLabel})` : ''}.`
      );
    }

    resetQtyModalState();
  }, [qtyModalProduct, modalQuantityInput, modalMfgNote, modalPckNote, modalSelectedVariations, modalExtraVariations, showModalAddVariation, newModalVarName, newModalVarValue, computeModalItemCustomisation, resetQtyModalState, checkSlotExceeded, orderItems, orderSlot, effectiveTargetDate]);

  // Inline Note Changer for Cart Items
  const handleItemNoteChange = useCallback((lineKey: string, type: 'mfg' | 'pck', val: string) => {
    setOrderItems((prev) =>
      prev.map((it) => {
        if ((it.lineId || it.itemId) !== lineKey) return it;
        return {
          ...it,
          manufacturingDescription: type === 'mfg' ? val : it.manufacturingDescription,
          packingDescription: type === 'pck' ? val : it.packingDescription,
        };
      })
    );
  }, []);

  // Summary Quantity Modifier
  const handleSummaryQuantityChange = useCallback((lineKey: string, newQty: number) => {
    const safeQty = Math.max(0, Math.round(newQty * 100) / 100);

    if (safeQty <= 0) {
      setOrderItems((prev) => prev.filter((it) => (it.lineId || it.itemId) !== lineKey));
      return;
    }

    const existingItem = orderItems.find((it) => (it.lineId || it.itemId) === lineKey);
    const prod = existingItem ? itemsMaster.find((p) => p.id === existingItem.itemId) : undefined;

    if (safeQty > (existingItem?.quantity || 0) && prod) {
      const check = checkSlotExceeded(prod.id, prod.name, safeQty);
      if (check.isExceeded && check.cat) {
        setSlotOverrideModalData({
          categoryId: check.cat.id,
          categoryName: check.cat.name,
          itemId: prod.id,
          itemCode: prod.code,
          itemName: prod.name,
          unit: prod.unit || 'KG',
          unitPrice: prod.price,
          imageUrl: prod.imageUrl || '',
          requestedQty: safeQty,
          slot: orderSlot,
          date: effectiveTargetDate || 'Selected Date',
          maxLimit: check.maxLimit,
          bookedQty: check.bookedQty,
          lineId: lineKey,
          selectedVariations: existingItem?.selectedVariations,
          variationLabel: existingItem?.variationLabel,
        });
        return;
      }
    }

    setOrderItems((prev) =>
      prev.map((item) => {
        if ((item.lineId || item.itemId) !== lineKey) return item;
        const newTotal = Math.round(safeQty * item.unitPrice * 100) / 100;
        if (isFestivalBoxItem(item) && item.festivalBoxDetails) {
          const fbd = item.festivalBoxDetails;
          const piecesPerBox = fbd.totalPiecesPerBox || 0;
          const weightPerBox = fbd.weightPerBoxKg || 0;
          const updatedBreakdown = (fbd.itemsBreakdown || []).map((it: any) => {
            const pCount = it.piecesPerBox || it.piecesCount || 1;
            const pKg = it.piecesPerKg || 20;
            const totPieces = pCount * safeQty;
            return {
              ...it,
              totalPieces: totPieces,
              weightKg: Math.round((totPieces / pKg) * 1000) / 1000,
            };
          });
          const mfgSummary = updatedBreakdown
            .map((it: any) => `${it.itemName}: ${it.totalPieces} pcs (${it.weightKg.toFixed(3)} KG)`)
            .join(', ');

          return {
            ...item,
            quantity: safeQty,
            lineTotal: newTotal,
            itemName: `🎁 ${fbd.boxName} (${safeQty} ${safeQty === 1 ? 'Box' : 'Boxes'})`,
            manufacturingDescription: `[Festival Box: ${fbd.boxName}] ${mfgSummary}`,
            festivalBoxDetails: {
              ...fbd,
              boxCount: safeQty,
              totalPiecesAllBoxes: piecesPerBox * safeQty,
              totalWeightAllBoxesKg: Math.round(weightPerBox * safeQty * 1000) / 1000,
              itemsBreakdown: updatedBreakdown,
            },
          };
        }
        return {
          ...item,
          quantity: safeQty,
          lineTotal: newTotal,
        };
      })
    );
  }, [itemsMaster, orderItems, checkSlotExceeded, orderSlot, effectiveTargetDate]);

  const handleSummaryRemoveItem = useCallback((lineKey: string) => {
    setOrderItems((prev) => prev.filter((it) => (it.lineId || it.itemId) !== lineKey));
  }, []);

  const handleToggleItemPacket = useCallback((lineKey: string) => {
    setOrderItems((prev) =>
      prev.map((item) => {
        if ((item.lineId || item.itemId) !== lineKey) return item;
        const nextPacket = !item.hasPacket;
        return {
          ...item,
          hasPacket: nextPacket,
          packetCharge: nextPacket ? 5 : 0,
        };
      })
    );
  }, []);

  // ── Festival Box Configurator Handlers ──
  const handleOpenBoxConfigurator = useCallback((box: FestivalBoxRecord) => {
    setEditingBoxLineId(null);
    setSelectedBoxForConfig(box);
    setBoxCompartmentFills({});
    setBoxOrderCount('');
    setBoxHasBoxPrice(false);
    setBoxBoxPrice(box.price || box.basePrice || 20);
    setBoxHasSticker(false);
    setBoxStickerPrice(10);
    setBoxHasShrink(false);
    setBoxShrinkPrice(10);
    setConfiguringSlotIndex(null);
  }, []);

  const handleEditFestivalBox = useCallback((item: OrderItemLine) => {
    const fbd = item.festivalBoxDetails;
    const cleanName = (fbd?.boxName || item.festivalBoxName || item.itemName).replace(/^🎁\s*/, '').replace(/\s*\(\d+.*Boxes?\)$/i, '').trim();
    const matchedTemplate = festivalBoxes.find(
      (b) => b.id === fbd?.boxId || b.code === item.itemCode || b.name.toLowerCase() === cleanName.toLowerCase()
    );

    let rows = fbd?.rows || matchedTemplate?.rows || 2;
    let cols = fbd?.cols || matchedTemplate?.cols || 3;
    if (item.packingDescription) {
      const matchGrid = item.packingDescription.match(/(\d+)\s*x\s*(\d+)\s*grid/i);
      if (matchGrid) {
        rows = parseInt(matchGrid[1], 10) || rows;
        cols = parseInt(matchGrid[2], 10) || cols;
      }
    }

    const boxRecord: FestivalBoxRecord = {
      id: fbd?.boxId || item.itemId.replace('fbox_', '') || (matchedTemplate ? matchedTemplate.id : 'fbx-custom'),
      code: fbd?.boxCode || item.itemCode || (matchedTemplate ? matchedTemplate.code : 'FBX-001'),
      name: cleanName,
      rows: rows,
      cols: cols,
      status: 'Active',
      price: fbd?.boxPrice !== undefined ? fbd.boxPrice : (matchedTemplate?.price || matchedTemplate?.basePrice || 20),
      basePrice: fbd?.boxPrice !== undefined ? fbd.boxPrice : (matchedTemplate?.basePrice || 20),
    };

    const fills: Record<number, any> = {};
    if (fbd?.compartments) {
      Object.entries(fbd.compartments).forEach(([k, comp]: [string, any]) => {
        const sIdx = Number(k);
        let pPrice = comp.piecePrice || 0;
        let pKg = comp.piecesPerKg || 20;
        let img = comp.imageUrl || '';
        if (!pPrice || pPrice === 0 || !img) {
          const match = itemsMaster.find(
            (m) => m.name.toLowerCase() === (comp.itemName || '').toLowerCase() || m.id === comp.itemId
          );
          if (match) {
            if (!pPrice || pPrice === 0) {
              pPrice = match.piecePrice || Math.round((match.price / (match.piecesPerKg || 20)) * 100) / 100;
            }
            if (!pKg) pKg = match.piecesPerKg || 20;
            if (!img) img = match.imageUrl || '';
          }
        }
        fills[sIdx] = {
          ...comp,
          piecePrice: pPrice,
          piecesPerKg: pKg,
          imageUrl: img,
        };
      });
    }

    setEditingBoxLineId(item.lineId || item.itemId);
    setSelectedBoxForConfig(boxRecord);
    setBoxCompartmentFills(fills);
    setBoxOrderCount(item.quantity || fbd?.boxCount || 1);
    setBoxHasBoxPrice(Boolean(fbd?.hasBoxPrice));
    setBoxBoxPrice(fbd?.boxPrice !== undefined ? fbd.boxPrice : (matchedTemplate?.price || 20));
    setBoxHasSticker(Boolean(fbd?.hasSticker));
    setBoxStickerPrice(fbd?.stickerPrice !== undefined ? fbd.stickerPrice : 10);
    setBoxHasShrink(Boolean(fbd?.hasShrink));
    setBoxShrinkPrice(fbd?.shrinkPrice !== undefined ? fbd.shrinkPrice : 10);
    setConfiguringSlotIndex(null);
  }, [festivalBoxes, itemsMaster]);

  const handleSelectSweetForSlot = useCallback((sweet: ItemMasterOption, pieces: number) => {
    if (configuringSlotIndex === null) return;
    const piecesCount = Math.max(1, pieces || 1);
    const piecePrice = sweet.piecePrice && sweet.piecePrice > 0
      ? sweet.piecePrice
      : (sweet.unit === 'Piece' ? sweet.price : Math.round((sweet.price / (sweet.piecesPerKg || 20)) * 100) / 100);

    setBoxCompartmentFills((prev) => ({
      ...prev,
      [configuringSlotIndex]: {
        itemId: sweet.id,
        itemCode: sweet.code,
        itemName: sweet.name,
        imageUrl: sweet.imageUrl,
        category: sweet.category,
        unit: sweet.unit,
        piecePrice: piecePrice,
        piecesPerKg: sweet.piecesPerKg || 20,
        pieces: piecesCount,
        manufacturingUnitName: sweet.manufacturingUnitName,
        packingUnitName: sweet.packingUnitName,
      },
    }));
    setConfiguringSlotIndex(null);
  }, [configuringSlotIndex]);

  const handleRemoveSweetFromSlot = useCallback((slotIdx: number) => {
    setBoxCompartmentFills((prev) => {
      const copy = { ...prev };
      delete copy[slotIdx];
      return copy;
    });
  }, []);

  const handleUpdateSlotPieces = useCallback((slotIdx: number, delta: number) => {
    setBoxCompartmentFills((prev) => {
      const current = prev[slotIdx];
      if (!current) return prev;
      const nextPieces = Math.max(1, current.pieces + delta);
      return {
        ...prev,
        [slotIdx]: {
          ...current,
          pieces: nextPieces,
        },
      };
    });
  }, []);

  const handleAddFestivalBoxToOrder = useCallback(() => {
    if (!selectedBoxForConfig) return;
    const filledEntries = Object.entries(boxCompartmentFills);
    if (filledEntries.length === 0) {
      toast.warning('Box is Empty', 'Please select at least one sweet for the festival box.');
      return;
    }

    const numericBoxCount = Number(boxOrderCount);
    if (!numericBoxCount || numericBoxCount <= 0) {
      toast.warning('Box Count Required', 'Please enter how many boxes you want to order.');
      return;
    }

    const rows = selectedBoxForConfig.rows || 3;
    const cols = selectedBoxForConfig.cols || 3;
    const boxCount = numericBoxCount;

    const totalPiecesPerBox = Object.values(boxCompartmentFills).reduce((s, f) => s + (f.pieces || 0), 0);
    const totalWeightPerBoxKg = Object.values(boxCompartmentFills).reduce((s, f) => {
      const pKg = f.piecesPerKg || 20;
      return s + (f.pieces / pKg);
    }, 0);

    const sweetsUnitPrice = Object.values(boxCompartmentFills).reduce(
      (s, f) => s + f.pieces * (f.piecePrice || 0),
      0
    );
    const boxCost = boxHasBoxPrice ? (Number(boxBoxPrice) || 0) : 0;
    const stickerCost = boxHasSticker ? (Number(boxStickerPrice) || 0) : 0;
    const shrinkCost = boxHasShrink ? (Number(boxShrinkPrice) || 0) : 0;
    const boxUnitPrice = Math.round((sweetsUnitPrice + boxCost + stickerCost + shrinkCost) * 100) / 100;
    const boxLineTotal = Math.round(boxUnitPrice * boxCount * 100) / 100;

    const itemsBreakdown = Object.values(boxCompartmentFills).map((f) => {
      const pKg = f.piecesPerKg || 20;
      const totalPieces = f.pieces * boxCount;
      const weightKg = totalPieces / pKg;
      return {
        itemId: f.itemId,
        itemCode: f.itemCode,
        itemName: f.itemName,
        category: f.category || 'Sweets',
        unit: f.unit || 'KG',
        piecesPerBox: f.pieces,
        piecesCount: f.pieces,
        totalPieces: totalPieces,
        piecesPerKg: pKg,
        weightKg: Math.round(weightKg * 1000) / 1000,
        piecePrice: f.piecePrice,
        manufacturingUnitName: f.manufacturingUnitName || 'Main Factory',
        packingUnitName: f.packingUnitName || 'Central Packing Unit',
      };
    });

    const mfgSummary = itemsBreakdown
      .map((it) => `${it.itemName}: ${it.totalPieces} pcs (${it.weightKg.toFixed(3)} KG)`)
      .join(', ');

    const newLine: OrderItemLine = {
      lineId: editingBoxLineId || `fbox-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      itemId: `fbox_${selectedBoxForConfig.id}`,
      itemCode: selectedBoxForConfig.code || 'FBX',
      itemName: `🎁 ${selectedBoxForConfig.name} (${boxCount} ${boxCount === 1 ? 'Box' : 'Boxes'})`,
      category: 'Festival Boxes',
      unit: 'Box',
      unitPrice: boxUnitPrice,
      quantity: boxCount,
      lineTotal: boxLineTotal,
      isFestivalBox: true,
      festivalBoxName: selectedBoxForConfig.name,
      festivalBoxDetails: {
        boxId: selectedBoxForConfig.id,
        boxCode: selectedBoxForConfig.code,
        boxName: selectedBoxForConfig.name,
        rows: rows,
        cols: cols,
        boxCount: boxCount,
        sweetsCostPerBox: sweetsUnitPrice,
        hasBoxPrice: boxHasBoxPrice,
        boxPrice: boxCost,
        hasSticker: boxHasSticker,
        stickerPrice: stickerCost,
        hasShrink: boxHasShrink,
        shrinkPrice: shrinkCost,
        boxUnitPrice: boxUnitPrice,
        totalPiecesPerBox: totalPiecesPerBox,
        totalPiecesAllBoxes: totalPiecesPerBox * boxCount,
        weightPerBoxKg: Math.round(totalWeightPerBoxKg * 1000) / 1000,
        totalWeightAllBoxesKg: Math.round(totalWeightPerBoxKg * boxCount * 1000) / 1000,
        itemsBreakdown: itemsBreakdown,
        compartments: boxCompartmentFills,
      },
      manufacturingDescription: `[Festival Box: ${selectedBoxForConfig.name}] ${mfgSummary}`,
      packingDescription: `Pack in ${selectedBoxForConfig.name} (${rows}x${cols} grid)${boxHasBoxPrice ? ` • Box (₹${boxCost}/box)` : ''}${boxHasSticker ? ` • Sticker (₹${stickerCost}/box)` : ''}${boxHasShrink ? ` • Shrink Wrap (₹${shrinkCost}/box)` : ''}`,
      needsManufacturing: true,
      mfgStatus: 'Pending',
      pckStatus: 'Pending',
    };

    if (editingBoxLineId) {
      setOrderItems((prev) =>
        prev.map((it) =>
          it.lineId === editingBoxLineId || it.itemId === editingBoxLineId
            ? { ...newLine, lineId: it.lineId || editingBoxLineId }
            : it
        )
      );
      toast.success('Box Updated', `Updated ${boxCount}x ${selectedBoxForConfig.name} in order.`);
    } else {
      setOrderItems((prev) => [...prev, newLine]);
      toast.success('Box Added', `Added ${boxCount}x ${selectedBoxForConfig.name} (Total: ₹${boxLineTotal})`);
    }

    setSelectedBoxForConfig(null);
    setEditingBoxLineId(null);
    setBoxCompartmentFills({});
    setBoxOrderCount('');
    setBoxHasBoxPrice(false);
    setBoxHasSticker(false);
    setBoxHasShrink(false);
  }, [
    selectedBoxForConfig,
    boxCompartmentFills,
    boxOrderCount,
    boxHasBoxPrice,
    boxBoxPrice,
    boxHasSticker,
    boxStickerPrice,
    boxHasShrink,
    boxShrinkPrice,
    editingBoxLineId,
  ]);

  // Box Image File Upload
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

  // Totals & Pricing Calculations (Order-Level + Per-Product Customisation)
  const subTotal = orderItems.reduce((acc, curr) => acc + curr.lineTotal, 0);
  const packetCostPerBox = globalSettings.individualItemPackingCost || 0;
  const orderPacketChargesTotal = isCustomisation
    ? orderItems.reduce((acc, curr) => acc + (curr.hasPacket ? Math.max(0, numericNoOfBoxes) * packetCostPerBox : 0), 0)
    : 0;

  const orderBoxChargesTotal = isCustomisation ? Math.max(0, numericNoOfBoxes) * selectedBoxPrice : 0;
  const orderCustomPackingBoxesTotal = isCustomisation ? Math.max(0, numericPackingBoxesCount) * (globalSettings.globalPackingBoxPrice || 0) : 0;
  const orderStickerChargesTotal = isCustomisation && stickerType !== 'None' ? Math.max(0, numericNoOfBoxes) * selectedStickerPrice : 0;
  const orderShrinkChargesTotal = isCustomisation && shrinkType !== 'None' ? Math.max(0, numericNoOfBoxes) * selectedShrinkPrice : 0;

  // Per-Product Customisation Totals
  const itemBoxChargesTotal = orderItems.reduce((acc, curr) => acc + (curr.isCustomised && curr.itemCustomisation ? (curr.itemCustomisation.boxTotal || 0) : 0), 0);
  const itemPackingBoxesTotal = orderItems.reduce((acc, curr) => acc + (curr.isCustomised && curr.itemCustomisation ? (curr.itemCustomisation.packingBoxesTotal || 0) : 0), 0);
  const itemStickerChargesTotal = orderItems.reduce((acc, curr) => acc + (curr.isCustomised && curr.itemCustomisation ? (curr.itemCustomisation.stickerTotal || 0) : 0), 0);
  const itemShrinkChargesTotal = orderItems.reduce((acc, curr) => acc + (curr.isCustomised && curr.itemCustomisation ? (curr.itemCustomisation.shrinkTotal || 0) : 0), 0);
  const itemPacketChargesTotal = orderItems.reduce((acc, curr) => acc + (curr.isCustomised && curr.itemCustomisation ? (curr.itemCustomisation.packetTotal || 0) : 0), 0);
  const itemCustomisationTotal = itemBoxChargesTotal + itemPackingBoxesTotal + itemStickerChargesTotal + itemShrinkChargesTotal + itemPacketChargesTotal;

  // Combined totals saved onto order
  const packetChargesTotal = orderPacketChargesTotal + itemPacketChargesTotal;
  const boxChargesTotal = orderBoxChargesTotal + itemBoxChargesTotal;
  const customPackingBoxesTotal = orderCustomPackingBoxesTotal + itemPackingBoxesTotal;
  const stickerChargesTotal = orderStickerChargesTotal + itemStickerChargesTotal;
  const shrinkChargesTotal = orderShrinkChargesTotal + itemShrinkChargesTotal;

  const pCharges = !isCustomisation ? Math.max(0, numericNoOfBoxes) * (globalSettings.globalPackingBoxPrice || 0) : 0;
  const addCharges = parseFloat(String(additionalCharges)) || 0;
  const transportChargesVal = isTransportRequired ? (parseFloat(String(transportCharges)) || 0) : 0;
  const discountVal = parseFloat(String(discountAmount)) || 0;

  const baseBeforeTax = isCustomisation
    ? Math.max(0, subTotal + boxChargesTotal + customPackingBoxesTotal + stickerChargesTotal + shrinkChargesTotal + packetChargesTotal + transportChargesVal + addCharges - discountVal)
    : Math.max(0, subTotal + pCharges + itemCustomisationTotal + addCharges + transportChargesVal - discountVal);

  const taxCalculation = calculateTax(baseBeforeTax, businessSettings);
  const grandTotal = taxCalculation.finalAmount;

  // Compute total received from splits
  const splitTotalReceived = useMemo(() => {
    return splitPayments.reduce((sum, item) => sum + (parseFloat(String(item.amount)) || 0), 0);
  }, [splitPayments]);

  const effectiveReceivedAmount = isSplitPayment
    ? splitTotalReceived
    : (parseFloat(String(receivedAmount)) || 0);

  // Auto Payment Status calculation
  useEffect(() => {
    const recv = effectiveReceivedAmount;
    if (recv <= 0) {
      setPaymentStatus('Pending');
    } else if (recv >= grandTotal && grandTotal > 0) {
      setPaymentStatus('Completed');
    } else {
      setPaymentStatus('Partial');
    }
  }, [effectiveReceivedAmount, grandTotal]);

  // Quick Customer Save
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

      setSelectedCustomer(newlyCreatedCustomer);
      setCustomerSearchTerm(`${newlyCreatedCustomer.name} (${newlyCreatedCustomer.mobile})`);
      if (!deliveryAddress && newlyCreatedCustomer.address) {
        setDeliveryAddress(newlyCreatedCustomer.address);
      }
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

  // Helper to remove any undefined fields before writing to Firestore
  const sanitizeForFirestore = (obj: any): any => {
    if (obj === undefined) return null;
    if (obj === null || typeof obj !== 'object') return obj;

    // Preserve Firestore FieldValue sentinels (serverTimestamp, deleteField, etc.)
    if (obj.constructor && obj.constructor.name === 'FieldValueImpl') return obj;
    if (obj._methodName !== undefined) return obj;

    // Preserve Dates and Timestamps
    if (obj instanceof Date) return obj;
    if (typeof obj.toDate === 'function') return obj;

    if (Array.isArray(obj)) {
      return obj.filter((val) => val !== undefined).map(sanitizeForFirestore);
    }

    const clean: Record<string, any> = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== undefined) {
        clean[key] = sanitizeForFirestore(val);
      }
    }
    return clean;
  };

  // Submit Order Creation
  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      toast.warning('Customer Required', 'Customer selection is mandatory. Please search and select or add a customer to proceed.');
      const custEl = document.getElementById('customer-search-input');
      if (custEl) {
        custEl.focus();
        custEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    if (orderItems.length === 0) {
      toast.warning('Items Required', 'Please add at least one product item to the order.');
      return;
    }

    const validItems = orderItems.filter((i) => i.itemName.trim().length > 0);
    if (validItems.length === 0) {
      toast.warning('Invalid Items', 'Please select a valid product item.');
      return;
    }

    const missingQtyItem = validItems.find((i) => !i.quantity || i.quantity <= 0);
    if (missingQtyItem) {
      toast.warning('Quantity Required', `Please enter a valid quantity for "${missingQtyItem.itemName}".`);
      return;
    }

    // Slot Category Capacity Enforcement
    for (const cap of slotCategoryCapacities) {
      if (cap.hasLimit && cap.isExceeded && cap.currentOrderQty > 0) {
        // In Edit Mode, if the category quantity was NOT increased, do not block
        const origCatQty = originalCategoryQuantities[cap.id] || 0;
        const netIncrease = cap.currentOrderQty - origCatQty;
        if (isEditMode && netIncrease <= 0) {
          continue;
        }

        if (!authorizedSlotCategoryIds.has(cap.id)) {
          // Open the override modal with category details so the manager can enter OTP
          setSlotOverrideModalData({
            categoryId: cap.id,
            categoryName: cap.name,
            itemId: '',
            itemCode: '',
            itemName: `${cap.name} (Total ${cap.currentOrderQty} KG)`,
            unit: 'KG',
            unitPrice: 0,
            imageUrl: '',
            requestedQty: cap.currentOrderQty,
            slot: orderSlot,
            date: effectiveTargetDate || 'Selected Date',
            maxLimit: cap.maxLimit,
            bookedQty: cap.bookedQty,
          });
          toast.error(
            'Slot Category Limit Exceeded',
            `"${cap.name}" maximum allowed limit for ${orderSlot} is ${cap.maxLimit} KG. Total requested: ${cap.totalProjected} KG. Please get Manager OTP authorization to proceed.`
          );
          return;
        }
      }
    }

    const recv = effectiveReceivedAmount;
    if (recv > grandTotal && grandTotal > 0) {
      if (isEditMode) {
        toast.warning(
          'Total Less Than Received Amount',
          `The updated order total (₹${grandTotal.toFixed(2)}) is less than the received payment (₹${recv.toFixed(2)}). Please issue a refund or credit note if necessary.`
        );
      } else {
        toast.error('Invalid Payment Amount', `Received amount (₹${recv}) cannot exceed the order total of ₹${grandTotal.toFixed(2)}.`);
        return;
      }
    }

    if (!mfgDate) {
      toast.warning('Date Required', 'Please select a Manufacturing Date.');
      return;
    }
    if (!expDeliveryDate) {
      toast.warning('Date Required', 'Please select an Expected Delivery Date.');
      return;
    }

    if (isTransportRequired && !deliveryAddress.trim()) {
      toast.warning('Address Required', 'Please enter a delivery / transport address for this transport order.');
      return;
    }

    const isBlockedTuesdayDate = (dateStr: string) => {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
      const [y, m, d] = dateStr.split('-').map(Number);
      const isTue = new Date(y, m - 1, d).getDay() === 2;
      if (!isTue) return false;
      // If Tuesday is explicitly enabled in Overrides, allow it!
      return !allowedTuesdays.includes(dateStr);
    };

    if (isBlockedTuesdayDate(mfgDate) && (!isEditMode || mfgDate !== existingMfgDate)) {
      toast.warning('Tuesday Blocked', 'Manufacturing Date cannot fall on Tuesday (Factory Closed). To allow this date, enable it in Tuesday Overrides.');
      return;
    }
    if (isBlockedTuesdayDate(expDeliveryDate) && (!isEditMode || expDeliveryDate !== existingExpDeliveryDate)) {
      toast.warning('Tuesday Blocked', 'Expected Delivery Date cannot fall on Tuesday (Store Closed). To allow this date, enable it in Tuesday Overrides.');
      return;
    }

    // Guard: Non-admin editing an order requires OTP authorization
    if (isEditMode && !isAdmin && !isEditAuthorized) {
      const tokenInQuery = searchParams.get('auth');
      const tokenInSession = typeof window !== 'undefined' ? sessionStorage.getItem(`order_auth_${editId}`) : null;
      if (!tokenInQuery && !tokenInSession) {
        setAuthModalOpen(true);
        toast.warning(
          'Admin Authorization Required',
          'An administrator OTP code is required before saving changes to this order.'
        );
        return;
      } else {
        setIsEditAuthorized(true);
      }
    }

    try {
      setIsSubmitting(true);
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      // Generate Order Code e.g. #ORD-YYMMDD-XXX
      const randomThree = Math.floor(100 + Math.random() * 900);
      const orderCode = `#ORD-${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${randomThree}`;

      // Upload Box Image to ImageKit if present
      let finalBoxImageUrl = boxImageUrl;
      if (isCustomisation && boxImageFile) {
        try {
          const base64 = await compressImageTo60KB(boxImageFile);
          const fileName = `box_pkg_${Date.now()}_${boxImageFile.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
          finalBoxImageUrl = await uploadToImageKit(base64, fileName);
        } catch (imgErr) {
          console.warn('Failed box image upload to ImageKit on submit, using preview URL fallback:', imgErr);
        }
      }

      const creatorName = employeeProfile?.name || (user?.email ? user.email.split('@')[0] : 'Staff');
      const creatorId = employeeProfile?.id || employeeProfile?.empId || user?.uid || 'staff';
      const creatorRole = employeeProfile?.isSuperAdmin || (user?.email && !employeeProfile) ? 'SuperAdmin' : 'Employee';
      const savedNoOfBoxes = numericNoOfBoxes;
      const targetOrderDate = mfgDate || getTodayDateStr();

      const validSplits = splitPayments
        .filter((s) => (parseFloat(String(s.amount)) || 0) > 0)
        .map((s, idx) => ({
          id: s.id || `pay-${Date.now()}-${idx}`,
          mode: s.mode || 'UPI',
          amount: parseFloat(String(s.amount)) || 0,
          note: s.note || (isSplitPayment ? 'Split payment' : 'Advance payment'),
          paidAt: (s as any).paidAt || new Date().toISOString(),
        }));

      const finalPayments = isSplitPayment
        ? validSplits
        : (recv > 0
            ? [
                {
                  id: (existingPayments[0] && existingPayments.length === 1) ? existingPayments[0].id : `pay-${Date.now()}`,
                  mode: paymentMode,
                  amount: recv,
                  note: (existingPayments[0] && existingPayments.length === 1 && existingPayments[0].note) || (isEditMode ? 'Payment on Order' : 'Initial payment'),
                  paidAt: (existingPayments[0] && existingPayments.length === 1 && existingPayments[0].paidAt) || new Date().toISOString(),
                },
              ]
            : []);

      const finalPaymentMode = isSplitPayment && finalPayments.length > 1
        ? `Split (${finalPayments.map((p) => p.mode).join(', ')})`
        : (finalPayments[0]?.mode || paymentMode || 'UPI');

      if (editId) {
        // Update existing order
        await updateDoc(doc(db, 'orders', editId), sanitizeForFirestore({
          customerName: selectedCustomer.name,
          customerMobile: selectedCustomer.mobile,
          customerId: selectedCustomer.id,
          customerType: selectedCustomer.type,
          customerAddress: selectedCustomer.address || '',
          slot: orderSlot,
          orderTime: deliveryTime || existingOrderTime || timeStr,
          deliveryTime: deliveryTime || existingOrderTime || timeStr,
          orderDate: mfgDate || targetOrderDate,
          manufacturingDate: mfgDate,
          expectedDeliveryDate: expDeliveryDate,
          isCustomisation: isCustomisation,
          customisationDetails: isCustomisation
            ? {
                noOfBoxes: savedNoOfBoxes,
                packingBoxesCount: numericPackingBoxesCount,
                packingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
                packingBoxesTotal: customPackingBoxesTotal,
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
          isTransportRequired: isTransportRequired,
          transportCharges: transportChargesVal,
          deliveryAddress: isTransportRequired ? deliveryAddress : (selectedCustomer.address || ''),
          items: validItems.map((item) => {
            const isFest = Boolean(isFestivalBoxItem(item));
            return {
              lineId: item.lineId || `line-${Date.now()}`,
              itemId: item.itemId || '',
              itemCode: item.itemCode || '',
              itemName: item.itemName,
              category: item.category || 'General',
              unit: item.unit || 'KG',
              imageUrl: item.imageUrl || '',
              unitPrice: item.unitPrice || 0,
              quantity: item.quantity || 1,
              lineTotal: item.lineTotal || 0,
              hasPacket: Boolean(item.hasPacket),
              packetCharge: item.hasPacket ? (item.packetCharge || 5) : 0,
              manufacturingDescription: item.manufacturingDescription || '',
              packingDescription: item.packingDescription || '',
              needsManufacturing: isFest ? true : (item.needsManufacturing !== undefined ? item.needsManufacturing : true),
              mfgStatus: isFest ? (item.mfgStatus && item.mfgStatus !== 'Not Required' ? item.mfgStatus : 'Pending') : (item.mfgStatus || (item.needsManufacturing === false ? 'Not Required' : 'Pending')),
              pckStatus: item.pckStatus || 'Pending',
              isFestivalBox: isFest,
              festivalBoxName: item.festivalBoxName || '',
              festivalBoxDetails: item.festivalBoxDetails || null,
              selectedVariations: item.selectedVariations || [],
              variationLabel: item.variationLabel || '',
              isCustomised: Boolean(item.isCustomised),
              itemCustomisation: item.itemCustomisation || null,
            };
          }),
          totalItems: validItems.length,
          subTotal: taxCalculation.taxType === 'inclusive' ? taxCalculation.taxableAmount : subTotal,
          itemsTotal: subTotal,
          noOfBoxes: savedNoOfBoxes,
          packingBoxesCount: isCustomisation ? numericPackingBoxesCount : savedNoOfBoxes,
          globalPackingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
          boxChargesTotal: boxChargesTotal,
          customPackingBoxesTotal: customPackingBoxesTotal,
          stickerChargesTotal: stickerChargesTotal,
          shrinkChargesTotal: shrinkChargesTotal,
          packetChargesTotal: packetChargesTotal,
          itemCustomisationChargesTotal: itemCustomisationTotal,
          packingCharges: (isCustomisation ? orderCustomPackingBoxesTotal : pCharges) + itemPackingBoxesTotal,
          additionalCharges: addCharges,
          discountAmount: discountVal,
          taxableAmount: taxCalculation.taxableAmount,
          tax: taxCalculation.totalTax,
          cgstAmount: taxCalculation.cgstAmount,
          sgstAmount: taxCalculation.sgstAmount,
          cgstPercent: taxCalculation.cgstPercent,
          sgstPercent: taxCalculation.sgstPercent,
          totalGstPercent: taxCalculation.totalGstPercent,
          taxType: taxCalculation.taxType,
          totalAmount: grandTotal,
          receivedAmount: recv,
          paymentMode: finalPaymentMode,
          paymentStatus: paymentStatus,
          payments: finalPayments.length > 0 ? finalPayments : existingPayments,
          orderStatus: orderStatus,
          updatedBy: creatorName,
          updatedById: creatorId,
          updatedAt: serverTimestamp(),
        }));

        toast.success('Order Updated', `Order ${existingOrderCode || ''} updated successfully.`);
        router.push(`/orders/${editId}`);
        return;
      }

      const docRef = await addDoc(collection(db, 'orders'), sanitizeForFirestore({
        code: orderCode,
        customerName: selectedCustomer.name,
        customerMobile: selectedCustomer.mobile,
        customerId: selectedCustomer.id,
        customerType: selectedCustomer.type,
        customerAddress: selectedCustomer.address || '',
        slot: orderSlot,
        orderTime: deliveryTime || timeStr,
        deliveryTime: deliveryTime || timeStr,
        orderDate: targetOrderDate,
        manufacturingDate: mfgDate,
        expectedDeliveryDate: expDeliveryDate,
        isCustomisation: isCustomisation,
        customisationDetails: isCustomisation
          ? {
              noOfBoxes: savedNoOfBoxes,
              packingBoxesCount: numericPackingBoxesCount,
              packingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
              packingBoxesTotal: customPackingBoxesTotal,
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
        isTransportRequired: isTransportRequired,
        transportCharges: transportChargesVal,
        deliveryAddress: isTransportRequired ? deliveryAddress : (selectedCustomer.address || ''),
        items: validItems.map((item) => {
          const isFest = Boolean(isFestivalBoxItem(item));
          return {
            ...item,
            needsManufacturing: isFest ? true : (item.needsManufacturing !== undefined ? item.needsManufacturing : true),
            mfgStatus: isFest ? (item.mfgStatus && item.mfgStatus !== 'Not Required' ? item.mfgStatus : 'Pending') : (item.mfgStatus || (item.needsManufacturing === false ? 'Not Required' : 'Pending')),
            pckStatus: item.pckStatus || 'Pending',
            isFestivalBox: isFest,
          };
        }),
        totalItems: validItems.length,
        subTotal: taxCalculation.taxType === 'inclusive' ? taxCalculation.taxableAmount : subTotal,
        itemsTotal: subTotal,
        noOfBoxes: savedNoOfBoxes,
        packingBoxesCount: isCustomisation ? numericPackingBoxesCount : savedNoOfBoxes,
        globalPackingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
        boxChargesTotal: boxChargesTotal,
        customPackingBoxesTotal: customPackingBoxesTotal,
        stickerChargesTotal: stickerChargesTotal,
        shrinkChargesTotal: shrinkChargesTotal,
        packetChargesTotal: packetChargesTotal,
        itemCustomisationChargesTotal: itemCustomisationTotal,
        packingCharges: (isCustomisation ? orderCustomPackingBoxesTotal : pCharges) + itemPackingBoxesTotal,
        additionalCharges: addCharges,
        discountAmount: discountVal,
        taxableAmount: taxCalculation.taxableAmount,
        tax: taxCalculation.totalTax,
        cgstAmount: taxCalculation.cgstAmount,
        sgstAmount: taxCalculation.sgstAmount,
        cgstPercent: taxCalculation.cgstPercent,
        sgstPercent: taxCalculation.sgstPercent,
        totalGstPercent: taxCalculation.totalGstPercent,
        taxType: taxCalculation.taxType,
        totalAmount: grandTotal,
        receivedAmount: recv,
        paymentMode: finalPaymentMode,
        paymentStatus: paymentStatus,
        payments: finalPayments,
        orderStatus: orderStatus,
        createdBy: creatorName,
        createdById: creatorId,
        creatorRole: creatorRole,
        createdAt: serverTimestamp(),
      }));

      const createdOrderData = {
        id: docRef.id,
        code: orderCode,
        customerName: selectedCustomer.name,
        customerMobile: selectedCustomer.mobile,
        customerId: selectedCustomer.id,
        customerType: selectedCustomer.type,
        customerAddress: selectedCustomer.address || '',
        slot: orderSlot,
        orderTime: deliveryTime || timeStr,
        deliveryTime: deliveryTime || timeStr,
        orderDate: targetOrderDate,
        manufacturingDate: mfgDate,
        expectedDeliveryDate: expDeliveryDate,
        isCustomisation: isCustomisation,
        customisationDetails: isCustomisation
          ? {
              noOfBoxes: savedNoOfBoxes,
              packingBoxesCount: numericPackingBoxesCount,
              packingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
              packingBoxesTotal: customPackingBoxesTotal,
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
        isTransportRequired: isTransportRequired,
        transportCharges: transportChargesVal,
        deliveryAddress: isTransportRequired ? deliveryAddress : (selectedCustomer.address || ''),
        items: validItems,
        totalItems: validItems.length,
        subTotal: taxCalculation.taxType === 'inclusive' ? taxCalculation.taxableAmount : subTotal,
        itemsTotal: subTotal,
        noOfBoxes: savedNoOfBoxes,
        packingBoxesCount: isCustomisation ? numericPackingBoxesCount : savedNoOfBoxes,
        globalPackingBoxPrice: globalSettings.globalPackingBoxPrice || 0,
        boxChargesTotal: boxChargesTotal,
        customPackingBoxesTotal: customPackingBoxesTotal,
        stickerChargesTotal: stickerChargesTotal,
        shrinkChargesTotal: shrinkChargesTotal,
        packetChargesTotal: packetChargesTotal,
        itemCustomisationChargesTotal: itemCustomisationTotal,
        packingCharges: (isCustomisation ? orderCustomPackingBoxesTotal : pCharges) + itemPackingBoxesTotal,
        additionalCharges: addCharges,
        discountAmount: discountVal,
        taxableAmount: taxCalculation.taxableAmount,
        tax: taxCalculation.totalTax,
        cgstAmount: taxCalculation.cgstAmount,
        sgstAmount: taxCalculation.sgstAmount,
        cgstPercent: taxCalculation.cgstPercent,
        sgstPercent: taxCalculation.sgstPercent,
        totalGstPercent: taxCalculation.totalGstPercent,
        taxType: taxCalculation.taxType,
        totalAmount: grandTotal,
        receivedAmount: recv,
        advanceAmount: recv,
        balanceAmount: Math.max(0, grandTotal - recv),
        paymentMode: finalPaymentMode,
        paymentStatus: paymentStatus,
        payments: finalPayments,
        orderStatus: orderStatus,
        createdBy: creatorName,
      };

      toast.success('Order Created', `New order ${orderCode} recorded successfully.`);
      setCreatedOrderForPrint(createdOrderData);
      setWhatsAppSendResult(null);
    } catch (err: any) {
      console.error('Failed to save order:', err);
      toast.error('Order Save Failed', err?.message || 'Failed to save order to Firebase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseSuccessModal = () => {
    setCreatedOrderForPrint(null);
    setWhatsAppSendResult(null);
    router.push('/orders');
  };

  const handleSendWhatsAppInvoice = async () => {
    if (!createdOrderForPrint || !a4InvoiceRef.current) return;
    const phone = createdOrderForPrint.customerMobile || createdOrderForPrint.customerPhone;
    if (!phone) {
      toast.error('Mobile Number Missing', 'Customer mobile number is required to send WhatsApp invoice.');
      return;
    }

    setIsSendingWhatsApp(true);
    setWhatsAppSendResult(null);

    try {
      toast.info('Uploading & Sending', 'Capturing A4 invoice to ImageKit and sending WhatsApp template...');
      const result = await sendWhatsAppInvoiceFlow(createdOrderForPrint, a4InvoiceRef.current);
      setWhatsAppSendResult(result);

      if (result.success) {
        toast.success(
          'WhatsApp Sent!',
          `Invoice sent to ${createdOrderForPrint.customerName || 'customer'} (${phone})`
        );
      } else {
        toast.warning(
          'WhatsApp Cloud Notice',
          result.error || 'API notice. You can send directly via WhatsApp Web link below.'
        );
      }
    } catch (err: any) {
      console.error('Failed to send WhatsApp invoice:', err);
      toast.error('WhatsApp Error', err?.message || 'Failed to process WhatsApp invoice.');
      const directUrl = generateDirectWhatsAppLink(createdOrderForPrint, '');
      setWhatsAppSendResult({
        success: false,
        error: err?.message,
        directWhatsAppUrl: directUrl,
      });
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const handlePrintOrderReceipt = async (orderToPrint: any) => {
    if (!orderToPrint) return;
    const orderItems = (orderToPrint.items || []).map((it: any) => {
      const qty = parseFloat(it.quantity || it.qty || 1) || 1;
      let price = parseFloat(it.unitPrice || it.price || it.rate || it.itemPrice || 0) || 0;
      let total = parseFloat(it.lineTotal || it.amount || it.total || it.subTotal || it.itemTotal || 0) || 0;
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
        isFestivalBox: isFestivalBoxItem(it),
        festivalBoxDetails: it.festivalBoxDetails,
      };
    });

    if (isPrinterConnected && (printerType === 'USB' || printerType === 'Bluetooth')) {
      try {
        await printReceipt({
          storeName: businessSettings.businessName,
          storeTagline: businessSettings.tagline,
          storeAddress: formatStoreAddress(businessSettings),
          storePhone: formatStorePhone(businessSettings),
          storeEmail: businessSettings.email,
          storeGst: businessSettings.gstNumber,
          storeFssai: businessSettings.fssaiNumber,
          storeWebsite: businessSettings.website,
          billNo: orderToPrint.code || orderToPrint.id,
          customerName: orderToPrint.customerName,
          customerPhone: orderToPrint.customerMobile,
          customerEmail: orderToPrint.customerEmail || undefined,
          customerAddress: orderToPrint.customerAddress || orderToPrint.deliveryAddress || undefined,
          cashierName: orderToPrint.createdBy || undefined,
          dateStr: orderToPrint.orderDate,
          timeStr: orderToPrint.orderTime,
          slot: orderToPrint.slot,
          deliveryDate: orderToPrint.expectedDeliveryDate || orderToPrint.manufacturingDate,
          deliveryTime: orderToPrint.deliveryTime || undefined,
          deliveryAddress: orderToPrint.deliveryAddress || undefined,
          orderType: orderToPrint.isCustomisation ? 'Custom Box Order' : 'Standard Order',
          orderStatus: orderToPrint.orderStatus,
          paymentMode: orderToPrint.paymentMode,
          paymentStatus: orderToPrint.paymentStatus,
          items: orderItems,
          subtotal: orderToPrint.taxType === 'inclusive' ? (orderToPrint.taxableAmount ?? orderToPrint.subTotal ?? orderToPrint.totalAmount) : (orderToPrint.subTotal || orderToPrint.totalAmount),
          discount: orderToPrint.discountAmount || 0,
          tax: orderToPrint.tax !== undefined ? orderToPrint.tax : 0,
          taxableAmount: orderToPrint.taxableAmount,
          cgstAmount: orderToPrint.cgstAmount,
          sgstAmount: orderToPrint.sgstAmount,
          cgstPercent: orderToPrint.cgstPercent,
          sgstPercent: orderToPrint.sgstPercent,
          taxType: orderToPrint.taxType,
          boxCharges: orderToPrint.boxChargesTotal || 0,
          boxDetails: orderToPrint.isCustomisation && orderToPrint.customisationDetails?.noOfBoxes ? `${orderToPrint.customisationDetails.noOfBoxes}xRs.${orderToPrint.customisationDetails.boxPrice || 0}` : undefined,
          stickerCharges: orderToPrint.stickerChargesTotal || 0,
          shrinkCharges: orderToPrint.shrinkChargesTotal || 0,
          packetCharges: orderToPrint.packetChargesTotal || 0,
          packingCharges: orderToPrint.packingCharges || 0,
          additionalCharges: orderToPrint.additionalCharges || 0,
          transportCharges: orderToPrint.transportCharges || 0,
          grandTotal: orderToPrint.totalAmount,
          receivedAmount: orderToPrint.receivedAmount,
          advanceAmount: orderToPrint.advanceAmount !== undefined ? orderToPrint.advanceAmount : orderToPrint.receivedAmount,
          balanceAmount: orderToPrint.balanceAmount !== undefined ? orderToPrint.balanceAmount : Math.max(0, orderToPrint.totalAmount - (orderToPrint.receivedAmount || 0)),
          isCustomisation: orderToPrint.isCustomisation,
          customisationDetails: orderToPrint.isCustomisation && orderToPrint.customisationDetails
            ? {
                ...orderToPrint.customisationDetails,
                selectedSweets: (orderToPrint.items || []).map((it: any) => ({
                  itemName: it.itemName || it.name || 'Sweet',
                  count: it.count,
                  weight: parseFloat(it.quantity || it.qty || 1) || 1,
                  unit: it.unit || 'kg',
                  manufacturingDescription: (it.manufacturingDescription || it.mfgDesc || it.notes || it.note || '').trim(),
                  packingDescription: (it.packingDescription || it.pckDesc || '').trim(),
                })),
              }
            : (orderToPrint.customisationDetails as any),
          remarks: orderToPrint.remarks || orderToPrint.notes || undefined,
          footerNote: 'Thank you for choosing Pattabiram Sweets! Visit again!',
        });
        toast.success('Receipt Printed', `Sent to ${printerType} printer successfully.`);
      } catch (err: any) {
        console.error('Thermal print error:', err);
        toast.error('Print Error', err?.message || 'Failed to print receipt.');
        printWindow();
      }
    } else {
      printWindow();
    }
  };

  if (isLoadingOrder) {
    return (
      <div className="w-full min-h-screen bg-[#f6f6f7] font-sans flex flex-col items-center justify-center gap-3">
        <Loader2 size={36} className="animate-spin text-[#02626D]" />
        <p className="text-xs font-bold text-slate-700">Loading order details for editing...</p>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#f6f6f7] font-sans text-slate-800 pb-16">
      
      {/* ── TOP STICKY APP BAR ─────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200/90 shadow-2xs sticky top-0 z-30 px-3 sm:px-6 py-2.5">
        <div className="w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={isEditMode ? `/orders/${editId}` : '/orders'}
              className="w-8.5 h-8.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
              title={isEditMode ? 'Back to Order Details' : 'Back to Orders'}
            >
              <ArrowLeft size={18} />
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                  {isEditMode ? 'Edit Order' : 'Create Order'}
                </h1>
                {isEditMode && existingOrderCode && (
                  <span className="text-xs font-mono font-bold text-[#02626D] bg-[#02626D]/10 px-2 py-0.5 rounded-lg border border-teal-200/80">
                    {existingOrderCode}
                  </span>
                )}
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#02626D]/10 text-[#02626D] border border-teal-200/80 hidden sm:inline-block">
                  {orderSlot}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                {isEditMode
                  ? 'Modify order items, customisation, schedule and update records'
                  : 'Select customer, choose products, set customisation & checkout'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              href={isEditMode ? `/orders/${editId}` : '/orders'}
              className="h-8.5 px-3.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={handleCreateOrderSubmit}
              disabled={isSubmitting}
              className="h-8.5 px-4 rounded-xl bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>{isEditMode ? 'Updating...' : 'Creating...'}</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>{isEditMode ? 'Update Order' : 'Create Order'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT WORKSPACE (3-COLUMN LAYOUT) ───────────────────────── */}
      <div className="w-full px-2.5 sm:px-4 lg:px-6 pt-3 pb-8">
        <form noValidate onSubmit={handleCreateOrderSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4.5 items-start">
          
          {/* ── 1. LEFT COLUMN: SLOTS, DATES & TIMES, CUSTOMER, CAPACITY, PRODUCT CATALOG ── */}
          <div className="lg:col-span-8 xl:col-span-8 space-y-3.5">
            
            {/* Top Order Configuration Card: Slots, Dates, Customer, Slot Capacity */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-3.5">
              
              {/* 1.1 Four Slots at the Top */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wider">
                    <Clock size={14} className="text-[#02626D]" />
                    <span>Delivery Slot</span>
                  </label>
                  <span className="text-[10px] font-mono font-bold text-[#02626D] bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                    Selected: {orderSlot}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ALL_SLOTS.map((slot) => {
                    const isSelected = orderSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleSelectSlot(slot)}
                        className={`h-9.5 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-between cursor-pointer select-none ${
                          isSelected
                            ? 'bg-[#02626D] text-white shadow-xs ring-2 ring-[#02626D]/30'
                            : 'bg-[#f7f7f8] hover:bg-slate-100 text-slate-700 border border-slate-200/80'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <Clock size={12} className={isSelected ? 'text-white' : 'text-slate-400'} />
                          <span className="truncate text-[11px] sm:text-xs">{slot}</span>
                        </span>
                        {isSelected && <Check size={12} className="text-white shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1.2 Delivery Date, Delivery Time & Customer Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2.5 border-t border-slate-100 items-start">
                {/* Expected Delivery Date */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Delivery Date <span className="text-rose-500">*</span>
                  </label>
                  <CustomDatePicker
                    value={expDeliveryDate}
                    onChange={(val) => {
                      setExpDeliveryDate(val);
                      setMfgDate(val);
                    }}
                    placeholder="Select Date"
                    blockTuesdays={true}
                    allowedTuesdays={allowedTuesdays}
                    className="w-full"
                  />
                  {allowedTuesdays.includes(expDeliveryDate) ? (
                    <span className="text-[9.5px] text-emerald-600 font-bold mt-0.5 block flex items-center gap-1">
                      ✓ Special Tuesday Enabled
                    </span>
                  ) : (
                    <span className="text-[9.5px] text-slate-400 mt-0.5 block">Store closed on Tuesdays</span>
                  )}
                </div>

                {/* Specific Delivery Time (1-hr interval) */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Delivery Time <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                    className="w-full h-8.5 px-2.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D] shadow-2xs cursor-pointer"
                  >
                    {DELIVERY_TIME_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <span className="text-[9.5px] text-slate-400 mt-0.5 block">1-hr time slot</span>
                </div>

                {/* Customer Selection */}
                <div className="sm:col-span-6 space-y-1">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <UserCheck size={13} className="text-[#02626D]" />
                      <span>Customer Selection</span>
                      <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsAddCustomerModalOpen(true)}
                      className="text-[11px] font-bold text-[#02626D] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>New</span>
                    </button>
                  </div>

                  {selectedCustomer ? (
                    <div className="h-8.5 px-2.5 rounded-xl bg-teal-50/70 border border-teal-200/90 flex items-center justify-between gap-2 shadow-2xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-5 h-5 rounded-md bg-[#02626D] text-white font-black text-[10px] flex items-center justify-center shrink-0">
                          {selectedCustomer.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-extrabold text-xs text-slate-900 truncate max-w-[130px] sm:max-w-[170px]">{selectedCustomer.name}</span>
                          <span className="text-[8.5px] font-bold px-1.5 py-0.2 rounded bg-[#02626D] text-white uppercase shrink-0">
                            {selectedCustomer.type}
                          </span>
                          <span className="text-[10px] text-slate-500 truncate hidden md:inline">
                            {selectedCustomer.mobile || 'No mobile'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustomer(null);
                          setCustomerSearchTerm('');
                        }}
                        className="text-[10px] font-bold text-slate-500 hover:text-red-600 px-2 py-0.5 rounded-md border border-slate-300 hover:border-red-200 bg-white transition-colors cursor-pointer shrink-0 shadow-2xs"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="relative" ref={customerSearchRef}>
                      <div className="relative">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          id="customer-search-input"
                          type="text"
                          placeholder="Search customer name or mobile..."
                          value={customerSearchTerm}
                          onChange={(e) => {
                            setCustomerSearchTerm(e.target.value);
                            setIsCustomerDropdownOpen(true);
                          }}
                          onFocus={() => setIsCustomerDropdownOpen(true)}
                          className="w-full pl-8 pr-3 h-8.5 text-xs border border-slate-300 rounded-xl bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D] font-medium shadow-2xs"
                        />
                      </div>

                      {/* Customer Dropdown Results */}
                      {isCustomerDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-30 divide-y divide-slate-100 no-scrollbar">
                          {filteredCustomers.length === 0 ? (
                            <div className="p-3 text-center text-xs text-slate-400">
                              No customer found.{' '}
                              <button
                                type="button"
                                onClick={() => setIsAddCustomerModalOpen(true)}
                                className="text-[#02626D] font-bold underline ml-1"
                              >
                                Add New
                              </button>
                            </div>
                          ) : (
                            filteredCustomers.map((cust) => (
                              <div
                                key={cust.id}
                                onClick={() => {
                                  setSelectedCustomer(cust);
                                  setIsCustomerDropdownOpen(false);
                                }}
                                className="p-2.5 hover:bg-slate-50 flex items-center justify-between cursor-pointer transition-colors"
                              >
                                <div>
                                  <p className="text-xs font-bold text-slate-900">{cust.name}</p>
                                  <p className="text-[10px] text-slate-400">{cust.mobile} • {cust.code}</p>
                                </div>
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                  {cust.type}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <span className="text-[9.5px] text-slate-400 mt-0.5 block">Search name or mobile</span>
                </div>
              </div>

              {/* 1.4 Down Button: Display/Hide Slot Capacity */}
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSlotCapacityOpen((prev) => !prev)}
                  className={`w-full py-2 px-3 rounded-xl border flex items-center justify-between text-xs font-bold transition-all cursor-pointer select-none ${
                    isSlotCapacityOpen
                      ? 'bg-teal-50/70 border-teal-200 text-[#02626D]'
                      : 'bg-slate-50/80 hover:bg-slate-100/80 border-slate-200/90 text-slate-700 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                      isSlotCapacityOpen ? 'bg-[#02626D] text-white' : 'bg-[#02626D]/10 text-[#02626D]'
                    }`}>
                      <Layers size={13} />
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Slot Capacity ({orderSlot})</span>
                      {slotCategoryCapacities.length > 0 && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200">
                          {slotCategoryCapacities.length} {slotCategoryCapacities.length === 1 ? 'category' : 'categories'}
                        </span>
                      )}
                      {slotCategoryCapacities.some((c) => c.isExceeded) && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 animate-pulse">
                          Exceeded
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-slate-400">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {isSlotCapacityOpen ? 'Hide' : 'View'} Details
                    </span>
                    <ChevronDown
                      size={15}
                      className={`transition-transform duration-200 ${isSlotCapacityOpen ? 'rotate-180 text-[#02626D]' : 'text-slate-400'}`}
                    />
                  </div>
                </button>

                {/* Collapsible Slot Capacity Content */}
                {isSlotCapacityOpen && (
                  <div className="mt-2.5 p-3 bg-slate-50/60 rounded-xl border border-slate-200/90 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 border-b border-slate-200/80 pb-1.5">
                      <span className="flex items-center gap-1.5 text-[#02626D]">
                        <Layers size={13} />
                        <span>Active Category Capacity Limits</span>
                      </span>
                      <Link
                        href="/slot-categories"
                        target="_blank"
                        className="text-[10.5px] text-[#02626D] hover:underline font-bold"
                      >
                        Manage Limits
                      </Link>
                    </div>

                    {slotCategoryCapacities.length === 0 ? (
                      <p className="text-xs text-slate-400 py-1 italic">No slot category limits configured for this slot.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {slotCategoryCapacities.map((cap) => (
                          <div
                            key={cap.id}
                            className={`p-2.5 rounded-xl border text-[11px] ${
                              cap.isExceeded
                                ? 'border-rose-300 bg-rose-50/70 text-rose-900 shadow-2xs'
                                : 'border-slate-200 bg-white text-slate-800 shadow-2xs'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span className="truncate max-w-[120px]" style={{ color: cap.color }}>
                                {cap.name}
                              </span>
                              {cap.hasLimit ? (
                                <span className={cap.isExceeded ? 'text-rose-600 font-black' : 'text-slate-700 font-bold'}>
                                  {cap.remainingAfterCurrent < 0
                                    ? `${Math.abs(cap.remainingAfterCurrent)}KG Over!`
                                    : `${cap.remainingAfterCurrent}KG Left`}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px]">No Limit</span>
                              )}
                            </div>
                            {cap.hasLimit && (
                              <>
                                <div className="w-full bg-slate-200 rounded-full h-1.5 mt-1.5 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      cap.isExceeded
                                        ? 'bg-rose-500'
                                        : cap.percentUsed >= 80
                                        ? 'bg-amber-500'
                                        : 'bg-[#02626D]'
                                    }`}
                                    style={{ width: `${Math.min(100, cap.percentUsed)}%` }}
                                  />
                                </div>
                                <div className="flex justify-between text-[9.5px] text-slate-500 mt-1">
                                  <span>Used: {cap.totalProjected.toFixed(1)}KG</span>
                                  <span>Max: {cap.maxLimit}KG</span>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

            </div>

            {/* ── 1.45 FESTIVAL BOXES ACCORDION (Above Items Catalog) ── */}
            <div className="bg-white rounded-2xl border border-amber-200/90 shadow-2xs overflow-hidden transition-all">
              {/* Accordion Header */}
              <button
                type="button"
                onClick={() => setIsFestivalAccordionOpen(!isFestivalAccordionOpen)}
                className="w-full p-3.5 sm:p-4 bg-gradient-to-r from-amber-500/10 via-amber-50/50 to-white hover:from-amber-500/15 transition-all flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-white flex items-center justify-center shadow-xs shrink-0">
                    <Gift size={16} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <span>Festival Gift Boxes</span>
                        <span className="text-[10px] font-bold text-amber-900 bg-amber-100/80 px-2 py-0.5 rounded-full border border-amber-300">
                          Special Compartment Assortments
                        </span>
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-[#02626D] border border-teal-200">
                        {festivalBoxes.length} Box Templates
                      </span>
                      {orderItems.some((it) => isFestivalBoxItem(it)) && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs animate-pulse">
                          {orderItems.filter((it) => isFestivalBoxItem(it)).length} Selected in Order
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-slate-500 mt-0.5">
                      Click to choose a gift box, configure sweets in each compartment with multiple pieces, and auto-compute manufacturing weight
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-amber-800 hidden sm:inline-block">
                    {isFestivalAccordionOpen ? 'Hide Boxes' : 'Open Boxes'}
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-amber-100/70 text-amber-900 flex items-center justify-center">
                    {isFestivalAccordionOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </div>
              </button>

              {/* Accordion Body */}
              {isFestivalAccordionOpen && (
                <div className="p-3.5 sm:p-4 border-t border-amber-100 bg-[#fdfcf9]/80 space-y-4">
                  {(() => {
                    const configuredBoxes = orderItems.filter((it) => isFestivalBoxItem(it));
                    const hasConfiguredBoxes = configuredBoxes.length > 0;

                    return (
                      <>
                        {/* ── 1. SELECTED FESTIVAL BOXES IN THIS ORDER (DISPLAY ONLY SELECTED BOXES) ── */}
                        {hasConfiguredBoxes && (
                          <div className="space-y-4 pb-4 border-b border-amber-200/80">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                                  <Check size={13} strokeWidth={3} />
                                </div>
                                <div>
                                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                                    <span>Selected Festive Boxes in this Order</span>
                                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                      {configuredBoxes.length} Configured
                                    </span>
                                  </h4>
                                  <p className="text-[10.5px] text-slate-500">
                                    Below are the selected boxes with what sweet item is selected in which column and row. Click any compartment or &quot;Change Items&quot; to edit.
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4">
                              {configuredBoxes.map((boxItem) => {
                                const fbd = boxItem.festivalBoxDetails;
                                const rows = fbd?.rows || 2;
                                const cols = fbd?.cols || 3;
                                const totalSlots = rows * cols;
                                const compartments = fbd?.compartments || {};
                                const filledCount = Object.keys(compartments).length;

                                return (
                                  <div
                                    key={boxItem.lineId || boxItem.itemId}
                                    className="bg-white rounded-2xl p-4 border-2 border-amber-300 shadow-sm space-y-4 transition-all hover:border-amber-400"
                                  >
                                    {/* Top Bar: Title, Count, Line Total, Actions */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-amber-100">
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-sm font-black text-slate-900">
                                            {fbd?.boxName ? `🎁 ${fbd.boxName}` : boxItem.itemName}
                                          </span>
                                          <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                                            {fbd?.boxCode || boxItem.itemCode || 'FBX'}
                                          </span>
                                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-teal-50 text-[#02626D] border border-teal-200">
                                            {rows} Rows × {cols} Columns ({totalSlots} Slots)
                                          </span>
                                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-500 text-white shadow-2xs">
                                            {boxItem.quantity} {boxItem.quantity === 1 ? 'Box' : 'Boxes'} Ordered
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500">
                                          {filledCount} of {totalSlots} compartments filled • {fbd?.totalPiecesPerBox || 0} pcs/box • Total {fbd?.totalPiecesAllBoxes || ((fbd?.totalPiecesPerBox || 0) * boxItem.quantity)} pcs
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-2 shrink-0">
                                        <div className="text-right mr-1">
                                          <span className="text-[10px] text-slate-400 block font-medium">Line Total</span>
                                          <span className="text-sm font-black text-[#02626D]">
                                            ₹{boxItem.lineTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                          </span>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => handleEditFestivalBox(boxItem)}
                                          className="px-3 py-1.5 rounded-xl bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                                          title="Edit sweet items and pieces in this box"
                                        >
                                          <Pencil size={12} />
                                          <span>Change Items</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleSummaryRemoveItem(boxItem.itemId)}
                                          className="w-8 h-8 rounded-xl bg-red-50 hover:bg-red-500 text-red-600 hover:text-white flex items-center justify-center transition-all cursor-pointer shadow-2xs active:scale-95"
                                          title="Remove this box from order"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Visual Compartment Box Tray: In which column and row what item is selected */}
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                                        <span className="flex items-center gap-1.5 text-amber-900">
                                          <Grid3X3 size={13} className="text-amber-700" />
                                          <span>Box Compartments Tray (Columns &amp; Rows Grid)</span>
                                        </span>
                                        <span className="text-[10.5px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                          Click any compartment cell to change sweet
                                        </span>
                                      </div>

                                      {/* Outer Tray Box Container */}
                                      <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-br from-amber-800 via-amber-900 to-amber-950 border-2 border-amber-500 shadow-md">
                                        {/* Top Column Headers */}
                                        <div
                                          className="grid gap-2 mb-2"
                                          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                                        >
                                          {Array.from({ length: cols }).map((_, cIdx) => (
                                            <div
                                              key={cIdx}
                                              className="bg-amber-100/90 text-amber-950 font-black text-[10px] sm:text-[11px] py-1 px-1.5 rounded-lg text-center uppercase tracking-wider shadow-2xs border border-amber-300 truncate"
                                            >
                                              Column {cIdx + 1}
                                            </div>
                                          ))}
                                        </div>

                                        {/* Main Grid with Cells */}
                                        <div
                                          className="bg-[#faf6ee] rounded-xl p-2.5 shadow-inner"
                                          style={{
                                            display: 'grid',
                                            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                                            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                                            gap: '8px',
                                            minHeight: '140px',
                                          }}
                                        >
                                          {Array.from({ length: totalSlots }).map((_, slotIdx) => {
                                            const rIdx = Math.floor(slotIdx / cols);
                                            const cIdx = slotIdx % cols;
                                            const fill = compartments[slotIdx];

                                            return (
                                              <div
                                                key={slotIdx}
                                                onClick={() => handleEditFestivalBox(boxItem)}
                                                className={`rounded-xl p-2 flex flex-col justify-between text-center transition-all cursor-pointer group relative ${
                                                  fill
                                                    ? 'bg-white border-2 border-amber-400 shadow-2xs hover:border-[#02626D] hover:shadow-md'
                                                    : 'bg-white/60 border border-dashed border-amber-200/80 hover:bg-amber-50/80'
                                                }`}
                                                title={
                                                  fill
                                                    ? `${fill.itemName} (${fill.pieces} pcs) • Column ${cIdx + 1}, Row ${rIdx + 1} • Click to change`
                                                    : `Column ${cIdx + 1}, Row ${rIdx + 1} Empty • Click to configure`
                                                }
                                              >
                                                {/* Slot Coordinates Bar */}
                                                <div className="w-full flex items-center justify-between text-[8px] font-mono text-slate-400 pb-1 border-b border-amber-100/60">
                                                  <span className="font-extrabold text-amber-900 bg-amber-50 px-1 rounded border border-amber-200">
                                                    Col {cIdx + 1} • Row {rIdx + 1}
                                                  </span>
                                                  {fill && (
                                                    <span className="text-[#02626D] font-bold">
                                                      {fill.piecePrice ? `₹${fill.piecePrice}/pc` : `#${slotIdx + 1}`}
                                                    </span>
                                                  )}
                                                </div>

                                                {fill ? (
                                                  <div className="w-full flex flex-col items-center my-1">
                                                    <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-slate-100 shadow-2xs mb-1">
                                                      <img
                                                        src={fill.imageUrl || '/prd-img.jpeg'}
                                                        alt={fill.itemName}
                                                        className="w-full h-full object-cover"
                                                      />
                                                    </div>
                                                    <p
                                                      className="text-[11px] font-black text-slate-900 truncate w-full group-hover:text-[#02626D] transition-colors"
                                                      title={fill.itemName}
                                                    >
                                                      {fill.itemName}
                                                    </p>
                                                    <div className="flex items-center gap-1 mt-0.5 flex-wrap justify-center">
                                                      <span className="text-[9px] font-extrabold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200">
                                                        {fill.pieces} pc{fill.pieces > 1 ? 's' : ''}
                                                      </span>
                                                      {fill.piecesPerKg && (
                                                        <span className="text-[8.5px] font-mono text-slate-500">
                                                          {((fill.pieces / fill.piecesPerKg)).toFixed(3)} KG
                                                        </span>
                                                      )}
                                                    </div>
                                                  </div>
                                                ) : (
                                                  <div className="py-3 text-[9px] font-mono text-slate-400 flex flex-col items-center justify-center">
                                                    <span className="font-semibold text-slate-400">Empty</span>
                                                    <span className="text-[7.5px] text-amber-600 mt-0.5">+ Add Sweet</span>
                                                  </div>
                                                )}

                                                <div className="text-[8px] text-[#02626D] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                                                  Click to Change
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    </div>

                                    {/* ── COLUMN-BY-COLUMN SWEETS PLACEMENT BREAKDOWN ── */}
                                    <div className="space-y-2 pt-1">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-extrabold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                                          <Layers size={13} className="text-amber-700" />
                                          <span>Column-Wise Sweets Selection ({cols} Columns)</span>
                                        </span>
                                        <span className="text-[10px] text-slate-500">
                                          Direct breakdown of what item is selected in what column
                                        </span>
                                      </div>

                                      <div
                                        className="grid gap-2.5"
                                        style={{
                                          gridTemplateColumns: `repeat(auto-fit, minmax(180px, 1fr))`,
                                        }}
                                      >
                                        {Array.from({ length: cols }).map((_, cIdx) => {
                                          const colSlots = Array.from({ length: rows }).map((__, rIdx) => {
                                            const slotIdx = rIdx * cols + cIdx;
                                            return {
                                              rIdx,
                                              slotIdx,
                                              fill: compartments[slotIdx],
                                            };
                                          });

                                          return (
                                            <div
                                              key={cIdx}
                                              className="bg-amber-50/50 rounded-xl p-2.5 border border-amber-200/80 space-y-2"
                                            >
                                              <div className="flex items-center justify-between pb-1 border-b border-amber-200/60">
                                                <span className="text-[11px] font-black text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded border border-amber-300">
                                                  Column {cIdx + 1}
                                                </span>
                                                <span className="text-[10px] text-slate-500 font-medium">
                                                  {colSlots.filter((s) => s.fill).length}/{rows} slots filled
                                                </span>
                                              </div>

                                              <div className="space-y-1.5">
                                                {colSlots.map(({ rIdx, slotIdx, fill }) => (
                                                  <div
                                                    key={slotIdx}
                                                    onClick={() => handleEditFestivalBox(boxItem)}
                                                    className={`p-1.5 rounded-lg text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-all ${
                                                      fill
                                                        ? 'bg-white border border-amber-200 hover:border-[#02626D] shadow-2xs'
                                                        : 'bg-white/60 border border-dashed border-slate-200 text-slate-400 hover:bg-white'
                                                    }`}
                                                    title="Click to edit sweet for this slot"
                                                  >
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                      <span className="text-[9px] font-mono font-bold text-slate-400 bg-slate-100 px-1 py-0.2 rounded shrink-0">
                                                        Row {rIdx + 1}
                                                      </span>
                                                      {fill ? (
                                                        <span className="font-bold text-slate-900 truncate text-[11px]">
                                                          {fill.itemName}
                                                        </span>
                                                      ) : (
                                                        <span className="text-[10px] italic text-slate-400">Empty</span>
                                                      )}
                                                    </div>

                                                    {fill ? (
                                                      <div className="flex items-center gap-1 shrink-0">
                                                        <span className="text-[9.5px] font-bold text-amber-900 bg-amber-100 px-1 py-0.2 rounded">
                                                          {fill.pieces} pc{fill.pieces > 1 ? 's' : ''}
                                                        </span>
                                                        <Pencil size={10} className="text-[#02626D]" />
                                                      </div>
                                                    ) : (
                                                      <span className="text-[9px] text-[#02626D] font-bold">+ Add</span>
                                                    )}
                                                  </div>
                                                ))}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>

                                    {/* Assortment Breakdown & Add-ons Summary */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-xs">
                                      <div className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200/70 space-y-1">
                                        <span className="text-[10px] font-extrabold text-amber-900 uppercase tracking-wider block">
                                          Sweets Breakdown ({fbd?.itemsBreakdown?.length || 0} unique sweets)
                                        </span>
                                        <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                                          {(fbd?.itemsBreakdown || []).map((it: any, itIdx: number) => (
                                            <div
                                              key={itIdx}
                                              className="flex items-center justify-between text-[10.5px] bg-white px-2 py-0.5 rounded border border-amber-100"
                                            >
                                              <span className="font-semibold text-slate-800 truncate mr-2">
                                                {it.itemName}
                                              </span>
                                              <span className="font-mono font-bold text-amber-950 shrink-0">
                                                {it.totalPieces || (it.piecesPerBox * boxItem.quantity)} pcs • {it.weightKg} KG
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>

                                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                                        <div className="space-y-1">
                                          <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block">
                                            Packaging &amp; Manufacturing
                                          </span>
                                          <div className="flex flex-wrap gap-1.5">
                                            {fbd?.hasBoxPrice && (
                                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200">
                                                🎁 Box: ₹{fbd.boxPrice}/box
                                              </span>
                                            )}
                                            {fbd?.hasSticker && (
                                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200">
                                                🏷️ Sticker: ₹{fbd.stickerPrice}/box
                                              </span>
                                            )}
                                            {fbd?.hasShrink && (
                                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200">
                                                📦 Shrink: ₹{fbd.shrinkPrice}/box
                                              </span>
                                            )}
                                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-[#02626D] border border-teal-200">
                                              Total Mfg: {fbd?.totalWeightAllBoxesKg || (fbd?.weightPerBoxKg * boxItem.quantity) || 0} KG
                                            </span>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => handleEditFestivalBox(boxItem)}
                                          className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                                        >
                                          <Pencil size={11} />
                                          <span>Click to Change Sweets or Quantities</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* ── 2. AVAILABLE GIFT BOX TEMPLATES ── */}
                        {/* Only show templates if NO boxes are configured OR if user clicks "+ Add Another Box Template" */}
                        {(!hasConfiguredBoxes || showAddBoxTemplates) ? (
                          <div className="space-y-2.5 pt-1">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                                <Gift size={13} className="text-amber-600" />
                                <span>
                                  {hasConfiguredBoxes ? 'Add Another Gift Box Template' : 'Available Gift Box Templates'}
                                </span>
                              </h4>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-slate-400">
                                  Select a box template below to configure
                                </span>
                                {hasConfiguredBoxes && (
                                  <button
                                    type="button"
                                    onClick={() => setShowAddBoxTemplates(false)}
                                    className="text-xs font-bold text-amber-800 hover:underline cursor-pointer"
                                  >
                                    Hide Templates
                                  </button>
                                )}
                              </div>
                            </div>

                            {festivalBoxes.length === 0 ? (
                              <div className="py-6 text-center text-slate-400 bg-white rounded-xl border border-dashed border-amber-200 p-4">
                                <Gift size={24} className="mx-auto mb-1 text-amber-400" />
                                <p className="text-xs font-bold text-slate-700">No Festival Boxes Created Yet</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  Create box templates on the Festival Boxes page to configure rows and columns.
                                </p>
                                <Link
                                  href="/festival-boxes"
                                  className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#02626D] text-white text-xs font-bold hover:bg-[#014d56] transition-colors"
                                >
                                  <Plus size={13} />
                                  <span>Go to Festival Boxes Setup</span>
                                </Link>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                {festivalBoxes.map((box) => {
                                  const rows = box.rows || 3;
                                  const cols = box.cols || 3;
                                  const totalCells = rows * cols;

                                  return (
                                    <div
                                      key={box.id}
                                      onClick={() => handleOpenBoxConfigurator(box)}
                                      className="bg-white rounded-xl p-3 border border-amber-200 hover:border-amber-400 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-2.5 group"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div>
                                          <span className="text-[9.5px] font-mono font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                            {box.code}
                                          </span>
                                          <h4 className="text-xs font-bold text-slate-900 group-hover:text-[#02626D] transition-colors mt-1 line-clamp-1">
                                            {box.name}
                                          </h4>
                                        </div>
                                        <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200 shrink-0">
                                          {rows}×{cols} Grid
                                        </span>
                                      </div>

                                      {/* Mini Visual Grid Box */}
                                      <div className="w-full p-2 rounded-lg bg-gradient-to-br from-amber-700 to-amber-900 shadow-2xs border border-amber-500/60">
                                        <div
                                          className="bg-[#fffdf9] rounded-md p-1 shadow-inner"
                                          style={{
                                            display: 'grid',
                                            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                                            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                                            gap: '3px',
                                            aspectRatio: `${cols} / ${rows}`,
                                            maxHeight: '80px',
                                          }}
                                        >
                                          {Array.from({ length: totalCells }).map((_, cIdx) => (
                                            <div
                                              key={cIdx}
                                              className="rounded bg-amber-100/70 border border-amber-200/80 flex items-center justify-center text-[7px] font-mono font-bold text-amber-900"
                                            >
                                              {cIdx + 1}
                                            </div>
                                          ))}
                                        </div>
                                      </div>

                                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100">
                                        <span className="text-slate-500 font-medium">
                                          {totalCells} Slots • Sum of Pieces
                                        </span>
                                        <span className="font-bold text-[#02626D] flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                                          <span>Configure</span>
                                          <span>→</span>
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ) : (
                          /* If boxes are configured and showAddBoxTemplates is false: render clean add button */
                          <div className="pt-1 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setShowAddBoxTemplates(true)}
                              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 transition-all cursor-pointer shadow-2xs active:scale-95"
                            >
                              <Plus size={14} className="text-amber-600" />
                              <Gift size={14} className="text-amber-600" />
                              <span>Add Another Box Template to Order</span>
                            </button>
                            <span className="text-[11px] text-slate-500">
                              {configuredBoxes.length} festival box{configuredBoxes.length > 1 ? 'es' : ''} configured in this order
                            </span>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* 1.5 Products List (Below Slot Capacity) */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-3">
              {/* Catalog Header with Search & Count */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#02626D]/10 text-[#02626D] flex items-center justify-center shrink-0">
                    <ShoppingBag size={15} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider">
                        Products Catalog
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#02626D]/10 text-[#02626D]">
                        {filteredProductTiles.length} items
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-400">Click Add to select item for this order</p>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative w-full sm:w-64 flex-shrink-0">
                  <input
                    type="text"
                    placeholder="Search sweet name or code..."
                    value={productGridSearch}
                    onChange={(e) => setProductGridSearch(e.target.value)}
                    className="w-full pl-8 pr-7 h-8.5 text-xs border border-slate-300 rounded-xl bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D] font-medium"
                  />
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  {productGridSearch && (
                    <button
                      type="button"
                      onClick={() => setProductGridSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Category Pills & Favourites Toggle */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
                <button
                  type="button"
                  onClick={() => setProductGridOnlyFavorites(!productGridOnlyFavorites)}
                  className={`h-7 px-2.5 rounded-xl font-bold flex items-center gap-1 flex-shrink-0 transition-all cursor-pointer text-[11px] ${
                    productGridOnlyFavorites
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'bg-amber-50 text-amber-900 border border-amber-200/80 hover:bg-amber-100'
                  }`}
                >
                  <Star size={11} className={productGridOnlyFavorites ? 'fill-white text-white' : 'fill-amber-400 text-amber-500'} />
                  <span>Favourites ({itemsMaster.filter((i) => i.isFavorite).length})</span>
                </button>

                {productCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProductGridCategory(cat)}
                    className={`h-7 px-2.5 rounded-xl font-bold flex-shrink-0 transition-all cursor-pointer text-[11px] ${
                      productGridCategory === cat
                        ? 'bg-[#02626D] text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Products Tiles Grid */}
              <div className="pt-1">
                {filteredProductTiles.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    <ShoppingBag size={28} className="mx-auto text-slate-300 mb-1.5" />
                    <p className="font-bold text-xs sm:text-sm text-slate-600">No products match your filter</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Try clearing your search or category filter</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
                      {paginatedProductTiles.map((prod) => {
                        const addedLines = orderItems.filter((it) => it.itemId === prod.id);
                        const addedItem = addedLines[0];

                        return (
                          <ProductCatalogTile
                            key={prod.id}
                            prod={prod}
                            addedItem={addedItem}
                            addedLines={addedLines}
                            isCustomisation={isCustomisation}
                            numericNoOfBoxes={numericNoOfBoxes}
                            packetCostPerBox={packetCostPerBox}
                            onOpenQtyModal={handleOpenQtyModal}
                            onRemoveItem={handleSummaryRemoveItem}
                            onTogglePacket={handleToggleItemPacket}
                          />
                        );
                      })}
                    </div>

                    {/* Show More / Pagination Controls */}
                    {filteredProductTiles.length > 24 && (
                      <div className="pt-3 pb-1 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-xs text-slate-500 font-medium">
                          Showing <strong className="text-slate-900">{Math.min(visibleProductCount, filteredProductTiles.length)}</strong> of <strong className="text-slate-900">{filteredProductTiles.length}</strong> products
                        </p>

                        <div className="flex items-center gap-2">
                          {visibleProductCount < filteredProductTiles.length && (
                            <button
                              type="button"
                              onClick={() => setVisibleProductCount((prev) => prev + 24)}
                              className="px-3.5 py-1.5 rounded-xl bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
                            >
                              Show More (+24)
                            </button>
                          )}

                          {visibleProductCount < filteredProductTiles.length ? (
                            <button
                              type="button"
                              onClick={() => setVisibleProductCount(filteredProductTiles.length)}
                              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                            >
                              Show All ({filteredProductTiles.length})
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setVisibleProductCount(24)}
                              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                            >
                              Show Less (First 24)
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* ── 2. RIGHT COLUMN: SELECTED ITEMS, CUSTOMISATION, TRANSPORT, TOTAL COUNT ── */}
          <div className="lg:col-span-4 xl:col-span-4 space-y-3.5">

            {/* Selected Items (Cart) */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded-lg bg-[#02626D]/10 text-[#02626D] flex items-center justify-center shrink-0">
                    <ShoppingBag size={13} />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Selected Items ({orderItems.length})
                  </h3>
                </div>
                {orderItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOrderItems([])}
                    className="text-[10px] font-bold text-red-500 hover:text-red-700 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {orderItems.length === 0 ? (
                <div className="py-5 text-center text-slate-400 bg-[#f7f7f8] rounded-xl border border-dashed border-slate-200">
                  <ShoppingBag size={20} className="mx-auto mb-1 text-slate-300" />
                  <p className="text-[11px] font-medium">No products added yet</p>
                  <p className="text-[10px] text-slate-400">Tap Add on products catalog to select</p>
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-2 pr-0.5 no-scrollbar divide-y divide-slate-100">
                  {orderItems.map((item) => {
                    const lineKey = item.lineId || item.itemId;
                    const matchedProd = itemsMaster.find((p) => p.id === item.itemId);
                    return (
                    <div key={lineKey} className="pt-2 first:pt-0 space-y-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 truncate" title={item.itemName}>
                              {item.itemName}
                            </span>
                            {item.variationLabel && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {item.variationLabel}
                              </span>
                            )}
                            {isFestivalBoxItem(item) && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditFestivalBox(item)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs transition-all cursor-pointer active:scale-95"
                                  title="Change sweets and quantities in this box"
                                >
                                  <Pencil size={9.5} />
                                  <span>Change Items</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setViewingBoxPreviewItem(item)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition-colors cursor-pointer"
                                  title="Click to view sweet box compartment layout"
                                >
                                  <Eye size={10} />
                                  <span>View Layout</span>
                                </button>
                              </div>
                            )}
                            {/* Packet toggle beside item name */}
                            <button
                              type="button"
                              onClick={() => handleToggleItemPacket(lineKey)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition-all cursor-pointer shrink-0 ${
                                item.hasPacket
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                              }`}
                              title={item.hasPacket ? 'Packet packing enabled. Click to disable.' : 'Click to enable packet packing'}
                            >
                              <div
                                className={`w-3 h-3 rounded-xs flex items-center justify-center border transition-colors ${
                                  item.hasPacket ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                                }`}
                              >
                                {item.hasPacket && <Check size={8} strokeWidth={3} />}
                              </div>
                              <span>
                                Packet{isCustomisation && numericNoOfBoxes > 0 && packetCostPerBox > 0 ? ` (+₹${numericNoOfBoxes * packetCostPerBox})` : ''}
                              </span>
                              <span
                                className={`text-[8px] px-1 py-0.2 rounded font-extrabold ${
                                  item.hasPacket ? 'bg-emerald-200/80 text-emerald-900' : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                {item.hasPacket ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            ₹{item.unitPrice} / {item.unit}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {matchedProd && (
                            <button
                              type="button"
                              onClick={() => handleOpenQtyModal(matchedProd, true, lineKey)}
                              className="text-slate-400 hover:text-[#02626D] p-0.5 rounded transition-colors cursor-pointer"
                              title="Edit quantity / variation"
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSummaryRemoveItem(lineKey)}
                            className="text-slate-400 hover:text-red-500 p-0.5 rounded transition-colors cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Quantity Stepper + Line Total */}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs">
                          <button
                            type="button"
                            onClick={() => handleSummaryQuantityChange(lineKey, (item.quantity || 1) - (item.unit?.toUpperCase() === 'KG' ? 0.5 : 1))}
                            className="w-6 h-6 flex items-center justify-center text-slate-500 hover:bg-slate-100 active:bg-slate-200 transition-colors cursor-pointer"
                            title="Decrease quantity"
                          >
                            <Minus size={11} />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.quantity === 0 ? '' : item.quantity}
                            onChange={(e) => handleSummaryQuantityChange(lineKey, parseFloat(e.target.value) || 0)}
                            className="w-12 h-6 text-center text-xs font-bold text-slate-900 bg-transparent border-x border-slate-200 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSummaryQuantityChange(lineKey, (item.quantity || 0) + (item.unit?.toUpperCase() === 'KG' ? 0.5 : 1))}
                            className="w-6 h-6 flex items-center justify-center text-[#02626D] hover:bg-teal-50 active:bg-teal-100 transition-colors cursor-pointer"
                            title="Increase quantity"
                          >
                            <Plus size={11} />
                          </button>
                        </div>

                        <span className="text-xs font-black text-slate-900">
                          ₹ {item.lineTotal.toFixed(2)}
                        </span>
                      </div>

                      {/* Per-Product Customisation Badge & Summary in Cart */}
                      {item.isCustomised && item.itemCustomisation && (
                        <div className="p-2 rounded-lg bg-purple-50/80 border border-purple-200/80 text-[10px] text-purple-900 space-y-0.5">
                          <div className="flex items-center justify-between font-bold">
                            <span>✨ Product Customisation</span>
                            <span>+₹{item.itemCustomisation.totalCustomisationCost.toFixed(2)}</span>
                          </div>
                          <p className="text-[9.5px] text-purple-700 leading-tight">
                            {item.itemCustomisation.noOfBoxes > 0
                              ? `${item.itemCustomisation.noOfBoxes}× ${item.itemCustomisation.boxType}`
                              : 'Custom Packaging'}
                            {item.itemCustomisation.packingBoxesCount > 0 ? ` • ${item.itemCustomisation.packingBoxesCount} Packing Boxes` : ''}
                            {item.itemCustomisation.shrinkType && item.itemCustomisation.shrinkType !== 'None' ? ` • ${item.itemCustomisation.shrinkType}` : ''}
                            {item.itemCustomisation.stickerType && item.itemCustomisation.stickerType !== 'None' ? ` • ${item.itemCustomisation.stickerType}` : ''}
                            {item.itemCustomisation.hasPacket ? ' • Packet' : ''}
                          </p>
                          {item.itemCustomisation.customisationNote && (
                            <p className="text-[9.5px] italic text-purple-800">
                              Note: {item.itemCustomisation.customisationNote}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Manufacturing & Packing Notes Inline Inputs */}
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Mfg note..."
                            value={item.manufacturingDescription || ''}
                            onChange={(e) => handleItemNoteChange(lineKey, 'mfg', e.target.value)}
                            className="w-full h-6 px-1.5 text-[10px] text-slate-700 bg-slate-50/80 border border-slate-200 rounded-md focus:bg-white focus:border-[#02626D] focus:outline-none transition-all placeholder:text-slate-400"
                            title="Manufacturing Note (Kitchen instructions)"
                          />
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Packing note..."
                            value={item.packingDescription || ''}
                            onChange={(e) => handleItemNoteChange(lineKey, 'pck', e.target.value)}
                            className="w-full h-6 px-1.5 text-[10px] text-slate-700 bg-slate-50/80 border border-slate-200 rounded-md focus:bg-white focus:border-[#02626D] focus:outline-none transition-all placeholder:text-slate-400"
                            title="Packing Note (Packaging instructions)"
                          />
                        </div>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>

            {/* 3.3 Packaging & Customisation */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <PackageCheck size={13} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Customisation
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      {isCustomisation ? 'Custom sweet boxes & branding' : 'Standard packaging with global rates'}
                    </p>
                  </div>
                </div>

                {/* Mode Switch */}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <span className={`text-[11px] font-bold transition-colors ${
                    isCustomisation ? 'text-[#02626D]' : 'text-slate-500'
                  }`}>
                    {isCustomisation ? 'Custom' : 'Standard'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isCustomisation}
                    onClick={() => setIsCustomisation(!isCustomisation)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out cursor-pointer ${
                      isCustomisation ? 'bg-[#02626D]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                        isCustomisation ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>
              </div>

              {/* STANDARD MODE */}
              {!isCustomisation && (
                <div className="space-y-2.5 animate-in fade-in duration-150 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800">Box Rate</span>
                        <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-md bg-[#02626D]/10 text-[#02626D] border border-teal-200">
                          ₹{globalSettings.globalPackingBoxPrice} / box
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500">Default global box rate</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="text-xs font-bold text-slate-700 whitespace-nowrap">Boxes:</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={noOfBoxes}
                        onChange={(e) => setNoOfBoxes(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="w-16 h-7.5 px-2 border border-slate-300 rounded-lg text-xs font-bold text-[#02626D] bg-white focus:outline-none focus:border-[#02626D] text-center"
                      />
                    </div>
                  </div>

                  {numericNoOfBoxes > 0 && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-teal-50/50 border border-teal-200/60 text-xs">
                      <span className="font-semibold text-teal-900">
                        Packing ({numericNoOfBoxes} × ₹{globalSettings.globalPackingBoxPrice}):
                      </span>
                      <span className="font-extrabold text-[#02626D]">
                        ₹ {pCharges.toFixed(2)}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Additional Charges (₹, Optional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(e.target.value)}
                      className="w-full h-8 px-2.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                    />
                  </div>
                </div>
              )}

              {/* CUSTOMISED MODE */}
              {isCustomisation && (
                <div className="space-y-2.5 animate-in fade-in duration-150 text-xs">
                  {/* Custom Box Model & Count */}
                  <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/90 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-amber-950">Custom Box Model</span>
                        <p className="text-[10px] text-amber-800 font-medium">Rate: ₹{selectedBoxPrice}/box</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <label className="text-xs font-bold text-amber-950 whitespace-nowrap">Boxes:</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0"
                          value={noOfBoxes}
                          onChange={(e) => setNoOfBoxes(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-16 h-7.5 px-2 border border-amber-300 rounded-lg text-xs font-bold text-amber-950 bg-white focus:outline-none focus:border-amber-600 text-center"
                        />
                      </div>
                    </div>

                    <select
                      value={boxType}
                      onChange={(e) => setBoxType(e.target.value)}
                      className="w-full h-8 px-2 border border-amber-300 rounded-xl text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-amber-600"
                    >
                      {activeBoxes.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name} (₹{b.price}/box)
                        </option>
                      ))}
                    </select>

                    {numericNoOfBoxes > 0 && (
                      <div className="flex items-center justify-between text-[11px] font-bold text-amber-950 pt-1 border-t border-amber-200/60">
                        <span>Custom Box Charges:</span>
                        <span>₹ {boxChargesTotal.toFixed(2)}</span>
                      </div>
                    )}
                  </div>

                  {/* ── NEW: PACKING BOXES COUNT OPTION ── */}
                  <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Packing Boxes Count
                      </label>
                      <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-teal-50 text-[#02626D] border border-teal-200">
                        ₹{globalSettings.globalPackingBoxPrice} / box
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={packingBoxesCount}
                        onChange={(e) => setPackingBoxesCount(e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="w-full h-8 px-2.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 bg-white focus:outline-none focus:border-[#02626D]"
                      />
                      {numericPackingBoxesCount > 0 && (
                        <div className="text-right shrink-0">
                          <span className="text-[9.5px] text-slate-400 block font-medium">Charges</span>
                          <span className="text-xs font-black text-[#02626D]">
                            ₹ {customPackingBoxesTotal.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Multiplied with Global Packing Box Price from Utilities ({numericPackingBoxesCount} × ₹{globalSettings.globalPackingBoxPrice}).
                    </p>
                  </div>

                  {/* Shrink Wrap & Branding Sticker */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Shrink Wrap</label>
                      <select
                        value={shrinkType}
                        onChange={(e) => setShrinkType(e.target.value)}
                        className="w-full h-8 px-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                      >
                        <option value="None">None (₹0)</option>
                        {activeShrinks.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name} (+₹{s.price})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Branding Sticker</label>
                      <select
                        value={stickerType}
                        onChange={(e) => setStickerType(e.target.value)}
                        className="w-full h-8 px-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                      >
                        <option value="None">None (₹0)</option>
                        {activeStickers.map((st) => (
                          <option key={st.id} value={st.name}>
                            {st.name} (+₹{st.price})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Box Reference Image */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Box Image (Optional)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {boxImageUrl ? (
                          <Image src={boxImageUrl} alt="Box Preview" fill className="object-contain p-0.5" />
                        ) : (
                          <Upload size={14} className="text-slate-400" />
                        )}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBoxImageUpload}
                        className="block w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-[10px] file:font-semibold file:bg-teal-50 file:text-[#02626D] hover:file:bg-teal-100 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Additional Charges */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Additional Charges (₹, Optional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(e.target.value)}
                      className="w-full h-8 px-2.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3.4 Transport */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Truck size={13} />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Transport
                  </h3>
                </div>

                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isTransportRequired}
                    onChange={(e) => setIsTransportRequired(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#02626D] focus:ring-[#02626D] cursor-pointer"
                  />
                  <span>Required</span>
                </label>
              </div>

              {isTransportRequired ? (
                <div className="space-y-2 pt-1 animate-in fade-in duration-150 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Transport Charges (₹) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0.00"
                        value={transportCharges}
                        onChange={(e) => setTransportCharges(e.target.value)}
                        className="w-full h-8 pl-7 pr-3 border border-slate-300 rounded-xl text-xs font-bold text-[#02626D] bg-white focus:outline-none focus:border-[#02626D]"
                      />
                      <IndianRupee size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center justify-between">
                      <span>Delivery Address <span className="text-rose-500">*</span></span>
                      {selectedCustomer?.address && deliveryAddress !== selectedCustomer.address && (
                        <button
                          type="button"
                          onClick={() => setDeliveryAddress(selectedCustomer.address || '')}
                          className="text-[10px] font-semibold text-[#02626D] hover:underline cursor-pointer"
                        >
                          Use Customer Address
                        </button>
                      )}
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Destination delivery address..."
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      className="w-full p-2 text-xs font-medium border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">Pickup order (no transport freight applied).</p>
              )}
            </div>

            {/* 3.5 Total Count & Billing Summary */}
            <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="border-b border-slate-100 pb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Total Count &amp; Bill
                </h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {orderItems.length} {orderItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              {/* Pricing Breakdown */}
              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between py-0.5">
                  <span className="text-slate-500">
                    {taxCalculation.taxType === 'inclusive' ? 'Subtotal (Base Price):' : 'Items Subtotal:'}
                  </span>
                  <span className="font-bold text-slate-900">
                    ₹ {taxCalculation.taxType === 'inclusive' ? taxCalculation.taxableAmount.toFixed(2) : subTotal.toFixed(2)}
                  </span>
                </div>

                {isCustomisation ? (
                  <>
                    {boxChargesTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-amber-900">
                        <span>Custom Boxes Charges:</span>
                        <span className="font-bold">+ ₹ {boxChargesTotal.toFixed(2)}</span>
                      </div>
                    )}

                    {customPackingBoxesTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-teal-800">
                        <span>Packing Boxes Charges:</span>
                        <span className="font-bold">+ ₹ {customPackingBoxesTotal.toFixed(2)}</span>
                      </div>
                    )}

                    {stickerChargesTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-amber-900">
                        <span>Sticker Charges:</span>
                        <span className="font-bold">+ ₹ {stickerChargesTotal.toFixed(2)}</span>
                      </div>
                    )}

                    {shrinkChargesTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-amber-900">
                        <span>Shrink Wrap Charges:</span>
                        <span className="font-bold">+ ₹ {shrinkChargesTotal.toFixed(2)}</span>
                      </div>
                    )}

                    {packetChargesTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-amber-900">
                        <span>Packet Charges:</span>
                        <span className="font-bold">+ ₹ {packetChargesTotal.toFixed(2)}</span>
                      </div>
                    )}

                    {addCharges > 0 && (
                      <div className="flex justify-between py-0.5 text-amber-900">
                        <span>Additional Charges:</span>
                        <span className="font-bold">+ ₹ {addCharges.toFixed(2)}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {pCharges > 0 && (
                      <div className="flex justify-between py-0.5 text-slate-600">
                        <span>Packing Charges ({numericNoOfBoxes} × ₹{globalSettings.globalPackingBoxPrice}):</span>
                        <span className="font-bold">+ ₹ {pCharges.toFixed(2)}</span>
                      </div>
                    )}
                    {itemCustomisationTotal > 0 && (
                      <div className="flex justify-between py-0.5 text-purple-800">
                        <span>Per-Product Customisation:</span>
                        <span className="font-bold">+ ₹ {itemCustomisationTotal.toFixed(2)}</span>
                      </div>
                    )}
                    {addCharges > 0 && (
                      <div className="flex justify-between py-0.5 text-slate-600">
                        <span>Additional Charges:</span>
                        <span className="font-bold">+ ₹ {addCharges.toFixed(2)}</span>
                      </div>
                    )}
                  </>
                )}

                {/* Transport Charges */}
                {isTransportRequired && transportChargesVal > 0 && (
                  <div className="flex justify-between py-0.5 text-emerald-800">
                    <span>Transport Charges:</span>
                    <span className="font-bold">+ ₹ {transportChargesVal.toFixed(2)}</span>
                  </div>
                )}

                {/* Discount */}
                <div className="pt-1.5 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600 whitespace-nowrap">Discount (₹):</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="w-28 h-7 px-2 text-xs border border-slate-300 rounded-lg bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D] font-bold text-slate-800 text-right"
                    />
                  </div>
                </div>

                {/* Tax Breakdown */}
                {taxCalculation.totalGstPercent > 0 && (
                  <div className="pt-1.5 border-t border-slate-100 space-y-1">
                    <div className="flex justify-between py-0.5 text-slate-600 text-xs">
                      <span>CGST ({taxCalculation.cgstPercent}%):</span>
                      <span className="font-bold text-slate-800">
                        {taxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹ {taxCalculation.cgstAmount.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 text-slate-600 text-xs">
                      <span>SGST ({taxCalculation.sgstPercent}%):</span>
                      <span className="font-bold text-slate-800">
                        {taxCalculation.taxType === 'exclusive' ? '+ ' : ''}₹ {taxCalculation.sgstAmount.toFixed(2)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Grand Total */}
                <div className="pt-2.5 border-t-2 border-slate-200 flex justify-between items-baseline">
                  <span className="text-sm font-extrabold text-slate-900">Grand Total:</span>
                  <span className="text-xl font-black text-[#02626D]">
                    ₹ {grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Payment Section (Single or Split) */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Payment Mode</label>
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitPayment(false);
                        if (splitPayments.length > 0 && splitPayments[0].amount) {
                          setReceivedAmount(String(splitTotalReceived || splitPayments[0].amount));
                        }
                      }}
                      className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                        !isSplitPayment
                          ? 'bg-[#02626D] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Single
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitPayment(true);
                        if (splitPayments.length === 0 || (splitPayments.length === 1 && !splitPayments[0].amount && receivedAmount)) {
                          setSplitPayments([
                            {
                              id: 'split-1',
                              mode: paymentMode,
                              amount: receivedAmount || '',
                              note: '',
                            },
                          ]);
                        }
                      }}
                      className={`px-2 py-0.5 rounded transition-all cursor-pointer flex items-center gap-1 ${
                        isSplitPayment
                          ? 'bg-[#02626D] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Split</span>
                    </button>
                  </div>
                </div>

                {!isSplitPayment ? (
                  /* Single Payment Mode */
                  <div className="space-y-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80 text-xs">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">Received (₹)</label>
                        <div className="flex items-center gap-1 text-[9.5px]">
                          <button
                            type="button"
                            onClick={() => setReceivedAmount(grandTotal > 0 ? String(grandTotal) : '')}
                            className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold hover:bg-emerald-200 cursor-pointer"
                          >
                            Full
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceivedAmount(grandTotal > 0 ? String(Math.round(grandTotal / 2)) : '')}
                            className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold hover:bg-sky-200 cursor-pointer"
                          >
                            Half
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceivedAmount('')}
                            className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0.00"
                        value={receivedAmount}
                        onChange={(e) => setReceivedAmount(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs font-black text-slate-900 border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-600 mb-1">Method</label>
                      <div className="grid grid-cols-3 gap-1">
                        {['UPI', 'Cash', 'Card', 'Credit', 'Bank Transfer', 'Cheque'].map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setPaymentMode(mode)}
                            className={`h-6.5 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer truncate px-1 ${
                              paymentMode === mode
                                ? 'bg-[#02626D] text-white shadow-2xs'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Split Payment Mode */
                  <div className="space-y-2 bg-[#f0f9fa] p-2.5 rounded-xl border border-[#b2e3e8] text-xs">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#02626D]">
                      <span>Splits</span>
                      <span>Total: ₹ {splitTotalReceived.toFixed(2)}</span>
                    </div>

                    <div className="space-y-1.5">
                      {splitPayments.map((split, index) => {
                        const currentSplitsTotalExceptThis = splitPayments.reduce(
                          (sum, s, i) => (i === index ? sum : sum + (parseFloat(String(s.amount)) || 0)),
                          0
                        );
                        const remainingToFill = Math.max(0, grandTotal - currentSplitsTotalExceptThis);

                        return (
                          <div
                            key={split.id || index}
                            className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs space-y-1"
                          >
                            <div className="flex items-center gap-1.5">
                              <select
                                value={split.mode}
                                onChange={(e) => {
                                  const newMode = e.target.value;
                                  setSplitPayments((prev) =>
                                    prev.map((s, i) => (i === index ? { ...s, mode: newMode } : s))
                                  );
                                }}
                                className="h-7 px-1.5 text-[10.5px] font-bold text-slate-800 border border-slate-300 rounded-lg bg-slate-50 focus:outline-none focus:border-[#02626D]"
                              >
                                <option value="UPI">UPI</option>
                                <option value="Cash">Cash</option>
                                <option value="Card">Card</option>
                                <option value="Bank Transfer">Bank Transfer</option>
                                <option value="Cheque">Cheque</option>
                                <option value="Credit">Credit</option>
                              </select>

                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="0.00"
                                value={split.amount}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSplitPayments((prev) =>
                                    prev.map((s, i) => (i === index ? { ...s, amount: val } : s))
                                  );
                                }}
                                className="flex-1 h-7 px-2 text-xs font-black text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#02626D]"
                              />

                              {remainingToFill > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSplitPayments((prev) =>
                                      prev.map((s, i) =>
                                        i === index ? { ...s, amount: String(remainingToFill) } : s
                                      )
                                    );
                                  }}
                                  className="h-7 px-1.5 text-[9.5px] font-bold bg-teal-50 text-[#02626D] hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer shrink-0"
                                >
                                  Fill Bal
                                </button>
                              )}

                              {splitPayments.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSplitPayments((prev) => prev.filter((_, i) => i !== index));
                                  }}
                                  className="h-7 w-6 flex items-center justify-center text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const remaining = Math.max(0, grandTotal - splitTotalReceived);
                        setSplitPayments((prev) => [
                          ...prev,
                          {
                            id: `split-${Date.now()}`,
                            mode: prev.some((p) => p.mode === 'UPI') ? 'Cash' : 'UPI',
                            amount: remaining > 0 ? String(remaining) : '',
                            note: '',
                          },
                        ]);
                      }}
                      className="w-full h-6.5 rounded-lg border border-dashed border-[#02626D]/40 hover:border-[#02626D] bg-white text-[#02626D] text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus size={11} />
                      <span>Add Method</span>
                    </button>
                  </div>
                )}

                {/* Payment Status & Balance Due */}
                <div
                  className={`p-2 rounded-xl border flex flex-col gap-0.5 text-xs ${
                    paymentStatus === 'Completed'
                      ? 'bg-emerald-50 text-emerald-950 border-emerald-200'
                      : paymentStatus === 'Partial'
                      ? 'bg-amber-50 text-amber-950 border-amber-200'
                      : 'bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          paymentStatus === 'Completed'
                            ? 'bg-emerald-500'
                            : paymentStatus === 'Partial'
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-slate-400'
                        }`}
                      />
                      <span>Status:</span>
                    </span>
                    <span className="uppercase tracking-wider font-extrabold text-[9.5px]">
                      {paymentStatus}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10.5px] pt-1 border-t border-current/10 font-semibold">
                    <span>Received: <strong>₹ {effectiveReceivedAmount.toFixed(2)}</strong></span>
                    <span>
                      Due:{' '}
                      <strong className={grandTotal - effectiveReceivedAmount > 0 ? 'text-rose-600 font-extrabold' : 'text-emerald-700'}>
                        ₹ {Math.max(0, grandTotal - effectiveReceivedAmount).toFixed(2)}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Order Status */}
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                    {isEditMode ? 'Order Status' : 'Initial Order Status'}
                  </label>
                  <select
                    value={orderStatus}
                    onChange={(e) => setOrderStatus(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs font-semibold text-slate-800 border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                  >
                    <option value="Order Created">Order Created</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Pending">Pending</option>
                    <option value="Moved to Manufacturing">Moved to Manufacturing</option>
                    <option value="In Production">In Production</option>
                    <option value="Packed">Packed</option>
                    <option value="Ready for Delivery">Ready for Delivery</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>

                {/* Submit Action Buttons */}
                <div className="pt-1.5 space-y-1.5">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-9.5 rounded-xl bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>{isEditMode ? 'Updating Order...' : 'Creating Order...'}</span>
                      </>
                    ) : (
                      <>
                        <Check size={14} />
                        <span>{isEditMode ? 'Update Order' : 'Create Order'}</span>
                      </>
                    )}
                  </button>

                  <Link
                    href={isEditMode ? `/orders/${editId}` : '/orders'}
                    className="w-full h-8.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors flex items-center justify-center cursor-pointer"
                  >
                    Cancel
                  </Link>
                </div>
              </div>
            </div>

          </div>

        </form>
      </div>

      {/* ── MODAL: QUICK ADD CUSTOMER ──────────────────────────────────────── */}
      {isAddCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150 font-sans">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">Add New Customer</h3>
              <button
                type="button"
                onClick={() => setIsAddCustomerModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Kumar"
                  value={newCustomerForm.name}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })}
                  className="w-full h-8 px-3 border border-slate-300 rounded-xl focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  placeholder="10-digit mobile number"
                  value={newCustomerForm.mobileNumber}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, mobileNumber: e.target.value })}
                  className="w-full h-8 px-3 border border-slate-300 rounded-xl focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  placeholder="Optional email"
                  value={newCustomerForm.email}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, email: e.target.value })}
                  className="w-full h-8 px-3 border border-slate-300 rounded-xl focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  placeholder="Delivery address..."
                  value={newCustomerForm.address}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, address: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#02626D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddCustomerModalOpen(false)}
                  className="px-3 h-8 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 h-8 rounded-xl text-xs font-bold text-white bg-[#02626D] hover:bg-[#014d56] shadow-2xs"
                >
                  Save &amp; Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: ENTER / EDIT ITEM QUANTITY ─────────────────────── */}
      {qtyModalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 font-sans max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 text-[#02626D] flex items-center justify-center border border-teal-100 shrink-0">
                  <ShoppingBag size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {qtyModalProduct.isEdit ? 'Edit Item Quantity' : 'Enter Item Quantity'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {qtyModalProduct.prod.category} • {qtyModalProduct.prod.code}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetQtyModalState}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Product Summary Card */}
            <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="relative w-12 h-12 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                <Image
                  src={qtyModalProduct.prod.imageUrl || '/prd-img.jpeg'}
                  alt={qtyModalProduct.prod.name}
                  fill
                  className="object-contain p-1"
                />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {qtyModalProduct.prod.name}
                </h4>
                <p className="text-xs font-extrabold text-[#02626D] mt-0.5">
                  ₹{qtyModalProduct.prod.price} <span className="text-[10px] text-slate-400 font-normal">/ {qtyModalProduct.prod.unit}</span>
                </p>
              </div>
            </div>

            {/* Quantity Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveModalQuantity();
              }}
              className="space-y-4"
            >
              {/* Variation Selector + Optional Add Variation */}
              {(() => {
                const activeVars = (qtyModalProduct.prod.variations || []).filter(
                  (v) => v.variationName && Array.isArray(v.values) && v.values.length > 0
                );

                return (
                  <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-950">
                        {activeVars.length > 0 ? 'Item Variations' : 'Variations (Optional)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowModalAddVariation((prev) => !prev);
                          if (!newModalVarName && variationMaster.length > 0) {
                            setNewModalVarName(variationMaster[0].name);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10.5px] font-bold cursor-pointer transition-colors"
                      >
                        <Plus size={11} />
                        <span>{showModalAddVariation ? 'Cancel' : 'Add Variation'}</span>
                      </button>
                    </div>

                    {activeVars.map((v) => (
                      <div key={v.variationId || v.variationName}>
                        <label className="block text-xs font-bold text-indigo-950 mb-1.5">
                          Select {v.variationName} *
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {v.values.map((val) => {
                            const isSelected = modalSelectedVariations[v.variationName] === val;
                            return (
                              <button
                                key={val}
                                type="button"
                                onClick={() =>
                                  setModalSelectedVariations((prev) => ({
                                    ...prev,
                                    [v.variationName]: val,
                                  }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#02626D] text-white border-[#02626D] shadow-2xs'
                                    : 'bg-white text-slate-700 border-indigo-200 hover:border-[#02626D] hover:text-[#02626D]'
                                }`}
                              >
                                {val}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    {modalExtraVariations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {modalExtraVariations.map((ev, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#02626D] text-white text-xs font-bold shadow-2xs"
                          >
                            <span>{ev.variationName}: {ev.value}</span>
                            <button
                              type="button"
                              onClick={() => setModalExtraVariations((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-white/80 hover:text-white cursor-pointer"
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {showModalAddVariation && (
                      <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">Variation</label>
                            {variationMaster.length > 0 ? (
                              <select
                                value={newModalVarName}
                                onChange={(e) => setNewModalVarName(e.target.value)}
                                className="w-full h-8 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                              >
                                {variationMaster.map((vm) => (
                                  <option key={vm.id} value={vm.name}>
                                    {vm.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                placeholder="e.g. Size"
                                value={newModalVarName}
                                onChange={(e) => setNewModalVarName(e.target.value)}
                                className="w-full h-8 px-2 border border-slate-300 rounded-lg text-xs text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">Value</label>
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                placeholder="e.g. 32"
                                value={newModalVarValue}
                                onChange={(e) => setNewModalVarValue(e.target.value)}
                                className="w-full h-8 px-2 border border-slate-300 rounded-lg text-xs text-slate-800 bg-white focus:outline-none focus:border-[#02626D]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const vName = (newModalVarName || variationMaster[0]?.name || '').trim();
                                  const vVal = newModalVarValue.trim();
                                  if (!vName || !vVal) {
                                    toast.warning('Variation Required', 'Enter variation name and value.');
                                    return;
                                  }
                                  setModalExtraVariations((prev) => [...prev, { variationName: vName, value: vVal }]);
                                  setNewModalVarValue('');
                                  setShowModalAddVariation(false);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white text-[11px] font-bold cursor-pointer shrink-0"
                              >
                                Add
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Enter Quantity ({qtyModalProduct.prod.unit}) *
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    autoFocus
                    required
                    placeholder={`Enter quantity in ${qtyModalProduct.prod.unit}...`}
                    value={modalQuantityInput}
                    onChange={(e) => setModalQuantityInput(e.target.value)}
                    className="w-full h-12 px-4 text-xl font-black text-slate-900 bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#02626D] focus:ring-2 focus:ring-[#02626D]/20 transition-all placeholder:text-slate-300 placeholder:text-xs placeholder:font-normal"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 bg-slate-100 px-2 py-1 rounded-md border border-slate-200">
                    {qtyModalProduct.prod.unit}
                  </span>
                </div>
              </div>

              {/* Manufacturing & Packing Notes */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <FileText size={12} className="text-[#02626D]" />
                      <span>Manufacturing Note (Kitchen)</span>
                    </span>
                    <span className="text-[10px] font-normal text-slate-400">Optional</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Less sugar, soft fry, extra crispy, special shape..."
                    value={modalMfgNote}
                    onChange={(e) => setModalMfgNote(e.target.value)}
                    className="w-full h-9 px-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#02626D] focus:ring-2 focus:ring-[#02626D]/15 placeholder:text-slate-300 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Package size={12} className="text-[#02626D]" />
                      <span>Packing Note (Packaging)</span>
                    </span>
                    <span className="text-[10px] font-normal text-slate-400">Optional</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 500g boxes, gift packaging, separate bags..."
                    value={modalPckNote}
                    onChange={(e) => setModalPckNote(e.target.value)}
                    className="w-full h-9 px-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#02626D] focus:ring-2 focus:ring-[#02626D]/15 placeholder:text-slate-300 transition-all"
                  />
                </div>
              </div>

              {/* Per-Product Customisation Section */}
              <div className="p-3 rounded-xl bg-purple-50/50 border border-purple-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PackageCheck size={15} className="text-purple-700" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">Product Customisation</p>
                      <p className="text-[10px] text-slate-500">Custom box, sticker, shrink wrap &amp; packets for this product</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={modalIsCustomised}
                    onClick={() => setModalIsCustomised((prev) => !prev)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out cursor-pointer ${
                      modalIsCustomised ? 'bg-purple-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                        modalIsCustomised ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {modalIsCustomised && (
                  <div className="space-y-2.5 pt-2 border-t border-purple-200/70 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Custom Box Type</label>
                        <select
                          value={modalCustBoxType}
                          onChange={(e) => setModalCustBoxType(e.target.value)}
                          className="w-full h-8 px-2 border border-purple-200 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-purple-500"
                        >
                          {activeBoxes.map((b) => (
                            <option key={b.id} value={b.name}>
                              {b.name} (₹{b.price}/box)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 mb-1">No. of Boxes</label>
                        <input
                          type="number"
                          min="0"
                          placeholder="0"
                          value={modalCustNoOfBoxes}
                          onChange={(e) => setModalCustNoOfBoxes(e.target.value)}
                          className="w-full h-8 px-2.5 border border-purple-200 rounded-lg text-xs font-bold text-slate-900 bg-white focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 mb-1">
                          Packing Boxes (₹{globalSettings.globalPackingBoxPrice}/box)
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="0"
                          value={modalCustPackingBoxesCount}
                          onChange={(e) => setModalCustPackingBoxesCount(e.target.value)}
                          className="w-full h-8 px-2.5 border border-purple-200 rounded-lg text-xs font-bold text-slate-900 bg-white focus:outline-none focus:border-purple-500"
                        />
                      </div>
                      <div className="flex flex-col justify-end">
                        <label className="flex items-center justify-between h-8 px-2.5 rounded-lg border border-purple-200 bg-white cursor-pointer">
                          <span className="text-[11px] font-bold text-slate-700">
                            Packets (+₹{globalSettings.individualItemPackingCost || 0}/box)
                          </span>
                          <input
                            type="checkbox"
                            checked={modalCustHasPacket}
                            onChange={(e) => setModalCustHasPacket(e.target.checked)}
                            className="w-3.5 h-3.5 accent-purple-600 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Shrink Wrap</label>
                        <select
                          value={modalCustShrinkType}
                          onChange={(e) => setModalCustShrinkType(e.target.value)}
                          className="w-full h-8 px-2 border border-purple-200 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-purple-500"
                        >
                          <option value="None">None (₹0)</option>
                          {activeShrinks.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name} (+₹{s.price})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Branding Sticker</label>
                        <select
                          value={modalCustStickerType}
                          onChange={(e) => setModalCustStickerType(e.target.value)}
                          className="w-full h-8 px-2 border border-purple-200 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-purple-500"
                        >
                          <option value="None">None (₹0)</option>
                          {activeStickers.map((st) => (
                            <option key={st.id} value={st.name}>
                              {st.name} (+₹{st.price})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-700 mb-1">Customisation Note (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. Ribbon color, special box label..."
                        value={modalCustNote}
                        onChange={(e) => setModalCustNote(e.target.value)}
                        className="w-full h-8 px-2.5 border border-purple-200 rounded-lg text-xs text-slate-800 bg-white focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Live Subtotal Preview */}
              {(parseFloat(modalQuantityInput) > 0 || modalIsCustomised) && (() => {
                const qtyAmt = Math.max(0, parseFloat(modalQuantityInput) || 0) * qtyModalProduct.prod.price;
                const custObj = computeModalItemCustomisation();
                const custAmt = custObj?.totalCustomisationCost || 0;
                return (
                  <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-xl space-y-1 text-xs animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-600">Product Line Total:</span>
                      <span className="font-bold text-slate-800">₹ {qtyAmt.toFixed(2)}</span>
                    </div>
                    {custAmt > 0 && (
                      <div className="flex items-center justify-between text-purple-800">
                        <span className="font-semibold">Product Customisation:</span>
                        <span className="font-bold">+ ₹ {custAmt.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-teal-200/70 pt-1">
                      <span className="font-bold text-slate-800">Projected Total:</span>
                      <span className="text-sm font-black text-[#02626D]">
                        ₹ {(qtyAmt + custAmt).toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={resetQtyModalState}
                  className="px-4 h-9 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!modalQuantityInput || parseFloat(modalQuantityInput) <= 0}
                  className="px-5 h-9 rounded-xl text-xs font-bold text-white bg-[#02626D] hover:bg-[#014d56] shadow-2xs transition-all cursor-pointer disabled:opacity-40 active:scale-95 flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>{qtyModalProduct.isEdit ? 'Update Quantity' : 'Save & Add Item'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: FESTIVAL BOX CONFIGURATOR ──────────────────────────── */}
      {selectedBoxForConfig && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-6xl w-full p-4 sm:p-6 shadow-2xl border border-slate-100 space-y-4 my-4 max-h-[94vh] flex flex-col">
            
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <Gift size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>{editingBoxLineId ? 'Edit Festival Box:' : 'Configure:'} {selectedBoxForConfig.name}</span>
                      {editingBoxLineId && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs">
                          Editing Mode
                        </span>
                      )}
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                      {selectedBoxForConfig.rows} Rows × {selectedBoxForConfig.cols} Columns ({selectedBoxForConfig.rows * selectedBoxForConfig.cols} Compartments)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click each compartment to choose sweets and set piece counts. The system calculates total box price &amp; manufacturing KGs!
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedBoxForConfig(null);
                  setEditingBoxLineId(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              
              {/* Left Column: First One Big Box containing rows and columns of selected items */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <Grid3X3 size={14} className="text-[#02626D]" />
                    <span>Compartment Grid Layout</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {Object.keys(boxCompartmentFills).length} of {selectedBoxForConfig.rows * selectedBoxForConfig.cols} Slots Filled
                  </span>
                </div>

                {/* The Big Luxury Box Frame */}
                <div className="p-3 sm:p-4 rounded-3xl bg-gradient-to-br from-amber-800 via-amber-900 to-amber-950 border-3 border-amber-500 shadow-xl relative overflow-hidden">
                  {/* Outer Gold Inlay */}
                  <div className="absolute inset-1 rounded-[22px] border border-amber-400/40 pointer-events-none" />

                  {/* Column Headers */}
                  <div
                    className="grid gap-2 mb-2 relative z-10"
                    style={{ gridTemplateColumns: `repeat(${selectedBoxForConfig.cols}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: selectedBoxForConfig.cols }).map((_, cIdx) => (
                      <div
                        key={cIdx}
                        className="bg-amber-100/95 text-amber-950 font-black text-[10px] sm:text-[11px] py-1 px-1 rounded-lg text-center uppercase tracking-wider shadow-2xs border border-amber-300 truncate"
                      >
                        Col {cIdx + 1}
                      </div>
                    ))}
                  </div>

                  {/* Inner Box Tray */}
                  <div
                    className="bg-[#faf6ee] rounded-2xl p-2 sm:p-3 shadow-inner relative z-10"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${selectedBoxForConfig.cols}, minmax(0, 1fr))` ,
                      gap: '8px',
                    }}
                  >
                    {Array.from({ length: selectedBoxForConfig.rows * selectedBoxForConfig.cols }).map((_, slotIdx) => {
                      const rIdx = Math.floor(slotIdx / selectedBoxForConfig.cols);
                      const cIdx = slotIdx % selectedBoxForConfig.cols;
                      const fill = boxCompartmentFills[slotIdx];

                      return (
                        <div
                          key={slotIdx}
                          onClick={() => {
                            setConfiguringSlotIndex(slotIdx);
                            setSweetSearchInBox('');
                            setSweetCategoryInBox('All');
                            setPiecesForSlot(fill?.pieces || 1);
                          }}
                          className={`relative rounded-xl transition-all cursor-pointer flex flex-col justify-between p-1.5 sm:p-2 text-center group min-h-[120px] ${
                            fill
                              ? 'bg-white border-2 border-amber-400 shadow-2xs hover:shadow-md hover:border-[#02626D]'
                              : 'bg-white/80 border-2 border-dashed border-amber-300/80 hover:bg-amber-50/70 hover:border-amber-500'
                          }`}
                        >
                          {fill ? (
                            <div className="w-full h-full flex flex-col justify-between items-center">
                              {/* Top Bar with Slot # & Delete */}
                              <div className="w-full flex items-center justify-between text-[8px] text-slate-400 pb-0.5 border-b border-amber-100/60">
                                <span className="font-mono font-bold text-amber-800 bg-amber-50 px-1 rounded">
                                  #{slotIdx + 1}
                                </span>
                                <span className="text-[7.5px] font-mono text-slate-400">
                                  R{rIdx + 1}C{cIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveSweetFromSlot(slotIdx);
                                  }}
                                  className="w-4 h-4 rounded-full bg-slate-100 hover:bg-red-500 hover:text-white text-slate-400 flex items-center justify-center transition-colors cursor-pointer"
                                  title="Remove sweet"
                                >
                                  <X size={9} />
                                </button>
                              </div>

                              {/* Sweet Image */}
                              <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden border border-slate-100 shadow-2xs shrink-0 my-0.5">
                                <img
                                  src={fill.imageUrl || '/prd-img.jpeg'}
                                  alt={fill.itemName}
                                  className="w-full h-full object-cover"
                                />
                              </div>

                              {/* Sweet Name & Price */}
                              <div className="w-full min-w-0">
                                <p className="text-[10px] sm:text-[11px] font-bold text-slate-900 truncate leading-tight" title={fill.itemName}>
                                  {fill.itemName}
                                </p>
                                <p className="text-[8.5px] font-semibold text-teal-700">
                                  {fill.piecePrice ? `₹${fill.piecePrice}/pc` : ''}
                                </p>
                              </div>

                              {/* Multiple Pieces Stepper */}
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center justify-between bg-amber-50 rounded-lg p-0.5 border border-amber-200 mt-1 w-full"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleUpdateSlotPieces(slotIdx, -1)}
                                  className="w-4 h-4 rounded bg-white hover:bg-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center shadow-2xs cursor-pointer shrink-0"
                                >
                                  -
                                </button>
                                <span className="text-[9px] font-extrabold text-amber-950 font-mono px-0.5 truncate">
                                  {fill.pieces} pc{fill.pieces > 1 ? 's' : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateSlotPieces(slotIdx, 1)}
                                  className="w-4 h-4 rounded bg-white hover:bg-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center shadow-2xs cursor-pointer shrink-0"
                                >
                                  +
                                </button>
                              </div>

                              {/* Calculated Weight for Slot */}
                              <span className="text-[7.5px] sm:text-[8px] font-mono text-slate-400 mt-0.5 block">
                                {((fill.pieces / (fill.piecesPerKg || 20))).toFixed(3)} KG
                              </span>
                            </div>
                          ) : (
                            <div className="w-full h-full min-h-[100px] flex flex-col items-center justify-center py-2 text-amber-900/50 group-hover:text-amber-900">
                              <div className="w-6 h-6 rounded-full bg-amber-100/70 group-hover:bg-amber-200 flex items-center justify-center transition-colors mb-1">
                                <Plus size={12} />
                              </div>
                              <span className="text-[9px] font-bold font-mono">Slot {slotIdx + 1}</span>
                              <span className="text-[7.5px] text-slate-400">Click to add</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Order Quantity, Breakdown, Manufacturing Scale */}
              <div className="lg:col-span-4 space-y-3">
                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wider text-[11px] pb-1.5 border-b border-slate-200 flex items-center justify-between">
                    <span>Box Order Summary</span>
                    <span className="text-teal-700 font-mono">Live</span>
                  </h4>

                  {/* Quantity of Boxes to Order */}
                  <div className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">
                      Number of Boxes to Order <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = Number(boxOrderCount) || 0;
                          if (cur > 1) setBoxOrderCount(cur - 1);
                          else setBoxOrderCount('');
                        }}
                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold flex items-center justify-center cursor-pointer active:scale-95 text-sm"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="1"
                        placeholder="Enter boxes qty..."
                        value={boxOrderCount}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '') {
                            setBoxOrderCount('');
                          } else {
                            const parsed = parseInt(val, 10);
                            setBoxOrderCount(isNaN(parsed) || parsed < 1 ? '' : parsed);
                          }
                        }}
                        className="w-full h-8 text-center font-extrabold text-sm border border-slate-300 rounded-lg bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cur = Number(boxOrderCount) || 0;
                          setBoxOrderCount(cur + 1);
                        }}
                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold flex items-center justify-center cursor-pointer active:scale-95 text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Packaging Add-ons: Sticker & Shrink Wrap Toggles */}
                  <div className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-2">
                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                      Box Add-ons (Per Box)
                    </span>

                    {/* Box Cost Toggle */}
                    <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={boxHasBoxPrice}
                          onChange={(e) => setBoxHasBoxPrice(e.target.checked)}
                          className="w-4 h-4 rounded text-[#02626D] focus:ring-[#02626D] cursor-pointer"
                        />
                        <span className="text-xs font-bold text-slate-800">🎁 Box Price</span>
                      </label>

                      {boxHasBoxPrice ? (
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-bold text-slate-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={boxBoxPrice}
                            onChange={(e) => setBoxBoxPrice(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                            className="w-14 h-6 px-1 text-center text-xs font-bold border border-slate-300 rounded bg-white focus:outline-none focus:border-[#02626D]"
                          />
                          <span className="text-[10px] text-slate-400">/box</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Free / Included</span>
                      )}
                    </div>

                    {/* Sticker Toggle */}
                    <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={boxHasSticker}
                          onChange={(e) => setBoxHasSticker(e.target.checked)}
                          className="w-4 h-4 rounded text-[#02626D] focus:ring-[#02626D] cursor-pointer"
                        />
                        <span className="text-xs font-bold text-slate-800">🏷️ Sticker</span>
                      </label>

                      {boxHasSticker ? (
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-bold text-slate-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={boxStickerPrice}
                            onChange={(e) => setBoxStickerPrice(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                            className="w-14 h-6 px-1 text-center text-xs font-bold border border-slate-300 rounded bg-white focus:outline-none focus:border-[#02626D]"
                          />
                          <span className="text-[10px] text-slate-400">/box</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Not Included</span>
                      )}
                    </div>

                    {/* Shrink Wrap Toggle */}
                    <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={boxHasShrink}
                          onChange={(e) => setBoxHasShrink(e.target.checked)}
                          className="w-4 h-4 rounded text-[#02626D] focus:ring-[#02626D] cursor-pointer"
                        />
                        <span className="text-xs font-bold text-slate-800">📦 Shrink Wrap</span>
                      </label>

                      {boxHasShrink ? (
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-bold text-slate-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={boxShrinkPrice}
                            onChange={(e) => setBoxShrinkPrice(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                            className="w-14 h-6 px-1 text-center text-xs font-bold border border-slate-300 rounded bg-white focus:outline-none focus:border-[#02626D]"
                          />
                          <span className="text-[10px] text-slate-400">/box</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Not Included</span>
                      )}
                    </div>
                  </div>

                  {/* Stats & Projections */}
                  <div className="space-y-1.5 text-slate-600">
                    <div className="flex justify-between py-0.5">
                      <span className="text-slate-500">Filled Slots:</span>
                      <span className="font-bold text-slate-800">
                        {Object.keys(boxCompartmentFills).length} / {selectedBoxForConfig.rows * selectedBoxForConfig.cols}
                      </span>
                    </div>

                    <div className="flex justify-between py-0.5">
                      <span className="text-slate-500">Pieces Per Box:</span>
                      <span className="font-extrabold text-slate-900">
                        {Object.values(boxCompartmentFills).reduce((s, f) => s + (f.pieces || 0), 0)} pcs
                      </span>
                    </div>

                    {Boolean(boxOrderCount && Number(boxOrderCount) > 0) && (
                      <div className="flex justify-between py-0.5">
                        <span className="text-slate-500">Total Pieces ({boxOrderCount} boxes):</span>
                        <span className="font-extrabold text-[#02626D]">
                          {Object.values(boxCompartmentFills).reduce((s, f) => s + (f.pieces || 0), 0) * (Number(boxOrderCount) || 1)} pcs
                        </span>
                      </div>
                    )}

                    {/* Manufacturing Weight Projection */}
                    <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 space-y-1 my-1">
                      <div className="flex items-center justify-between font-bold text-[11px]">
                        <span>🏭 Sweet Production (Mfg):</span>
                        <span className="font-extrabold text-[#02626D] font-mono text-xs">
                          {(
                            Object.values(boxCompartmentFills).reduce((s, f) => {
                              const pKg = f.piecesPerKg || 20;
                              return s + (f.pieces / pKg);
                            }, 0) * (Number(boxOrderCount) || 1)
                          ).toFixed(3)}{' '}
                          KG {boxOrderCount && Number(boxOrderCount) > 0 ? `(${boxOrderCount} boxes)` : '(per box)'}
                        </span>
                      </div>
                      <p className="text-[9.5px] text-teal-700/90 leading-tight">
                        Calculated from each sweet's "Pieces Per KG" setting to dispatch exact bulk KGs to kitchen!
                      </p>
                    </div>

                    {/* Price Breakdown */}
                    {(() => {
                      const sweetsCostPerBox = Object.values(boxCompartmentFills).reduce(
                        (s, f) => s + f.pieces * (f.piecePrice || 0),
                        0
                      );
                      const boxCost = boxHasBoxPrice ? (Number(boxBoxPrice) || 0) : 0;
                      const stickerCost = boxHasSticker ? (Number(boxStickerPrice) || 0) : 0;
                      const shrinkCost = boxHasShrink ? (Number(boxShrinkPrice) || 0) : 0;
                      const perBoxPrice = sweetsCostPerBox + boxCost + stickerCost + shrinkCost;
                      const countNum = Number(boxOrderCount) || 0;
                      const lineTotalPrice = countNum > 0 ? perBoxPrice * countNum : perBoxPrice;

                      return (
                        <div className="border-t border-slate-200 pt-2 space-y-1.5">
                          <div className="flex justify-between text-slate-600">
                            <span>Sweets Cost:</span>
                            <span className="font-semibold text-slate-800">₹{sweetsCostPerBox.toFixed(2)}</span>
                          </div>

                          {boxHasBoxPrice && (
                            <div className="flex justify-between text-slate-600 text-[11px]">
                              <span>🎁 Box Price:</span>
                              <span className="font-semibold text-slate-800">+₹{boxCost.toFixed(2)} / box</span>
                            </div>
                          )}

                          {boxHasSticker && (
                            <div className="flex justify-between text-slate-600 text-[11px]">
                              <span>🏷️ Sticker:</span>
                              <span className="font-semibold text-slate-800">+₹{stickerCost.toFixed(2)} / box</span>
                            </div>
                          )}

                          {boxHasShrink && (
                            <div className="flex justify-between text-slate-600 text-[11px]">
                              <span>📦 Shrink Wrap:</span>
                              <span className="font-semibold text-slate-800">+₹{shrinkCost.toFixed(2)} / box</span>
                            </div>
                          )}

                          <div className="flex justify-between text-slate-800 font-bold border-t border-slate-200/80 pt-1">
                            <span>Price Per Box:</span>
                            <span className="text-[#02626D]">₹{perBoxPrice.toFixed(2)}</span>
                          </div>

                          <div className="flex justify-between text-sm font-extrabold text-slate-900 border-t border-slate-200 pt-1">
                            <span>Total ({countNum > 0 ? `${countNum} Boxes` : '—'}):</span>
                            <span className="text-[#02626D]">
                              {countNum > 0 ? `₹${lineTotalPrice.toFixed(2)}` : 'Enter Box Count'}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Add / Update Order Button */}
                  <button
                    type="button"
                    onClick={handleAddFestivalBoxToOrder}
                    disabled={!boxOrderCount || Number(boxOrderCount) <= 0 || Object.keys(boxCompartmentFills).length === 0}
                    className="w-full h-10 rounded-xl bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Check size={15} />
                    <span>
                      {boxOrderCount && Number(boxOrderCount) > 0
                        ? editingBoxLineId
                          ? `Update ${boxOrderCount} Box${Number(boxOrderCount) > 1 ? 'es' : ''} in Order`
                          : `Select & Add ${boxOrderCount} Box${Number(boxOrderCount) > 1 ? 'es' : ''} to Order`
                        : 'Enter Number of Boxes'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── SUB-MODAL: CHOOSE SWEET ITEM FOR SLOT ─────────────────────── */}
      {configuringSlotIndex !== null && selectedBoxForConfig && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-3.5 max-h-[88vh] flex flex-col">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center font-bold">
                  #{configuringSlotIndex + 1}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    Choose Sweet for Slot #{configuringSlotIndex + 1}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Select a product and choose how many pieces go into this compartment
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfiguringSlotIndex(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Pieces in this compartment input */}
            <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <label className="block text-xs font-bold text-teal-950">
                  Pieces in this Compartment
                </label>
                <p className="text-[10px] text-teal-700">Add multiple pieces into the same slot</p>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPiecesForSlot(cnt)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      piecesForSlot === cnt
                        ? 'bg-[#02626D] text-white shadow-2xs'
                        : 'bg-white text-slate-700 border border-teal-200 hover:bg-teal-100/50'
                    }`}
                  >
                    {cnt} pc{cnt > 1 ? 's' : ''}
                  </button>
                ))}
                <div className="flex items-center rounded-lg border border-teal-200 bg-white px-1">
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={piecesForSlot}
                    onChange={(e) => setPiecesForSlot(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-12 h-7 text-center font-bold text-xs focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400 font-bold pr-1">pcs</span>
                </div>
              </div>
            </div>

            {/* Search Input & Category Filter */}
            <div className="space-y-2 shrink-0">
              <div className="relative w-full">
                <input
                  type="text"
                  placeholder="Search sweets by name or code..."
                  value={sweetSearchInBox}
                  onChange={(e) => setSweetSearchInBox(e.target.value)}
                  className="w-full pl-8 pr-7 h-8.5 text-xs border border-slate-300 rounded-xl bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D]"
                />
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                {sweetSearchInBox && (
                  <button
                    type="button"
                    onClick={() => setSweetSearchInBox('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-[11px]">
                {productCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSweetCategoryInBox(cat)}
                    className={`h-6.5 px-2.5 rounded-lg font-bold flex-shrink-0 transition-all cursor-pointer ${
                      sweetCategoryInBox === cat
                        ? 'bg-[#02626D] text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Items List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 divide-y divide-slate-100">
              {itemsMaster
                .filter((sweet) => {
                  const matchSearch =
                    sweet.name.toLowerCase().includes(sweetSearchInBox.toLowerCase()) ||
                    sweet.code.toLowerCase().includes(sweetSearchInBox.toLowerCase());
                  const matchCat =
                    sweetCategoryInBox === 'All' || sweet.category === sweetCategoryInBox;
                  return matchSearch && matchCat;
                })
                .map((sweet) => {
                  const pPrice =
                    sweet.piecePrice && sweet.piecePrice > 0
                      ? sweet.piecePrice
                      : sweet.unit === 'Piece'
                      ? sweet.price
                      : Math.round((sweet.price / (sweet.piecesPerKg || 20)) * 100) / 100;

                  return (
                    <div
                      key={sweet.id}
                      onClick={() => handleSelectSweetForSlot(sweet, piecesForSlot)}
                      className="pt-1.5 first:pt-0 flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-teal-50/70 border border-transparent hover:border-teal-200 transition-all cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shadow-2xs shrink-0">
                          <img
                            src={sweet.imageUrl || '/prd-img.jpeg'}
                            alt={sweet.name}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 group-hover:text-[#02626D] transition-colors truncate">
                            {sweet.name}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                            {/* Display Per Piece Price */}
                            <span className="font-extrabold text-[#02626D] bg-teal-50 px-1.5 py-0.2 rounded border border-teal-200">
                              ₹{pPrice} / piece
                            </span>
                            {Boolean(sweet.piecesPerKg) && (
                              <span className="text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 font-semibold">
                                {sweet.piecesPerKg} pcs/kg
                              </span>
                            )}
                            <span className="text-slate-400 font-mono">({sweet.code})</span>
                          </div>
                        </div>
                      </div>

                      {/* Select Action Button */}
                      <button
                        type="button"
                        onClick={() => handleSelectSweetForSlot(sweet, piecesForSlot)}
                        className="h-7.5 px-3 rounded-lg bg-white group-hover:bg-[#02626D] text-[#02626D] group-hover:text-white border border-[#02626D]/30 group-hover:border-[#02626D] text-xs font-bold transition-all shrink-0 shadow-2xs cursor-pointer flex items-center gap-1"
                      >
                        <span>Choose ({piecesForSlot} pc{piecesForSlot > 1 ? 's' : ''})</span>
                        <ArrowRight size={11} />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: VIEW BOX LAYOUT (From Cart) ────────────────────────── */}
      {viewingBoxPreviewItem && viewingBoxPreviewItem.festivalBoxDetails && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Gift size={18} className="text-[#02626D]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {viewingBoxPreviewItem.festivalBoxDetails.boxName} Layout
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingBoxPreviewItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Box Compartment Display */}
            <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-800 to-amber-950 border-2 border-amber-500 shadow-md">
              <div
                className="bg-[#faf5eb] rounded-xl p-2 shadow-inner"
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${viewingBoxPreviewItem.festivalBoxDetails.cols || 3}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${viewingBoxPreviewItem.festivalBoxDetails.rows || 3}, minmax(0, 1fr))`,
                  gap: '6px',
                }}
              >
                {Array.from({
                  length:
                    (viewingBoxPreviewItem.festivalBoxDetails.rows || 3) *
                    (viewingBoxPreviewItem.festivalBoxDetails.cols || 3),
                }).map((_, idx) => {
                  const comp = viewingBoxPreviewItem.festivalBoxDetails.compartments?.[idx];
                  return (
                    <div
                      key={idx}
                      className="rounded-lg bg-white border border-amber-300/80 p-1 flex flex-col items-center justify-center text-center shadow-2xs min-h-[50px]"
                    >
                      {comp ? (
                        <>
                          <span className="text-[9.5px] font-bold text-slate-900 truncate w-full">
                            {comp.itemName}
                          </span>
                          <span className="text-[8px] font-extrabold text-amber-900 bg-amber-100 px-1 py-0.2 rounded">
                            {comp.pieces} pcs
                          </span>
                        </>
                      ) : (
                        <span className="text-[8px] font-mono text-slate-300">Empty</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Breakdown Table */}
            <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 text-xs">
              {viewingBoxPreviewItem.festivalBoxDetails.itemsBreakdown?.map((it: any, idx: number) => (
                <div key={idx} className="py-1 flex justify-between">
                  <span className="font-medium text-slate-800">{it.itemName}</span>
                  <span className="font-mono text-teal-700 font-bold">
                    {it.totalPieces} pcs ({it.weightKg} KG)
                  </span>
                </div>
              ))}
            </div>

            {/* Packaging Add-ons Details */}
            {(viewingBoxPreviewItem.festivalBoxDetails.hasBoxPrice ||
              viewingBoxPreviewItem.festivalBoxDetails.hasSticker ||
              viewingBoxPreviewItem.festivalBoxDetails.hasShrink) && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Packaging Add-ons:
                </span>
                <div className="flex flex-wrap gap-2">
                  {viewingBoxPreviewItem.festivalBoxDetails.hasBoxPrice && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                      🎁 Box (₹{viewingBoxPreviewItem.festivalBoxDetails.boxPrice || 0}/box)
                    </span>
                  )}
                  {viewingBoxPreviewItem.festivalBoxDetails.hasSticker && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                      🏷️ Sticker (₹{viewingBoxPreviewItem.festivalBoxDetails.stickerPrice || 0}/box)
                    </span>
                  )}
                  {viewingBoxPreviewItem.festivalBoxDetails.hasShrink && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200">
                      📦 Shrink Wrap (₹{viewingBoxPreviewItem.festivalBoxDetails.shrinkPrice || 0}/box)
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  const it = viewingBoxPreviewItem;
                  setViewingBoxPreviewItem(null);
                  handleEditFestivalBox(it);
                }}
                className="px-3.5 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
              >
                <Pencil size={12} />
                <span>Change Items in this Box</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingBoxPreviewItem(null)}
                className="px-4 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slot Limit Override Authorization Modal (OTP Protected) */}
      <SlotLimitOverrideModal
        isOpen={Boolean(slotOverrideModalData)}
        onClose={() => setSlotOverrideModalData(null)}
        data={slotOverrideModalData}
        userIdentifier={employeeProfile ? `${employeeProfile.name} (${employeeProfile.empId || employeeProfile.mobile})` : 'Order Booking Staff'}
        onAuthorized={handleSlotOverrideAuthorized}
      />

      {/* Order Edit Authorization Modal (OTP Protected for non-admins) */}
      <OrderActionOtpModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        order={
          editId
            ? {
                id: editId,
                code: existingOrderCode || editId,
                customerName: selectedCustomer?.name,
                totalAmount: grandTotal,
                orderDate: mfgDate || existingMfgDate,
              }
            : null
        }
        action="edit"
        requestedBy={employeeProfile?.name || user?.email?.split('@')[0] || 'Staff Member'}
        onAuthorized={(verifiedToken) => {
          setIsEditAuthorized(true);
          try {
            sessionStorage.setItem(`order_auth_${editId}`, verifiedToken);
          } catch {}
          setAuthModalOpen(false);
          toast.success('Authorization Confirmed', 'Admin OTP verified. You can now save changes.');
        }}
      />

      {/* ── MODAL: ORDER CREATED SUCCESS & PRINT / CLOSE ────────────────────── */}
      {createdOrderForPrint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm sm:max-w-md p-4 sm:p-5 space-y-3.5 max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">Order Created Successfully!</h3>
                  <p className="text-xs text-slate-500 font-mono font-medium truncate">
                    Order ID: <span className="font-bold text-[#02626D]">{createdOrderForPrint.code}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseSuccessModal}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors flex-shrink-0"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Receipt Preview Card */}
            <div className="flex-1 overflow-y-auto pr-1">
              <div
                id="receipt-print-area"
                className="p-3.5 bg-white font-mono text-slate-900 text-xs space-y-2 border border-slate-200 rounded-xl shadow-2xs"
              >
                {/* 1. Company Details (All Center Aligned) */}
                <div className="text-center border-b border-dashed border-slate-300 pb-2">
                  <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wide truncate">
                    {businessSettings.businessName || 'Pattabiram Sweets'}
                  </h2>
                  {businessSettings.tagline && (
                    <p className="text-[10px] text-slate-500 italic">{businessSettings.tagline}</p>
                  )}
                  <p className="text-[10px] text-slate-500">{formatStoreAddress(businessSettings)}</p>
                  <p className="text-[10px] text-slate-500">Ph: {formatStorePhone(businessSettings)}</p>
                  {businessSettings.gstNumber && (
                    <p className="text-[10px] font-semibold text-slate-700">GSTIN: {businessSettings.gstNumber}</p>
                  )}
                  {businessSettings.fssaiNumber && (
                    <p className="text-[9px] text-slate-500">FSSAI: {businessSettings.fssaiNumber}</p>
                  )}
                  <div className="mt-1 pt-1 border-t border-dashed border-slate-300 text-[10px] text-slate-600">
                    Bill No: {createdOrderForPrint.code} &bull; {createdOrderForPrint.orderDate}
                  </div>
                </div>

                {/* 1.5. Customer Details */}
                {(createdOrderForPrint.customerName || createdOrderForPrint.customerMobile || createdOrderForPrint.customerEmail || createdOrderForPrint.deliveryAddress || createdOrderForPrint.customerAddress) && (
                  <div className="text-[10px] text-slate-700 pb-1.5 border-b border-dashed border-slate-300 space-y-0.5">
                    {createdOrderForPrint.customerName && (
                      <p><span className="font-bold">Customer:</span> {createdOrderForPrint.customerName}</p>
                    )}
                    {createdOrderForPrint.customerMobile && (
                      <p><span className="font-bold">Phone:</span> {createdOrderForPrint.customerMobile}</p>
                    )}
                    {createdOrderForPrint.customerEmail && (
                      <p><span className="font-bold">Email:</span> {createdOrderForPrint.customerEmail}</p>
                    )}
                    {(createdOrderForPrint.deliveryAddress || createdOrderForPrint.customerAddress) && (
                      <p><span className="font-bold">Address:</span> {createdOrderForPrint.deliveryAddress || createdOrderForPrint.customerAddress}</p>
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
                  {createdOrderForPrint.items?.map((item: any, idx: number) => {
                    const qty = parseFloat(item.quantity || item.qty || 1) || 1;
                    const price = parseFloat(item.unitPrice || item.price || 0) || 0;
                    const lineTotal = parseFloat(item.lineTotal || item.amount || 0) || (qty * price);
                    const varLabel =
                      item.variationLabel ||
                      (Array.isArray(item.selectedVariations)
                        ? item.selectedVariations.map((sv: any) => `${sv.variationName}: ${sv.value}`).join(', ')
                        : '');
                    return (
                      <div key={idx} className="py-1">
                        <div className="flex justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {item.itemName || item.name}
                            {varLabel ? <span className="text-slate-600 font-normal"> ({varLabel})</span> : null}
                          </span>
                          <span className="font-bold shrink-0">₹{lineTotal.toFixed(2)}</span>
                        </div>
                        <div className="text-[9px] text-slate-500">
                          {qty} {item.unit || 'kg'} x ₹{price.toFixed(2).replace(/\.00$/, '')}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 3. Sub Total, Discount, Grand Total, Received Amount, Balance Due, Payment Status */}
                {(() => {
                  const grandTotalVal = parseFloat(String(createdOrderForPrint.totalAmount || 0));
                  const receivedVal = parseFloat(String(createdOrderForPrint.receivedAmount || 0));
                  const balanceVal = createdOrderForPrint.balanceAmount !== undefined
                    ? parseFloat(String(createdOrderForPrint.balanceAmount))
                    : Math.max(0, grandTotalVal - receivedVal);
                  const isPaid = balanceVal <= 0.01 && receivedVal > 0;
                  const discountVal = parseFloat(String(createdOrderForPrint.discountAmount || 0));

                  return (
                    <div className="py-1.5 text-[10px] space-y-1 border-b border-dashed border-slate-300">
                      <div className="flex justify-between">
                        <span>Sub Total:</span>
                        <span>₹{(createdOrderForPrint.subTotal || grandTotalVal).toFixed(2)}</span>
                      </div>
                      {discountVal > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>Discount:</span>
                          <span>-₹{discountVal.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs font-black border-t border-slate-200 pt-1 text-slate-900">
                        <span>GRAND TOTAL:</span>
                        <span>₹{grandTotalVal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-800">
                        <span>Received Amount:</span>
                        <span>₹{receivedVal.toFixed(2)}</span>
                      </div>
                      {balanceVal > 0.01 && (
                        <div className="flex justify-between font-black text-rose-700">
                          <span>Balance Due:</span>
                          <span>₹{balanceVal.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-700 font-semibold">
                        <span>Payment Status:</span>
                        <span>{isPaid ? 'Paid' : (receivedVal > 0 ? 'Partial' : 'Pending')}{createdOrderForPrint.paymentMode ? ` (${createdOrderForPrint.paymentMode})` : ''}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* 4. Tax Breakdown: Inclusive of all taxes CGST & SGST, and Total Tax in Grand Total */}
                {(() => {
                  const grandTotalVal = parseFloat(String(createdOrderForPrint.totalAmount || 0));
                  const cgstPct = createdOrderForPrint.cgstPercent || 2.5;
                  const sgstPct = createdOrderForPrint.sgstPercent || 2.5;
                  let cgstVal = parseFloat(String(createdOrderForPrint.cgstAmount || 0));
                  let sgstVal = parseFloat(String(createdOrderForPrint.sgstAmount || 0));
                  let totalTax = (createdOrderForPrint.tax && createdOrderForPrint.tax > 0)
                    ? parseFloat(String(createdOrderForPrint.tax))
                    : (cgstVal + sgstVal);

                  if (cgstVal === 0 && sgstVal === 0 && totalTax > 0) {
                    cgstVal = totalTax / 2;
                    sgstVal = totalTax / 2;
                  }
                  if (totalTax === 0 && grandTotalVal > 0) {
                    const base = grandTotalVal / (1 + (cgstPct + sgstPct) / 100);
                    totalTax = grandTotalVal - base;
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
            </div>

            {/* WhatsApp Status Card if sent or error */}
            {whatsAppSendResult && (
              <div className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                whatsAppSendResult.success 
                  ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900' 
                  : 'bg-amber-50/90 border-amber-200 text-amber-900'
              }`}>
                <div className="flex items-center justify-between font-bold">
                  <span className="flex items-center gap-1.5">
                    {whatsAppSendResult.success ? (
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle size={16} className="text-amber-600 shrink-0" />
                    )}
                    {whatsAppSendResult.success ? 'WhatsApp Invoice Sent!' : 'WhatsApp Notice'}
                  </span>
                  {whatsAppSendResult.invoiceUrl && (
                    <a
                      href={whatsAppSendResult.invoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] underline font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 shrink-0"
                    >
                      View Invoice URL <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                {whatsAppSendResult.error && (
                  <p className="text-[11px] text-amber-800 leading-snug">{whatsAppSendResult.error}</p>
                )}
                {whatsAppSendResult.directWhatsAppUrl && (
                  <div className="pt-0.5">
                    <a
                      href={whatsAppSendResult.directWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs"
                    >
                      <WhatsAppIcon size={13} />
                      <span>Open in WhatsApp Web / App</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Actions: Close / Print Receipt / Send WhatsApp */}
            <div className="flex flex-col sm:flex-row items-center gap-2 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={handleCloseSuccessModal}
                className="w-full sm:w-auto h-9 px-3.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer flex items-center justify-center gap-1"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => handlePrintOrderReceipt(createdOrderForPrint)}
                className="w-full sm:flex-1 h-9 px-3 text-xs font-bold rounded-xl bg-slate-800 hover:bg-slate-900 text-white shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Printer size={15} />
                <span>Print Receipt</span>
              </button>

              <button
                type="button"
                onClick={handleSendWhatsAppInvoice}
                disabled={isSendingWhatsApp}
                className="w-full sm:flex-1 h-9 px-3 text-xs font-bold rounded-xl bg-[#25D366] hover:bg-[#20ba59] active:scale-95 text-white shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed"
                title="Capture A4 Invoice, upload to ImageKit & send WhatsApp message"
              >
                {isSendingWhatsApp ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <WhatsAppIcon size={16} />
                    <span>Send WhatsApp</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Off-screen A4 Invoice Container for capture & ImageKit upload */}
      {createdOrderForPrint && (
        <div
          style={{
            position: 'fixed',
            left: '-9999px',
            top: 0,
            width: '794px',
            zIndex: -100,
            opacity: 1,
            pointerEvents: 'none',
          }}
        >
          <A4InvoiceDocument
            ref={a4InvoiceRef}
            order={createdOrderForPrint}
            businessSettings={businessSettings}
          />
        </div>
      )}

    </div>
  );
}
