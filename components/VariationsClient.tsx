'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Loader2,
  Sliders,
  Check,
  AlertTriangle,
  Tag,
} from 'lucide-react';
import { db } from '@/lib/firebase';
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
import { toast } from '@/context/ToastContext';

export interface VariationRecord {
  id: string;
  name: string;
  status: 'Active' | 'Inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export default function VariationsClient() {
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVariation, setEditingVariation] = useState<VariationRecord | null>(null);
  const [variationName, setVariationName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Delete Modal State
  const [deletingVariation, setDeletingVariation] = useState<VariationRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'variations')),
      (snap) => {
        const list: VariationRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: data.name || '',
            status: data.status || 'Active',
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setVariations(list);
        setIsLoading(false);
      },
      (err) => {
        console.error('Error loading variations:', err);
        toast.error('Failed to Load', 'Could not load variations.');
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, []);

  const filteredVariations = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return variations;
    return variations.filter((v) => v.name.toLowerCase().includes(q));
  }, [variations, searchQuery]);

  const handleOpenAdd = () => {
    setEditingVariation(null);
    setVariationName('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (v: VariationRecord) => {
    setEditingVariation(v);
    setVariationName(v.name);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = variationName.trim();
    if (!trimmed) {
      toast.warning('Name Required', 'Please enter a variation name.');
      return;
    }

    const duplicate = variations.find(
      (v) =>
        v.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        v.id !== editingVariation?.id
    );
    if (duplicate) {
      toast.warning('Duplicate Variation', `"${duplicate.name}" already exists.`);
      return;
    }

    try {
      setIsSaving(true);
      if (editingVariation) {
        await updateDoc(doc(db, 'variations', editingVariation.id), {
          name: trimmed,
          updatedAt: serverTimestamp(),
        });
        toast.success('Variation Updated', `"${trimmed}" updated successfully.`);
      } else {
        await addDoc(collection(db, 'variations'), {
          name: trimmed,
          status: 'Active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        toast.success('Variation Added', `"${trimmed}" added successfully.`);
      }
      setIsModalOpen(false);
      setVariationName('');
      setEditingVariation(null);
    } catch (err: unknown) {
      console.error('Error saving variation:', err);
      const msg = err instanceof Error ? err.message : 'Could not save variation.';
      toast.error('Save Failed', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingVariation) return;
    try {
      setIsDeleting(true);
      await deleteDoc(doc(db, 'variations', deletingVariation.id));
      toast.success('Variation Deleted', `"${deletingVariation.name}" removed.`);
      setDeletingVariation(null);
    } catch (err: unknown) {
      console.error('Error deleting variation:', err);
      const msg = err instanceof Error ? err.message : 'Could not delete variation.';
      toast.error('Delete Failed', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="w-full flex flex-col gap-4 text-slate-800 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#02626D]/10 text-[#02626D] flex items-center justify-center border border-[#02626D]/20">
            <Sliders size={19} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Variations
            </h1>
            <p className="text-xs text-slate-500">
              Create variation types (like Size, Weight, Flavor) to assign values to products
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-semibold px-4 py-2 rounded-lg shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus size={15} />
          <span>Add Variation</span>
        </button>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {/* Search Toolbar */}
        <div className="p-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              placeholder="Search variations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#02626D] bg-[#f7f7f8] focus:bg-white text-slate-800"
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {filteredVariations.length} {filteredVariations.length === 1 ? 'variation' : 'variations'}
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f7f7f8] border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-5 w-14 text-center">#</th>
                <th className="py-2.5 px-4">Variation Name</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin text-[#02626D]" />
                      <span>Loading variations...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredVariations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Tag size={26} className="text-slate-300" />
                      <p className="font-semibold text-slate-600">
                        {searchQuery ? 'No matching variations found' : 'No variations added yet'}
                      </p>
                      {!searchQuery && (
                        <button
                          type="button"
                          onClick={handleOpenAdd}
                          className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#02626D] hover:bg-[#014d56] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Plus size={13} />
                          <span>Add First Variation</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredVariations.map((variation, idx) => (
                  <tr key={variation.id} className="hover:bg-[#f7f7f8] transition-colors">
                    <td className="py-3 px-5 text-center text-slate-400 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#02626D]" />
                        <span>{variation.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="bg-[#e3f5e1] text-[#14532d] border border-[#c3ebbf] font-semibold text-[11px] rounded-full px-2.5 py-0.5 inline-flex items-center">
                        {variation.status || 'Active'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(variation)}
                          className="p-1.5 text-slate-400 hover:text-[#02626D] hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Variation"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingVariation(variation)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Delete Variation"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Variation Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-50 text-[#02626D] flex items-center justify-center border border-teal-100">
                  <Sliders size={16} />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingVariation ? 'Edit Variation' : 'Add Variation'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Variation Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Size, Weight, Flavor"
                  value={variationName}
                  onChange={(e) => setVariationName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#02626D] bg-[#f7f7f8] focus:bg-white text-slate-900 font-medium"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  After saving, you can select this variation and assign values (e.g. 25, 32, 45) inside Add Product.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !variationName.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold bg-[#02626D] hover:bg-[#014d56] text-white shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingVariation && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Variation</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete <strong>{deletingVariation.name}</strong>? Existing products that already saved this variation will keep their saved values.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingVariation(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
