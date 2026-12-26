import React, { useEffect, useState } from 'react'
import Api from '../../auth/Api'
import { useDraftState } from './useDraftState'
import ClearDraftButton from './ClearDraftButton'
import MultiSelect from '../../components/dropdown/MultiSelect'
import SearchableSelect from '../../components/dropdown/SearchableSelect'
import { fetchAllMegaProjects, fetchTableConfigurations, MAX_ITEMS_PER_REQUEST } from './megaProjectApi'

// Optional per-item fields, in the order they are shown and sent
const ITEM_FIELDS = [
  ['sectinal_details', 'Sectinal Details', 'text'],
  ['grade_of_steel', 'Grade of Steel', 'text'],
  ['material_thikness', 'Material Thickness', 'text'],
  ['length', 'Length', 'number'],
  ['unit_weight', 'Unit Weight', 'number'],
  ['component_weight', 'Component Weight', 'number'],
  ['total_weight', 'Total Weight', 'number'],
  ['total_weight_with_gal', 'Total Weight with GAL', 'number'],
  ['total_quantity', 'Total Quantity', 'number'],
  ['total_weight_of_table', 'Total Weight of Table', 'number'],
]

const emptyRow = () => ({
  quantity: '',
  material: '',
  item_type: '',
  ...Object.fromEntries(ITEM_FIELDS.map(([name]) => [name, ''])),
})

// One item in the API format: quantity as a whole number, other values as strings,
// empty optional fields left out.
const toPayloadItem = (itemId, row) => {
  const out = { item_Id: itemId, quantity: Number(row.quantity) }
  ITEM_FIELDS.forEach(([name]) => {
    const value = String(row[name] ?? '').trim()
    if (value !== '') out[name] = value
  })
  out.material = String(row.material ?? '').trim()
  out.item_type = String(row.item_type ?? '').trim()
  return out
}

