import React from 'react';
import { getContactOrganization } from '../../../../lib/utils/companyBranch';
import { Search, RefreshCw } from 'lucide-react';
import { EventParticipant, AppUser, EventParticipantFilterOptions } from '../../../../lib/types';
import { REMARK_OPTIONS } from '../utils/statusHelper';

interface ParticipantToolbarProps {
  participants: EventParticipant[];
  usersList: AppUser[];
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  filterCompany: string;
  setFilterCompany: (val: string) => void;
  filterPosition: string;
  setFilterPosition: (val: string) => void;
  filterIndustry: string;
  setFilterIndustry: (val: string) => void;
  filterConfirmationStatus: string;
  setFilterConfirmationStatus: (val: string) => void;
  filterRemarks: string;
  setFilterRemarks: (val: string) => void;
  filterReminderHariH?: string;
  setFilterReminderHariH?: (val: string) => void;
  filterReminderH7?: string;
  setFilterReminderH7?: (val: string) => void;
  filterReminderH3?: string;
  setFilterReminderH3?: (val: string) => void;
  filterReminderH1?: string;
  setFilterReminderH1?: (val: string) => void;
  filterPic: string;
  setFilterPic: (val: string) => void;
  filterOptions?: EventParticipantFilterOptions | null;
  activeTab: string;
  isAdmin: boolean;
  handleResetFilters: () => void;
}

