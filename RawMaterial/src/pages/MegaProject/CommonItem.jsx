import React, { useEffect, useState } from 'react'
import Api from '../../auth/Api'
import { useDraftState } from './useDraftState'
import ClearDraftButton from './ClearDraftButton'
import MultiSelect from '../../components/dropdown/MultiSelect'
import SearchableSelect from '../../components/dropdown/SearchableSelect'
import { fetchAllMegaProjects, MAX_ITEMS_PER_REQUEST } from './megaProjectApi'

const errorText = (requestError, fallback) =>
  requestError.response?.data?.message || requestError.message || fallback

const emptyRow = (item) => ({
  specification: '',
  unit: String(item?.unit ?? '').trim(),
  quantity: '',
  remark: '',
})

// One item in the API format; an empty specification is left out
const toPayloadItem = (itemId, row) => {
  const out = { item_id: itemId }
  const specification = row.specification.trim()
  if (specification) out.specification = specification
  out.unit = row.unit.trim()
  out.quantity = String(row.quantity).trim()
  out.remark = row.remark.trim()
  return out
}

const CommonItem = () => {
  const [items, setItems] = useState([])
  const [loadingItems, setLoadingItems] = useState(true)
  const [itemsError, setItemsError] = useState('')
  const [megaProjects, setMegaProjects] = useState([])
  const [loadingMegaProjects, setLoadingMegaProjects] = useState(true)
  const [megaProjectError, setMegaProjectError] = useState('')

  const [selectedMegaProjectId, setSelectedMegaProjectId] = useDraftState('common-item:project', '')
  const [selectedItemIds, setSelectedItemIds] = useDraftState('common-item:items', [])
  const [rows, setRows] = useDraftState('common-item:rows', {}) // itemId -> { specification, unit, quantity, remark }

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // GET /purchase/items -> { items: [{ id, name, unit, ... }] }
  useEffect(() => {
    Api.get('/purchase/items')
      .then((response) => {
        const itemList = response?.data?.items
        if (!Array.isArray(itemList)) throw new Error('Invalid items response')
        setItems(itemList.filter((item) => item?.id && item?.name))
      })
      .catch((requestError) => setItemsError(errorText(requestError, 'Failed to load items')))
      .finally(() => setLoadingItems(false))
  }, [])

  useEffect(() => {
    fetchAllMegaProjects()
      .then(setMegaProjects)
      .catch((requestError) =>
        setMegaProjectError(errorText(requestError, 'Failed to load mega projects'))
      )
      .finally(() => setLoadingMegaProjects(false))
  }, [])

  const findItem = (itemId) => items.find((item) => item.id === itemId)

  const handleItemsChange = (selectedValues) => {
    // Keep values already typed for items that stay selected
    setRows((current) =>
      Object.fromEntries(
        selectedValues.map((id) => [id, current[id] || emptyRow(findItem(id))])
      )
    )
    setSelectedItemIds(selectedValues)
  }

  const removeItem = (itemId) =>
    handleItemsChange(selectedItemIds.filter((id) => id !== itemId))

  const handleRowChange = (itemId, name, value) =>
    setRows((current) => ({
      ...current,
      [itemId]: { ...(current[itemId] || emptyRow(findItem(itemId))), [name]: value },
    }))

  const hasDraft = Boolean(selectedMegaProjectId) || selectedItemIds.length > 0

  const clearDraft = () => {
    setSelectedMegaProjectId('')
    setSelectedItemIds([])
    setRows({})
    setError('')
    setMessage('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!selectedMegaProjectId || selectedItemIds.length === 0) {
      setError('Select a mega project and at least one item')
      return
    }

    if (selectedItemIds.length > MAX_ITEMS_PER_REQUEST) {
      setError(`Select at most ${MAX_ITEMS_PER_REQUEST} items per request`)
      return
    }

    const incomplete = selectedItemIds.find((itemId) => {
      const row = rows[itemId] || emptyRow(findItem(itemId))
      const quantity = Number(row.quantity)
      return (
        !row.unit.trim() ||
        !String(row.quantity).trim() ||
        !(quantity > 0) ||
        !row.remark.trim()
      )
    })
    if (incomplete) {
      setError(
        `Enter unit, a quantity greater than 0 and a remark for ${findItem(incomplete)?.name || incomplete}`
      )
      return
    }

    const payload = {
      mega_project_id: selectedMegaProjectId,
      items: selectedItemIds.map((itemId) =>
        toPayloadItem(itemId, rows[itemId] || emptyRow(findItem(itemId)))
      ),
    }

    setSubmitting(true)
    try {
      const response = await Api.post('/v2/mega-project/common-item/create', payload)
      setMessage(response.data?.message || 'Common items added successfully')
      setSelectedMegaProjectId('')
      setSelectedItemIds([])
      setRows({})
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (requestError) {
      setError(errorText(requestError, 'Failed to add common items'))
    } finally {
      setSubmitting(false)
    }
  }

  const busy = submitting || loadingItems || loadingMegaProjects
  const cellInput =
    'w-full rounded-md border border-ink-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400/40'

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <form onSubmit={handleSubmit} className="space-y-4">
        {hasDraft && (
          <div className="flex justify-end">
            <ClearDraftButton hasDraft={hasDraft} onClear={clearDraft} disabled={submitting} />
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1">
              Mega Project <span className="text-red-600">*</span>
            </label>
            <SearchableSelect
              options={megaProjects}
              value={selectedMegaProjectId}
              onChange={setSelectedMegaProjectId}
              loading={loadingMegaProjects}
              disabled={loadingMegaProjects || submitting}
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
            <MultiSelect
              lists={items}
              selectedValues={selectedItemIds}
              setSelectedValues={handleItemsChange}
              showSelectedPills={false}
              label="Common Items *"
              placeholder="Select items"
              searchPlaceholder="Search items..."
              loadingText={loadingItems ? 'Loading items...' : itemsError || 'No items available'}
            />
            {itemsError && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {itemsError}
              </p>
            )}
          </div>
        </div>

        {selectedItemIds.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-ink-200 bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-ink-50 text-left text-[11px] font-medium uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="w-10 px-3 py-2">#</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Specification</th>
                  <th className="w-28 px-3 py-2">
                    Unit <span className="text-red-600">*</span>
                  </th>
                  <th className="w-32 px-3 py-2">
                    Quantity <span className="text-red-600">*</span>
                  </th>
                  <th className="px-3 py-2">
                    Remark <span className="text-red-600">*</span>
                  </th>
                  <th className="w-10 px-2 py-2" aria-label="Remove" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {selectedItemIds.map((itemId, index) => {
                  const item = findItem(itemId)
                  const row = rows[itemId] || emptyRow(item)
                  const name = item?.name || itemId
                  return (
                    <tr key={itemId} className="align-middle">
                      <td className="px-3 py-2 text-xs text-ink-400">{index + 1}</td>
                      <td className="max-w-[14rem] px-3 py-2">
                        <span className="block truncate font-medium text-ink-800" title={name}>
                          {name}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Specification for ${name}`}
                          value={row.specification}
                          onChange={(e) => handleRowChange(itemId, 'specification', e.target.value)}
                          className={cellInput}
                          placeholder="Optional"
                          disabled={submitting}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Unit for ${name}`}
                          value={row.unit}
                          onChange={(e) => handleRowChange(itemId, 'unit', e.target.value)}
                          className={cellInput}
                          placeholder="Nos"
                          required
                          disabled={submitting}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          aria-label={`Quantity for ${name}`}
                          value={row.quantity}
                          onChange={(e) => handleRowChange(itemId, 'quantity', e.target.value)}
                          className={`${cellInput} text-right`}
                          min="0"
                          step="any"
                          placeholder="0"
                          required
                          disabled={submitting}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Remark for ${name}`}
                          value={row.remark}
                          onChange={(e) => handleRowChange(itemId, 'remark', e.target.value)}
                          className={cellInput}
                          placeholder="Remark"
                          required
                          disabled={submitting}
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeItem(itemId)}
                          className="flex h-6 w-6 items-center justify-center rounded text-lg leading-none text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                          aria-label={`Remove ${name}`}
                          disabled={submitting}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
            {message}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={busy}
            className={`rounded-lg px-6 py-2 font-medium ${
              busy ? 'cursor-not-allowed bg-ink-400' : 'bg-brand-400 text-dark hover:bg-brand-500'
            }`}
          >
            {submitting ? 'Adding...' : 'Add Common Items'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default CommonItem
