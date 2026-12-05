'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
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
  Package,
  FolderPlus,
  Upload,
  FileSpreadsheet,
  FileDown,
  Calendar,
  Tag,
  Star,
  Clock,
  Sliders,
  Check,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import CustomSelect, { CustomSelectOption } from '@/components/CustomSelect';
import Pagination from '@/components/Pagination';
import { db } from '@/lib/firebase';
import { compressImageTo60KB, uploadToImageKit } from '@/lib/imageCompressor';
import { toast } from '@/context/ToastContext';
import { exportMetaCommerceExcel } from '@/lib/metaCommerceExport';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
} from 'firebase/firestore';

export interface ItemVariation {
  variationId: string;
  variationName: string;
  values: string[];
}

export interface ItemVariationDraft extends ItemVariation {
  draftValue?: string;
  isSaved?: boolean;
}

export interface VariationMasterOption {
  id: string;
  name: string;
}

export interface ItemRecord {
  id: string;
  code: string;
  name: string;
  imageUrl?: string;
  price: number;
  piecePrice?: number;
  piecesPerKg?: number;
  category: string;
  unit: 'KG' | 'Piece' | 'Packet' | 'Litre';
  manufacturingUnitId?: string;
  manufacturingUnitName?: string;
  packingUnitId?: string;
  packingUnitName?: string;
  intimateBeforeOneDay?: boolean;
  isFavorite?: boolean;
  variations?: ItemVariation[];
  slotAllowedWeights?: {
    '9:00 AM - 12:00 PM'?: number | string;
    '12:00 PM - 3:00 PM'?: number | string;
    '3:00 PM - 6:00 PM'?: number | string;
    '6:00 PM - 9:00 PM'?: number | string;
  };
  status: 'Active' | 'Inactive';
  posPrice?: number;
  posAvailable?: boolean;
  posTaxPercent?: number;
  createdAt?: any;
}

export interface CategoryRecord {
  id: string;
  name: string;
  icon: string;
  status: 'Active' | 'Inactive';
  createdAt?: any;
}

interface DropdownUnitOption {
  id: string;
  name: string;
}

interface BulkParsedItem {
  name: string;
  price: number;
  piecePrice?: number;
  piecesPerKg?: number;
  category: string;
  unit: 'KG' | 'Piece' | 'Packet' | 'Litre';
  manufacturingUnitName: string;
  packingUnitName: string;
  status: 'Active' | 'Inactive';
}

