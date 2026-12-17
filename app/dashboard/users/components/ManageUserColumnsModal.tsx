import React, { useState, useEffect } from 'react';
import { X, Columns, Check, RotateCcw, Calendar, Search, Loader2 } from 'lucide-react';
import { AppUser, Event } from '../../../../lib/types';
import { crmService } from '../../../../lib/services/crmService';
import { 
  EventColumnConfig, 
  ALL_EVENT_COLUMNS, 
  DEFAULT_COLUMN_CONFIG
} from '../../events/utils/columnConfigHelper';
import { toast } from 'sonner';

interface ManageUserColumnsModalProps {
  user: AppUser | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ManageUserColumnsModal: React.FC<ManageUserColumnsModalProps> = ({
  user,
  isOpen,
  onClose
}) => {
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<number | undefined>(undefined);
  const [config, setConfig] = useState<EventColumnConfig>(DEFAULT_COLUMN_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState('');
  const scope = isOpen && user ? `${user.id}:${selectedEventId ?? 'default'}` : '';
  const ready = loaded === scope && !saving;
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const pageSize = 12;

  useEffect(() => {
    if (isOpen && user) {
      setSearch('');
      setCurrentPage(1);
      setSelectedEventId(undefined);
    }
  }, [isOpen, user]);

  useEffect(() => {
    if (isOpen && user) {
      loadEvents();
    }
  }, [isOpen, user, search, currentPage]);

  const loadEvents = async () => {
    setLoading(true);
    try {
      const response = await crmService.getEventsList({
        search: search || undefined,
        page: currentPage,
        size: pageSize
      });
      setEvents(response.items || []);
      setTotalPages(response.totalPages || 1);
      setTotalItems(response.total || 0);
    } catch (err) {
      console.error('Failed to load events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoaded('');
    if (!scope || !user) return;
    let active = true;
    crmService.getEventColumns(user.id, selectedEventId).then(columns => {
      if (!active) return;
      setConfig(columns);
      setLoaded(scope);
    }).catch(() => {
      if (active) {
        setLoaded('error');
        toast.error('Pengaturan kolom belum berhasil dimuat.');
      }
    });
    return () => { active = false; };
  }, [scope, user, selectedEventId]);

  const toggleColumn = (key: keyof EventColumnConfig) => {
    setConfig(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSelectAll = (val: boolean) => {
    const next: EventColumnConfig = { ...config };
    ALL_EVENT_COLUMNS.forEach(col => {
      next[col.key] = val;
    });
    setConfig(next);
  };

  const handleResetDefault = () => {
    setConfig(DEFAULT_COLUMN_CONFIG);
  };

  const handleSave = async () => {
    if (!user || !ready) return;
    setSaving(true);
    try {
      await crmService.saveEventColumns(user.id, config, selectedEventId);
      toast.success(`Tampilan kolom untuk ${user.fullName || user.username} berhasil disimpan.`);
      onClose();
    } catch {
      toast.error('Pengaturan kolom belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen || !user) return null;

  return (
    <div className="ms-modal-overlay">
      <div className="ms-modal w-full max-w-lg">
        
        {/* Header */}
        <div className="ms-modal-header pr-14">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-md">
              <Columns className="w-5 h-5" />
            </div>
            <div>
              <h3 className="ms-modal-title">Custom Event Columns</h3>
              <p className="ms-modal-description">
                Atur kolom tabel event yang dapat dilihat oleh <strong className="text-slate-800">{user.fullName || user.username}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="ms-modal-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="ms-modal-body space-y-5">
          {/* Event Scope Selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 normal-case tracking-wider">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              Pilih Scope Event
            </label>
            <div className="space-y-3">
              <select
                value={selectedEventId || ''}
                aria-label="Pilih scope event"
                disabled={saving}
                onChange={e => setSelectedEventId(Number(e.target.value) || undefined)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-md focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="">Semua Event (Default General User)</option>
                {selectedEventId && !events.some(e => e.id === selectedEventId) && (
                <option value={selectedEventId}>Event #{selectedEventId}</option>
              )}
              {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    Khusus Event: {ev.name}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari event..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              {loading ? (
                <div className="py-4 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                </div>
              ) : (
                <div className="flex flex-wrap gap-3 items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Showing {events.length === 0 ? 0 : ((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, totalItems)} of {totalItems} events
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                      className="px-2 py-1 rounded-lg border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
                    >
                      Prev
                    </button>
                    <span className="font-semibold text-slate-700">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      className="px-2 py-1 rounded-lg border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-500">
              *Jika memilih event tertentu, pengaturan ini hanya berlaku khusus untuk event tersebut.
            </p>
          </div>

          {loaded === 'error' ? (
            <p role="alert">Gagal memuat pengaturan. Tutup dan buka kembali untuk mencoba lagi.</p>
          ) : loaded !== scope ? <p role="status">Memuat pengaturan kolom…</p> : null}
          <fieldset disabled={!ready} hidden={loaded !== scope} className="space-y-4">
          <div className="flex flex-wrap gap-3 items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-700 normal-case tracking-wider">Daftar Kolom Tabel</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectAll(true)}
                className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Pilih Semua
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={() => handleSelectAll(false)}
                className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
              >
                Hapus Semua
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={handleResetDefault}
                className="text-[11px] font-semibold text-amber-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>

          {/* Checkbox List */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50/70 p-3 rounded-md border border-slate-200/80">
            {ALL_EVENT_COLUMNS.map((col) => {
              const isChecked = config[col.key] !== false;
              return (
                <label
                  key={col.key}
                  className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer select-none ${
                    isChecked
                      ? 'bg-white border-blue-200 text-blue-900 shadow-2xs'
                      : 'bg-slate-100/50 border-slate-200 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleColumn(col.key)}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
          </fieldset>
        </div>

        {/* Footer */}
        <div className="ms-modal-footer">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="ms-modal-secondary"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!ready}
            className="ms-modal-primary"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Menyimpan…' : 'Simpan Tampilan'}
          </button>
        </div>

      </div>
    </div>
  );
};