const MegaProjectStructure = () => {
  const [items, setItems] = useState([])
  const [selectedItemIds, setSelectedItemIds] = useDraftState('mega-project-structure:items', [])
  const [rows, setRows] = useDraftState('mega-project-structure:rows', {}) // itemId -> field values
  const [megaProjects, setMegaProjects] = useState([])
  const [selectedMegaProjectId, setSelectedMegaProjectId] = useDraftState('mega-project-structure:project', '')
  const [tableConfigName, setTableConfigName] = useDraftState('mega-project-structure:table-config', '')
  const [tableConfigs, setTableConfigs] = useState([])
  const [loadingTableConfigs, setLoadingTableConfigs] = useState(true)
  const [tableConfigError, setTableConfigError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMegaProjects, setLoadingMegaProjects] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [megaProjectError, setMegaProjectError] = useState('')
  const [message, setMessage] = useState('')

  const handleItemsChange = (selectedValues) => {
    // Keep values already typed for items that stay selected
    setRows((current) =>
      Object.fromEntries(selectedValues.map((id) => [id, current[id] || emptyRow()]))
    )
    setSelectedItemIds(selectedValues)
  }

  const handleRowChange = (itemId, name, value) => {
    setRows((current) => ({
      ...current,
      [itemId]: { ...(current[itemId] || emptyRow()), [name]: value },
    }))
  }

  const hasDraft =
    Boolean(selectedMegaProjectId) ||
    Boolean(tableConfigName) ||
    selectedItemIds.length > 0

  const clearDraft = () => {
    setSelectedMegaProjectId('')
    setTableConfigName('')
    setSelectedItemIds([])
    setRows({})
    setError('')
    setMessage('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!selectedMegaProjectId || !tableConfigName || selectedItemIds.length === 0) {
      setError('Mega project, table config name and at least one item are required')
      return
    }

    if (selectedItemIds.length > MAX_ITEMS_PER_REQUEST) {
      setError(`Select at most ${MAX_ITEMS_PER_REQUEST} items per request`)
      return
    }

    const payload = {
      mega_project_id: selectedMegaProjectId,
      table_config_name: tableConfigName,
      items: selectedItemIds.map((itemId) => toPayloadItem(itemId, rows[itemId] || emptyRow())),
    }

    setSubmitting(true)
    try {
      const response = await Api.post('/v2/mega-project/structure-item/create', payload)
      setMessage(response.data?.message || 'Mega project structure added successfully')
      // Clear the form for the next entry
      setSelectedMegaProjectId('')
      setTableConfigName('')
      setSelectedItemIds([])
      setRows({})
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to add mega project structure'
      )
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    const fetchItems = async () => {
      try {
        const response = await Api.get('/purchase/items')
        const itemList = response?.data?.items

        if (!Array.isArray(itemList)) {
          throw new Error('Invalid items response')
        }

        setItems(itemList)
      } catch (requestError) {
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load items'
        )
      } finally {
        setLoading(false)
      }
    }

    fetchItems()
  }, [])

  useEffect(() => {
    const fetchMegaProjects = async () => {
      try {
        setMegaProjects(await fetchAllMegaProjects())
      } catch (requestError) {
        setMegaProjectError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load mega projects'
        )
      } finally {
        setLoadingMegaProjects(false)
      }
    }

    fetchMegaProjects()
  }, [])

  useEffect(() => {
    fetchTableConfigurations()
      .then(setTableConfigs)
      .catch((requestError) =>
        setTableConfigError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load table configurations'
        )
      )
      .finally(() => setLoadingTableConfigs(false))
  }, [])

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {hasDraft && (
          <div className="flex justify-end md:col-span-2">
            <ClearDraftButton hasDraft={hasDraft} onClear={clearDraft} disabled={submitting} />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">
            Mega Project <span className="text-red-600">*</span>
          </label>
          <SearchableSelect
            options={megaProjects}
            value={selectedMegaProjectId}
            onChange={setSelectedMegaProjectId}
            loading={loadingMegaProjects}
            disabled={loadingMegaProjects}
            invalid={Boolean(megaProjectError)}
            placeholder="Select mega project"
            searchPlaceholder="Search mega projects..."
          />
          {megaProjectError && (
            <p role="alert" className="mt-1 text-sm text-red-600">
              {megaProjectError}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">
            Table Config Name <span className="text-red-600">*</span>
          </label>
          <SearchableSelect
            options={tableConfigs}
            value={tableConfigName}
            onChange={setTableConfigName}
            loading={loadingTableConfigs}
            disabled={loadingTableConfigs}
            invalid={Boolean(tableConfigError)}
            placeholder="Select table configuration"
            searchPlaceholder="Search table configurations..."
          />
          {tableConfigError && (
            <p role="alert" className="mt-1 text-sm text-red-600">
              {tableConfigError}
            </p>
          )}
        </div>

        <div className="md:col-span-2">
          <MultiSelect
            lists={items}
            selectedValues={selectedItemIds}
            setSelectedValues={handleItemsChange}
            showSelectedPills={false}
            label="Items *"
            placeholder="Select items"
            searchPlaceholder="Search items..."
            loadingText={loading ? 'Loading items...' : 'No items available'}
          />
        </div>

        {selectedItemIds.map((itemId, index) => {
          const item = items.find((option) => option.id === itemId)
          const row = rows[itemId] || emptyRow()
          const fieldId = (name) => `${name}-${itemId}`
          return (
            <fieldset
              key={itemId}
              className="md:col-span-2 rounded-xl border border-ink-200 bg-white p-4"
            >
              <legend className="px-1 text-sm font-semibold text-ink-900">
                {index + 1}. {item?.name || itemId}
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor={fieldId('quantity')} className="block text-xs font-medium text-ink-700 mb-1">
                    Quantity <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={fieldId('quantity')}
                    type="number"
                    value={row.quantity}
                    onChange={(event) => handleRowChange(itemId, 'quantity', event.target.value)}
                    className="input w-full"
                    min="0"
                    step="1"
                    required
                  />
                </div>

                <div>
                  <label htmlFor={fieldId('material')} className="block text-xs font-medium text-ink-700 mb-1">
                    Material <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={fieldId('material')}
                    type="text"
                    value={row.material}
                    onChange={(event) => handleRowChange(itemId, 'material', event.target.value)}
                    className="input w-full"
                    placeholder="e.g. Galvalume"
                    required
                  />
                </div>

                <div>
                  <label htmlFor={fieldId('item_type')} className="block text-xs font-medium text-ink-700 mb-1">
                    Item Type <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={fieldId('item_type')}
                    type="text"
                    value={row.item_type}
                    onChange={(event) => handleRowChange(itemId, 'item_type', event.target.value)}
                    className="input w-full"
                    placeholder="e.g. mechanical"
                    required
                  />
                </div>

                {ITEM_FIELDS.map(([name, label, type]) => (
                  <div key={name}>
                    <label htmlFor={fieldId(name)} className="block text-xs font-medium text-ink-700 mb-1">
                      {label}
                    </label>
                    <input
                      id={fieldId(name)}
                      type={type}
                      value={row[name]}
                      onChange={(event) => handleRowChange(itemId, name, event.target.value)}
                      className="input w-full"
                      min={type === 'number' ? '0' : undefined}
                      step={type === 'number' ? 'any' : undefined}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          )
        })}

        {error && (
          <p role="alert" className="text-sm text-red-600 md:col-span-2">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-green-700 md:col-span-2">
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={submitting || loading || loadingMegaProjects}
            className={`rounded-lg px-6 py-2 font-medium ${
              submitting || loading || loadingMegaProjects
                ? 'cursor-not-allowed bg-ink-400'
                : 'bg-brand-400 text-dark hover:bg-brand-500'
            }`}
          >
            {submitting ? 'Adding...' : 'Add Mega Project Structure'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default MegaProjectStructure