export default function ItemsClient() {
  const [activeTab, setActiveTab] = useState<'items' | 'categories'>('items');
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [mfgUnits, setMfgUnits] = useState<DropdownUnitOption[]>([]);
  const [pckUnits, setPckUnits] = useState<DropdownUnitOption[]>([]);
  const [variationMaster, setVariationMaster] = useState<VariationMasterOption[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [itemsPerPage, setItemsPerPage] = useState('10');

  // Modals
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
  const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);

  const [viewItem, setViewItem] = useState<ItemRecord | null>(null);
  const [editingItem, setEditingItem] = useState<ItemRecord | null>(null);
  const [deletingItem, setDeletingItem] = useState<ItemRecord | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<CategoryRecord | null>(null);

  // Pending image file for Save click
  const [pendingImageBase64, setPendingImageBase64] = useState<string>('');
  const [pendingFileName, setPendingFileName] = useState<string>('');

  // Bulk Upload State
  const [bulkParsedItems, setBulkParsedItems] = useState<BulkParsedItem[]>([]);
  const [bulkFileName, setBulkFileName] = useState<string>('');

  // Forms State
  const emptyItemForm = {
    name: '',
    price: '',
    piecePrice: '',
    piecesPerKg: '',
    category: '',
    unit: 'KG' as 'KG' | 'Piece' | 'Packet' | 'Litre',
    manufacturingUnitName: '',
    packingUnitName: '',
    imageUrl: '',
    intimateBeforeOneDay: false,
    isFavorite: false,
    variations: [] as ItemVariationDraft[],
    slotAllowedWeights: {
      '9:00 AM - 12:00 PM': '',
      '12:00 PM - 3:00 PM': '',
      '3:00 PM - 6:00 PM': '',
      '6:00 PM - 9:00 PM': '',
    },
    status: 'Active' as 'Active' | 'Inactive',
  };
  const [newItem, setNewItem] = useState(emptyItemForm);
  const [editItemForm, setEditItemForm] = useState(emptyItemForm);

  const emptyCategoryForm = {
    name: '',
    icon: '🍰',
    status: 'Active' as 'Active' | 'Inactive',
  };
  const [newCategory, setNewCategory] = useState(emptyCategoryForm);

  // 1. Subscribe to Items collection
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'items')),
      (snapshot) => {
        const fetched: ItemRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ItemRecord, 'id'>),
        }));
        fetched.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
        setItems(fetched);
        setIsLoading(false);
      },
      (err) => {
        console.error('Error fetching items:', err);
        setFirebaseError(err.message);
        setIsLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // 2. Subscribe to Categories collection
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'categories')),
      (snapshot) => {
        const fetched: CategoryRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CategoryRecord, 'id'>),
        }));

        setCategories(fetched);
      },
      (err) => console.error('Error fetching categories:', err)
    );
    return () => unsub();
  }, []);

  // 3. Subscribe to Manufacturing Units collection
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'manufacturing_units')),
      (snapshot) => {
        const fetched = snapshot.docs.map((d) => ({
          id: d.id,
          name: d.data().name || d.data().code || 'Manufacturing Unit',
        }));
        setMfgUnits(fetched);
      }
    );
    return () => unsub();
  }, []);

  // 4. Subscribe to Packing Units collection
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'packing_units')),
      (snapshot) => {
        const fetched = snapshot.docs.map((d) => ({
          id: d.id,
          name: d.data().name || d.data().code || 'Packing Unit',
        }));
        setPckUnits(fetched);
      }
    );
    return () => unsub();
  }, []);

  // 5. Subscribe to Variations collection
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'variations')),
      (snapshot) => {
        const fetched: VariationMasterOption[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            name: d.data().name || '',
          }))
          .filter((v) => Boolean(v.name));
        fetched.sort((a, b) => a.name.localeCompare(b.name));
        setVariationMaster(fetched);
      },
      (err) => console.error('Error fetching variations:', err)
    );
    return () => unsub();
  }, []);

  // Variation form helpers shared between Add Item and Edit Item
  const parseDraftValues = (existingValues: string[], draftText?: string): string[] => {
    const parts = (draftText || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    const merged = [...existingValues];
    for (const p of parts) {
      if (!merged.some((ev) => ev.toLowerCase() === p.toLowerCase())) {
        merged.push(p);
      }
    }
    return merged;
  };

  const finalizeVariationsForSave = (drafts: ItemVariationDraft[]): ItemVariation[] => {
    const result: ItemVariation[] = [];
    for (const d of drafts) {
      const mergedValues = parseDraftValues(d.values || [], d.draftValue);
      const varName = d.variationName?.trim();
      if (varName && mergedValues.length > 0) {
        result.push({
          variationId: d.variationId || '',
          variationName: varName,
          values: mergedValues,
        });
      }
    }
    return result;
  };

  const renderVariationsEditor = (
    variationsList: ItemVariationDraft[],
    setVariationsList: (next: ItemVariationDraft[]) => void
  ) => {
    const variationOptions: CustomSelectOption[] = variationMaster.map((v) => ({
      value: v.id,
      label: v.name,
    }));

    const handleAddRow = () => {
      if (variationMaster.length === 0) {
        toast.warning('No Variations Found', 'Please create variations on the Variations page first.');
        return;
      }
      const firstUnused =
        variationMaster.find(
          (vm) => !variationsList.some((row) => row.variationId === vm.id || row.variationName.toLowerCase() === vm.name.toLowerCase())
        ) || variationMaster[0];
      setVariationsList([
        ...variationsList,
        {
          variationId: firstUnused.id,
          variationName: firstUnused.name,
          values: [],
          draftValue: '',
          isSaved: false,
        },
      ]);
    };

    const handleCommitValue = (idx: number) => {
      const target = variationsList[idx];
      if (!target) return;
      const merged = parseDraftValues(target.values || [], target.draftValue);
      const next = variationsList.map((row, i) =>
        i === idx ? { ...row, values: merged, draftValue: '' } : row
      );
      setVariationsList(next);
    };

    const handleSaveRow = (idx: number) => {
      const target = variationsList[idx];
      if (!target) return;
      const merged = parseDraftValues(target.values || [], target.draftValue);
      if (!target.variationName?.trim()) {
        toast.warning('Select Variation', 'Please select a variation name.');
        return;
      }
      if (merged.length === 0) {
        toast.warning('Add Values', `Please add at least one value for ${target.variationName}.`);
        return;
      }
      const next = variationsList.map((row, i) =>
        i === idx ? { ...row, values: merged, draftValue: '', isSaved: true } : row
      );
      setVariationsList(next);
    };

    return (
      <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sliders size={14} className="text-[#02626D]" />
            <span className="text-xs font-bold text-slate-800">Product Variations</span>
          </div>
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#02626D] hover:bg-[#014d56] text-white shadow-2xs transition-colors cursor-pointer"
          >
            <Plus size={12} />
            <span>Add Variation</span>
          </button>
        </div>

        {variationMaster.length === 0 && variationsList.length === 0 && (
          <p className="text-[11px] text-slate-500">
            No variations defined yet.{' '}
            <Link href="/variations" className="text-[#02626D] font-bold underline">
              Create Variations
            </Link>{' '}
            (e.g. Size, Weight) to select them here.
          </p>
        )}

        {variationsList.length > 0 && (
          <div className="space-y-2">
            {variationsList.map((vRow, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl border bg-white space-y-2 ${
                  vRow.isSaved ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200'
                }`}
              >
                {vRow.isSaved ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">{vRow.variationName}:</span>
                        {vRow.values.map((val, vIdx) => (
                          <span
                            key={vIdx}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-teal-50 text-[#02626D] border border-teal-200 text-[10.5px] font-bold"
                          >
                            {val}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setVariationsList(
                            variationsList.map((r, i) => (i === idx ? { ...r, isSaved: false } : r))
                          )
                        }
                        className="p-1 text-slate-400 hover:text-[#02626D] rounded-lg hover:bg-teal-50 cursor-pointer"
                        title="Edit variation values"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setVariationsList(variationsList.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                        title="Remove variation"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                          Select Variation
                        </label>
                        <CustomSelect
                          options={
                            variationOptions.length > 0
                              ? variationOptions
                              : vRow.variationName
                                ? [{ value: vRow.variationId || vRow.variationName, label: vRow.variationName }]
                                : [{ value: '', label: 'Select Variation' }]
                          }
                          value={vRow.variationId || ''}
                          onChange={(val) => {
                            const found = variationMaster.find((vm) => vm.id === val);
                            setVariationsList(
                              variationsList.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      variationId: found?.id || val,
                                      variationName: found?.name || r.variationName,
                                    }
                                  : r
                              )
                            );
                          }}
                          className="w-full"
                          buttonClassName="w-full"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setVariationsList(variationsList.filter((_, i) => i !== idx))}
                        className="mt-4 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Remove variation"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                        Values for {vRow.variationName || 'Variation'} (e.g. 25, 32, 45)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Type value(s) e.g. 25, 32, 45 and click Add"
                          value={vRow.draftValue || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val.endsWith(',')) {
                              const merged = parseDraftValues(vRow.values || [], val);
                              setVariationsList(
                                variationsList.map((r, i) =>
                                  i === idx ? { ...r, values: merged, draftValue: '' } : r
                                )
                              );
                            } else {
                              setVariationsList(
                                variationsList.map((r, i) =>
                                  i === idx ? { ...r, draftValue: val } : r
                                )
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCommitValue(idx);
                            }
                          }}
                          className="flex-1 h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-[#f7f7f8] focus:bg-white focus:outline-none focus:border-[#02626D]"
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitValue(idx)}
                          className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>

                      {vRow.values.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {vRow.values.map((val, vIdx) => (
                            <span
                              key={vIdx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-[#02626D] border border-teal-200 text-[11px] font-bold"
                            >
                              <span>{val}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setVariationsList(
                                    variationsList.map((r, i) =>
                                      i === idx
                                        ? { ...r, values: r.values.filter((_, vi) => vi !== vIdx) }
                                        : r
                                    )
                                  )
                                }
                                className="text-[#02626D]/70 hover:text-rose-600 cursor-pointer"
                              >
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleSaveRow(idx)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Check size={12} />
                        <span>Save Variation</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Compress image on file choose (NO upload until Save click)
  const handleImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isEditMode: boolean = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsCompressing(true);
      const compressedBase64 = await compressImageTo60KB(file);
      setPendingImageBase64(compressedBase64);
      setPendingFileName(file.name);

      if (isEditMode) {
        setEditItemForm((prev) => ({ ...prev, imageUrl: compressedBase64 }));
      } else {
        setNewItem((prev) => ({ ...prev, imageUrl: compressedBase64 }));
      }
    } catch (err) {
      console.error('Image compression failed:', err);
      toast.error('Image Processing Failed', 'Failed to process image. Please try a different image.');
    } finally {
      setIsCompressing(false);
    }
  };

  // Quick Toggle Favourite directly from table or modal
  const handleToggleFavorite = async (e: React.MouseEvent, item: ItemRecord) => {
    e.stopPropagation();
    try {
      const nextFav = !item.isFavorite;
      await updateDoc(doc(db, 'items', item.id), {
        isFavorite: nextFav,
        updatedAt: serverTimestamp(),
      });
      toast.success(
        nextFav ? '⭐ Added to Favourites' : 'Removed from Favourites',
        `"${item.name}" ${nextFav ? 'marked as favourite.' : 'removed from favourites.'}`
      );
    } catch (err) {
      console.error('Failed to toggle favourite:', err);
      toast.error('Update Failed', 'Failed to update favourite status.');
    }
  };

  // Handle Add Item (Upload to ImageKit ON CLICK OF SAVE)
  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name || !newItem.price) return;

    try {
      setIsSubmitting(true);
      let finalImageUrl = newItem.imageUrl || '';

      if (pendingImageBase64) {
        finalImageUrl = await uploadToImageKit(
          pendingImageBase64,
          `${Date.now()}_${pendingFileName || 'item.jpg'}`
        );
      }

      const nextNumber = items.length + 1;
      const nextCode = `ITM-${String(nextNumber).padStart(3, '0')}`;

      // Clean slot weights map
      const slotWeightsToSave = {
        '9:00 AM - 12:00 PM': newItem.slotAllowedWeights?.['9:00 AM - 12:00 PM'] ? parseFloat(String(newItem.slotAllowedWeights['9:00 AM - 12:00 PM'])) || 0 : 0,
        '12:00 PM - 3:00 PM': newItem.slotAllowedWeights?.['12:00 PM - 3:00 PM'] ? parseFloat(String(newItem.slotAllowedWeights['12:00 PM - 3:00 PM'])) || 0 : 0,
        '3:00 PM - 6:00 PM': newItem.slotAllowedWeights?.['3:00 PM - 6:00 PM'] ? parseFloat(String(newItem.slotAllowedWeights['3:00 PM - 6:00 PM'])) || 0 : 0,
        '6:00 PM - 9:00 PM': newItem.slotAllowedWeights?.['6:00 PM - 9:00 PM'] ? parseFloat(String(newItem.slotAllowedWeights['6:00 PM - 9:00 PM'])) || 0 : 0,
      };

      await addDoc(collection(db, 'items'), {
        code: nextCode,
        name: newItem.name,
        price: parseFloat(newItem.price) || 0,
        piecePrice: newItem.piecePrice ? parseFloat(String(newItem.piecePrice)) || 0 : 0,
        piecesPerKg: newItem.piecesPerKg ? parseFloat(String(newItem.piecesPerKg)) || 0 : 0,
        category: newItem.category || (categories[0]?.name || 'Sweets'),
        unit: newItem.unit,
        manufacturingUnitName: newItem.manufacturingUnitName || (mfgUnits[0]?.name || 'N/A'),
        packingUnitName: newItem.packingUnitName || (pckUnits[0]?.name || 'N/A'),
        imageUrl: finalImageUrl,
        intimateBeforeOneDay: Boolean(newItem.intimateBeforeOneDay),
        isFavorite: Boolean(newItem.isFavorite),
        variations: finalizeVariationsForSave(newItem.variations || []),
        slotAllowedWeights: slotWeightsToSave,
        status: newItem.status,
        createdAt: serverTimestamp(),
      });

      setIsAddItemModalOpen(false);
      setNewItem(emptyItemForm);
      setPendingImageBase64('');
      setPendingFileName('');
      toast.success('Product Added', `"${newItem.name}" has been created successfully.`);
    } catch (err: any) {
      console.error('Failed to add item:', err);
      setFirebaseError(err?.message || 'Failed to save item');
      toast.error('Save Failed', err?.message || 'Failed to save item');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit Item Modal with current item values populated
  const handleOpenEditItemModal = (item: ItemRecord) => {
    setEditingItem(item);
    setEditItemForm({
      name: item.name || '',
      price: item.price !== undefined ? String(item.price) : '',
      piecePrice: item.piecePrice !== undefined && item.piecePrice !== null ? String(item.piecePrice) : '',
      piecesPerKg: item.piecesPerKg !== undefined && item.piecesPerKg !== null ? String(item.piecesPerKg) : '',
      category: item.category || (categories[0]?.name || 'Sweets'),
      unit: item.unit || 'KG',
      manufacturingUnitName: item.manufacturingUnitName || (mfgUnits[0]?.name || 'N/A'),
      packingUnitName: item.packingUnitName || (pckUnits[0]?.name || 'N/A'),
      imageUrl: item.imageUrl || '',
      intimateBeforeOneDay: Boolean(item.intimateBeforeOneDay),
      isFavorite: Boolean(item.isFavorite),
      variations: Array.isArray(item.variations)
        ? item.variations.map((v) => ({
            variationId: v.variationId || '',
            variationName: v.variationName || '',
            values: Array.isArray(v.values) ? [...v.values] : [],
            draftValue: '',
            isSaved: true,
          }))
        : [],
      slotAllowedWeights: {
        '9:00 AM - 12:00 PM': item.slotAllowedWeights?.['9:00 AM - 12:00 PM'] !== undefined ? String(item.slotAllowedWeights['9:00 AM - 12:00 PM']) : '',
        '12:00 PM - 3:00 PM': item.slotAllowedWeights?.['12:00 PM - 3:00 PM'] !== undefined ? String(item.slotAllowedWeights['12:00 PM - 3:00 PM']) : '',
        '3:00 PM - 6:00 PM': item.slotAllowedWeights?.['3:00 PM - 6:00 PM'] !== undefined ? String(item.slotAllowedWeights['3:00 PM - 6:00 PM']) : '',
        '6:00 PM - 9:00 PM': item.slotAllowedWeights?.['6:00 PM - 9:00 PM'] !== undefined ? String(item.slotAllowedWeights['6:00 PM - 9:00 PM']) : '',
      },
      status: item.status || 'Active',
    });
    setPendingImageBase64('');
    setPendingFileName('');
  };

  // Handle Edit Item (Upload to ImageKit ON CLICK OF SAVE)
  const handleUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editItemForm.name) return;

    try {
      setIsSubmitting(true);
      let finalImageUrl = editItemForm.imageUrl || '';

      if (pendingImageBase64) {
        finalImageUrl = await uploadToImageKit(
          pendingImageBase64,
          `${Date.now()}_${pendingFileName || 'item.jpg'}`
        );
      }

      const slotWeightsToSave = {
        '9:00 AM - 12:00 PM': editItemForm.slotAllowedWeights?.['9:00 AM - 12:00 PM'] ? parseFloat(String(editItemForm.slotAllowedWeights['9:00 AM - 12:00 PM'])) || 0 : 0,
        '12:00 PM - 3:00 PM': editItemForm.slotAllowedWeights?.['12:00 PM - 3:00 PM'] ? parseFloat(String(editItemForm.slotAllowedWeights['12:00 PM - 3:00 PM'])) || 0 : 0,
        '3:00 PM - 6:00 PM': editItemForm.slotAllowedWeights?.['3:00 PM - 6:00 PM'] ? parseFloat(String(editItemForm.slotAllowedWeights['3:00 PM - 6:00 PM'])) || 0 : 0,
        '6:00 PM - 9:00 PM': editItemForm.slotAllowedWeights?.['6:00 PM - 9:00 PM'] ? parseFloat(String(editItemForm.slotAllowedWeights['6:00 PM - 9:00 PM'])) || 0 : 0,
      };

      const itemRef = doc(db, 'items', editingItem.id);
      await updateDoc(itemRef, {
        name: editItemForm.name,
        price: parseFloat(editItemForm.price) || 0,
        piecePrice: editItemForm.piecePrice ? parseFloat(String(editItemForm.piecePrice)) || 0 : 0,
        piecesPerKg: editItemForm.piecesPerKg ? parseFloat(String(editItemForm.piecesPerKg)) || 0 : 0,
        category: editItemForm.category,
        unit: editItemForm.unit,
        manufacturingUnitName: editItemForm.manufacturingUnitName,
        packingUnitName: editItemForm.packingUnitName,
        imageUrl: finalImageUrl,
        intimateBeforeOneDay: Boolean(editItemForm.intimateBeforeOneDay),
        isFavorite: Boolean(editItemForm.isFavorite),
        variations: finalizeVariationsForSave(editItemForm.variations || []),
        slotAllowedWeights: slotWeightsToSave,
        status: editItemForm.status,
        updatedAt: serverTimestamp(),
      });

      setEditingItem(null);
      setPendingImageBase64('');
      setPendingFileName('');
      toast.success('Product Updated', `"${editItemForm.name}" updated successfully.`);
    } catch (err: any) {
      console.error('Failed to update item:', err);
      setFirebaseError(err?.message || 'Failed to update item');
      toast.error('Update Failed', err?.message || 'Failed to update item');
    } finally {
      setIsSubmitting(false);
    }
  };

  const editItemItemFormPrice = (val: string) => {
    return parseFloat(val) || 0;
  };

  // Download Sample Excel Template
  const handleDownloadSampleExcel = () => {
    const sampleData = [
      {
        'Item Name': 'Special Mysore Pak',
        'Price': 480,
        'Category': categories[0]?.name || 'Sweets',
        'Unit': 'KG',
        'Manufacturing Unit': mfgUnits[0]?.name || 'Main Factory',
        'Packing Unit': pckUnits[0]?.name || 'Central Packing Unit',
        'Status': 'Active',
      },
      {
        'Item Name': 'Kaju Katli',
        'Price': 950,
        'Category': categories[0]?.name || 'Sweets',
        'Unit': 'KG',
        'Manufacturing Unit': mfgUnits[0]?.name || 'Main Factory',
        'Packing Unit': pckUnits[0]?.name || 'Central Packing Unit',
        'Status': 'Active',
      },
      {
        'Item Name': 'Motichoor Ladoo',
        'Price': 380,
        'Category': categories[0]?.name || 'Sweets',
        'Unit': 'KG',
        'Manufacturing Unit': mfgUnits[0]?.name || 'Main Factory',
        'Packing Unit': pckUnits[0]?.name || 'Central Packing Unit',
        'Status': 'Active',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Sample Items');
    XLSX.writeFile(workbook, 'sample_items_template.xlsx');
  };

  // Standard Excel Catalog Export
  const handleExportStandard = () => {
    if (!items || items.length === 0) {
      toast.error('Export Failed', 'No products available to export.');
      return;
    }
    try {
      const exportList = filteredItems.length > 0 ? filteredItems : items;
      const data = exportList.map((item) => ({
        'Code': item.code || '',
        'Name': item.name || '',
        'Category': item.category || '',
        'Price (₹)': item.price ?? 0,
        'Piece Price (₹)': item.piecePrice ?? '',
        'Pieces Per Kg': item.piecesPerKg ?? '',
        'Unit': item.unit || '',
        'Status': item.status || 'Active',
        'Manufacturing Unit': item.manufacturingUnitName || '',
        'Packing Unit': item.packingUnitName || '',
        'POS Price (₹)': item.posPrice ?? '',
        'POS Available': item.posAvailable ? 'Yes' : 'No',
        'POS Tax (%)': item.posTaxPercent ?? '',
      }));

      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Products Catalog');
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `products_catalog_${today}.xlsx`);
      toast.success('Export Successful', `Exported ${exportList.length} products to Excel.`);
    } catch (err: unknown) {
      console.error('Export error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to export products catalog.';
      toast.error('Export Failed', msg);
    }
  };

  // Meta Commerce Excel Export (Facebook & Instagram Catalog format)
  const handleExportMetaCommerce = () => {
    if (!items || items.length === 0) {
      toast.error('Export Failed', 'No products available to export.');
      return;
    }
    try {
      const exportList = filteredItems.length > 0 ? filteredItems : items;
      const count = exportMetaCommerceExcel(exportList);
      toast.success(
        'Meta Commerce Export Complete',
        `Successfully exported ${count} products in Meta Commerce Excel format.`
      );
    } catch (err: unknown) {
      console.error('Meta Commerce export error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to export Meta Commerce catalog.';
      toast.error('Meta Export Failed', msg);
    }
  };

  // Handle Excel File Upload & Parse
  const handleExcelFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBulkFileName(file.name);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rawData: any[] = XLSX.utils.sheet_to_json(ws);

        const parsed: BulkParsedItem[] = rawData.map((row) => {
          const catRaw = String(row['Category'] || row['category'] || row['Category Name'] || '').trim();
          const mfgRaw = String(row['Manufacturing Unit'] || row['manufacturingUnit'] || row['Mfg Unit'] || '').trim();
          const pckRaw = String(row['Packing Unit'] || row['packingUnit'] || row['Pck Unit'] || '').trim();

          return {
            name: String(row['Item Name'] || row['ItemName'] || row['name'] || 'Unnamed Item').trim(),
            price: parseFloat(row['Price'] || row['price'] || 0) || 0,
            piecePrice: parseFloat(row['Piece Price'] || row['piecePrice'] || row['Per Piece Price'] || 0) || 0,
            piecesPerKg: parseFloat(row['Pieces Per Kg'] || row['piecesPerKg'] || row['Pieces Per KG'] || 0) || 0,
            category: catRaw || 'Not Provided',
            unit: (row['Unit'] || row['unit'] || 'KG') as any,
            manufacturingUnitName: mfgRaw || 'Not Provided',
            packingUnitName: pckRaw || 'Not Provided',
            status: (row['Status'] || row['status'] || 'Active') as any,
          };
        });

        setBulkParsedItems(parsed);
      } catch (err) {
        console.error('Failed to parse Excel file:', err);
        toast.error('Excel Parsing Failed', 'Failed to parse Excel file. Please use the sample template.');
      }
    };

    reader.readAsBinaryString(file);
  };

  // Submit Bulk Items to Firebase (Auto-creating Categories, Manufacturing Units, Packing Units if missing, without duplicates)
  const handleSaveBulkItems = async () => {
    if (bulkParsedItems.length === 0) return;

    try {
      setIsSubmitting(true);

      // Track existing items/entities to prevent duplicate doc creation during bulk upload
      const existingCategoryNames = new Set(categories.map((c) => c.name.trim().toLowerCase()));
      const existingMfgNames = new Set(mfgUnits.map((m) => m.name.trim().toLowerCase()));
      const existingPckNames = new Set(pckUnits.map((p) => p.name.trim().toLowerCase()));

      let newCategoryCount = existingCategoryNames.size;
      let newMfgCount = existingMfgNames.size;
      let newPckCount = existingPckNames.size;

      for (const item of bulkParsedItems) {
        const catName = item.category || 'Not Provided';
        const catLower = catName.toLowerCase();
        if (!existingCategoryNames.has(catLower)) {
          existingCategoryNames.add(catLower);
          newCategoryCount++;
          await addDoc(collection(db, 'categories'), {
            name: catName,
            icon: '📦',
            status: 'Active',
            createdAt: serverTimestamp(),
          });
        }

        const mfgName = item.manufacturingUnitName || 'Not Provided';
        const mfgLower = mfgName.toLowerCase();
        if (!existingMfgNames.has(mfgLower)) {
          existingMfgNames.add(mfgLower);
          newMfgCount++;
          const nextMfgCode = `MFG-${String(newMfgCount).padStart(3, '0')}`;
          await addDoc(collection(db, 'manufacturing_units'), {
            name: mfgName,
            code: nextMfgCode,
            status: 'Active',
            createdAt: serverTimestamp(),
          });
        }

        const pckName = item.packingUnitName || 'Not Provided';
        const pckLower = pckName.toLowerCase();
        if (!existingPckNames.has(pckLower)) {
          existingPckNames.add(pckLower);
          newPckCount++;
          const nextPckCode = `PCK-${String(newPckCount).padStart(3, '0')}`;
          await addDoc(collection(db, 'packing_units'), {
            name: pckName,
            code: nextPckCode,
            status: 'Active',
            createdAt: serverTimestamp(),
          });
        }
      }

      let currentCount = items.length;

      for (const item of bulkParsedItems) {
        currentCount++;
        const nextCode = `ITM-${String(currentCount).padStart(3, '0')}`;

        await addDoc(collection(db, 'items'), {
          code: nextCode,
          name: item.name,
          price: item.price,
          piecePrice: item.piecePrice || 0,
          piecesPerKg: item.piecesPerKg || 0,
          category: item.category || 'Not Provided',
          unit: item.unit,
          manufacturingUnitName: item.manufacturingUnitName || 'Not Provided',
          packingUnitName: item.packingUnitName || 'Not Provided',
          imageUrl: '',
          status: item.status,
          createdAt: serverTimestamp(),
        });
      }

      setIsBulkUploadModalOpen(false);
      setBulkParsedItems([]);
      setBulkFileName('');
    } catch (err: any) {
      console.error('Failed to bulk upload items:', err);
      setFirebaseError(err?.message || 'Failed bulk upload');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Add Category Submit
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.name) return;

    try {
      setIsSubmitting(true);
      await addDoc(collection(db, 'categories'), {
        name: newCategory.name,
        icon: newCategory.icon || '🍰',
        status: newCategory.status,
        createdAt: serverTimestamp(),
      });

      setIsAddCategoryModalOpen(false);
      setNewCategory(emptyCategoryForm);
    } catch (err: any) {
      console.error('Failed to add category:', err);
      setFirebaseError(err?.message || 'Failed to save category');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Item
  const handleConfirmDeleteItem = async () => {
    if (!deletingItem) return;

    try {
      setIsDeleting(true);
      await deleteDoc(doc(db, 'items', deletingItem.id));
      setDeletingItem(null);
    } catch (err: any) {
      console.error('Failed to delete item:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  // Delete Category
  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) return;

    try {
      setIsDeleting(true);
      await deleteDoc(doc(db, 'categories', deletingCategory.id));
      setDeletingCategory(null);
    } catch (err: any) {
      console.error('Failed to delete category:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const [currentPage, setCurrentPage] = useState(1);

  // Filtered items
  const filteredItems = items.filter((item) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      item.name.toLowerCase().includes(term) ||
      item.code.toLowerCase().includes(term) ||
      item.category.toLowerCase().includes(term);

    const matchesStatus =
      statusFilter === 'All' ? true : item.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  // Reset pagination on search or filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  const paginatedItems = filteredItems.slice((currentPage - 1) * 45, currentPage * 45);

  // Custom Select Dropdowns Options
  const categoryOptions: CustomSelectOption[] = categories.map((c) => ({
    value: c.name,
    label: `${c.icon} ${c.name}`,
  }));

  const unitOptions: CustomSelectOption[] = [
    { value: 'KG', label: 'KG (Kilogram)' },
    { value: 'Piece', label: 'Piece' },
    { value: 'Packet', label: 'Packet' },
    { value: 'Litre', label: 'Litre' },
  ];

  const mfgUnitOptions: CustomSelectOption[] = mfgUnits.length > 0
    ? mfgUnits.map((u) => ({ value: u.name, label: u.name }))
    : [{ value: 'Not Provided', label: 'Not Provided' }];

  const pckUnitOptions: CustomSelectOption[] = pckUnits.length > 0
    ? pckUnits.map((u) => ({ value: u.name, label: u.name }))
    : [{ value: 'Not Provided', label: 'Not Provided' }];

  const statusFilterOptions: CustomSelectOption[] = [
    { value: 'All', label: 'All Statuses' },
    { value: 'Active', label: 'Active Only', badge: 'Active' },
    { value: 'Inactive', label: 'Inactive Only', badge: 'Inactive' },
  ];

  const statusModalOptions: CustomSelectOption[] = [
    { value: 'Active', label: 'Active' },
    { value: 'Inactive', label: 'Inactive' },
  ];

  const categoryIconOptions = ['🍰', '🍬', '🍪', '🥛', '📦', '🥤', '🎁', '🍨', '🍿'];

  return (
    <div className="w-full flex flex-col gap-4 text-slate-800">

      {/* ── 1. SHOPIFY POLARIS PAGE TITLE & ACTION BAR ────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <Tag size={22} className="text-slate-800 stroke-[1.75]" />
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Products</h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportStandard}
            className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
            title="Export products catalog to Excel"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
          <button
            onClick={handleExportMetaCommerce}
            className="bg-white hover:bg-slate-50 text-[#02626D] text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#02626D]/30 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5 hover:border-[#02626D]"
            title="Export catalog in Meta Commerce (Facebook & Instagram Shop) Excel format"
          >
            <FileSpreadsheet size={13} className="text-[#02626D]" />
            <span>Meta Commerce Export</span>
          </button>
          <button
            onClick={() => setIsBulkUploadModalOpen(true)}
            className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Upload size={13} />
            <span>Import</span>
          </button>
          <button
            onClick={() => setActiveTab(activeTab === 'items' ? 'categories' : 'items')}
            className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span>More actions</span>
            <ChevronDown size={13} />
          </button>

          <button
            onClick={() => setIsAddItemModalOpen(true)}
            className="bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>Add product</span>
          </button>
        </div>
      </div>

      {/* ── 2. SHOPIFY METRICS BANNER CARD (3 Columns) ───────────────────── */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y md:divide-y-0 md:divide-x divide-slate-200 flex flex-col md:flex-row overflow-hidden">
        {/* Metric 1 */}
        <div className="p-4 flex-1 space-y-1">
          <div className="flex items-center gap-1 text-xs text-slate-500 font-medium">
            <span className="border border-slate-200 rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
              <Calendar size={11} /> 30 days
            </span>
          </div>
          <div className="pt-1">
            <p className="text-xs text-slate-500 font-medium underline decoration-dotted">Average sell-through rate</p>
            <p className="text-lg font-semibold text-slate-900 mt-0.5">3.98% —</p>
          </div>
        </div>

        {/* Metric 2 */}
        <div className="p-4 flex-1 space-y-1">
          <p className="text-xs text-slate-500 font-medium underline decoration-dotted">Products by days of inventory remaining</p>
          <p className="text-xs text-slate-400 font-normal mt-2">No data</p>
        </div>

        {/* Metric 3 */}
        <div className="p-4 flex-1 space-y-1">
          <p className="text-xs text-slate-500 font-medium underline decoration-dotted">ABC product analysis</p>
          <div className="flex items-center gap-4 text-xs font-semibold text-slate-800 mt-2">
            <span className="underline decoration-indigo-500">$0.00 A</span>
            <span className="underline decoration-purple-500">$0.00 B</span>
            <span className="underline decoration-slate-400">$0.00 C</span>
          </div>
        </div>
      </div>

      {/* ── 3. DATA CARD CONTAINER & FILTER TOOLBAR ───────────────────────── */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {/* Search and Filter Bar Header */}
        <div className="p-3 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button className="bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-200 flex items-center gap-1.5">
              <span>All</span>
              <ChevronDown size={12} className="text-slate-400" />
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto flex-1 max-w-lg">
            <div className="relative w-full">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search and filter"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 bg-[#f7f7f8] focus:bg-white text-slate-800"
              />
            </div>
            <button className="p-1.5 text-slate-500 hover:text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
              <Filter size={14} />
            </button>
          </div>
        </div>

        {/* ── Table Section ─────────────────────────────────────────────────── */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-[#f7f7f8] border-b border-slate-200 text-[11px] font-semibold text-[#5c5f62] tracking-normal">
                <th className="py-2.5 px-3 w-8 text-center">
                  <Star size={13} className="text-amber-400 mx-auto" />
                </th>
                <th className="py-2.5 px-4 w-10 text-center">
                  <input type="checkbox" className="rounded border-slate-300 text-slate-800 focus:ring-0 cursor-pointer" />
                </th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Inventory</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-center">Channels</th>
                <th className="py-2.5 px-4 text-center">Slot Capacities</th>
                <th className="py-2.5 px-4">Vendor / Unit</th>
                <th className="py-2.5 px-4 text-right pr-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin text-slate-600" />
                      <span>Loading products...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2 py-4">
                      <Package size={28} className="text-slate-300" />
                      <p className="font-semibold text-slate-600">No products found</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item, idx) => {
                  const bgColors = ['bg-amber-100 text-amber-800 border-amber-200', 'bg-emerald-100 text-emerald-800 border-emerald-200', 'bg-purple-100 text-purple-800 border-purple-200', 'bg-sky-100 text-sky-800 border-sky-200', 'bg-rose-100 text-rose-800 border-rose-200'];
                  const thumbnailBg = bgColors[idx % bgColors.length];

                  return (
                    <tr key={item.id} className="hover:bg-[#f7f7f8] transition-colors border-b border-slate-100">
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => handleToggleFavorite(e, item)}
                          className="p-1 rounded-md hover:bg-amber-50 transition-colors cursor-pointer"
                          title={item.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                        >
                          <Star
                            size={15}
                            className={item.isFavorite ? 'text-amber-400 fill-amber-400' : 'text-slate-300 hover:text-amber-400'}
                          />
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input type="checkbox" className="rounded border-slate-300 text-slate-800 focus:ring-0 cursor-pointer" />
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        <div className="flex items-center gap-2.5">
                          {/* Thumbnail Icon container */}
                          <div className="relative w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden flex-shrink-0 shadow-2xs">
                            <Image
                              src={item.imageUrl || '/prd-img.jpeg'}
                              alt={item.name}
                              fill
                              sizes="32px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate">{item.name}</span>
                              <span className="text-[10px] text-slate-400 font-mono">({item.code})</span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="text-[11px] text-slate-600 font-medium">₹ {item.price} / {item.unit}</span>
                              {Boolean(item.piecePrice) && (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-teal-50 text-[#02626D] border border-teal-200 font-semibold" title="Per piece price">
                                  ₹{item.piecePrice}/pc
                                </span>
                              )}
                              {Boolean(item.piecesPerKg) && (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold" title="Pieces per KG">
                                  {item.piecesPerKg} pcs/kg
                                </span>
                              )}
                              {Array.isArray(item.variations) && item.variations.map((v, vIdx) => (
                                <span
                                  key={vIdx}
                                  className="text-[9.5px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold"
                                  title={`${v.variationName}: ${v.values?.join(', ')}`}
                                >
                                  {v.variationName}: {v.values?.join(', ')}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="bg-[#e3f5e1] text-[#14532d] border border-[#c3ebbf] font-semibold text-[11px] rounded-full px-2.5 py-0.5 inline-flex items-center gap-1">
                          Active
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={item.price > 0 ? "text-rose-700 font-semibold" : "text-slate-700"}>
                          0 in stock
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {item.category || 'Personal Care'}
                      </td>
                      <td className="py-3 px-4 text-center text-slate-600 font-medium">9</td>
                      <td className="py-3 px-4 text-center text-slate-600 font-medium">
                        {item.slotAllowedWeights && Object.values(item.slotAllowedWeights).some((w) => parseFloat(String(w)) > 0) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-[#02626D] border border-teal-200 text-[10px] font-semibold">
                            <Clock size={11} /> 4 Slots Set
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Default</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {item.manufacturingUnitName || 'Pattabiram First'}
                      </td>
                      <td className="py-3 px-4 text-right pr-6">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setViewItem(item)}
                            className="p-1 text-slate-400 hover:text-slate-800 transition-colors"
                            title="View"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            onClick={() => handleOpenEditItemModal(item)}
                            className="p-1 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                            title="Edit Item"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => setDeletingItem(item)}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                            title="Delete"
                          >
                            <Trash2 size={14} />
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

        {/* 45 Items Per Page Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredItems.length}
          pageSize={45}
          onPageChange={setCurrentPage}
        />
      </div>


      {/* ── 4. Tab Content 2: Categories ──────────────────────────── */}
      {activeTab === 'categories' && (
        categories.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 border border-slate-200/90 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto text-xl font-bold">
              📂
            </div>
            <h3 className="text-base font-bold text-slate-800">No Categories Found</h3>
            <p className="text-sm text-slate-500 max-w-sm mx-auto">
              You haven't created any categories yet. Click "+ Add Category" above to add your custom categories.
            </p>
            <button
              onClick={() => setIsAddCategoryModalOpen(true)}
              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition-all shadow-xs cursor-pointer"
            >
              <Plus size={15} />
              <span>Add First Category</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-2xl flex items-center justify-center flex-shrink-0 shadow-2xs">
                    {cat.icon}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{cat.name}</h3>
                    <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full inline-block mt-1">
                      {cat.status}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => setDeletingCategory(cat)}
                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer flex-shrink-0"
                  title="Delete Category"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {/* ── 5. Add Item Modal ──────────────────────────────────────── */}
      {isAddItemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Add New Item</h3>
              <button onClick={() => setIsAddItemModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddItem} className="space-y-3.5">
              {/* Image Upload (<60KB + ImageKit on Save) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Image (Optional - Auto Compressed &lt;60KB)
                </label>
                <div className="flex items-center gap-3">
                  <div className="relative w-14 h-14 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                    <Image
                      src={newItem.imageUrl || '/prd-img.jpeg'}
                      alt="Preview"
                      fill
                      className="object-contain p-1"
                    />
                  </div>
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageSelect(e, false)}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-600 hover:file:bg-indigo-100 cursor-pointer"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Image compresses to &lt;60KB and uploads to ImageKit when you click Save.</p>
                  </div>
                </div>
              </div>

              {/* Favorite Toggle */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/60 border border-amber-200/80">
                <div className="flex items-center gap-2">
                  <Star size={16} className={newItem.isFavorite ? 'text-amber-400 fill-amber-400' : 'text-slate-400'} />
                  <div>
                    <label htmlFor="addItemFavoriteToggle" className="block text-xs font-bold text-slate-800 cursor-pointer">
                      ⭐ Add to Favourites
                    </label>
                    <p className="text-[10px] text-slate-500">Favourites appear first in product tile lists during order creation.</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  id="addItemFavoriteToggle"
                  checked={newItem.isFavorite}
                  onChange={(e) => setNewItem({ ...newItem, isFavorite: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 cursor-pointer accent-amber-500"
                />
              </div>

              {/* Item Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Special Mysore Pak"
                  value={newItem.name}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Price & Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="450.00"
                    value={newItem.price}
                    onChange={(e) => setNewItem({ ...newItem, price: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit *</label>
                  <CustomSelect
                    options={unitOptions}
                    value={newItem.unit}
                    onChange={(val) => setNewItem({ ...newItem, unit: val as any })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
              </div>

              {/* Per Piece Price & Per KG How Many Pieces */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-teal-50/60 rounded-xl border border-teal-100">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-teal-950">Per Piece Price (₹)</label>
                    <span className="text-[10px] text-teal-700 font-semibold bg-teal-100/70 px-1.5 py-0.2 rounded">Box Slot</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 25.00"
                    value={newItem.piecePrice}
                    onChange={(e) => setNewItem({ ...newItem, piecePrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-teal-200 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                  />
                  <p className="text-[9.5px] text-teal-700/80 mt-1">Price per individual piece in boxes</p>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-teal-950">Pieces Per KG</label>
                    <span className="text-[10px] text-teal-700 font-semibold bg-teal-100/70 px-1.5 py-0.2 rounded">Mfg Scale</span>
                  </div>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    placeholder="e.g. 20"
                    value={newItem.piecesPerKg}
                    onChange={(e) => setNewItem({ ...newItem, piecesPerKg: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-teal-200 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                  />
                  <p className="text-[9.5px] text-teal-700/80 mt-1">How many pieces make 1 KG for Mfg</p>
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                <CustomSelect
                  options={categoryOptions.length > 0 ? categoryOptions : [{ value: 'Sweets', label: '🍰 Sweets' }]}
                  value={newItem.category || (categories[0]?.name || 'Sweets')}
                  onChange={(val) => setNewItem({ ...newItem, category: val })}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>

              {/* Variations */}
              {renderVariationsEditor(newItem.variations || [], (next) =>
                setNewItem((prev) => ({ ...prev, variations: next }))
              )}

              {/* Weight Allowed Slots (4 Slots) */}
              <div className="p-3 rounded-xl bg-[#f7f7f8] border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800">
                    Weight Allowed per Time Slot (4 Slots)
                  </label>
                  <span className="text-[10px] font-medium text-slate-500">Max limit in {newItem.unit || 'KG'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { key: '9:00 AM - 12:00 PM', label: '9 AM - 12 PM' },
                    { key: '12:00 PM - 3:00 PM', label: '12 PM - 3 PM' },
                    { key: '3:00 PM - 6:00 PM', label: '3 PM - 6 PM' },
                    { key: '6:00 PM - 9:00 PM', label: '6 PM - 9 PM' },
                  ].map((slot) => (
                    <div key={slot.key} className="flex flex-col">
                      <label className="text-[10px] font-semibold text-slate-600 mb-1 truncate">{slot.label}</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="0"
                        value={newItem.slotAllowedWeights?.[slot.key as keyof typeof newItem.slotAllowedWeights] || ''}
                        onChange={(e) =>
                          setNewItem({
                            ...newItem,
                            slotAllowedWeights: {
                              ...newItem.slotAllowedWeights,
                              [slot.key]: e.target.value,
                            },
                          })
                        }
                        className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500 font-medium shadow-2xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Manufacturing Unit & Packing Unit Dropdowns */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Manufacturing Unit</label>
                  <CustomSelect
                    options={mfgUnitOptions}
                    value={newItem.manufacturingUnitName || (mfgUnits[0]?.name || 'Main Factory')}
                    onChange={(val) => setNewItem({ ...newItem, manufacturingUnitName: val })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Packing Unit</label>
                  <CustomSelect
                    options={pckUnitOptions}
                    value={newItem.packingUnitName || (pckUnits[0]?.name || 'Central Packing Unit')}
                    onChange={(val) => setNewItem({ ...newItem, packingUnitName: val })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
              </div>

              {/* Intimate 1 Day Before Toggle */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200/90">
                <div className="pr-2">
                  <label htmlFor="addItemIntimateToggle" className="block text-xs font-bold text-amber-950 cursor-pointer">
                    ⚡ Intimate 1 Day Before Manufacturing
                  </label>
                  <p className="text-[10px] text-amber-800 font-medium mt-0.5">
                    Displays advance preparation notice in Manufacturing Portal 1 day prior to production date.
                  </p>
                </div>
                <input
                  type="checkbox"
                  id="addItemIntimateToggle"
                  checked={newItem.intimateBeforeOneDay}
                  onChange={(e) => setNewItem({ ...newItem, intimateBeforeOneDay: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer flex-shrink-0"
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <CustomSelect
                  options={statusModalOptions}
                  value={newItem.status}
                  onChange={(val) => setNewItem({ ...newItem, status: val as any })}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddItemModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressing}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 5.1 Edit Item Modal ─────────────────────────────────────── */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">
                  <Pencil size={16} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Item</h3>
                  <p className="text-xs text-slate-400 font-mono">{editingItem.code}</p>
                </div>
              </div>
              <button onClick={() => setEditingItem(null)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateItem} className="space-y-3.5">
              {/* Image Upload (<60KB + ImageKit on Save) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Image (Optional - Auto Compressed &lt;60KB)
                </label>
                <div className="flex items-center gap-3">
                  <div className="relative w-14 h-14 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                    <Image
                      src={editItemForm.imageUrl || '/prd-img.jpeg'}
                      alt="Preview"
                      fill
                      className="object-contain p-1"
                    />
                  </div>
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageSelect(e, true)}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-600 hover:file:bg-indigo-100 cursor-pointer"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Image compresses to &lt;60KB and uploads to ImageKit when you click Save.</p>
                  </div>
                </div>
              </div>

              {/* Favorite Toggle */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/60 border border-amber-200/80">
                <div className="flex items-center gap-2">
                  <Star size={16} className={editItemForm.isFavorite ? 'text-amber-400 fill-amber-400' : 'text-slate-400'} />
                  <div>
                    <label htmlFor="editItemFavoriteToggle" className="block text-xs font-bold text-slate-800 cursor-pointer">
                      ⭐ Add to Favourites
                    </label>
                    <p className="text-[10px] text-slate-500">Favourites appear first in product tile lists during order creation.</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  id="editItemFavoriteToggle"
                  checked={editItemForm.isFavorite}
                  onChange={(e) => setEditItemForm({ ...editItemForm, isFavorite: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 cursor-pointer accent-amber-500"
                />
              </div>

              {/* Item Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  value={editItemForm.name}
                  onChange={(e) => setEditItemForm({ ...editItemForm, name: e.target.value })}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Price & Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={editItemForm.price}
                    onChange={(e) => setEditItemForm({ ...editItemForm, price: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit *</label>
                  <CustomSelect
                    options={unitOptions}
                    value={editItemForm.unit}
                    onChange={(val) => setEditItemForm({ ...editItemForm, unit: val as any })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
              </div>

              {/* Per Piece Price & Per KG How Many Pieces */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-teal-50/60 rounded-xl border border-teal-100">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-teal-950">Per Piece Price (₹)</label>
                    <span className="text-[10px] text-teal-700 font-semibold bg-teal-100/70 px-1.5 py-0.2 rounded">Box Slot</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 25.00"
                    value={editItemForm.piecePrice}
                    onChange={(e) => setEditItemForm({ ...editItemForm, piecePrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-teal-200 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                  />
                  <p className="text-[9.5px] text-teal-700/80 mt-1">Price per individual piece in boxes</p>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-teal-950">Pieces Per KG</label>
                    <span className="text-[10px] text-teal-700 font-semibold bg-teal-100/70 px-1.5 py-0.2 rounded">Mfg Scale</span>
                  </div>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    placeholder="e.g. 20"
                    value={editItemForm.piecesPerKg}
                    onChange={(e) => setEditItemForm({ ...editItemForm, piecesPerKg: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-teal-200 rounded-xl bg-white focus:outline-none focus:border-[#02626D]"
                  />
                  <p className="text-[9.5px] text-teal-700/80 mt-1">How many pieces make 1 KG for Mfg</p>
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                <CustomSelect
                  options={categoryOptions.length > 0 ? categoryOptions : [{ value: 'Sweets', label: '🍰 Sweets' }]}
                  value={editItemForm.category}
                  onChange={(val) => setEditItemForm({ ...editItemForm, category: val })}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>

              {/* Variations */}
              {renderVariationsEditor(editItemForm.variations || [], (next) =>
                setEditItemForm((prev) => ({ ...prev, variations: next }))
              )}

              {/* Weight Allowed Slots (4 Slots) */}
              <div className="p-3 rounded-xl bg-[#f7f7f8] border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800">
                    Weight Allowed per Time Slot (4 Slots)
                  </label>
                  <span className="text-[10px] font-medium text-slate-500">Max limit in {editItemForm.unit || 'KG'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { key: '9:00 AM - 12:00 PM', label: '9 AM - 12 PM' },
                    { key: '12:00 PM - 3:00 PM', label: '12 PM - 3 PM' },
                    { key: '3:00 PM - 6:00 PM', label: '3 PM - 6 PM' },
                    { key: '6:00 PM - 9:00 PM', label: '6 PM - 9 PM' },
                  ].map((slot) => (
                    <div key={slot.key} className="flex flex-col">
                      <label className="text-[10px] font-semibold text-slate-600 mb-1 truncate">{slot.label}</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="0"
                        value={editItemForm.slotAllowedWeights?.[slot.key as keyof typeof editItemForm.slotAllowedWeights] || ''}
                        onChange={(e) =>
                          setEditItemForm({
                            ...editItemForm,
                            slotAllowedWeights: {
                              ...editItemForm.slotAllowedWeights,
                              [slot.key]: e.target.value,
                            },
                          })
                        }
                        className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500 font-medium shadow-2xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Manufacturing Unit & Packing Unit Dropdowns */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Manufacturing Unit</label>
                  <CustomSelect
                    options={mfgUnitOptions}
                    value={editItemForm.manufacturingUnitName || (mfgUnits[0]?.name || 'Main Factory')}
                    onChange={(val) => setEditItemForm({ ...editItemForm, manufacturingUnitName: val })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Packing Unit</label>
                  <CustomSelect
                    options={pckUnitOptions}
                    value={editItemForm.packingUnitName || (pckUnits[0]?.name || 'Central Packing Unit')}
                    onChange={(val) => setEditItemForm({ ...editItemForm, packingUnitName: val })}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>
              </div>

              {/* Intimate 1 Day Before Toggle */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200/90">
                <div className="pr-2">
                  <label htmlFor="editItemIntimateToggle" className="block text-xs font-bold text-amber-950 cursor-pointer">
                    ⚡ Intimate 1 Day Before Manufacturing
                  </label>
                  <p className="text-[10px] text-amber-800 font-medium mt-0.5">
                    Displays advance preparation notice in Manufacturing Portal 1 day prior to production date.
                  </p>
                </div>
                <input
                  type="checkbox"
                  id="editItemIntimateToggle"
                  checked={editItemForm.intimateBeforeOneDay}
                  onChange={(e) => setEditItemForm({ ...editItemForm, intimateBeforeOneDay: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer flex-shrink-0"
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <CustomSelect
                  options={statusModalOptions}
                  value={editItemForm.status}
                  onChange={(val) => setEditItemForm({ ...editItemForm, status: val as any })}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressing}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 6. Bulk Upload Modal ─────────────────────────────────────── */}
      {isBulkUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FileSpreadsheet size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Bulk Upload Items</h3>
                  <p className="text-xs text-slate-400">Import multiple items instantly via Excel or CSV</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsBulkUploadModalOpen(false);
                  setBulkParsedItems([]);
                  setBulkFileName('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Template Download Option */}
            <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-indigo-900">Need the correct Excel format?</p>
                <p className="text-[11px] text-indigo-600 mt-0.5">Download our pre-formatted sample Excel file with example data.</p>
              </div>
              <button
                onClick={handleDownloadSampleExcel}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer flex-shrink-0"
              >
                <FileDown size={14} />
                <span>Download Sample Template</span>
              </button>
            </div>

            {/* File Chooser */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload Spreadsheet (.xlsx, .xls, .csv)</label>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleExcelFileSelect}
                className="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
              />
            </div>

            {/* Parsed Preview Table */}
            {bulkParsedItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Parsed Items Preview ({bulkParsedItems.length})</span>
                  <span className="text-slate-400 text-[11px]">{bulkFileName}</span>
                </div>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Item Name</th>
                        <th className="py-2 px-3">Price</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3">Unit</th>
                        <th className="py-2 px-3">Manufacturing Unit</th>
                        <th className="py-2 px-3">Packing Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkParsedItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-semibold text-slate-900">{item.name}</td>
                          <td className="py-2 px-3 font-bold text-indigo-600">₹ {item.price}</td>
                          <td className="py-2 px-3 text-slate-600">{item.category}</td>
                          <td className="py-2 px-3 text-slate-600">{item.unit}</td>
                          <td className="py-2 px-3 text-slate-500">{item.manufacturingUnitName}</td>
                          <td className="py-2 px-3 text-slate-500">{item.packingUnitName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsBulkUploadModalOpen(false);
                  setBulkParsedItems([]);
                  setBulkFileName('');
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveBulkItems}
                disabled={isSubmitting || bulkParsedItems.length === 0}
                className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs disabled:opacity-50"
              >
                {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                <span>Save Items ({bulkParsedItems.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 7. Add Category Modal ───────────────────────────────────── */}
      {isAddCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Add Category</h3>
              <button onClick={() => setIsAddCategoryModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddCategory} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dry Fruits"
                  value={newCategory.name}
                  onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category Icon</label>
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  {categoryIconOptions.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      onClick={() => setNewCategory({ ...newCategory, icon })}
                      className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center transition-all ${
                        newCategory.icon === icon
                          ? 'bg-indigo-600 text-white ring-2 ring-indigo-600/30'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddCategoryModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 8. Custom Delete Modal for Item ────────────────────────── */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Item</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete <strong>{deletingItem.name}</strong> ({deletingItem.code})? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button onClick={() => setDeletingItem(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 hover:bg-slate-50">
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteItem}
                disabled={isDeleting}
                className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-xs disabled:opacity-50"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. Custom Delete Modal for Category ────────────────────── */}
      {deletingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Category</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete category <strong>{deletingCategory.name}</strong>? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button onClick={() => setDeletingCategory(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 hover:bg-slate-50">
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteCategory}
                disabled={isDeleting}
                className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-xs disabled:opacity-50"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 10. View Item Details Modal ────────────────────────────── */}
      {viewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600 border border-indigo-100 font-mono">
                  {viewItem.code}
                </span>
                <h3 className="text-base font-bold text-slate-900">{viewItem.name}</h3>
                {viewItem.isFavorite && (
                  <Star size={15} className="text-amber-400 fill-amber-400" />
                )}
              </div>
              <button
                onClick={() => setViewItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center justify-center p-2 bg-slate-50 rounded-xl border border-slate-100">
              <div className="relative w-24 h-24 rounded-lg overflow-hidden">
                <Image
                  src={viewItem.imageUrl || '/prd-img.jpeg'}
                  alt={viewItem.name}
                  fill
                  className="object-contain"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Price:</span>
                <span className="font-extrabold text-slate-900">₹ {viewItem.price} / {viewItem.unit}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Per Piece Price:</span>
                <span className="font-extrabold text-teal-700">
                  {viewItem.piecePrice ? `₹ ${viewItem.piecePrice} / piece` : 'Not Set'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Pieces Per KG:</span>
                <span className="font-extrabold text-amber-700">
                  {viewItem.piecesPerKg ? `${viewItem.piecesPerKg} pcs = 1 KG` : 'Not Set'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Category:</span>
                <span className="font-semibold text-slate-800">{viewItem.category}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Manufacturing Unit:</span>
                <span className="font-semibold text-slate-800">{viewItem.manufacturingUnitName || 'N/A'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Packing Unit:</span>
                <span className="font-semibold text-slate-800">{viewItem.packingUnitName || 'N/A'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">1-Day Advance Intimation:</span>
                <span className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                  viewItem.intimateBeforeOneDay ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-600'
                }`}>
                  {viewItem.intimateBeforeOneDay ? '⚡ Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-400">Status:</span>
                <span className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                  viewItem.status === 'Active' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-500'
                }`}>
                  {viewItem.status}
                </span>
              </div>

              {/* Variations */}
              {Array.isArray(viewItem.variations) && viewItem.variations.length > 0 && (
                <div className="pt-2">
                  <span className="block text-[11px] font-bold text-slate-700 mb-1">Variations:</span>
                  <div className="space-y-1.5">
                    {viewItem.variations.map((v, vIdx) => (
                      <div key={vIdx} className="p-2 rounded-lg bg-indigo-50/60 border border-indigo-100 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-indigo-900">{v.variationName}:</span>
                        <div className="flex flex-wrap gap-1 justify-end">
                          {v.values?.map((val, i) => (
                            <span key={i} className="px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 font-bold text-[10px]">
                              {val}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Slot Allowed Weights */}
              {viewItem.slotAllowedWeights && (
                <div className="pt-2">
                  <span className="block text-[11px] font-bold text-slate-700 mb-1">Slot Allowed Capacities ({viewItem.unit}):</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.entries(viewItem.slotAllowedWeights).map(([slot, limit]) => (
                      <div key={slot} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 truncate mr-1">{slot.split(' - ')[0]}:</span>
                        <span className="font-bold text-slate-800">{limit ? `${limit} ${viewItem.unit}` : 'No limit'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 flex justify-end gap-2">
              <button
                onClick={() => {
                  const itm = viewItem;
                  setViewItem(null);
                  handleOpenEditItemModal(itm);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Pencil size={13} />
                <span>Edit Item</span>
              </button>
              <button
                onClick={() => setViewItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