export const ParticipantToolbar: React.FC<ParticipantToolbarProps> = ({
  participants,
  usersList,
  searchQuery,
  setSearchQuery,
  filterCompany,
  setFilterCompany,
  filterPosition,
  setFilterPosition,
  filterIndustry,
  setFilterIndustry,
  filterConfirmationStatus,
  setFilterConfirmationStatus,
  filterRemarks,
  setFilterRemarks,
  filterReminderHariH = '',
  setFilterReminderHariH,
  filterReminderH7 = '', setFilterReminderH7,
  filterReminderH3 = '', setFilterReminderH3,
  filterReminderH1 = '', setFilterReminderH1,
  filterPic,
  setFilterPic,
  filterOptions,
  activeTab,
  isAdmin,
  handleResetFilters,
}) => {
  const hasActiveFilters =
    searchQuery ||
    filterCompany ||
    filterPosition ||
    filterIndustry ||
    filterConfirmationStatus ||
    (activeTab === 'pre_event' && filterRemarks) ||
    (activeTab === 'reminder' && (filterReminderH7 || filterReminderH3 || filterReminderH1)) ||
    filterReminderHariH ||
    filterPic;

  const companyOptions = filterOptions?.companies || Array.from(new Set(participants
    .map(p => getContactOrganization(p.database).companyName)
    .filter((value): value is string => Boolean(value)))).sort();
  const positionOptions = filterOptions?.positions || Array.from(new Set(participants
    .map(p => p.database?.positionLevel)
    .filter((value): value is string => Boolean(value)))).sort();
  const industryOptions = filterOptions?.industries || Array.from(new Set(participants
    .map(p => getContactOrganization(p.database).industry)
    .filter((value): value is string => Boolean(value)))).sort();
  const picOptions = filterOptions?.pics || usersList.filter(user => {
    const uname = (user.username || '').toLowerCase();
    const fname = (user.fullName || '').toLowerCase();
    return uname !== 'kevin' && !fname.includes('kevin');
  }).map((user) => user.fullName || user.username);

  return (
    <div className="min-w-0 bg-white border border-slate-200 rounded-md p-3 sm:p-4 space-y-3 mb-4 shrink-0">
      {/* Row 1: Search & Reset */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex min-w-0 items-center bg-white border border-slate-200 rounded-md px-3 py-2 w-full sm:max-w-md focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            placeholder="Search participants by name, title, company..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-w-0 w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
          />
        </div>
        {hasActiveFilters && (
          <button
            onClick={handleResetFilters}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-200 transition-colors self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        )}
      </div>

      {/* Row 2: Grid Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pt-3 border-t border-slate-100 [&>div]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full [&_select]:rounded-md [&_label]:text-xs [&_label]:font-medium [&_label]:normal-case [&_label]:tracking-normal [&_label]:text-slate-600">
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Filter by Company</label>
          <select
            value={filterCompany}
            onChange={(e) => setFilterCompany(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300"
          >
            <option value="">All Companies</option>
            {companyOptions.map((compName) => (
              <option key={compName} value={compName}>{compName}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Filter by Position</label>
          <select
            value={filterPosition}
            onChange={(e) => setFilterPosition(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300"
          >
            <option value="">All Positions</option>
            {positionOptions.map((positionName) => (
              <option key={positionName} value={positionName}>{positionName}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Filter by Industry</label>
          <select
            value={filterIndustry}
            onChange={(e) => setFilterIndustry(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300"
          >
            <option value="">All Industries</option>
            {industryOptions.map((industryName) => (
              <option key={industryName} value={industryName}>{industryName}</option>
            ))}
          </select>
        </div>

        {activeTab === 'pre_event' && (
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Pre Event Approval</label>
            <select
              value={filterConfirmationStatus}
              onChange={(e) => setFilterConfirmationStatus(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300 font-semibold"
            >
              <option value="">All Approvals</option>
              <option value="pending">Pending</option>
              <option value="approve">Approve</option>
              <option value="decline">Decline</option>
            </select>
          </div>
        )}

        {activeTab === 'pre_event' && (
          <div>
            <label htmlFor="participant-remarks-filter" className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Remarks</label>
            <select
              id="participant-remarks-filter"
              value={filterRemarks}
              onChange={(e) => setFilterRemarks(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300"
            >
              <option value="">Semua Remarks</option>
              {REMARK_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        )}

        {activeTab === 'reminder' && [
          { key: 'h7', label: 'H-7', value: filterReminderH7, onChange: setFilterReminderH7 },
          { key: 'h3', label: 'H-3', value: filterReminderH3, onChange: setFilterReminderH3 },
          { key: 'h1', label: 'H-1', value: filterReminderH1, onChange: setFilterReminderH1 },
        ].map(filter => filter.onChange && <div key={filter.key}>
          <label htmlFor={`participant-reminder-${filter.key}-filter`} className="block text-xs font-medium text-slate-600 mb-1.5">Status {filter.label}</label>
          <select id={`participant-reminder-${filter.key}-filter`} value={filter.value}
            onChange={event => filter.onChange?.(event.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-md text-slate-800 text-xs focus:outline-none">
            <option value="">Semua status</option><option value="__empty__">Belum diisi (- None)</option>
            <option value="not_respon_yet">Not respond yet</option><option value="not_respond_2x">Not respond 2x</option>
            <option value="tentative">Tentative</option><option value="confirm">Confirm</option>
            <option value="unable_to_attend">Unable to attend</option>
          </select>
        </div>)}

        {activeTab === 'reminder_dday' && setFilterReminderHariH && (
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Hari H Status</label>
            <select
              value={filterReminderHariH}
              onChange={(e) => setFilterReminderHariH(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300 font-semibold"
            >
              <option value="">All Statuses</option>
              <option value="on_location">On Location</option>
              <option value="on_the_way">On The Way</option>
              <option value="not_respond_yet">Not Respond Yet</option>
              <option value="unable_to_attend">Unable to Attend</option>
            </select>
          </div>
        )}

        {isAdmin && activeTab !== 'request' && (
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Filter by PIC</label>
            <select
            value={filterPic}
            onChange={(e) => setFilterPic(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl text-slate-800 text-xs focus:outline-none transition-all cursor-pointer shadow-xs hover:border-slate-300"
          >
            <option value="">All PICs</option>
            {picOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>
        )}
      </div>
    </div>
  );
};
export default ParticipantToolbar;
