import { useState } from 'react';
import { Search } from 'lucide-react';

const MultiSelect = ({ 
  lists, 
  selectedValues = [], 
  setSelectedValues, 
  label, 
  placeholder = "Select options...",
  loadingText = "Loading options...",
  showSelectedPills = true,
  searchPlaceholder = "" // set it to show a search box at the top of the menu
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");

  const toggleMenu = () => {
    setSearch("");
    setIsOpen(!isOpen);
  };

  const term = search.trim().toLowerCase();
  const visibleLists = term
    ? lists?.filter((list) => String(list.name ?? "").toLowerCase().includes(term))
    : lists;

  const toggleOption = (value) => {
    if (selectedValues.includes(value)) {
      setSelectedValues(selectedValues.filter(item => item !== value));
    } else {
      setSelectedValues([...selectedValues, value]);
    }
  };

  const clearSelection = () => {
    setSelectedValues([]);
  };

  // Keep value + name together so the pill "×" removes the right item even when
  // `lists` is filtered (e.g. by a search box) and some selections have no name.
  const selectedItems = selectedValues
    .map((value) => ({ value, name: lists?.find((list) => list.id === value)?.name }))
    .filter((item) => item.name);

  const displayText = selectedValues.length > 0
    ? `${selectedValues.length} selected`
    : (lists?.length <= 0 ? loadingText : placeholder);

  return (
    <div className="relative">
      <label className="block mb-1.5 text-sm font-medium text-ink-700">{label}</label>
      <div 
        className="w-full px-3 py-2 border border-ink-300 rounded-lg text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-400/40 focus:outline-none cursor-pointer bg-white flex justify-between items-center"
        onClick={toggleMenu}
      >
        <span className={`${selectedValues.length === 0 ? 'text-gray-400' : 'text-gray-900'}`}>
          {displayText}
        </span>
        <div className="flex items-center space-x-2">
          {selectedValues.length > 0 && (
            <button 
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearSelection();
              }}
              className="text-gray-400 hover:text-gray-600 text-lg"
            >
              ×
            </button>
          )}
          <svg 
            className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} 
            fill="none" 
            stroke="currentColor" 
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      {/* Dropdown menu */}
      {isOpen && (
        <div className="absolute z-10 w-full mt-1 bg-white border border-ink-200 rounded-lg shadow-pop max-h-60 overflow-auto">
          {searchPlaceholder && lists?.length > 0 && (
            <div className="sticky top-0 z-10 border-b border-ink-200 bg-white p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  autoFocus
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setIsOpen(false);
                    // Enter must not submit the form around the dropdown
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="input h-8 py-1 pl-8 text-xs"
                />
              </div>
            </div>
          )}
          {visibleLists?.length > 0 ? (
            <div className="py-1">
              {visibleLists.map((list) => (
                <div
                  key={list.id}
                  className={`px-3 py-2 flex items-center ${
                    list.disabled
                      ? 'opacity-50 cursor-not-allowed'
                      : 'cursor-pointer hover:bg-brand-50'
                  } ${selectedValues.includes(list.id) ? 'bg-blue-50 text-blue-600' : ''}`}
                  onClick={() => !list.disabled && toggleOption(list.id)}
                  aria-disabled={list.disabled || undefined}
                >
                  <input
                    type="checkbox"
                    checked={selectedValues.includes(list.id)}
                    disabled={list.disabled}
                    onChange={() => {}}
                    className="h-4 w-4 accent-brand-500 border-ink-300 rounded focus:ring-brand-400"
                  />
                  <span className="ml-2 text-sm">{list.name}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-3 py-2 text-sm text-gray-500 text-center">
              {term && lists?.length > 0 ? "No matching results" : loadingText}
            </div>
          )}
        </div>
      )}

      {/* Selected items pills (optional display below dropdown) */}
      {showSelectedPills && selectedItems.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {selectedItems.map(({ value, name }) => (
            <span
              key={value}
              className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-brand-100 text-ink-900"
            >
              {name}
              <button
                type="button"
                onClick={() => toggleOption(value)}
                className="ml-1 text-ink-500 hover:text-ink-950"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export default MultiSelect;